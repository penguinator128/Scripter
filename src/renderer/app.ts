import type { Node } from 'prosemirror-model';
import type { Home, OpenSource, StartInfo } from '../shared/bridge';
import type { Command, MenuState } from '../shared/commands';
import { exportScript, importScript as readImport, type ScriptFormat } from '../shared/convert';
import { closePanel, type Dock, groupWith, openPanel, readDock, showTab } from '../shared/dock';
import { type PanelName, panelNames } from '../shared/panels';
import { defaultPreferences, type Preferences } from '../shared/preferences';
import type { ElementChoice, Extension } from '../shared/script/elements';
import { newId, readScript, settingsOf } from '../shared/script/schema';
import { allWorkspaces, type Workspace } from '../shared/workspaces';
import {
  addScene,
  deleteScene,
  duplicateScene,
  moveScene,
  omitScene,
  restoreScene,
} from './editor/scene-commands';
import { restoreOriginal } from './editor/cleanup-commands';
import { commandFor } from './keys';
import { Session } from './session';
import { Store } from './store';

export type Dialog =
  | { kind: 'title-page' }
  | { kind: 'export-pdf' }
  | { kind: 'restore-backup' }
  | { kind: 'save-workspace' }
  | { kind: 'cleanup' }
  | { kind: 'message'; title: string; text: string }
  | { kind: 'save-problem'; text: string; answer: (choice: 'save-as' | 'leave' | 'stay') => void };

/** Holding these down does them again and again. */
const repeatable = new Set<Command>(['undo', 'redo', 'find-next', 'find-previous', 'zoom-in', 'zoom-out']);

const zoomSteps = [0.5, 0.67, 0.75, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2];

/** What the window is showing, and what every menu item, shortcut and button does. */
export class App {
  readonly session = new Store<Session | null>(null);
  readonly preferences: Store<Preferences>;
  readonly home = new Store<Home | null>(null);
  readonly dialog = new Store<Dialog | null>(null);
  readonly notice = new Store<string | null>(null);
  readonly isFinding = new Store(false);
  readonly isFocused = new Store(false);
  /** Set by the toolbar, so the shortcut can open its element menu. */
  openElementMenu = () => {};

  #lastRun = { command: '' as Command | '', source: '', at: 0 };
  #lastMenu = '';
  #noticeTimer: ReturnType<typeof setTimeout> | undefined;
  #stopWatchingScript = () => {};
  #isOpening = false;
  /** Set while you're being asked something about the open project. */
  #isAsking = false;
  #isLeaving = false;

