import type { Node } from 'prosemirror-model';
import { flushSync } from 'react-dom';
import { description, productName } from '../../package.json';
import { coloursFor, lookOf } from '../shared/appearance';
import type { FilmAction, FilmCard, Home, OpenResult, OpenSource, StartInfo } from '../shared/bridge';
import { type CheckKind, checkKinds } from '../shared/checks';
import { type Command, type MenuState, startingMenu } from '../shared/commands';
import { exportScript, type ScriptFormat } from '../shared/convert';
import { type ReadScript, scriptFrom } from '../shared/convert/read-lines';
import { closePanel, type Dock, group, groupWith, openPanel, readDock, showTab, split, swapPanels } from '../shared/dock';
import { filmSettingsOf, filmWith, readIndex, type Reading, scriptIn, type Sight, withFilmSettings } from '../shared/film/film';
import { exportNameFor } from '../shared/film/names';
import type { Parts } from '../shared/film/parts';
import { byAge } from '../shared/film/sights';
import { newId } from '../shared/id';
import { type PanelName, panelNames } from '../shared/panels';
import { isWebsite } from '../shared/platform';
import { defaultPreferences, type Preferences } from '../shared/preferences';
import { likeness } from '../shared/script/compare';
import type { ElementChoice, Extension } from '../shared/script/elements';
import type { Storyline } from '../shared/script/plan';
import { newScript } from '../shared/script/schema';
import { type Column, defaultColumns, emptyShotList } from '../shared/script/shot-list';
import { readMark } from '../shared/script/watermark';
import { type Shortcuts, shortcutsWith } from '../shared/shortcuts';
import type { BackupSet } from '../shared/updates/state';
import { allWorkspaces, type Workspace } from '../shared/workspaces';
import {
  addScene,
  deleteScene,
  duplicateScene,
  moveScene,
  omitScene,
  restoreScene,
} from './editor/scene-commands';
import { device, sizeOnTouch, watchDevice } from './device';
import { Diary } from './diary';
import { DriveView } from './drive';
import { formatDay } from './components/format';
import { roomBeside } from './components/page-parts';
import type { MenuPlace } from './components/PopupMenu';
import { watchLongPresses } from './long-press';
import { watchLostPresses } from './lost-press';
import { watchMenuKeys } from './menu-key';
import { restoreOriginal } from './editor/cleanup-commands';
import { switchDirection } from './editor/line-commands';
import { wordsToLink } from './editor/shot-commands';
import { canHighlight } from './editor/sticky-commands';
import { wordsToTag } from './editor/tag-commands';
import { toneSpot } from './editor/tone-commands';
import type { Pasted } from './editor/script-editor';
import { type ElementChoices, type ExportPart, withPart } from './export/contents';
import type { ExportTab } from './components/export/ExportDialog';
import { type Brought, chooseImport, type ImportPlace, type ToCheck, turnIntoScript } from './importing';
import { beside } from './scroll-together';
import type { Inspected } from './inspected';
import { isInFilm } from './components/passed-on';
import { isTextField, stepField, watchFields } from './field-history';
import { commandFor } from './keys';
import { forgetPictures } from './pictures';
import { Session } from './session';
import { watchStrayKeys } from './stray-keys';
import { addShotFromScript } from './shots';
import { addNoteHere } from './stickies';
import { Store } from './store';
import { UpdateView } from './updates';
import { intoFilm } from './watermarks';

export type Dialog =
  | { kind: 'title-page' }
  | { kind: 'export'; part?: ExportPart; tab?: ExportTab }
  | { kind: 'categories' }
  | { kind: 'column'; column?: Column }
  | { kind: 'sketch'; shot: string }
  | { kind: 'picture'; title: string; pictures: string[]; picture: string }
  | { kind: 'restore-backup'; isFromSettings?: boolean }
  | { kind: 'save-workspace'; isFromSettings?: boolean }
  | { kind: 'cleanup'; pasted?: Pasted }
  | { kind: 'settings'; section?: string }
  | { kind: 'side-by-side'; first?: Sight; second?: Sight }
  | ({ kind: 'check-import' } & ToCheck)
  | { kind: 'progress'; title: string; page: Store<number>; pages: number; onClose: () => void }
  | { kind: 'message'; title: string; text: string; isFromSettings?: boolean }
  | { kind: 'in-a-browser'; isFromSettings?: boolean }
  /** A film that was changed in two places, to choose which one to carry on with. */
  | { kind: 'versions'; film: string; isFromSettings?: boolean }
  /** A backup from before an update, to choose what to bring back. */
  | { kind: 'bring-back'; set: BackupSet; isFromSettings: true }
  | ({ kind: 'question' } & Question)
  | ({ kind: 'choice-question' } & ChoiceQuestion)
  | ({ kind: 'text-question' } & TextQuestion);

export interface Question {
  title: string;
  text: string;
  /** What each button answers and says, from left to right. The last one is the usual choice. */
  choices: [value: string, name: string][];
  /** The answer when you press Escape. */
  onCancel: string;
  answer: (value: string) => void;
}

/** Asks for a few words, such as a new name. */
export interface TextQuestion {
  title: string;
  label: string;
  value: string;
  /** What the button that accepts it says. */
  button: string;
  /** Null means you changed your mind. */
  answer: (value: string | null) => void;
}

/** Asks you to choose one thing from a list. */
export interface ChoiceQuestion {
  title: string;
  label: string;
  choices: [value: string, name: string][];
  button: string;
  /** Null means you changed your mind. */
  answer: (value: string | null) => void;
}

/** A small message, sometimes with something you can do about it. */
export interface Notice {
  text: string;
  action?: { name: string; run: () => void };
}

/** A list open at the cursor: kinds of line, categories to tag some words with, who's in the scene, or colours. */
export interface QuickMenu extends MenuPlace {
  kind: 'line-type' | 'tag' | 'link' | 'people' | 'highlight';
  /** Whether it's above that place instead of under it. */
  isAbove?: boolean;
}

/** What still works on a film's own page. Everything else needs the script in front of you. */
const onFilmPage = new Set<Command>(['home', 'save', 'save-as', 'new-script', 'side-by-side', 'compare', 'undo', 'redo', 'light-theme']);

/** Holding these down does them again and again. */
const repeatable = new Set<Command>(['undo', 'redo', 'find-next', 'find-previous', 'zoom-in', 'zoom-out']);

export const zoomSteps = [0.5, 0.67, 0.75, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3];

/** What the window is showing, and what every menu item, shortcut and button does. */
export class App {
  readonly session = new Store<Session | null>(null);
  /** With a film open, whether you're on its own page or in one of its scripts. */
  readonly view = new Store<'film' | 'script'>('film');
  readonly preferences: Store<Preferences>;
  /** The shortcuts in use, with any you've changed. */
  readonly shortcuts = new Store<Shortcuts>({});
  readonly home = new Store<Home | null>(null);
  readonly dialog = new Store<Dialog | null>(null);
  readonly notice = new Store<Notice | null>(null);
  readonly isFinding = new Store(false);
  readonly isFocused = new Store(false);
  /** What's switched on right now, so buttons for it stay lit. */
  readonly ticked = new Store<ReadonlySet<Command>>(new Set());
  readonly quickMenu = new Store<QuickMenu | null>(null);
  /** The sketch pad while it's open, so Undo and Redo work on what you're drawing. */
  sketchPad: { undo: () => void; redo: () => void } | null = null;
  /** The group of panels that has the whole window to itself for now, by its ID. */
  readonly filling = new Store<string | null>(null);
  /** The group of panels you opened last. Where there isn't room for them all, it's the one that stays. */
  readonly opened = new Store<string | null>(null);
  /** On a phone, the panel you're looking at, after the ones that Back goes through. The script's always first. */
  readonly phonePath = new Store<readonly PanelName[]>(['script']);
  readonly isChoosingTools = new Store(false);
  /** What the menus are showing, for the ones the website draws itself. */
  readonly menu = new Store<MenuState>(startingMenu);
  /** On the website, when it's time to suggest downloading a copy. */
  readonly copyReminder = new Store<{ since: number | null } | null>(null);
  /** A film that was open when the app stopped, and didn't open by itself this time. */
  readonly interrupted: Store<string | null>;
  /** Google Drive. Null until the app has an ID for signing in, and then nothing about it is shown. */
  readonly drive: DriveView | null;
  readonly updates: UpdateView;
  /** What you've written each day. */
  readonly diary: Diary;

