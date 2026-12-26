import type { Node } from 'prosemirror-model';
import type { FileName, SaveResult } from '../shared/bridge';
import type { FilmDetails } from '../shared/film/details';
import {
  type FilmIndex, filmSettingsOf, hasAnything, newScriptEntry, readIndex, type Reading, readPart, scriptIn, type ScriptEntry, type Sight,
  withFilmSettings, writeIndex, writeScript,
} from '../shared/film/film';
import { titleFor } from '../shared/film/names';
import {
  type FilmChange, filmPart, indexPart, isBig, isPicture, type Parts, picturesIn, referencePart, scriptPart, versionPart,
} from '../shared/film/parts';
import { newId } from '../shared/id';
import type { PanelName } from '../shared/panels';
import { isWebsite } from '../shared/platform';
import type { Preferences } from '../shared/preferences';
import type { Comparison } from '../shared/script/compare';
import type { Move } from '../shared/script/plan';
import { count } from '../shared/script/scenes';
import { settingsOf } from '../shared/script/schema';
import type { Typed } from '../shared/script/typed';
import type { BoardView } from './board-view';
import type { CastView } from './cast-view';
import { type Pasted, ScriptEditor, type ScriptMenu } from './editor/script-editor';
import type { ToneReach } from './editor/tone-commands';
import { type ExportChoices, startingChoices } from './export/contents';
import type { Inspected } from './inspected';
import { type ItemView, startingItemView } from './item-view';
import type { OutlineZoom } from './outline-zoom';
import { addPictures, pictureBytes } from './pictures';
import { Store } from './store';

export type SaveStatus = { kind: 'changed' } | { kind: 'saving' } | SaveResult | null;

/** Saves this soon after you pause, and this often while you keep typing. */
const quietTime = 400;
const longestWait = 1000;

const encode = (text: string) => new TextEncoder().encode(text);