  constructor(readonly info: StartInfo) {
    const { preferences } = info;
    this.preferences = new Store({ ...preferences, dock: readDock(preferences.dock) ?? defaultPreferences.dock });
    this.#showTheme();
    const { bridge } = window;
    bridge.onCommand((command) => this.run(command, 'menu'));
    bridge.onOpenFromOutside(() => void this.open({ from: 'outside' }));
    bridge.onCloseRequest(() => void this.#close());
    document.addEventListener('keydown', (event) => {
      const command = event.isComposing ? null : commandFor(event, info.isMac);
      if (!command) return;
      // Stops the system passing the same key press on to the menu.
      event.preventDefault();
      if (!event.repeat || repeatable.has(command)) this.run(command, 'key');
    });
    for (const store of [this.session, this.preferences, this.dialog, this.isFocused, this.home]) {
      store.watch(() => this.#updateMenu());
    }
  }

  async start(): Promise<void> {
    await this.#refreshHome();
    await this.open({ from: 'outside' });
    this.#updateMenu();
  }

  async #refreshHome(): Promise<void> {
    this.home.set(await window.bridge.getHome());
  }

  // Opening and closing projects

  async newScript(): Promise<void> {
    if (!(await this.#canLeave())) return;
    await window.bridge.newProject();
    this.#show(new Session(null, 'Untitled', true, this.preferences.value));
  }

  /** Opens a script from another app as a new project. The file it came from is never changed. */
  async importScript(): Promise<void> {
    if (this.#isOpening) return;
    this.#isOpening = true;
    try {
      const result = await window.bridge.readImport();
      if (result.kind === 'cancelled') return;
      let doc: Node | null = null;
      if (result.kind === 'read') {
        try {
          doc = readImport(result.text, result.format);
        } catch {
          // Said below, the same as any other file that can't be read.
        }
      }
      if (result.kind === 'problem' || !doc) {
        const text = result.kind === 'problem' ? result.message : `“${result.name}” couldn’t be read as a script.`;
        return this.dialog.set({ kind: 'message', title: "That script wasn't imported", text });
      }
      if (!(await this.#canLeave())) return;
      await window.bridge.newProject();
      const session = new Session({ id: newId(), script: doc.toJSON() }, result.name, true, this.preferences.value);
      this.#show(session);
      session.keepSafe();
    } finally {
      this.#isOpening = false;
    }
  }

  async exportScript(format: ScriptFormat): Promise<void> {
    const session = this.session.value;
    if (!session) return;
    session.finishTyping();
    const contents = new TextEncoder().encode(exportScript(session.editor.doc, format));
    const result = await window.bridge.saveExport(contents, session.name.value, format);
    if (result?.kind === 'saved') this.say(`Saved ${result.name}`);
    if (result?.kind === 'problem') {
      this.dialog.set({ kind: 'message', title: "The script wasn't exported", text: result.message });
    }
  }

  async open(source: OpenSource): Promise<void> {
    if (this.#isOpening) return;
    this.#isOpening = true;
    try {
      if (!(await this.#canLeave())) return;
      const result = await window.bridge.openProject(source);
      if (result.kind === 'problem') {
        this.dialog.set({ kind: 'message', title: "This project didn't open", text: result.message });
        await this.#refreshHome();
      }
      if (result.kind !== 'opened') return;
      const { project, name, isDraft } = result;
      this.#show(new Session(project, name, isDraft, this.preferences.value));
      await this.#refreshHome();
    } finally {
      this.#isOpening = false;
    }
  }

  #show(session: Session): void {
    this.#stopWatchingScript();
    this.session.value?.close();
    this.isFinding.set(false);
    this.dialog.set(null);
    session.editor.typewriter = this.preferences.value.typewriter;
    this.session.set(session);
    const updateTitle = () => {
      const { name, isDraft } = session;
      window.bridge.setTitle(isDraft.value ? `${name.value} (not saved as a file)` : name.value);
    };
    updateTitle();
    const stops = [
      session.editor.snapshot.watch(() => this.#updateMenu()),
      session.name.watch(updateTitle),
      session.isDraft.watch(updateTitle),
    ];
    this.#stopWatchingScript = () => stops.forEach((stop) => stop());
    session.editor.focus();
  }

  async #close(): Promise<void> {
    const { bridge } = window;
    // Already closing, or already asking. Nothing is said while it's saving, so if that ever gets
    // stuck, the app notices and offers to close anyway.
    if (this.#isLeaving) {
      if (this.#isAsking) bridge.finishClosing('wait');
      return;
    }
    bridge.finishClosing((await this.#canLeave()) ? 'close' : 'stay');
  }

  /** Saves what's open before moving on. False means you chose to stay. */
  async #canLeave(): Promise<boolean> {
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
    const ask = () => {
      this.#isAsking = true;
      window.bridge.finishClosing('wait');
    };
    if (session.isDraft.value) {
      if (session.isEmpty) {
        await window.bridge.discardDraft(session.id);
        return true;
      }
      ask();
      const choice = await window.bridge.askAboutDraft();
      if (choice === 'cancel') return false;
      if (choice === 'save') return this.saveAs();
      await window.bridge.discardDraft(session.id);
      return true;
    }
    if (result?.kind !== 'problem') return true;

    ask();
    const safety = result.isSafe
      ? 'Your latest words are safe in a recovery copy, which the app will offer you next time.'
      : "Your latest words aren't saved anywhere yet.";
    const choice = await new Promise<'save-as' | 'leave' | 'stay'>((answer) =>
      this.dialog.set({ kind: 'save-problem', text: `${result.message} ${safety}`, answer }),
    );
    this.dialog.set(null);
    return choice === 'save-as' ? this.saveAs() : choice === 'leave';
  }

  async save(): Promise<void> {
    const session = this.session.value;
    if (!session) return;
    if (session.isDraft.value) {
      await this.saveAs();
      return;
    }
    const result = await session.save();
    if (result?.kind === 'problem') await this.saveAs();
  }

  async saveAs(): Promise<boolean> {
    const session = this.session.value;
    if (!session) return false;
    const { title } = settingsOf(session.editor.doc).titlePage;
    const name = session.isDraft.value && title.trim() ? title.split('\n')[0]! : session.name.value;
    const result = await session.saveAs(name);
    if (result?.kind === 'problem') {
      this.dialog.set({ kind: 'message', title: "The project wasn't saved there", text: result.message });
    }
    await this.#refreshHome();
    return result?.kind === 'saved';
  }

  async restoreBackup(key: string, isThisProject: boolean): Promise<void> {
    const session = this.session.value;
    if (!session) return;
    if (!isThisProject) return this.open({ from: 'backup', key });
    session.finishTyping();
    const result = await window.bridge.readBackup(key, session.project);
    if (result.kind === 'problem') {
      this.dialog.set({ kind: 'message', title: "That backup didn't open", text: result.message });
    } else if (result.kind === 'opened') {
      session.editor.replaceScript(readScript(result.project.script));
      this.dialog.set(null);
      this.say('Restored. Undo brings back the version you had before.');
      session.editor.focus();
    }
  }

  // Small messages and settings

  say(text: string): void {
    clearTimeout(this.#noticeTimer);
    this.notice.set(text);
    this.#noticeTimer = setTimeout(() => this.notice.set(null), 6000);
  }

  changePreferences(change: Partial<Preferences>): void {
    this.preferences.set({ ...this.preferences.value, ...change });
    void window.bridge.changePreferences(change);
  }

  #showTheme(): void {
    const { theme } = this.preferences.value;
    document.documentElement.dataset.theme = theme;
    window.bridge.setTheme(theme);
  }

  // Panels and workspaces

  get workspaces(): Workspace[] {
    return allWorkspaces(this.preferences.value.workspaces);
  }

  changeDock(change: (dock: Dock) => Dock): void {
    const { dock } = this.preferences.value;
    const next = change(dock);
    if (next !== dock) this.changePreferences({ dock: next });
  }

  /** Shows a layout without saving it yet, while a divider is being dragged. */
  previewDock(dock: Dock): void {
    this.preferences.set({ ...this.preferences.value, dock });
  }

  /** Opens a panel, or closes it if you can already see it. */
  togglePanel(name: PanelName): void {
    const { dock } = this.preferences.value;
    const place = groupWith(dock, name);
    const isShown = place && place.active === name && !place.isCollapsed && !this.isFocused.value;
    this.isFocused.set(false);
    this.changeDock((now) => (isShown ? closePanel(now, name) : openPanel(now, name, newId())));
  }

  useWorkspace(name: string): void {
    const workspace = this.workspaces.find((one) => one.name === name);
    if (!workspace) return;
    this.isFocused.set(false);
    this.changePreferences({ workspace: name, dock: readDock(workspace.dock) ?? defaultPreferences.dock });
  }

  saveWorkspace(name: string): void {
    const { workspaces, dock } = this.preferences.value;
    const others = workspaces.filter((one) => one.name !== name);
    this.changePreferences({ workspace: name, workspaces: [...others, { name, dock }] });
    this.say(`Saved the “${name}” workspace.`);
  }

  /** Forgets a workspace you saved. If it had replaced a built-in one, that comes back. */
  deleteWorkspace(name: string): void {
    const workspaces = this.preferences.value.workspaces.filter((one) => one.name !== name);
    this.changePreferences({ workspaces });
    this.useWorkspace(this.workspaces.some((one) => one.name === name) ? name : this.workspaces[0]!.name);
  }

  /** Shows a scene in the script, wherever the click came from. */
  goToScene(id: string): void {
    this.changeDock((dock) => (groupWith(dock, 'script')?.active === 'script' ? dock : showTab(dock, 'script')));
    const editor = this.session.value?.editor;
    editor?.showScene(id);
    editor?.focus();
  }

  goToLine(id: string): void {
    this.changeDock((dock) => (groupWith(dock, 'script')?.active === 'script' ? dock : showTab(dock, 'script')));
    const editor = this.session.value?.editor;
    editor?.showLine(id);
    editor?.focus();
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

  allowWord(word: string): void {
    const words = [...this.preferences.value.words, word];
    this.changePreferences({ words });
    this.session.value?.editor.setSpelling({ words });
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
    this.#lastRun = { command, source, at: now };
    if (!isEcho) this.#run(command);
  }

  #run(command: Command): void {
    if (command === 'new') return void this.newScript();
    if (command === 'open') return void this.open({ from: 'dialog' });
    if (command === 'import') return void this.importScript();
    if (command.startsWith('open-recent-')) {
      return void this.open({ from: 'recent', index: Number(command.slice(12)) });
    }

    // While you're in a text box, Undo belongs to that box.
    const field = document.activeElement;
    const isInField = field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement;
    if ((command === 'undo' || command === 'redo') && isInField) {
      document.execCommand(command);
      return;
    }

    const session = this.session.value;
    if (!session || this.dialog.value) return;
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
      case 'save':
        return void this.save();
      case 'save-as':
        return void this.saveAs();
      case 'restore-original':
        if (!editor.apply(restoreOriginal(editor.state))) {
          this.say('Put the cursor in a line that Cleanup changed first.');
        }
        return editor.focus();
      case 'cleanup':
        this.changeDock((dock) => showTab(dock, 'script'));
        session.finishTyping();
        return this.dialog.set({ kind: command });
      case 'restore-backup':
      case 'title-page':
      case 'export-pdf':
        session.finishTyping();
        return this.dialog.set({ kind: command });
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
        return void editor.undo();
      case 'redo':
        return void editor.redo();
      case 'bold':
      case 'italic':
      case 'underline':
        editor.toggleMark(command);
        return editor.focus();
      case 'dual':
        if (!editor.toggleDual()) {
          this.say('Dual dialogue needs two speeches, one straight after the other.');
        }
        return editor.focus();
      case 'choose-element':
        // The menu is on the Home tab, which Focus hides.
        this.isFocused.set(false);
        this.changePreferences({ ribbonTab: 'Home' });
        requestAnimationFrame(() => this.openElementMenu());
        return;
      case 'find':
        return this.isFinding.set(true);
      case 'find-next':
      case 'find-previous':
        if (!this.isFinding.value) return this.isFinding.set(true);
        return void editor.selectMatch(command === 'find-next' ? 1 : -1);
      case 'spellcheck':
        this.changePreferences({ spellcheck: !preferences.spellcheck });
        return editor.setSpelling({ isOn: !preferences.spellcheck });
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
        this.changePreferences({ theme: preferences.theme === 'light' ? 'dark' : 'light' });
        return this.#showTheme();
      case 'next-panel':
        return movePanel(1);
      case 'previous-panel':
        return movePanel(-1);
      case 'focus':
        this.isFocused.set(!this.isFocused.value);
        return editor.focus();
      case 'page-view':
        return this.changePreferences({ pageView: !preferences.pageView });
      case 'dark-page':
        return this.changePreferences({ darkPage: !preferences.darkPage });
      case 'typewriter':
        editor.typewriter = !preferences.typewriter;
        this.changePreferences({ typewriter: !preferences.typewriter });
        return editor.focus();
      case 'zoom-in':
        return this.zoom(1);
      case 'zoom-out':
        return this.zoom(-1);
      case 'zoom-reset':
        return this.zoom(0);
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
        !isFocused && groupWith(preferences.dock, name) !== undefined,
      ]),
      ...this.workspaces.map(({ name }, index): [Command, boolean] => [
        `workspace-${index}`,
        name === preferences.workspace,
      ]),
      ['light-theme', preferences.theme === 'light'],
      ['focus', isFocused],
      ['page-view', preferences.pageView],
      ['typewriter', preferences.typewriter],
      ['dark-page', preferences.darkPage],
    ];
    const state: MenuState = {
      isProjectOpen: session !== null,
      canEdit: session !== null && this.dialog.value === null,
      ticked: ticks.filter(([, isTicked]) => isTicked).map(([command]) => command),
      workspaces: this.workspaces.map(({ name }) => name),
      recent: this.home.value?.recent.map(({ name }) => name) ?? [],
    };
    const text = JSON.stringify(state);
    if (text === this.#lastMenu) return;
    this.#lastMenu = text;
    window.bridge.setMenu(state);
  }
}

/** Moves the keyboard from one part of the window to the next, because Tab belongs to the script. */
function movePanel(step: 1 | -1): void {
  const panels = [...document.querySelectorAll<HTMLElement>('.ribbon, .dock-group, .status-bar')];
  const current = panels.findIndex((panel) => panel.contains(document.activeElement));
  const next = panels[(Math.max(0, current) + step + panels.length) % panels.length]!;
  const target =
    next.querySelector<HTMLElement>('.ProseMirror, [aria-current]') ??
    next.querySelector<HTMLElement>('input, button, select');
  target?.focus();
}