  #lastRun = { command: '' as Command | '', source: '', at: 0 };
  #lastMenu = '';
  #noticeTimer: ReturnType<typeof setTimeout> | undefined;
  #stopWatchingFilm = () => {};
  /** Set until anything that opens by itself when the app starts has done so. */
  #isStarting = true;
  /** Set while you're opening something. */
  #isOpening = false;
  /** Set while a new film's being made. */
  #isCreating = false;
  /** PDFs that have been read as scripts, because a long one takes a few seconds. */
  readonly #readPdfs = new WeakMap<Uint8Array, Promise<ReadScript>>();
  /** Set while you're being asked something about the open project. */
  #isAsking = false;
  #isLeaving = false;
  #lastLook = '';
  /** Settings that have changed but aren't saved yet. */
  #unsent: Partial<Preferences> = {};
  #sendTimer: ReturnType<typeof setTimeout> | undefined;
  #followed: Preferences;
  readonly #systemDark = matchMedia('(prefers-color-scheme: dark)');

  constructor(readonly info: StartInfo) {
    const { preferences } = info;
    this.preferences = new Store({ ...preferences, dock: readDock(preferences.dock) ?? defaultPreferences.dock });
    this.interrupted = new Store(info.interrupted && !info.interrupted.isAutomatic ? info.interrupted.name : null);
    this.#followed = this.preferences.value;
    this.shortcuts.set(shortcutsWith(preferences.shortcuts));
    this.drive = window.bridge.drive && info.drive && new DriveView(this, window.bridge.drive, info.drive);
    this.updates = new UpdateView(this, window.bridge.updates);
    this.diary = new Diary(this);
    watchDevice();
    watchLostPresses();
    watchLongPresses();
    watchMenuKeys();
    watchStrayKeys();
    this.#showLook();
    this.#systemDark.addEventListener('change', () => {
      this.#showLook();
      this.#updateMenu();
    });
    device.watch(() => this.#showLook());
    this.preferences.watch(() => this.#followPreferences());
    const { bridge } = window;
    bridge.onCommand((command) => this.run(command, 'menu'));
    bridge.onOpenFromOutside(() => void this.open({ from: 'outside' }));
    bridge.onCloseRequest(() => void this.#close());
    bridge.onFileReady((name) => this.#offerFile(name));
    bridge.onHide(() => {
      this.sendPreferences();
      this.diary.keep();
      const session = this.session.value;
      const change = session?.unsavedChange();
      if (!session || !change) return null;
      // Straight after this change has been noted down.
      queueMicrotask(() => void session.save());
      return { film: session.film, change };
    });
    // Films can change while you're somewhere else, such as in another tab or in the folder itself.
    window.addEventListener('focus', () => !this.session.value && !this.#isOpening && void this.refreshHome());
    // While you're typing, some of the window waits for you to pause. Going to use it brings it up to date first.
    for (const kind of ['pointerdown', 'focusin', 'dragenter']) {
      window.addEventListener(kind, () => this.session.value?.editor.settle(), true);
    }
    watchFields();
    // The browser's own menu has an Undo too, and it doesn't know what belongs to what.
    document.addEventListener('beforeinput', (event) => {
      const { inputType, target } = event;
      if ((inputType !== 'historyUndo' && inputType !== 'historyRedo') || !isTextField(target)) return;
      event.preventDefault();
      this.run(inputType === 'historyUndo' ? 'undo' : 'redo', 'menu');
    });
    document.addEventListener('keydown', (event) => {
      const command = event.isComposing ? null : commandFor(event, info.isMac, this.shortcuts.value);
      if (!command) return;
      // Stops the system passing the same key press on to the menu.
      event.preventDefault();
      if (!event.repeat || repeatable.has(command)) this.run(command, 'key');
    });
    this.view.watch(() => rememberView(this.view.value));
    const stores = [this.session, this.view, this.preferences, this.shortcuts, this.dialog, this.isFocused, this.filling, this.phonePath, this.home, device];
    for (const store of stores) {
      store.watch(() => this.#updateMenu());
    }
  }

  async start(): Promise<void> {
    // Nothing about updates can ever stop the app from opening.
    const updated = await window.bridge.updates.begin().catch(() => null);
    void this.diary.look();
    await this.refreshHome();
    // That can take a moment, and you might have opened something yourself by now. If so, nothing else opens
    // over it, and nothing asks about it.
    const isByItself = true;
    if (!this.#isYours) await this.open({ from: 'outside' }, { isByItself });
    const { interrupted } = this.info;
    if (!this.#isYours && !this.dialog.value) {
      if (updated?.film) await this.open({ from: 'updated' }, { view: updated.film.view, isContinuing: true, isByItself });
      else if (interrupted?.isAutomatic) await this.open({ from: 'interrupted' }, { view: rememberedView(), isByItself });
      else if (!interrupted && this.preferences.value.openLast) await this.open({ from: 'last' }, { isByItself });
    }
    this.#isStarting = false;
    if (updated) this.updates.tell(updated);
    this.#updateMenu();
  }

  async refreshHome(): Promise<void> {
    this.home.set(await window.bridge.getHome());
  }

  // Opening and closing films

  /** Makes a film with a blank script in it, and goes to its page. */
  async newFilm(): Promise<void> {
    // Clicking it again because the disk is slow doesn't make another.
    if (this.#isCreating || !(await this.canLeave())) return;
    await this.#create(filmWith(this.#blankScript()), 'Untitled', true);
  }

  /** A script with nothing in it, set up the way you've chosen in Settings. */
  #blankScript(): Node {
    const { newPaper, newSceneNumbers, newBoldHeadings, newHeader, newFooter, newWatermark, watermarks, newCategories, newFrame, newShotLayout, shotLayouts } =
      this.preferences.value;
    return newScript({
      paper: newPaper,
      sceneNumbers: newSceneNumbers,
      boldHeadings: newBoldHeadings,
      header: newHeader,
      footer: newFooter,
      watermark: intoFilm(readMark(watermarks.find(({ name }) => name === newWatermark)?.design)),
      itemCategories: newCategories,
      frameShape: newFrame,
      shotList: { ...emptyShotList, columns: shotLayouts.find(({ name }) => name === newShotLayout)?.columns ?? defaultColumns },
    });
  }

  /** Gives a new film its own file straight away, so there's nothing to remember to save. */
  async #create(parts: Parts, name: string, isNew: boolean): Promise<void> {
    this.#isCreating = true;
    try {
      const made = await window.bridge.createFilm(parts, name, isNew);
      await this.#show(new Session(made.film, parts, made, this.preferences, made.result), 'film');
      if (made.result.kind === 'problem') this.say(made.result.message);
    } finally {
      this.#isCreating = false;
    }
  }

  /**
   * Brings in a script from another app: as a new film, as another script in this one, or as
   * something to read, which can be shown somewhere straight away. The file it came from is never
   * changed.
   */
  importScript(place?: ImportPlace, onRead?: (sight: Sight) => void): Promise<void> {
    return this.#bringIn(() => chooseImport(this, place), onRead);
  }

  /** Makes a script you can change out of a PDF that's kept in the film to read. */
  async turnIntoScript(reference: string): Promise<void> {
    const session = this.session.value;
    const name = session?.index.value.references.find(({ id }) => id === reference)?.name;
    const found = await this.read({ kind: 'reference', id: reference });
    if (name && found.kind === 'pdf') await this.#bringIn(() => turnIntoScript(this, name, found.bytes));
  }

  async #bringIn(choose: () => Promise<Brought | null>, onRead?: (sight: Sight) => void): Promise<void> {
    if (this.#isOpening) return;
    this.#isOpening = true;
    let brought: Brought | null;
    try {
      brought = await choose();
    } finally {
      this.#isOpening = false;
    }
    if (brought) await this.#place(brought, onRead);
  }

  async #place({ name, what, where, film, isToRead, spaced }: Brought, onRead?: (sight: Sight) => void): Promise<void> {
    if (where === 'reference') {
      if (!this.session.value) await (film ? this.open({ from: 'home', key: film }) : this.newFilm());
      const session = this.session.value;
      if (!session) return;
      const sight: Sight = { kind: 'reference', id: session.addReference(name, what) };
      const read = () => this.openSideBySide({ kind: 'script', id: session.script }, sight);
      if (onRead) onRead(sight);
      else if (isToRead) read();
      this.say(`“${name}” is in this film’s reference scripts.`, onRead || isToRead ? undefined : { name: 'Read It', run: read });
      return void this.#noticeDraft(session, name, sight);
    }
    if (what.kind !== 'script') return;
    const { doc } = what;
    if (where === 'script') this.session.value!.addScript(name, doc);
    else {
      if (!(await this.canLeave())) return;
      const settings = { ...filmSettingsOf(doc), itemCategories: this.preferences.value.newCategories };
      await this.#create(filmWith(withFilmSettings(doc, settings)), name, false);
    }
    if (where === 'script' || spaced) this.showScript();
    // Nothing says what each line of some rough notes is, so Cleanup's ready to sort them.
    if (spaced) this.dialog.set({ kind: 'cleanup', pasted: { from: 0, to: doc.content.size, spaced, name } });
    else if (where === 'script') void this.#noticeDraft(this.session.value!, name, { kind: 'script', id: this.session.value!.script });
  }

  /** Something you've brought in can be another draft of a script that's already here. If so, it offers to compare them. */
  async #noticeDraft(session: Session, name: string, sight: Sight): Promise<void> {
    const notice = this.notice.value;
    const found = await this.readAsScript(sight);
    if (found.kind === 'problem' || this.session.value !== session) return;
    const drafts = session.index.value.scripts.flatMap(({ id, name }) => {
      const script = id === sight.id ? null : session.read({ kind: 'script', id });
      return script?.kind === 'script' ? [{ id, name, like: likeness(script.doc, found.doc) }] : [];
    });
    const [closest] = drafts.sort((one, other) => other.like - one.like);
    // Whatever's been said since is newer than this.
    if (!closest || closest.like < 0.4 || (this.notice.value !== notice && this.notice.value !== null)) return;
    this.say(`“${name}” looks like another draft of “${closest.name}”.`, {
      name: 'Compare Changes',
      run: () => this.compare(...byAge(session.index.value, sight, { kind: 'script', id: closest.id })),
    });
  }

  /** Opens the one window that everything's exported from. */
  export(part?: ExportPart, start: { tab?: ExportTab; elements?: Partial<ElementChoices> } = {}): void {
    const session = this.session.value;
    if (!session) return;
    session.finishTyping();
    const { exporting, itemView } = session;
    if (part) exporting.set(withPart(exporting.value, part));
    // They're listed the way the panel lists them.
    if (part === 'elements') {
      exporting.set({ ...exporting.value, elements: { ...exporting.value.elements, order: itemView.value.order, ...start.elements } });
    }
    this.dialog.set({ kind: 'export', part, tab: start.tab });
  }

  async exportScript(format: ScriptFormat): Promise<void> {
    const session = this.session.value;
    if (!session) return;
    session.finishTyping();
    const contents = new TextEncoder().encode(exportScript(session.editor.doc, format));
    const result = await window.bridge.saveExport(contents, this.exportName(session), format, session.film);
    if (result?.kind === 'saved') this.say(savedText(result.name));
    if (result?.kind === 'problem') {
      this.dialog.set({ kind: 'message', title: "The script wasn't exported", text: result.message });
    }
  }

  /** What this script is called on anything you export. */
  titleFor(session: Session): string {
    const { titlePage } = session.editor.snapshot.value.settings;
    const { scripts, open } = session.index.value;
    const film = titlePage.title.split('\n')[0]!.trim() || session.name.value;
    // Two scripts from one film never end up with the same name.
    return scripts.length > 1 ? `${film} - ${scripts.find(({ id }) => id === open)!.name}` : film;
  }

  /** What an export's file is called to start with, the way you've set it up in Settings. */
  exportName(session: Session, part?: string): string {
    const { revisions } = session.editor.snapshot.value.settings;
    return exportNameFor(this.preferences.value.exportName, { title: this.titleFor(session), part, draft: revisions.at(-1)?.name });
  }

  /** Opens a film, on its own page unless you were in the middle of writing. One that opens by itself gives way to yours. */
  async open(source: OpenSource, how: { view?: 'film' | 'script'; isContinuing?: boolean; isByItself?: boolean } = {}): Promise<void> {
    if (this.#isOpening) return;
    if (!how.isByItself) this.#isOpening = true;
    try {
      if (!(await this.canLeave())) return;
      let result = await window.bridge.openFilm(source);
      if (result.kind === 'newer-here') {
        const { name, savedAt } = result;
        const as = await this.ask({
          title: `“${name}” is already here`,
          text: `This browser has the same film, with changes that aren’t in the file. It was saved here on ${formatDay(savedAt)}.`,
          choices: [['cancel', 'Cancel'], ['separate', 'Open the File as a Separate Film'], ['here', 'Open the One Here']],
          onCancel: 'cancel',
        });
        if (as === 'cancel') return;
        result = await window.bridge.openFilm({ from: 'chosen-file', as: as as 'here' | 'separate' });
      }
      // Opening these is only a convenience, so if one's gone, the first screen is fine.
      if (result.kind === 'problem' && source.from !== 'last' && source.from !== 'updated') this.#explainOpening(result.message);
      if (result.kind !== 'opened') return;
      if (how.isByItself && this.#isYours) return void (await window.bridge.closeFilm(result.film, false));
      const session = await this.#sessionFor(result);
      if (!session) return;
      const wasWriting = ['interrupted', 'recovery', 'last'].includes(source.from);
      if (how.isContinuing) session.goToPlace();
      await this.#show(session, how.view ?? (wasWriting ? 'script' : 'film'));
      if (result.note) this.say(result.note);
      if (!result.isRecovered) return;
      // Puts anything that only reached the safety copy back into the film's own file.
      session.keepSafe();
      this.say(`${productName} stopped suddenly last time, so here’s “${result.name}” just as you left it.`);
    } finally {
      if (!how.isByItself) this.#isOpening = false;
      await this.refreshHome();
    }
  }

  /** Null when part of the film is damaged, once that's been explained. */
  async #sessionFor(opened: OpenResult & { kind: 'opened' }): Promise<Session | null> {
    try {
      return new Session(opened.film, opened.parts, opened, this.preferences);
    } catch {
      await window.bridge.closeFilm(opened.film, false);
      this.#explainOpening('Part of this project is damaged, so it can’t be opened safely.');
      return null;
    }
  }

  /**
   * Swaps in the newer version of the film that's open, from Google Drive, with everything else just as
   * it was. The version from before goes to Backups. False if it couldn't be done just now.
   */
  async takeNewer(note?: string): Promise<boolean> {
    const before = this.session.value;
    if (!before || this.#isOpening || this.#isLeaving) return false;
    this.#isOpening = true;
    const isWriting = before.editor.view.hasFocus();
    const { topLine } = before.editor;
    // Nothing you type or click can go astray while they're swapped, which only takes a moment.
    document.body.inert = true;
    try {
      await before.save();
      const result = await window.bridge.openFilm({ from: 'drive', film: before.film });
      if (result.kind !== 'opened') return false;
      const session = await this.#sessionFor(result);
      if (!session) return false;
      session.startLike(before);
      await this.#use(session);
      if (topLine) session.editor.keepTopLine(topLine);
      this.say(note ?? result.note ?? '');
      return true;
    } finally {
      document.body.inert = false;
      this.#isOpening = false;
      if (isWriting) this.session.value?.editor.focus();
      await this.refreshHome();
    }
  }

  #explainOpening(text: string): void {
    this.dialog.set({ kind: 'message', title: "This project didn't open", text });
  }

  async #show(session: Session, view: 'film' | 'script'): Promise<void> {
    this.isFinding.set(false);
    this.isFocused.set(false);
    this.dialog.set(null);
    this.interrupted.set(null);
    this.view.set(view);
    if (session.index.value.beside.length === 0 || !groupWith(this.preferences.value.dock, 'beside')) this.#putPanelsBack();
    await this.#use(session);
  }

  /** Puts a film in the window, in place of the one before. */
  async #use(session: Session): Promise<void> {
    const before = this.session.value;
    this.#stopWatchingFilm();
    this.session.set(session);
    session.onRoughPaste = (pasted) => this.dialog.set({ kind: 'cleanup', pasted });
    session.onEdit = (typed) => this.diary.add(session.id, typed);
    const updateTitle = () => window.bridge.setTitle(session.name.value);
    updateTitle();
    const updateMenu = () => this.#updateMenu();
    let stopWatchingScript = session.editor.snapshot.watch(updateMenu);
    const stops = [
      session.name.watch(updateTitle),
      session.editing.watch(() => {
        stopWatchingScript();
        stopWatchingScript = session.editor.snapshot.watch(updateMenu);
        updateMenu();
      }),
    ];
    this.#stopWatchingFilm = () => [...stops, stopWatchingScript].forEach((stop) => stop());
    this.copyReminder.set(null);
    void window.bridge.needsCopy(session.film).then((reminder) => {
      if (this.session.value === session) this.copyReminder.set(reminder);
    });
    await before?.close();
  }

  /** Goes straight back to the last thing you wrote in a film, right where you left off. */
  continueWriting({ key }: FilmCard): Promise<void> {
    return this.open({ from: 'home', key }, { view: 'script', isContinuing: true });
  }

  /** One step back: from a script to its film's page, and from there to the first screen. On a phone, each panel's a step too. */
  goBack(): Promise<void> | void {
    if (this.view.value === 'film') return this.goHome();
    if (device.value.isPhone && this.phonePath.value.length > 1) return this.phonePath.set(this.phonePath.value.slice(0, -1));
    const session = this.session.value;
    this.#leaveScript();
    this.view.set('film');
    void session?.save();
  }

  /** Closes anything that only makes sense beside the script. */
  #leaveScript(): void {
    this.isFinding.set(false);
    this.isFocused.set(false);
    this.isChoosingTools.set(false);
    this.quickMenu.set(null);
    this.filling.set(null);
    this.phonePath.set(['script']);
  }

  /** Goes to the first screen, once everything's saved. */
  async goHome(): Promise<void> {
    const session = this.session.value;
    if (!session || !(await this.canLeave())) return;
    this.#stopWatchingFilm();
    this.#stopWatchingFilm = () => {};
    this.#leaveScript();
    this.#putPanelsBack();
    this.dialog.set(null);
    this.session.set(null);
    window.bridge.setTitle(productName);
    await session.close();
    forgetPictures();
    await this.refreshHome();
  }

  // The scripts in a film

  /** Goes to one of the film's scripts, or back to the one that's open. False if it can't be opened. */
  showScript(id?: string): boolean {
    const session = this.session.value;
    if (!session) return false;
    try {
      if (id) session.openScript(id);
    } catch {
      const text = 'Part of it is damaged. An earlier copy might be in Restore Backup.';
      this.dialog.set({ kind: 'message', title: 'That script didn’t open', text });
      return false;
    }
    this.view.set('script');
    session.editor.focus();
    return true;
  }

  newScript(): void {
    const session = this.session.value;
    if (!session) return;
    session.addScript(session.nextScriptName(), this.#blankScript());
    this.showScript();
  }

  async renameScript(id: string): Promise<void> {
    const session = this.session.value;
    const script = session?.index.value.scripts.find((one) => one.id === id);
    if (!script) return;
    const name = await this.askFor({ title: 'Rename Script', label: 'Name', value: script.name, button: 'Rename' });
    if (name) session!.changeScript(id, { name });
  }

  /** Keeps a backup first, and Undo puts it straight back. */
  async deleteScript(id: string): Promise<void> {
    const session = this.session.value;
    const script = session?.index.value.scripts.find((one) => one.id === id);
    if (!session || !script) return;
    session.finishTyping();
    await window.bridge.keepBackup(session.film, session.change());
    const undo = session.deleteScript(id);
    if (undo) this.say(`Took “${script.name}” out of this film. There’s a backup too.`, { name: 'Undo', run: undo });
  }

  /**
   * Opens two things next to each other, with nothing else in the way. One of this film's scripts can
   * be written in there, and the rest are only to read. Closing it puts your panels back.
   */
  openSideBySide(left: Sight, right: Sight, writing = [left, right].find(({ kind }) => kind === 'script')): void {
    const session = this.session.value;
    if (!session || !this.showScript(writing?.id)) return;
    session.showBeside([left, right].filter((sight) => sight !== writing));
    this.#openBeside('beside', writing ? (writing === right ? 'right' : 'left') : null);
  }

  /**
   * Shows what's changed between two drafts, beside the script when it's one of them, so anything
   * from the other can be brought back. Closing it puts your panels back.
   */
  compare(older?: Sight, newer?: Sight): void {
    const session = this.session.value;
    const writing = [newer, older].find((sight) => sight?.kind === 'script');
    if (!session || !this.showScript(writing?.id)) return;
    if (older && newer) session.comparing.set({ older, newer });
    this.#openBeside('compare', older && newer && !writing ? null : 'left');
  }

  /** Opens something to read next to the script, or with the script behind it when there's nothing to write in. */
  #openBeside(panel: 'beside' | 'compare', script: 'left' | 'right' | null): void {
    this.isFocused.set(false);
    if (device.value.isPhone) return this.#bringOut(panel);
    const { dock, workspace, zoom, dockBefore } = this.preferences.value;
    const others: PanelName[] = (['beside', 'compare'] as const).filter((one) => one !== panel && groupWith(dock, one));
    const place = groupWith(dock, panel) ?? groupWith(dock, others[0] ?? panel);
    // Panels that already have room for it stay just as they are.
    if (script && place && !place.tabs.includes('script') && (!dockBefore || panel === 'compare')) {
      this.changeDock((now) => openPanel(now, panel, newId()));
      return this.#uncover(panel);
    }
    const tabs = dockBefore ? [...others, panel] : [panel];
    const main: [Dock, number] = [group('main', 'script'), 1];
    const beside: [Dock, number] = [showTab(group('beside', ...tabs), panel), 1];
    const both = script === 'right' ? split('row', beside, main) : split('row', main, beside);
    this.changePreferences({
      // With nothing to write in, they fill the window, and the script waits behind them.
      dock: script ? both : showTab(group('main', 'script', ...tabs), panel),
      workspace: 'Side by Side',
      dockBefore: dockBefore ?? { dock, workspace, zoom },
    });
    this.filling.set(null);
    requestAnimationFrame(() => this.#fitPage(true));
  }

  /** Puts the script on the other side of what's next to it, or swaps two things you're only reading. */
  swapSides(): void {
    const session = this.session.value;
    if (!session) return;
    const { dock } = this.preferences.value;
    const panel = (['beside', 'compare'] as const).find((one) => groupWith(dock, one));
    if (!panel) return this.run('side-by-side', 'button');
    const isTogether = groupWith(dock, panel)!.tabs.includes('script');
    beside.keepPlaces(() => {
      if (isTogether) session.showBeside(session.index.value.beside.toReversed());
      else this.changeDock((now) => swapPanels(now, 'script', panel));
    });
    if (!isTogether) session.editor.focus();
  }

  /** Reads a script, an older draft or a reference, in this film or another one. */
  async read(sight: Sight): Promise<Reading | { kind: 'problem'; message: string }> {
    try {
      if (sight.kind !== 'other') {
        return this.session.value?.read(sight) ?? { kind: 'problem', message: 'That isn’t in this film any more.' };
      }
      const film = await window.bridge.lookAtFilm(sight.film);
      if (film.kind === 'problem') return film;
      if (!readIndex(film.parts).scripts.some(({ id }) => id === sight.id)) {
        return { kind: 'problem', message: `That script isn’t in “${film.name}” any more.` };
      }
      return { kind: 'script', doc: scriptIn(film.parts, sight.id) };
    } catch {
      return { kind: 'problem', message: 'Part of that script is damaged, so it can’t be shown.' };
    }
  }

  /** Reads anything as a script. Even a PDF, so it can be compared with yours. */
  async readAsScript(sight: Sight): Promise<{ kind: 'script'; doc: Node; isFromPdf: boolean } | { kind: 'problem'; message: string }> {
    const found = await this.read(sight);
    if (found.kind === 'problem') return found;
    if (found.kind === 'script') return { ...found, isFromPdf: false };
    const { bytes } = found;
    try {
      const reading = this.#readPdfs.get(bytes) ?? import('./pdf/open-pdf').then(({ readPdfFile }) => readPdfFile(bytes));
      this.#readPdfs.set(bytes, reading);
      const read = await reading;
      if (read.lines.length > 0) return { kind: 'script', doc: scriptFrom(read), isFromPdf: true };
      return { kind: 'problem', message: 'That PDF is only pictures of pages, so there are no words to compare.' };
    } catch {
      this.#readPdfs.delete(bytes);
      return { kind: 'problem', message: 'That PDF couldn’t be read.' };
    }
  }

  // The first screen

  /** Films you've pinned or archived are remembered by their own ID, so a film's file is never touched. */
  switchFilm(list: 'pinnedFilms' | 'archivedFilms', { id, name }: FilmCard): void {
    const before = this.preferences.value[list];
    const isOn = !before.includes(id);
    const change = () => this.changePreferences({ [list]: isOn ? [...before, id] : before.filter((one) => one !== id) });
    change();
    if (list === 'pinnedFilms') return;
    this.say(isOn ? `“${name}” is in Archived now.` : `“${name}” is back with your films.`, {
      name: 'Undo',
      run: () => this.changePreferences({ [list]: before }),
    });
  }

  async renameFilm(film: FilmCard): Promise<void> {
    const name = await this.askFor({ title: 'Rename Film', label: 'Title', value: film.name, button: 'Rename' });
    if (name && name !== film.name) await this.#changeFilm(film, { kind: 'rename', name });
  }

  async duplicateFilm(film: FilmCard): Promise<void> {
    if (await this.#changeFilm(film, { kind: 'duplicate' })) this.say(`Made a copy of “${film.name}”.`);
  }

  async deleteFilm(film: FilmCard): Promise<void> {
    const bin = this.info.isMac ? 'the Bin' : 'the Recycle Bin';
    const isInDrive = this.drive?.isThere(film.key) ?? false;
    const text = isWebsite
      ? 'It goes from this browser. Its last version stays in Backups for a while, in case you want it back.'
      : `Its file goes to ${bin}, so you can still get it back from there.`;
    const answer = await this.ask({
      title: `Delete “${film.name}”?`,
      text: isInDrive ? `${text} It’s in your Google Drive too, where it can stay for your other devices.` : text,
      choices: [
        ['cancel', 'Cancel'],
        ...(isInDrive ? [['everywhere', 'Delete Everywhere'] satisfies [string, string]] : []),
        ['here', isInDrive ? 'Delete Only Here' : isWebsite ? 'Delete' : `Move to ${this.info.isMac ? 'Bin' : 'Recycle Bin'}`],
      ],
      onCancel: 'cancel',
    });
    const isEverywhere = answer === 'everywhere';
    if (answer === 'cancel' || !(await this.#changeFilm(film, { kind: 'delete', isEverywhere }))) return;
    const said = isWebsite ? `Deleted “${film.name}”. Its last version is in Backups.` : `“${film.name}” is in ${bin}.`;
    this.say(!isInDrive ? said : isEverywhere ? `${said} The one in Google Drive goes to its bin.` : `${said} It’s still in Google Drive.`);
  }

  async #changeFilm({ key }: FilmCard, action: FilmAction): Promise<boolean> {
    const problem = await window.bridge.changeFilm(key, action);
    if (problem) this.dialog.set({ kind: 'message', title: 'That didn’t work', text: problem });
    await this.refreshHome();
    return problem === null;
  }

  async #close(): Promise<void> {
    const { bridge } = window;
    // Already closing, or already asking. Nothing is said while it's saving, so if that ever gets
    // stuck, the app notices and offers to close anyway.
    if (this.#isLeaving) {
      if (this.#isAsking) bridge.finishClosing('wait');
      return;
    }
    if (!(await this.canLeave())) return bridge.finishClosing('stay');
    this.sendPreferences();
    this.diary.keep();
    // Saying it's closed is only a tidy-up, so it never keeps the window waiting.
    await Promise.race([this.session.value?.close(), new Promise((done) => setTimeout(done, 1000))]);
    bridge.finishClosing('close');
  }

  /** Whether there's nothing open, and nothing on its way. */
  get isIdle(): boolean {
    return !this.#isYours && !this.dialog.value && !this.#isStarting;
  }

  /** Whether you've opened or started a film, or you're about to. */
  get #isYours(): boolean {
    return this.session.value !== null || this.#isOpening || this.#isCreating;
  }

  /** Saves what's open before moving on. False means you chose to stay. */
  async canLeave(): Promise<boolean> {
    const session = this.session.value;
    if (!session) return true;
    if (this.#isLeaving) return false;
    this.#isLeaving = true;
    try {
      return await this.#finish(session);
    } finally {
      this.#isLeaving = false;
      this.#isAsking = false;
    }
  }

  async #finish(session: Session): Promise<boolean> {
    const result = await session.save();
    if (result?.kind !== 'problem' || session.isEmpty) return true;
    this.#isAsking = true;
    window.bridge.finishClosing('wait');
    const safety = result.isSafe
      ? 'Your latest words are safe in a recovery copy, which the app will offer you next time.'
      : "Your latest words aren't saved anywhere yet.";
    const choice = await this.ask({
      title: 'Your project couldn’t be saved',
      text: `${result.message} ${safety}`,
      choices: [['leave', 'Close Anyway'], ['stay', 'Go Back'], ['save-as', isWebsite ? 'Download a Copy' : 'Save As…']],
      onCancel: 'stay',
    });
    return choice === 'save-as' ? this.saveAs() : choice === 'leave';
  }

  /** Asks you something, and waits for your answer. */
  async ask(question: Omit<Question, 'answer'>): Promise<string> {
    const answer = await new Promise<string>((answer) => this.dialog.set({ kind: 'question', ...question, answer }));
    this.dialog.set(null);
    return answer;
  }

  /** Asks you to choose from a list. Null means you changed your mind. */
  async choose(question: Omit<ChoiceQuestion, 'answer'>): Promise<string | null> {
    const answer = await new Promise<string | null>((answer) => this.dialog.set({ kind: 'choice-question', ...question, answer }));
    this.dialog.set(null);
    return answer;
  }

  /** Asks for a few words. Null means you changed your mind, or left it blank. */
  async askFor(question: Omit<TextQuestion, 'answer'>): Promise<string | null> {
    const answer = await new Promise<string | null>((answer) => this.dialog.set({ kind: 'text-question', ...question, answer }));
    this.dialog.set(null);
    return answer?.trim() || null;
  }

  async saveNow(): Promise<void> {
    const session = this.session.value;
    const result = await session?.save();
    if (result?.kind === 'problem') return void (await this.saveAs());
    // Someone reaching for Save on a new film may be wondering where it went.
    if (session && /^Untitled( \d+)?$/.test(session.name.value)) {
      const place = isWebsite ? 'this browser' : 'your projects folder';
      this.say(`Saved in ${place}. Click its name at the top to call it something else.`);
    }
  }

  async saveAs(): Promise<boolean> {
    const session = this.session.value;
    if (!session) return false;
    const result = await session.saveAs(session.name.value);
    if (result?.kind === 'problem') {
      this.dialog.set({ kind: 'message', title: 'It still isn’t saved', text: result.message });
    }
    if (result?.kind === 'saved' && isWebsite) {
      this.copyReminder.set(null);
      this.say(`Downloaded a copy of “${result.name}”. Keep it somewhere safe.`);
    }
    await this.refreshHome();
    return result?.kind === 'saved';
  }

  /** Leaves the reminder to download a copy for a few days. */
  remindLater(): void {
    this.copyReminder.set(null);
    this.changePreferences({ remindAfter: Date.now() + 3 * 24 * 60 * 60 * 1000 });
  }

  /** An iPad or iPhone needs a tap before it lets the website hand a file over. */
  async #offerFile(name: string): Promise<boolean> {
    const choice = await this.ask({
      title: `“${name}” is ready`,
      text: 'Choose “Save to Files” next to keep it, or send it straight to somebody.',
      choices: [['cancel', 'Cancel'], ['give', 'Save or Share…']],
      onCancel: 'cancel',
    });
    return choice === 'give';
  }

  about(): void {
    this.dialog.set({ kind: 'message', title: `${productName} ${this.info.version}`, text: description });
  }

  async rename(name: string): Promise<void> {
    const session = this.session.value;
    if (!session || !name.trim() || name.trim() === session.name.value) return;
    const problem = await session.rename(name);
    if (problem) this.dialog.set({ kind: 'message', title: 'It kept its old name', text: problem });
    await this.refreshHome();
  }

  async restoreBackup(key: string, isThisProject: boolean): Promise<void> {
    const session = this.session.value;
    if (!session || !isThisProject) return this.open({ from: 'backup', key });
    session.finishTyping();
    const result = await window.bridge.readBackup(key);
    let doc: Node | null = null;
    try {
      if (result.kind === 'read') doc = session.readVersion(result.parts);
    } catch {
      // Said below.
    }
    if (!doc) {
      const text =
        result.kind === 'problem' ? result.message : 'That backup is damaged, or it’s from before this script was made.';
      return this.dialog.set({ kind: 'message', title: "That backup didn't open", text });
    }
    await window.bridge.keepBackup(session.film, session.change());
    session.editor.replaceScript(doc);
    this.dialog.set(null);
    this.say('Restored. Undo brings back the version you had before.');
    session.editor.focus();
  }

  // Small messages and settings

  say(text: string, action?: Notice['action']): void {
    clearTimeout(this.#noticeTimer);
    this.notice.set({ text, action });
    // Something you can act on stays for longer.
    this.#noticeTimer = setTimeout(() => this.notice.set(null), action ? 12_000 : 6000);
  }

  /** For something you might want to take back. It goes once you change anything else, so its Undo is always about this. */
  sayWithUndo(text: string, { editor }: Session): void {
    const { doc } = editor;
    const action = { name: 'Undo', run: () => void editor.undo() };
    this.say(text, action);
    const stop = editor.snapshot.watch(() => {
      if (editor.doc === doc) return;
      stop();
      if (this.notice.value?.action === action) this.notice.set(null);
    });
  }

  changePreferences(change: Partial<Preferences>): void {
    this.preferences.set({ ...this.preferences.value, ...change });
    Object.assign(this.#unsent, change);
    if (this.#sendTimer === undefined) this.sendPreferences();
  }

  /** Uses settings that have been put back from a backup. They're saved already. */
  takePreferences(preferences: Preferences): void {
    this.#unsent = {};
    this.preferences.set({ ...preferences, dock: readDock(preferences.dock) ?? defaultPreferences.dock });
  }

  /** Dragging a slider changes a setting many times a second, so they're saved a few at a time. This saves any that are waiting. */
  sendPreferences(): void {
    clearTimeout(this.#sendTimer);
    this.#sendTimer = undefined;
    if (Object.keys(this.#unsent).length === 0) return;
    void window.bridge.changePreferences(this.#unsent);
    this.#unsent = {};
    this.#sendTimer = setTimeout(() => this.sendPreferences(), 200);
  }

  /** Makes any setting that's just changed take effect, wherever it was changed. */
  #followPreferences(): void {
    const [before, now] = [this.#followed, this.preferences.value];
    this.#followed = now;
    this.#showLook();
    if (before.shortcuts !== now.shortcuts) this.shortcuts.set(shortcutsWith(now.shortcuts));
    const { spellcheck, words, dictionary } = now;
    if (before.spellcheck !== spellcheck || before.words !== words || before.dictionary !== dictionary) {
      this.session.value?.editor.setSpelling({
        isOn: spellcheck,
        words,
        ...(before.dictionary !== dictionary && { dictionary }),
      });
    }
  }

  /** Draws the window in your colours and at your size. */
  #showLook(): void {
    const preferences = this.preferences.value;
    const look = lookOf(preferences, this.#systemDark.matches);
    const colours = coloursFor(look);
    const { interfaceSize, textSize, theme } = preferences;
    const size = interfaceSize * sizeOnTouch(device.value.isTouch);
    const key = JSON.stringify([colours, look.isLight, size, textSize, theme]);
    if (key === this.#lastLook) return;
    this.#lastLook = key;
    const { dataset, style } = document.documentElement;
    dataset.theme = look.isLight ? 'light' : 'dark';
    style.colorScheme = dataset.theme;
    for (const [name, colour] of Object.entries(colours)) style.setProperty(`--${name}`, colour);
    style.setProperty('--shadow', look.isLight ? 'rgb(0 0 0 / 18%)' : 'rgb(0 0 0 / 40%)');
    style.setProperty('--size', String(size));
    style.setProperty('--words', String(textSize));
    window.bridge.setLook({ theme, window: colours.window, bar: colours.bar });
  }

  /** Whether the window is light right now, however that was decided. */
  get isLight(): boolean {
    return lookOf(this.preferences.value, this.#systemDark.matches).isLight;
  }

  // Panels and workspaces

  get workspaces(): Workspace[] {
    return allWorkspaces(this.preferences.value.workspaces);
  }

  /** The panels you can see. A phone shows one at a time, so your own layout waits for a bigger screen. */
  get dock(): Dock {
    const { dock } = this.preferences.value;
    if (!device.value.isPhone) return dock;
    const { id } = groupWith(dock, 'script')!;
    const panel = this.phonePath.value.at(-1)!;
    // The script's still there behind the others, so it doesn't lose its place.
    return panel === 'script' ? group(id, 'script') : showTab(group(id, 'script', panel), panel);
  }

  changeDock(change: (dock: Dock) => Dock): void {
    const { dock } = this.preferences.value;
    const next = change(dock);
    if (next === dock) return;
    this.changePreferences({ dock: next });
    this.#keepFilling();
  }

  /** Nothing fills the window once its panels have gone or been folded away. */
  #keepFilling(): void {
    const id = this.filling.value;
    const isThere = (dock: Dock): boolean => (dock.kind === 'group' ? dock.id === id && !dock.isCollapsed : dock.children.some(isThere));
    if (id !== null && !isThere(this.preferences.value.dock)) this.filling.set(null);
  }

  /** Shows a layout without saving it yet, while a divider is being dragged. */
  previewDock(dock: Dock): void {
    this.preferences.set({ ...this.preferences.value, dock });
  }

  /** Opens a panel, or closes it if you can already see it. */
  togglePanel(name: PanelName): void {
    const place = groupWith(this.dock, name);
    const isShown = place && place.active === name && !place.isCollapsed && !this.isFocused.value;
    if (!isShown) return this.showPanel(name);
    this.isFocused.set(false);
    this.closePanel(name);
  }

  /** Brings a panel to the front, opening it if it's closed. */
  showPanel(name: PanelName): void {
    this.isFocused.set(false);
    this.#bringOut(name);
  }

  #bringOut(name: PanelName): void {
    if (name === 'script') return this.#showScriptPanel();
    if (device.value.isPhone) {
      const path = this.phonePath.value;
      const at = path.indexOf(name);
      return this.phonePath.set(at < 0 ? [...path, name] : path.slice(0, at + 1));
    }
    this.changeDock((now) => openPanel(now, name, newId(), device.value.isTouch));
    this.opened.set(groupWith(this.preferences.value.dock, name)!.id);
    this.#uncover(name);
  }

  /** On a phone, goes straight to a panel, so Back goes to the script from there. */
  goToPanel(name: PanelName): void {
    this.phonePath.set(name === 'script' ? ['script'] : ['script', name]);
  }

  /** Puts everything back where it was if some other panel is filling the window. */
  #uncover(name: PanelName): void {
    if (this.filling.value !== groupWith(this.preferences.value.dock, name)?.id) this.filling.set(null);
  }

  /** Gives some panels the whole window for a while, or puts them back. */
  fillWindow(id: string): void {
    this.isFocused.set(false);
    this.filling.set(this.filling.value === id ? null : id);
  }

  closePanel(name: PanelName): void {
    if (device.value.isPhone) return this.phonePath.set(this.phonePath.value.filter((one) => one === 'script' || one !== name));
    const { dock, dockBefore } = this.preferences.value;
    const other = name === 'beside' ? 'compare' : name === 'compare' ? 'beside' : null;
    if (dockBefore && other && !groupWith(dock, other)) this.#putPanelsBack();
    else this.changeDock((now) => closePanel(now, name));
  }

  /** Goes back to the panels you had before opening two things side by side. */
  #putPanelsBack(): void {
    const { dockBefore } = this.preferences.value;
    if (dockBefore) this.changePreferences({ ...dockBefore, dockBefore: null });
  }

  useWorkspace(name: string): void {
    const workspace = this.workspaces.find((one) => one.name === name);
    if (!workspace) return;
    this.isFocused.set(false);
    this.changePreferences({
      workspace: name,
      dock: readDock(workspace.dock) ?? defaultPreferences.dock,
      dockBefore: null,
    });
    this.#keepFilling();
  }

  saveWorkspace(name: string): void {
    const { workspaces, dock } = this.preferences.value;
    const others = workspaces.filter((one) => one.name !== name);
    // It's a layout of yours now, so closing something in it doesn't put the last one back.
    this.changePreferences({ workspace: name, workspaces: [...others, { name, dock }], dockBefore: null });
    this.say(`Saved the “${name}” workspace.`);
  }

  /** Forgets a workspace you saved. If it had replaced a built-in one, that comes back. */
  deleteWorkspace(name: string): void {
    const { workspace, workspaces } = this.preferences.value;
    this.changePreferences({ workspaces: workspaces.filter((one) => one.name !== name) });
    if (name === workspace) this.useWorkspace(this.workspaces.some((one) => one.name === name) ? name : this.workspaces[0]!.name);
  }

  #showScriptPanel(): void {
    if (device.value.isPhone) return this.phonePath.set(['script']);
    this.changeDock((dock) => (groupWith(dock, 'script')?.active === 'script' ? dock : showTab(dock, 'script')));
    this.#uncover('script');
  }

  /** Back to typing, bringing the script out from behind another tab if it's there. */
  backToScript(): void {
    this.#showScriptPanel();
    this.session.value?.inspect({ kind: 'cursor' });
    this.session.value?.editor.focus();
  }

  /** Shows something in the Inspector, bringing it to the front. */
  inspect(what: Inspected): void {
    this.session.value?.inspect(what);
    this.#bringOut('details');
  }

  /** Follows a storyline through the board, the outline, your scenes and the script. */
  followStoryline(storyline: Storyline): void {
    this.session.value?.following.set(storyline.id);
    this.inspect({ kind: 'storyline', id: storyline.id });
  }

  /** Shows a scene in the script, wherever the click came from. */
  goToScene(id: string): void {
    this.session.value?.editor.showScene(id);
    this.backToScript();
  }

  goToLine(id: string): void {
    this.session.value?.editor.showLine(id);
    this.backToScript();
  }

  /** Shows a sticky note beside the script. The list you chose it from stays where it is. */
  goToNote(id: string): void {
    const session = this.session.value;
    const sticky = session?.editor.snapshot.value.settings.stickies.find((one) => one.id === id);
    if (!session || !sticky) return;
    this.#showScriptPanel();
    this.isFocused.set(false);
    const { showNotes, showDoneNotes } = this.preferences.value;
    if (!showNotes || (sticky.isDone && !showDoneNotes)) this.changePreferences({ showNotes: true, showDoneNotes: showDoneNotes || sticky.isDone });
    session.inspect({ kind: 'sticky', id });
    session.stickyToShow.set(id);
  }

  /** Shows some words in the script. The Inspector stays as it is, so you can go on through a list. */
  goToWords(words: { from: number; to: number }): void {
    this.#showScriptPanel();
    this.session.value?.editor.showWords(words);
    this.session.value?.editor.focus();
  }

  // Checks

  /** Every check that's off. Spelling is switched on and off by the setting it's always had. */
  get checksOff(): string[] {
    const { checksOff, spellcheck } = this.preferences.value;
    return spellcheck ? checksOff : [...checksOff, 'spelling'];
  }

  switchCheck(kind: CheckKind, isOn: boolean): void {
    if (kind === 'spelling') return this.changePreferences({ spellcheck: isOn });
    const others = this.preferences.value.checksOff.filter((one) => one !== kind);
    this.changePreferences({ checksOff: isOn ? others : [...others, kind] });
  }

  turnOffCheck(kind: CheckKind): void {
    this.switchCheck(kind, false);
    this.say(`Turned off “${checkKinds[kind].name}”.`, { name: 'Undo', run: () => this.switchCheck(kind, true) });
  }

  zoom(direction: 1 | -1 | 0): void {
    const { zoom } = this.preferences.value;
    const next =
      direction === 0
        ? 1
        : direction === 1
          ? zoomSteps.find((step) => step > zoom + 0.001)
          : zoomSteps.findLast((step) => step < zoom - 0.001);
    if (next) this.changePreferences({ zoom: next });
  }

  /** Makes the page as wide as the space it's in, with a little room on both sides. */
  #fitPage(onlySmaller = false): void {
    // It's already as big as it goes with whole lines on a phone's screen, so that's the size to go back to.
    if (device.value.isPhone) return this.changePreferences({ zoom: 1 });
    const desk = document.querySelector('.desk:not(.reading)');
    const page = desk?.querySelector('.page');
    if (!desk || !page) return;
    const { wide, strip, left, right } = roomBeside(page);
    // Notes grow with the page, but the lines beside it don't, and nor does the space round everything.
    const edges = (strip + left > 20 ? strip : 20) + (right > 20 ? 0 : 20);
    const wanted = (this.preferences.value.zoom * (desk.clientWidth - edges)) / (wide + left + right);
    const zoom = Math.floor(Math.min(zoomSteps.at(-1)!, Math.max(zoomSteps[0]!, wanted)) * 100) / 100;
    if (!onlySmaller || zoom < this.preferences.value.zoom) this.changePreferences({ zoom });
  }

  /** Opens a short list at your cursor, so your hands stay on the keyboard. */
  #openQuickMenu(kind: QuickMenu['kind']): void {
    this.#showScriptPanel();
    const { view, state } = this.session.value!.editor;
    const { left, bottom } = view.coordsAtPos(state.selection.head);
    this.quickMenu.set({ kind, x: left, y: bottom + 4 });
  }

  allowWord(word: string): void {
    this.changePreferences({ words: [...this.preferences.value.words, word] });
  }

  // Commands

  /**
   * Runs a command. Some systems send one key press both to the window and to the menu, so the
   * same command arriving from the other place straight away is ignored.
   */
  run(command: Command, source: 'menu' | 'key' | 'button'): void {
    const now = performance.now();
    const last = this.#lastRun;
    const isEcho = last.command === command && last.source !== source && now - last.at < 80;
    if (source !== 'button') this.#lastRun = { command, source, at: now };
    if (!isEcho || source === 'button') this.#run(command);
  }

  #run(command: Command): void {
    // Another version of the film is being swapped in.
    if (document.body.inert) return;
    if (command === 'new') return void this.newFilm();
    if (command === 'open') return void this.open({ from: 'dialog' });
    if (command === 'import') return void this.importScript();
    if (command.startsWith('open-recent-')) {
      return void this.open({ from: 'recent', index: Number(command.slice(12)) });
    }
    if (command === 'check-for-updates') return this.updates.check();
    if (command === 'settings' || command === 'restore-backup') {
      if (this.dialog.value) return;
      this.session.value?.finishTyping();
      return this.dialog.set({ kind: command });
    }

    if ((command === 'undo' || command === 'redo') && this.sketchPad) return this.sketchPad[command]();
    // Most boxes hold part of the film, so Undo in them takes back a step like it does anywhere else. The
    // others, such as a search, have steps of their own first.
    const field = document.activeElement;
    if ((command === 'undo' || command === 'redo') && isTextField(field) && (this.dialog.value || !isInFilm(field))) {
      if (stepField(field, command)) return;
    }

    const session = this.session.value;
    if (!session || this.dialog.value) return;
    session.editor.settle();
    if (this.view.value === 'film' && !onFilmPage.has(command)) {
      if (!command.startsWith('panel-')) return;
      // Its place is beside the script, so that's where it opens.
      if (this.showScript()) this.showPanel(command.slice(6) as PanelName);
      return;
    }
    const { editor } = session;
    const { settings, scenes, scene } = editor.snapshot.value;
    const preferences = this.preferences.value;

    if (command.startsWith('element-')) {
      editor.setElement(command.slice(8) as ElementChoice);
      editor.focus();
      return;
    }

    if (command.startsWith('panel-')) return this.togglePanel(command.slice(6) as PanelName);
    if (command.startsWith('workspace-')) {
      const workspace = this.workspaces[Number(command.slice(10))];
      return workspace && this.useWorkspace(workspace.name);
    }

    if (command.startsWith('extension-')) {
      if (!editor.toggleExtension(command.slice(10) as Extension)) {
        this.say('Put the cursor in a character name, or in what they say, first.');
      }
      return editor.focus();
    }

    switch (command) {
      case 'home':
        return void this.goBack();
      case 'new-script':
        return this.newScript();
      case 'side-by-side':
        session.finishTyping();
        return this.dialog.set({ kind: command });
      case 'compare':
        session.finishTyping();
        return this.compare();
      case 'next-change':
      case 'previous-change':
        if (groupWith(this.dock, 'compare')?.active !== 'compare') return this.compare();
        return session.stepChange(command === 'next-change' ? 1 : -1);
      case 'swap-sides':
        return this.swapSides();
      case 'scroll-together':
        return this.changePreferences({ scrollTogether: !this.preferences.value.scrollTogether });
      case 'save':
        return void this.saveNow();
      case 'save-as':
        return void this.saveAs();
      case 'restore-original':
        if (!editor.apply(restoreOriginal(editor.state))) {
          this.say('Put the cursor in a line that Cleanup changed first.');
        }
        return editor.focus();
      case 'cleanup':
        this.#showScriptPanel();
        session.finishTyping();
        return this.dialog.set({ kind: command });
      case 'title-page':
        session.finishTyping();
        return this.dialog.set({ kind: command });
      case 'export-pdf':
        return this.export('script');
      case 'export-elements':
        return this.export('elements');
      case 'export-fdx':
        return void this.exportScript('fdx');
      case 'export-fountain':
        return void this.exportScript('fountain');
      case 'paper-a4':
        return editor.changeSettings({ paper: 'a4' });
      case 'paper-letter':
        return editor.changeSettings({ paper: 'letter' });
      case 'scene-numbers':
        return editor.changeSettings({ sceneNumbers: !settings.sceneNumbers });
      case 'print-notes':
        return editor.changeSettings({ printNotes: !settings.printNotes });
      case 'lock-pages':
        editor.changeSettings({
          lockedPages: settings.lockedPages ? null : editor.snapshot.value.layout.starts,
        });
        return this.say(
          settings.lockedPages
            ? 'Pages unlocked, so they number from the start again.'
            : 'Pages locked. Anything that doesn’t fit goes on to an extra page, such as 3A.',
        );
      case 'undo':
      case 'redo':
        // Each box has to hear about these one at a time, or it'd miss that anything had changed.
        flushSync(() => session.finishTyping());
        if (this.view.value === 'script') {
          flushSync(() => editor[command]());
          // The box you were in might have gone, such as a note you'd only just added.
          if (field && !field.isConnected) editor.focus();
          return;
        }
        if (!editor.undoForFilm(command)) this.say('The next change was in the script. Open it to see what you’re changing.');
        return;
      case 'bold':
      case 'italic':
      case 'underline':
        editor.toggleMark(command);
        return editor.focus();
      case 'direction':
        if (!editor.apply(switchDirection(editor.state, editor.place?.line ?? ''))) {
          this.say('Put the cursor in a few words in brackets, such as (pause), in or just after a speech.');
        }
        return editor.focus();
      case 'dual':
        if (!editor.toggleDual()) {
          this.say('Dual dialogue needs two speeches, one straight after the other.');
        }
        return editor.focus();
      case 'choose-element':
        return this.#openQuickMenu('line-type');
      case 'tag-element':
        if (wordsToTag(editor.state)) return this.#openQuickMenu('tag');
        this.say('Select a few words in one line first, or click in one of them.');
        return editor.focus();
      case 'auto-tag':
        this.changePreferences({ folded: preferences.folded.filter((name) => name !== 'auto-tag-list') });
        return this.inspect({ kind: 'auto-tag' });
      case 'scene-characters':
        if (scene) return this.#openQuickMenu('people');
        this.say('Put the cursor in a scene first.');
        return editor.focus();
      case 'tone':
        this.#showScriptPanel();
        if (toneSpot(editor.state)) return session.toneBox.set({ reach: 'here', writeIn: 'above' });
        this.say('Click in what somebody says first, or on their name.');
        return editor.focus();
      case 'add-shot':
        this.#showScriptPanel();
        return addShotFromScript(this, session);
      case 'add-note':
        this.#showScriptPanel();
        return addNoteHere(this, session);
      case 'line-menu':
        this.#showScriptPanel();
        editor.openMenu();
        return;
      case 'highlight':
        if (canHighlight(editor.state)) return this.#openQuickMenu('highlight');
        this.say('Select some of the script first, or click in a word.');
        return editor.focus();
      case 'link-shot':
        if (wordsToLink(editor.state).length > 0) return this.#openQuickMenu('link');
        this.say('Click in what somebody says first, or select a few words.');
        return editor.focus();
      case 'show-shots':
        return this.changePreferences({ showShots: !preferences.showShots });
      case 'show-structure':
        return this.changePreferences({ showStructure: !preferences.showStructure });
      case 'show-tags':
        return this.changePreferences({ showTags: !preferences.showTags });
      case 'show-notes':
        return this.changePreferences({ showNotes: !preferences.showNotes });
      case 'fill-window': {
        const id = this.filling.value ?? document.activeElement?.closest<HTMLElement>('.dock-group')?.dataset.group;
        const script = groupWith(preferences.dock, 'script')!;
        if (id && !(id === script.id && script.active === 'script')) return this.fillWindow(id);
        return this.say('Click in the panel you’d like more room for first. For the script, there’s Focus.');
      }
      case 'all-tools':
        this.isFocused.set(false);
        return this.isChoosingTools.set(!this.isChoosingTools.value);
      case 'find':
        return this.isFinding.set(true);
      case 'find-next':
      case 'find-previous':
        if (!this.isFinding.value) return this.isFinding.set(true);
        return void editor.selectMatch(command === 'find-next' ? 1 : -1);
      case 'spellcheck':
        return this.changePreferences({ spellcheck: !preferences.spellcheck });
      case 'add-scene':
        editor.apply(addScene(editor.state, scene?.id ?? null));
        return editor.focus();
      case 'duplicate-scene':
        return void (scene && editor.apply(duplicateScene(editor.state, scene.id)));
      case 'omit-scene':
        if (!scene) return;
        editor.apply((scene.omitted ? restoreScene : omitScene)(editor.state, scene.id));
        return;
      case 'delete-scene':
        if (scene && editor.apply(deleteScene(editor.state, scene.id))) {
          this.say('Scene deleted. Undo brings it back.');
        }
        return;
      case 'move-scene-up':
      case 'move-scene-down': {
        const index = scenes.findIndex(({ id }) => id === scene?.id);
        const target = command === 'move-scene-up' ? index - 1 : index + 2;
        if (!scene || target < 0 || target > scenes.length) return;
        editor.apply(moveScene(editor.state, scene.id, scenes[target]?.id ?? null));
        return;
      }
      case 'save-workspace':
        return this.dialog.set({ kind: command });
      case 'reset-workspace':
        return this.useWorkspace(preferences.workspace);
      case 'light-theme':
        return this.changePreferences({ theme: this.isLight ? 'dark' : 'light' });
      case 'next-panel':
        return moveKeyboard(1);
      case 'previous-panel':
        return moveKeyboard(-1);
      case 'focus':
        this.isFocused.set(!this.isFocused.value);
        return editor.focus();
      case 'page-view':
        return this.changePreferences({ pageView: !preferences.pageView });
      case 'dark-page':
        return this.changePreferences({ darkPage: !preferences.darkPage });
      case 'typewriter':
        this.changePreferences({ typewriter: !preferences.typewriter });
        return editor.focus();
      case 'zoom-in':
        return this.zoom(1);
      case 'zoom-out':
        return this.zoom(-1);
      case 'zoom-reset':
        return this.zoom(0);
      case 'zoom-fit':
        return this.#fitPage();
    }
  }

  #updateMenu(): void {
    const session = this.session.value;
    const settings = session?.editor.snapshot.value.settings;
    const preferences = this.preferences.value;
    const isFocused = this.isFocused.value;
    const ticks: [Command, boolean | undefined][] = [
      ['paper-a4', settings?.paper === 'a4'],
      ['paper-letter', settings?.paper === 'letter'],
      ['scene-numbers', settings?.sceneNumbers],
      ['print-notes', settings?.printNotes],
      ['lock-pages', Boolean(settings?.lockedPages)],
      ['spellcheck', preferences.spellcheck],
      ...panelNames.map((name): [Command, boolean] => [
        `panel-${name}`,
        !isFocused && groupWith(this.dock, name) !== undefined,
      ]),
      ...this.workspaces.map(({ name }, index): [Command, boolean] => [
        `workspace-${index}`,
        name === preferences.workspace,
      ]),
      ['light-theme', this.isLight],
      ['focus', isFocused],
      ['page-view', preferences.pageView],
      ['typewriter', preferences.typewriter],
      ['dark-page', preferences.darkPage],
      ['show-shots', preferences.showShots],
      ['show-structure', preferences.showStructure],
      ['show-tags', preferences.showTags],
      ['show-notes', preferences.showNotes],
      ['scroll-together', preferences.scrollTogether],
      ['fill-window', this.filling.value !== null],
    ];
    const snapshot = session?.editor.snapshot.value;
    const lit: [Command, boolean | undefined][] = [
      ...ticks,
      ['bold', snapshot?.marks.bold],
      ['italic', snapshot?.marks.italic],
      ['underline', snapshot?.marks.underline],
    ];
    const now = new Set(lit.filter(([, isOn]) => isOn).map(([command]) => command));
    if (snapshot?.element) now.add(`element-${snapshot.element}`);
    const before = this.ticked.value;
    if (now.size !== before.size || [...now].some((command) => !before.has(command))) this.ticked.set(now);

    const isBusy = this.dialog.value !== null;
    const state: MenuState = {
      place: session ? this.view.value : 'home',
      canEdit: session !== null && this.view.value === 'script' && !isBusy,
      canChangeFilm: session !== null && !isBusy,
      ticked: ticks.filter(([, isTicked]) => isTicked).map(([command]) => command),
      workspaces: this.workspaces.map(({ name }) => name),
      recent: this.home.value?.recent ?? [],
      shortcuts: this.shortcuts.value,
    };
    const text = JSON.stringify(state);
    if (text === this.#lastMenu) return;
    this.#lastMenu = text;
    this.menu.set(state);
    window.bridge.setMenu(state);
  }
}

/** Says where an export went. On the website it's always your browser's Downloads folder. */
export const savedText = (name: string) => (isWebsite ? `Downloaded ${name}` : `Saved ${name}`);

// After the website is reloaded, you're back on the same page. The desktop app always starts afresh.
const rememberView = (view: 'film' | 'script') => {
  try {
    sessionStorage.setItem('view', view);
  } catch {
    // Not allowed, so it goes to the script.
  }
};
function rememberedView(): 'film' | 'script' {
  try {
    return sessionStorage.getItem('view') === 'film' ? 'film' : 'script';
  } catch {
    return 'script';
  }
}

/** Moves the keyboard from one part of the window to the next, because Tab belongs to the script. */
function moveKeyboard(step: 1 | -1): void {
  const places = [...document.querySelectorAll<HTMLElement>('.top-bar, .dock-group, .status-bar')]
    // Panels behind one that fills the window are still there, but can't be used.
    .filter((panel) => panel.style.visibility !== 'hidden')
    .map((panel) => ({
      panel,
      target:
        panel.querySelector<HTMLElement>('.ProseMirror, :is(button, [tabindex])[aria-current]') ??
        panel.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]') ??
        panel.querySelector<HTMLElement>('input, button, select'),
    }))
    .filter(({ target }) => target);
  const current = places.findIndex(({ panel }) => panel.contains(document.activeElement));
  places[(Math.max(0, current) + step + places.length) % places.length]?.target!.focus();
}
