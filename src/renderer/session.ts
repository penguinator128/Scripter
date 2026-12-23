import type { SaveResult } from '../shared/bridge';
import type { Preferences } from '../shared/preferences';
import type { Project } from '../shared/project';
import { hasTitlePage } from '../shared/script/title-page';
import { newId, newScript, readScript, settingsOf } from '../shared/script/schema';
import { ScriptEditor, type SpellingMenu } from './editor/script-editor';
import { Store } from './store';

export type SaveStatus = { kind: 'changed' } | { kind: 'saving' } | SaveResult | null;

const quietTime = 800;
const longestWait = 5000;

/** The project that's open: its script, its name, and keeping it saved. */
export class Session {
  readonly id: string;
  readonly editor: ScriptEditor;
  readonly name: Store<string>;
  readonly isDraft: Store<boolean>;
  readonly status = new Store<SaveStatus>(null);
  readonly spellingMenu = new Store<SpellingMenu | null>(null);
  /** Panels with something typed but not yet passed on add themselves here. */
  readonly unfinished = new Set<() => void>();
  #savedDoc: unknown;
  #timer: ReturnType<typeof setTimeout> | undefined;
  #changedAt = 0;
  #saving: Promise<SaveResult> | null = null;

  constructor(project: Project | null, name: string, isDraft: boolean, preferences: Preferences) {
    this.id = project?.id ?? newId();
    this.name = new Store(name);
    this.isDraft = new Store(isDraft);
    const doc = project ? readScript(project.script) : newScript();
    this.#savedDoc = doc;
    this.editor = new ScriptEditor({
      doc,
      spellcheck: preferences.spellcheck,
      words: preferences.words,
      onChange: () => this.#scheduleSave(),
      onMistakeClick: (mistake, x, y) => void this.#showSpellingMenu({ mistake, x, y, suggestions: null }),
    });
  }

  get project(): Project {
    return { id: this.id, script: this.editor.doc.toJSON() };
  }

  /** True when there's nothing here to lose. */
  get isEmpty(): boolean {
    const { doc } = this.editor;
    return !hasTitlePage(settingsOf(doc).titlePage) && !doc.textContent.trim() && doc.childCount === 1 && !doc.child(0).isAtom;
  }

  /** Passes on anything half-typed in a panel, such as a synopsis. */
  finishTyping(): void {
    for (const finish of [...this.unfinished]) finish();
  }

  /** Saves anything new, and waits for it to be on the disk. */
  async save(): Promise<SaveResult | null> {
    this.finishTyping();
    clearTimeout(this.#timer);
    this.#timer = undefined;
    if (this.#saving) await this.#saving.catch(() => {});
    const doc = this.editor.doc;
    if (doc === this.#savedDoc) return this.status.value as SaveResult | null;
    if (this.status.value?.kind !== 'problem') this.status.set({ kind: 'saving' });
    this.#saving = window.bridge.save(this.project);
    return this.#finishSaving(doc);
  }

  async saveAs(suggestedName: string): Promise<SaveResult | null> {
    this.finishTyping();
    if (this.#saving) await this.#saving.catch(() => {});
    clearTimeout(this.#timer);
    this.#timer = undefined;
    const doc = this.editor.doc;
    const result = await window.bridge.saveAs(this.project, suggestedName);
    if (!result) {
      if (this.editor.doc !== this.#savedDoc) this.#scheduleSave();
      return null;
    }
    this.#saving = Promise.resolve(result);
    return this.#finishSaving(doc);
  }

  async #finishSaving(doc: unknown): Promise<SaveResult> {
    let result: SaveResult;
    try {
      result = await this.#saving!;
    } catch {
      const message = "The app couldn't save. Try Save As, or copy your script somewhere safe.";
      result = { kind: 'problem', reason: 'failed', message, isSafe: false };
    }
    this.#saving = null;
    if (result.kind !== 'problem') this.#savedDoc = doc;
    if (result.kind === 'saved') {
      this.name.set(result.name);
      this.isDraft.set(false);
    }
    this.status.set(result);
    if (this.editor.doc !== doc) this.#scheduleSave();
    return result;
  }

  /** Keeps a recovery copy of something that's only just arrived, before you've changed it. */
  keepSafe(): void {
    this.#savedDoc = null;
    this.#scheduleSave();
  }

  /** Saves shortly after you stop typing, and every few seconds while you keep going. */
  #scheduleSave(): void {
    const now = Date.now();
    if (this.#timer === undefined) this.#changedAt = now;
    clearTimeout(this.#timer);
    if (this.status.value?.kind !== 'problem') this.status.set({ kind: 'changed' });
    const wait = Math.max(0, Math.min(quietTime, this.#changedAt + longestWait - now));
    this.#timer = setTimeout(() => void this.save(), wait);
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

  close(): void {
    clearTimeout(this.#timer);
    this.editor.close();
  }
}
