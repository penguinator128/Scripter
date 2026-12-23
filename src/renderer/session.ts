import type { Node } from 'prosemirror-model';
import type { SaveResult } from '../shared/bridge';
import { newId } from '../shared/id';
import { type FilmIndex, readIndex, scriptIn, writeIndex, writeScript } from '../shared/film/film';
import { type FilmChange, indexPart, isPicture, type Parts, picturesIn, scriptPart } from '../shared/film/parts';
import { isWebsite } from '../shared/platform';
import type { Preferences } from '../shared/preferences';
import { count } from '../shared/script/scenes';
import { hasTitlePage } from '../shared/script/title-page';
import { settingsOf } from '../shared/script/schema';
import { ScriptEditor, type SpellingMenu } from './editor/script-editor';
import { addPictures, pictureBytes } from './pictures';
import { Store } from './store';

export type SaveStatus = { kind: 'changed' } | { kind: 'saving' } | SaveResult | null;

/** Saves this soon after you pause, and this often while you keep typing. */
const quietTime = 400;
const longestWait = 1000;

const encode = (text: string) => new TextEncoder().encode(text);

/** The film that's open: its script, its name, and keeping it saved. */
export class Session {
  readonly editor: ScriptEditor;
  readonly name: Store<string>;
  readonly status: Store<SaveStatus>;
  readonly spellingMenu = new Store<SpellingMenu | null>(null);
  /** Panels with something typed but not yet passed on add themselves here. */
  readonly unfinished = new Set<() => void>();
  #index: FilmIndex;
  /** Scripts that aren't open, and anything else in the film's file, just as they were read. */
  readonly #others: Parts;
  /** What each part was made from the last time it was saved, to pass on only what's changed. */
  readonly #sent = new Map<string, unknown>();
  #savedDoc: unknown;
  #timer: ReturnType<typeof setTimeout> | undefined;
  #changedAt = 0;
  #saving: Promise<SaveResult> | null = null;
  /** When its file was last written, and how long that took. */
  #lastFull = 0;
  #tookFull = 0;
  #isClosed = false;

  /** Throws when part of the film is damaged, so it's never opened with something missing. */
  constructor(
    readonly film: number,
    parts: Parts,
    name: string,
    private readonly preferences: Store<Preferences>,
    status: SaveStatus = null,
  ) {
    this.#index = readIndex(parts);
    const doc = scriptIn(parts, this.#index.open);
    addPictures(parts);
    this.#others = Object.fromEntries(
      Object.entries(parts).filter(
        ([part]) => part !== indexPart && part !== scriptPart(this.#index.open) && !isPicture(part),
      ),
    );
    this.name = new Store(name);
    this.status = new Store(status);
    this.#savedDoc = doc;
    this.editor = new ScriptEditor({
      doc,
      preferences: () => preferences.value,
      onChange: () => this.#scheduleSave(),
      onMistakeClick: (mistake, x, y) => void this.#showSpellingMenu({ mistake, x, y, suggestions: null }),
    });
    const { place } = this.#entry;
    if (place && preferences.value.openAtPlace) this.editor.goToPlace(place);
  }

  get id(): string {
    return this.#index.id;
  }

  get script(): string {
    return this.#index.open;
  }

  get #entry() {
    return this.#index.scripts.find(({ id }) => id === this.#index.open)!;
  }

  /** True when there's nothing here to lose. */
  get isEmpty(): boolean {
    const { doc } = this.editor;
    const isBlank = !doc.textContent.trim() && doc.childCount === 1 && !doc.child(0).isAtom;
    return isBlank && !hasTitlePage(settingsOf(doc).titlePage) && this.#index.scripts.length === 1;
  }

  /** Passes on anything half-typed in a panel, such as a synopsis. */
  finishTyping(): void {
    for (const finish of [...this.unfinished]) finish();
  }

  /** Anything that isn't saved yet, for when the page might be about to go. */
  unsavedChange(): FilmChange | null {
    this.finishTyping();
    return this.#isClosed || this.editor.doc === this.#savedDoc ? null : this.change();
  }

  /** Saves again even though nothing's been typed, such as after opening a safety copy. */
  keepSafe(): void {
    this.#savedDoc = null;
    this.#scheduleSave();
  }