/** The film that's open: its scripts, everything else in it, and keeping it all saved. */
export class Session {
  /** The film's title. */
  readonly name: Store<string>;
  /** Stands for its file, the same as on its card on the first screen. */
  readonly key: Store<string>;
  /** What's in the film, apart from the words. */
  readonly index: Store<FilmIndex>;
  readonly status: Store<SaveStatus>;
  /** What you've right-clicked in the script, while its menu is open. */
  readonly scriptMenu = new Store<ScriptMenu | null>(null);
  /** What the Inspector is showing. */
  readonly inspected = new Store<Inspected>({ kind: 'cursor' });
  /** A shot to bring into view in the shot list and storyboard. A new one is ready to be written in, in one of them. */
  readonly shotToShow = new Store<{ id: string; writeIn?: PanelName } | null>(null);
  /** How the Elements panel is showing things. It's kept here while another tab's in front. */
  readonly itemView = new Store<ItemView>(startingItemView);
  /** What you last chose in the export window, kept while the film's open. */
  readonly exporting = new Store<ExportChoices>(startingChoices);
  /** Which part of the Characters panel is showing. */
  readonly castView = new Store<CastView>('characters');
  /** The node board that's open, by its ID. */
  readonly board = new Store('');
  /** How the boards are being used. */
  readonly boardView = new Store<BoardView>({ isSnapping: true, isList: false });
  /** The storyline you're following. Everything that isn't in it fades. */
  readonly following = new Store<string | null>(null);
  /** What you've dragged somewhere new in the outline or the list of beats, before the script changes to match. */
  readonly proposed = new Store<Move[]>([]);
  /** A node to pick and bring into view, once the board's in front. */
  readonly nodeToShow = new Store<string | null>(null);
  /** A scene or a beat you've just gone to, for the board and the outline to bring into view. */
  readonly stepToShow = new Store<{ id: string } | null>(null);
  /** A beat or an act you've just added, by its ID, so the Inspector's ready for its name. */
  readonly toName = new Store<string | null>(null);
  /** How far the outline's zoomed in. */
  readonly outlineZoom = new Store<OutlineZoom>(null);
  /** Set while there's a small box beside the script for saying how something's said. */
  readonly toneBox = new Store<{ reach: ToneReach; writeIn?: 'above' | 'below' } | null>(null);
  /** The sticky note you're writing in, and which letter to start at. Null is after the last one. */
  readonly stickyWriting = new Store<{ id: string; at: number | null } | null>(null);
  /** A sticky note to bring into view. */
  readonly stickyToShow = new Store<string | null>(null);
  /** How two things you're reading share the room, as the part the first one has. */
  readonly besideShare = new Store(0.5);
  /** Two drafts you've chosen to compare. Null goes by what there is. */
  readonly comparing = new Store<{ older: Sight; newer: Sight } | null>(null);
  /** What's different between them, once that's been worked out. */
  readonly comparison = new Store<Comparison | null>(null);
  /** The change you've gone to, counted from 0. A new one brings it into view, even if it's the same. */
  readonly changeShown = new Store<{ at: number } | null>(null);
  /** Called when you've pasted something that could be formatted. */
  onRoughPaste: (pasted: Pasted) => void = () => {};
  /** Called each time you change something in the film, with what you've typed in the script. */
  onEdit: (typed: Typed | null) => void = () => {};
  /** Panels with something typed but not yet passed on add themselves here. */
  readonly unfinished = new Set<() => void>();
  /** The script that's open. Opening another one in the film swaps in a new editor. */
  readonly editing: Store<ScriptEditor>;
  /** Scripts that aren't open, and anything else in the film's file, just as they were read. */
  #others: Parts;
  /** The open script the last time it was looked at, to tell when its own words have changed. */
  #text: string;
  /** What each part was made from the last time it was saved, to pass on only what's changed. */
  readonly #sent = new Map<string, unknown>();
  /** Counts up with every change, so it's clear whether anything's happened since a save. */
  #changes = 0;
  #savedChanges = 0;
  /** False when all that's changed is what you're looking at, which isn't an edit. */
  #isEdited = false;
  /** Where the cursor was, and which board was open, when that was last noted down. */
  #place: Pick<ScriptEntry, 'place' | 'board'> = { place: null, board: '' };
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
    file: FileName,
    private readonly preferences: Store<Preferences>,
    status: SaveStatus = null,
  ) {
    const index = readIndex(parts);
    const doc = scriptIn(parts, index.open);
    addPictures(parts);
    this.#others = Object.fromEntries(
      Object.entries(parts).filter(
        ([part]) => ![indexPart, filmPart, scriptPart(index.open)].includes(part) && !isPicture(part),
      ),
    );
    this.name = new Store(titleFor(index.title, file.name));
    this.key = new Store(file.key);
    this.index = new Store(index);
    this.status = new Store(status);
    this.#text = writeScript(doc).text;
    this.editing = new Store(this.#edit(doc, this.#entry));
  }

  get editor(): ScriptEditor {
    return this.editing.value;
  }

  get id(): string {
    return this.index.value.id;
  }

  /** The ID of the script that's open. */
  get script(): string {
    return this.index.value.open;
  }

  /** Whether there's another script in the film, which could be using something this one isn't. */
  get hasOtherScripts(): boolean {
    return this.index.value.scripts.length > 1;
  }

  get #entry(): ScriptEntry {
    return this.index.value.scripts.find(({ id }) => id === this.script)!;
  }

  #edit(doc: Node, { place, board }: ScriptEntry): ScriptEditor {
    const editor: ScriptEditor = new ScriptEditor({
      doc,
      preferences: () => this.preferences.value,
      onChange: (typed) => {
        // Every list of drafts has a revision from the moment it's started.
        const { revisions } = editor.snapshot.value.settings;
        if (revisions !== this.#entry.revisions) this.#describe({ revisions });
        this.#touch(true, typed);
      },
      onMenu: (menu) => void this.#showMenu(menu),
      onRoughPaste: (pasted) => this.onRoughPaste(pasted),
    });
    const { openAtPlace } = this.preferences.value;
    if (place && openAtPlace) editor.goToPlace(place);
    this.board.set(openAtPlace ? board : '');
    this.#place = { place: editor.place, board: this.board.value };
    return editor;
  }

  /** Shows something in the Inspector, or goes back to following the cursor. */
  inspect(what: Inspected): void {
    if (what.kind === 'cursor' && this.inspected.value.kind === 'cursor') return;
    this.inspected.set(what);
  }

  /** Starts off showing the same things, in the same places, as another version of the film that it's taking over from. */
  startLike(before: Session): void {
    const { place } = before.editor;
    if (this.index.value.scripts.some(({ id }) => id === before.script)) this.openScript(before.script);
    if (place && this.script === before.script) this.editor.goToPlace(place);
    this.showBeside(before.index.value.beside);
    this.inspected.set(before.inspected.value);
    this.itemView.set(before.itemView.value);
    this.exporting.set(before.exporting.value);
    this.castView.set(before.castView.value);
    this.board.set(before.board.value);
    this.boardView.set(before.boardView.value);
    this.following.set(before.following.value);
    this.outlineZoom.set(before.outlineZoom.value);
    this.besideShare.set(before.besideShare.value);
    this.comparing.set(before.comparing.value);
  }

  /** Goes back to where you were last writing, even if scripts usually open at the start. */
  goToPlace(): void {
    const { place, board } = this.#entry;
    if (place) this.editor.goToPlace(place);
    this.board.set(board);
  }

  /** True when there's nothing here to lose. */
  get isEmpty(): boolean {
    const { scripts, references } = this.index.value;
    return scripts.length === 1 && references.length === 0 && !hasAnything(this.editor.doc);
  }

  /** Passes on anything half-typed in a panel, such as a synopsis. */
  finishTyping(): void {
    for (const finish of [...this.unfinished]) finish();
  }

  // The scripts in the film

  #changeIndex(change: Partial<FilmIndex>, isEdit = true): void {
    this.index.set({ ...this.index.value, ...change });
    this.#touch(isEdit);
  }

  /** Opens another script in the film. Throws if it's damaged, and stays where it is. */
  openScript(id: string): void {
    if (id === this.script) return;
    this.finishTyping();
    const film = filmSettingsOf(this.editor.doc);
    const doc = withFilmSettings(readPart(this.#others, scriptPart(id)), film);
    this.#notePlace();
    this.#describeScript();
    // The one that was open goes back with the others.
    const { [scriptPart(id)]: _opened, ...others } = this.#others;
    const name = scriptPart(this.script);
    const bytes = encode(this.#text);
    if (this.#sent.get(name) === this.#text) this.#sent.set(name, bytes);
    this.#others = { ...others, [name]: bytes };

    const before = this.editor;
    this.#text = writeScript(doc).text;
    const next = this.#edit(doc, this.index.value.scripts.find((one) => one.id === id)!);
    this.#changeIndex({ open: id }, false);
    this.inspected.set({ kind: 'cursor' });
    // Another script has its own plan.
    this.following.set(null);
    this.proposed.set([]);
    this.editing.set(next);
    before.close();
  }

  /** Adds a script to the film, and opens it. */
  addScript(name: string, doc: Node): void {
    const entry = newScriptEntry(name);
    this.#others = { ...this.#others, [scriptPart(entry.id)]: encode(writeScript(doc).text) };
    this.#changeIndex({ scripts: [...this.index.value.scripts, entry] });
    this.openScript(entry.id);
    // So it says how long it is straight away, even before anything's typed.
    this.#text = '';
  }

  /** A name for the next script that isn't taken: Script 2, then Script 3. */
  nextScriptName(): string {
    const names = new Set(this.index.value.scripts.map(({ name }) => name));
    let number = names.size + 1;
    while (names.has(`Script ${number}`)) number++;
    return `Script ${number}`;
  }

  /** Changes something about a script, such as its name. */
  changeScript(id: string, change: Partial<Pick<ScriptEntry, 'name' | 'isPinned'>>): void {
    this.#changeIndex({ scripts: this.index.value.scripts.map((one) => (one.id === id ? { ...one, ...change } : one)) });
  }

  duplicateScript(id: string): void {
    const { scripts } = this.index.value;
    const at = scripts.findIndex((one) => one.id === id);
    const text = id === this.script ? this.#describeScript().text : new TextDecoder().decode(this.#others[scriptPart(id)]);
    const now = Date.now();
    const { name, ...entry } = this.index.value.scripts[at]!;
    const copy = { ...entry, id: newId(), name: `${name} copy`, isPinned: false, createdAt: now, editedAt: now };
    this.#others = { ...this.#others, [scriptPart(copy.id)]: encode(text) };
    this.#changeIndex({ scripts: scripts.toSpliced(at + 1, 0, copy) });
  }

  /** Takes a script out of the film, and gives back a way to undo it. A film always keeps one. */
  deleteScript(id: string): (() => void) | null {
    const { scripts, versions, beside } = this.index.value;
    const at = scripts.findIndex((one) => one.id === id);
    if (scripts.length < 2 || at < 0) return null;
    if (id === this.script) this.openScript(scripts[at === 0 ? 1 : at - 1]!.id);
    const part = scriptPart(id);
    const isGoing = (name: string) => name === part || versions.some((one) => one.script === id && versionPart(one.id) === name);
    const taken = Object.fromEntries(Object.entries(this.#others).filter(([name]) => isGoing(name)));
    const entry = this.index.value.scripts.find((one) => one.id === id)!;
    this.#others = Object.fromEntries(Object.entries(this.#others).filter(([name]) => !isGoing(name)));
    this.#changeIndex({
      scripts: this.index.value.scripts.filter((one) => one.id !== id),
      versions: versions.filter(({ script }) => script !== id),
      beside: beside.filter((sight) => sight.id !== id && !isGoing(versionPart(sight.id))),
    });
    return () => {
      this.#others = { ...this.#others, ...taken };
      const now = this.index.value;
      this.#changeIndex({
        scripts: now.scripts.toSpliced(at, 0, entry),
        versions: [...now.versions, ...versions.filter(({ script }) => script === id)],
      });
    };
  }

  // Older drafts, and scripts to read beside this one

  /**
   * Keeps this script just as it is, as the end of a revision. Null means the draft before any
   * revisions. A second one for the same revision replaces the first.
   */
  keepVersion(revision: string | null): void {
    const version = { id: newId(), script: this.script, revision, savedAt: Date.now() };
    const { versions } = this.index.value;
    const isSame = (one: typeof version) => one.script === version.script && one.revision === revision;
    this.#others = { ...this.#others, [versionPart(version.id)]: encode(writeScript(this.editor.doc).text) };
    for (const old of versions.filter(isSame)) delete this.#others[versionPart(old.id)];
    this.#changeIndex({ versions: [...versions.filter((one) => !isSame(one)), version] });
  }

  /** Changes what you've written about the film, as one step to undo. */
  changeDetails(change: Partial<FilmDetails> | ((now: FilmDetails) => Partial<FilmDetails>)): void {
    const { details } = settingsOf(this.editor.doc);
    const part = typeof change === 'function' ? change(details) : change;
    this.editor.changeSettings({ details: { ...details, ...part } });
  }

  /** Keeps something in the film to read, and gives back its ID. */
  addReference(name: string, what: Reading): string {
    const { kind } = what;
    const reference = { id: newId(), kind, name, addedAt: Date.now() };
    const bytes = kind === 'pdf' ? what.bytes : encode(writeScript(what.doc).text);
    this.#others = { ...this.#others, [referencePart(reference.id, kind)]: bytes };
    this.#changeIndex({ references: [...this.index.value.references, reference] });
    return reference.id;
  }

  renameReference(id: string, name: string): void {
    const { references } = this.index.value;
    this.#changeIndex({ references: references.map((one) => (one.id === id ? { ...one, name } : one)) });
  }

  /** Takes a reference out, and gives back a way to undo it. */
  removeReference(id: string): () => void {
    const { references, beside } = this.index.value;
    const part = referencePart(id, references.find((one) => one.id === id)!.kind);
    const { [part]: bytes, ...others } = this.#others;
    this.#others = others;
    this.#changeIndex({
      references: references.filter((one) => one.id !== id),
      beside: beside.filter((sight) => sight.id !== id),
    });
    return () => {
      this.#others = { ...this.#others, [part]: bytes! };
      this.#changeIndex({ references });
    };
  }

  /** Chooses what's shown beside the script. */
  showBeside(beside: Sight[]): void {
    this.#changeIndex({ beside }, false);
  }

  /** Goes to the next change or the one before, and round again after the last. */
  stepChange(step: 1 | -1): void {
    const changes = this.comparison.value?.changes ?? 0;
    if (changes === 0) return;
    const from = this.changeShown.value?.at ?? (step > 0 ? -1 : changes);
    this.changeShown.set({ at: (from + step + changes) % changes });
  }

  /** Something in this film to read. Null when it isn't here any more. Throws when it's damaged. */
  read({ kind, id }: Exclude<Sight, { kind: 'other' }>): Reading | null {
    if (kind === 'script' && id === this.script) return { kind: 'script', doc: this.editor.doc };
    const isPdf = this.index.value.references.some((one) => one.id === id && one.kind === 'pdf');
    const part = kind === 'script' ? scriptPart(id) : kind === 'version' ? versionPart(id) : referencePart(id, isPdf ? 'pdf' : 'script');
    const bytes = this.#others[part];
    if (!bytes) return null;
    return isPdf ? { kind: 'pdf', bytes } : { kind: 'script', doc: readPart(this.#others, part) };
  }

  // Saving

  /** Notes that something's different, and saves it shortly. */
  #touch(isEdit = true, typed: Typed | null = null): void {
    this.#changes++;
    this.#isEdited ||= isEdit;
    this.#scheduleSave();
    if (isEdit) this.onEdit(typed);
  }

  /** Anything that isn't saved yet, for when the page might be about to go. */
  unsavedChange(): FilmChange | null {
    this.finishTyping();
    return this.#isClosed || this.#changes === this.#savedChanges ? null : this.change();
  }

  /** Saves again even though nothing's been typed, such as after opening a safety copy. */
  keepSafe(): void {
    this.#touch();
  }

  /** The version of this script that's in an older copy of the film. Null if it wasn't there yet. */
  readVersion(parts: Parts): Node | null {
    if (!readIndex(parts).scripts.some(({ id }) => id === this.script)) return null;
    const doc = scriptIn(parts, this.script);
    addPictures(parts);
    return doc;
  }

  /** Everything that's different from what was last saved. */
  change(): FilmChange {
    return this.#gather().change;
  }

  #gather(): { change: FilmChange; made: Map<string, unknown> } {
    const change: FilmChange = { parts: {}, keep: [] };
    const made = new Map<string, unknown>();
    const add = (name: string, from: unknown, write: () => Uint8Array) => {
      change.keep.push(name);
      made.set(name, from);
      if (this.#sent.get(name) !== from) change.parts[name] = write();
    };
    const { text, settings, film } = this.#describeScript();
    const index = this.index.value;
    add(indexPart, JSON.stringify(index), () => writeIndex(index));
    add(filmPart, film, () => encode(film));
    add(scriptPart(index.open), text, () => encode(text));
    const pictures = new Set([...picturesIn(settings), ...picturesIn(film)]);
    for (const [name, bytes] of Object.entries(this.#others)) {
      add(name, bytes, () => bytes);
      if (!isBig(name)) for (const picture of picturesInPart(bytes)) pictures.add(picture);
    }
    for (const name of pictures) {
      const bytes = pictureBytes(name);
      if (bytes) add(name, bytes, () => bytes);
    }
    return { change, made };
  }

  /** Moving about isn't a change to your film, so where you've got to is only noted when you stop. */
  #notePlace(): void {
    const { place, board } = this.#place;
    const now = this.editor.place;
    if (now?.line !== place?.line || now?.offset !== place?.offset || this.board.value !== board) this.#touch(false);
  }

  /** Changes what's listed about the script that's open, and about the film. */
  #describe(change: Partial<ScriptEntry>, film: Partial<FilmIndex> = {}): void {
    const scripts = this.index.value.scripts.map((one) => (one.id === this.script ? { ...one, ...change } : one));
    this.index.set({ ...this.index.value, ...film, scripts });
  }

  /** Notes down what the script is like now, for places that list it without opening it. */
  #describeScript(): ReturnType<typeof writeScript> {
    const written = writeScript(this.editor.doc);
    if (this.#changes === this.#savedChanges) return written;
    const now = Date.now();
    this.#place = { place: this.editor.place, board: this.board.value };
    let change: Partial<ScriptEntry> = this.#place;
    if (written.text !== this.#text) {
      const { layout, scenes, doc, settings } = this.editor.snapshot.value;
      change = {
        ...change,
        pages: layout.pageCount,
        scenes: scenes.length,
        words: count(doc).words,
        revisions: settings.revisions,
        createdAt: this.#entry.createdAt || now,
        editedAt: now,
      };
      this.#text = written.text;
    }
    this.#describe(change, this.#isEdited ? { editedAt: now, revision: newId() } : {});
    this.#isEdited = false;
    return written;
  }

  /** Saves anything new to the film's file, and waits for it to be on the disk. */
  save(): Promise<SaveResult | null> {
    this.#notePlace();
    return this.#save(true);
  }

  async #save(isFull: boolean): Promise<SaveResult | null> {
    this.finishTyping();
    clearTimeout(this.#timer);
    this.#timer = undefined;
    if (this.#saving) await this.#saving.catch(() => {});
    if (this.#isClosed) return null;
    const changes = this.#changes;
    const { kind } = this.status.value ?? {};
    const isInFile = changes === this.#savedChanges && kind !== 'kept' && kind !== 'problem';
    if (isInFile) return this.status.value as SaveResult | null;
    if (kind !== 'problem') this.status.set({ kind: 'saving' });
    const { change, made } = this.#gather();
    const startedAt = Date.now();
    this.#saving = window.bridge.save(this.film, change, isFull);
    const result = await this.#finishSaving(changes, made);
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
    const changes = this.#changes;
    const { change, made } = this.#gather();
    const result = await window.bridge.saveAs(this.film, change, suggestedName);
    if (!result) {
      if (changes !== this.#savedChanges) this.#scheduleSave();
      return null;
    }
    this.#saving = Promise.resolve(result);
    await this.#finishSaving(changes, made);
    // The one it was saved from is still there, so this is a film of its own now.
    if (result.kind === 'saved' && result.newId) this.#changeIndex({ id: result.newId });
    return result;
  }

  async #finishSaving(changes: number, made: Map<string, unknown>): Promise<SaveResult> {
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
      this.#savedChanges = changes;
      for (const [name, from] of made) this.#sent.set(name, from);
    }
    if (result.kind === 'saved') this.#fileIs(result);
    this.status.set(result);
    if (this.#changes !== changes) this.#scheduleSave();
    // The file itself still has to be written, even if you've stopped typing.
    else if (result.kind === 'kept') this.#wait(Math.max(quietTime, this.#nextFull - Date.now()));
    return result;
  }

  /** What its file is called now. */
  #fileIs({ name, key }: FileName): void {
    this.name.set(titleFor(this.index.value.title, name));
    this.key.set(key);
  }

  /** Changes the film's title, and its file's name to match. Gives back a message if it couldn't. */
  async rename(title: string): Promise<string | null> {
    const result = await window.bridge.renameFilm(this.film, title);
    if (result.kind === 'problem') return result.message;
    this.#changeIndex({ title });
    this.#fileIs(result);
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

  async #showMenu(menu: ScriptMenu): Promise<void> {
    if (!menu.mistake) return this.scriptMenu.set(menu);
    // The menu waits a moment for its suggestions, so it doesn't change as you're about to click.
    let isWaiting = true;
    const open = () => {
      if (isWaiting) this.scriptMenu.set(menu);
      isWaiting = false;
    };
    const timer = setTimeout(open, 400);
    const suggestions = await this.editor.suggestSpellings(menu.mistake.word);
    clearTimeout(timer);
    open();
    if (this.scriptMenu.value === menu) this.scriptMenu.set({ ...menu, suggestions });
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