  /** The version of this script that's in an older copy of the film. */
  readVersion(parts: Parts): Node {
    const index = readIndex(parts);
    const same = index.scripts.find(({ id }) => id === this.#index.open);
    const doc = scriptIn(parts, (same ?? index.scripts[0]!).id);
    addPictures(parts);
    return doc;
  }

  /** Everything that's different from what was last saved. */
  change(): FilmChange {
    return this.#gather().change;
  }

  #gather(): { change: FilmChange; made: Map<string, unknown> } {
    const { doc } = this.editor;
    const change: FilmChange = { parts: {}, keep: [] };
    const made = new Map<string, unknown>();
    const add = (name: string, from: unknown, write: () => Uint8Array) => {
      change.keep.push(name);
      made.set(name, from);
      if (this.#sent.get(name) !== from) change.parts[name] = write();
    };
    const { text, settings } = writeScript(doc);
    this.#describeScript(doc);
    add(indexPart, JSON.stringify(this.#index), () => writeIndex(this.#index));
    add(scriptPart(this.#index.open), doc, () => encode(text));
    const pictures = new Set(picturesIn(settings));
    for (const [name, bytes] of Object.entries(this.#others)) {
      add(name, bytes, () => bytes);
      for (const picture of picturesInPart(bytes)) pictures.add(picture);
    }
    for (const name of pictures) {
      const bytes = pictureBytes(name);
      if (bytes) add(name, bytes, () => bytes);
    }
    return { change, made };
  }

  /** Notes down what the script is like now, for places that list it without opening it. */
  #describeScript(doc: Node): void {
    if (doc === this.#savedDoc) return;
    const { layout, scenes } = this.editor.snapshot.value;
    const details = {
      pages: layout.pageCount,
      scenes: scenes.length,
      words: count(doc).words,
      editedAt: Date.now(),
      place: this.editor.place,
    };
    const scripts = this.#index.scripts.map((entry) =>
      entry.id === this.#index.open ? { ...entry, ...details, createdAt: entry.createdAt || Date.now() } : entry,
    );
    this.#index = { ...this.#index, scripts, revision: newId() };
  }

  /** Saves anything new to the film's file, and waits for it to be on the disk. */
  save(): Promise<SaveResult | null> {
    return this.#save(true);
  }

  async #save(isFull: boolean): Promise<SaveResult | null> {
    this.finishTyping();
    clearTimeout(this.#timer);
    this.#timer = undefined;
    if (this.#saving) await this.#saving.catch(() => {});
    if (this.#isClosed) return null;
    const { doc } = this.editor;
    const { kind } = this.status.value ?? {};
    const isInFile = doc === this.#savedDoc && kind !== 'kept' && kind !== 'problem';
    if (isInFile) return this.status.value as SaveResult | null;
    if (kind !== 'problem') this.status.set({ kind: 'saving' });
    const { change, made } = this.#gather();
    const startedAt = Date.now();
    this.#saving = window.bridge.save(this.film, change, isFull);
    const result = await this.#finishSaving(doc, made);
    if (isFull) {
      this.#lastFull = Date.now();
      this.#tookFull = this.#lastFull - startedAt;
    }
    return result;
  }

  async saveAs(suggestedName: string): Promise<SaveResult | null> {
    this.finishTyping();
    if (this.#saving) await this.#saving.catch(() => {});
    clearTimeout(this.#timer);
    this.#timer = undefined;
    const { doc } = this.editor;
    const { change, made } = this.#gather();
    const result = await window.bridge.saveAs(this.film, change, suggestedName);
    if (!result) {
      if (doc !== this.#savedDoc) this.#scheduleSave();
      return null;
    }
    this.#saving = Promise.resolve(result);
    return this.#finishSaving(doc, made);
  }

  async #finishSaving(doc: Node, made: Map<string, unknown>): Promise<SaveResult> {
    let result: SaveResult;
    try {
      result = await this.#saving!;
    } catch {
      const message = "The app couldn't save. Try Save As, or copy your script somewhere safe.";
      result = { kind: 'problem', reason: 'failed', message, isSafe: false };
    }
    this.#saving = null;
    this.#sent.clear();
    if (result.kind !== 'problem') {
      this.#savedDoc = doc;
      for (const [name, from] of made) this.#sent.set(name, from);
    }
    if (result.kind === 'saved') this.name.set(result.name);
    this.status.set(result);
    if (this.editor.doc !== doc) this.#scheduleSave();
    // The file itself still has to be written, even if you've stopped typing.
    else if (result.kind === 'kept') this.#wait(Math.max(quietTime, this.#nextFull - Date.now()));
    return result;
  }

  async rename(name: string): Promise<string | null> {
    const result = await window.bridge.renameFilm(this.film, name);
    if (result.kind === 'problem') return result.message;
    this.name.set(result.name);
    return null;
  }

  /**
   * When its file can next be written. That's as often as you've chosen, and a big film takes longer
   * to write, so it's written less often. The safety copy never waits.
   */
  get #nextFull(): number {
    const chosen = isWebsite ? 0 : this.preferences.value.autosave * 1000;
    return this.#lastFull + Math.max(chosen, Math.min(this.#tookFull * 10, 20_000));
  }

  /** Saves shortly after you stop typing, and every second while you keep going. */
  #scheduleSave(): void {
    const now = Date.now();
    if (this.#timer === undefined) this.#changedAt = now;
    if (this.status.value?.kind !== 'problem') this.status.set({ kind: 'changed' });
    this.#wait(Math.max(0, Math.min(quietTime, this.#changedAt + longestWait - now)));
  }

  #wait(time: number): void {
    clearTimeout(this.#timer);
    if (this.#isClosed) return;
    this.#timer = setTimeout(() => void this.#save(Date.now() >= this.#nextFull), time);
  }

  async #showSpellingMenu(menu: SpellingMenu): Promise<void> {
    // The menu waits a moment for its suggestions, so it doesn't change as you're about to click.
    let isWaiting = true;
    const open = () => {
      if (isWaiting) this.spellingMenu.set(menu);
      isWaiting = false;
    };
    const timer = setTimeout(open, 400);
    const suggestions = await this.editor.suggestSpellings(menu.mistake.word);
    clearTimeout(timer);
    open();
    if (this.spellingMenu.value === menu) this.spellingMenu.set({ ...menu, suggestions });
  }

  /** Stops looking after the film. Save first. */
  async close(): Promise<void> {
    if (this.#isClosed) return;
    const isBlank = this.isEmpty;
    this.#isClosed = true;
    clearTimeout(this.#timer);
    this.editor.close();
    await window.bridge.closeFilm(this.film, isBlank);
  }
}

const pictureLists = new WeakMap<Uint8Array, string[]>();

/** Reads a part's list of pictures once, because parts that aren't open never change. */
function picturesInPart(bytes: Uint8Array): string[] {
  let names = pictureLists.get(bytes);
  if (!names) pictureLists.set(bytes, (names = picturesIn(new TextDecoder().decode(bytes))));
  return names;
}
