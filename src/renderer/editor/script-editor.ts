import { baseKeymap, chainCommands, toggleMark } from 'prosemirror-commands';
import { history, isHistoryTransaction, redo, undo } from 'prosemirror-history';
import { keymap } from 'prosemirror-keymap';
import { Fragment, type Node, type ResolvedPos, Slice } from 'prosemirror-model';
import {
  type Command as EditorCommand,
  EditorState,
  NodeSelection,
  Selection,
  TextSelection,
  type Transaction,
} from 'prosemirror-state';
import { DocAttrStep } from 'prosemirror-transform';
import { EditorView } from 'prosemirror-view';
import { readNotes, shape } from '../../shared/cleanup/cleanup';
import { filmSettingsOf } from '../../shared/film/film';
import type { Preferences } from '../../shared/preferences';
import { choiceFor, type ElementChoice, type Extension } from '../../shared/script/elements';
import type { Layout } from '../../shared/script/layout';
import { headingPrefix, listScenes, type Scene } from '../../shared/script/scenes';
import { filmSettings, lineOf, newLine, schema, type ScriptSettings, settingsOf } from '../../shared/script/schema';
import { listTones } from '../../shared/script/tones';
import { type Typed, TypedCount } from '../../shared/script/typed';
import { opensKeyboard } from '../device';
import { isFromKeys } from '../menu-key';
import { Speller } from '../spelling/speller';
import { Store } from '../store';
import { dispatchAlone } from './one-step';
import { plainText } from './plain-text';
import { autoTag, tagLater } from './plugins/auto-tag';
import { currentLineMark } from './plugins/current-line';
import { find, type FindState, findStateOf, type Search, selectMatch, setSearch } from './plugins/find';
import { followed, setFollowed } from './plugins/follow';
import { permanentIds } from './plugins/ids';
import { acceptOffer, type Offer, offerIn, offers, refuseOffer } from './plugins/offers';
import { emptyLineHints, layoutOf, pages } from './plugins/pages';
import { keepPlan } from './plugins/plan';
import { markRevisions, unmarked } from './plugins/revisions';
import { shotLinks } from './plugins/shot-links';
import { setSpotlight, spotlight } from './plugins/spotlight';
import { changeSpelling, type Mistake, mistakeAt, spelling } from './plugins/spelling';
import { keepStickies } from './plugins/stickies';
import { accept, type Suggestions, suggestions, suggestionsIn } from './plugins/suggestions';
import { tagColours } from './plugins/tags';
import { goToScene, sceneAt } from './scene-commands';
import { typeSmartly } from './smart-quotes';
import {
  changeWithTab,
  currentLine,
  enterWith,
  insertLineBreak,
  removeVoiceoverMark,
  setElement,
  toggleDual,
  toggleExtension,
  typeElement,
} from './typing';

/** Everything the panels need to draw themselves. There's one script, and this describes it. */
export interface ScriptSnapshot {
  doc: Node;
  settings: ScriptSettings;
  layout: Layout;
  scenes: Scene[];
  scene: Scene | undefined;
  page: number;
  element: ElementChoice | null;
  marks: { bold: boolean; italic: boolean; underline: boolean };
  suggestions: Suggestions | null;
  offer: Offer | null;
  find: FindState;
}

/** What you've right-clicked in the script, and where. */
export interface ScriptMenu {
  x: number;
  y: number;
  /** The line it's in. */
  line: string;
  mistake: Mistake | null;
  /** Null while it's still looking. */
  suggestions: string[] | null;
}

/** A line, and how far under the top of the desk it is, in pixels. */
export interface TopLine {
  id: string;
  down: number;
}

interface EditorOptions {
  doc: Node;
  /** Read each time it's needed, so changing a setting works straight away. */
  preferences: () => Preferences;
  /** Something's changed, and what you've written if you were typing. */
  onChange: (typed: Typed | null) => void;
  onMenu: (menu: ScriptMenu) => void;
  /** Some plain text has gone in, and at least one line of it looks like it could be formatted. */
  onRoughPaste: (pasted: Pasted) => void;
}

/** Where some text was pasted, and which of its lines had a gap before them. */
export interface Pasted {
  from: number;
  to: number;
  spaced: ReadonlySet<string>;
  /** The file it was in, when it's been imported instead. */
  name?: string;
}

type MarkName = 'bold' | 'italic' | 'underline';

/** How long you stop typing for before the rest of the window catches up, in milliseconds. */
const pause = 400;

export class ScriptEditor {
  readonly view: EditorView;
  readonly snapshot: Store<ScriptSnapshot>;
  /**
   * The same, except that while you're typing it waits until you pause. It's for whatever takes a
   * moment to work out in a long script. Every other change gets there straight away.
   */
  readonly settled: Store<ScriptSnapshot>;
  #settling: ReturnType<typeof setTimeout> | undefined;
  #isCommand = false;
  readonly #speller: Speller;
  readonly #typed = new TypedCount();

  constructor(private readonly options: EditorOptions) {
    const { preferences } = options;
    const isAutomatic = () => preferences().detection === 'automatic';
    this.#speller = new Speller(preferences().dictionary, () => {
      if (!this.view.isDestroyed) this.setSpelling({});
    });
    const state = EditorState.create({
      doc: options.doc,
      selection: Selection.atStart(options.doc),
      plugins: [
        suggestions(() => preferences().autocomplete),
        offers(() => preferences().detection),
        keymap({
          Enter: enterWith(isAutomatic),
          'Shift-Enter': insertLineBreak,
          Tab: changeWithTab(1),
          'Shift-Tab': changeWithTab(-1),
          Backspace: chainCommands(removeVoiceoverMark, baseKeymap.Backspace!),
        }),
        keymap(withoutEnter(baseKeymap)),
        // Undo goes all the way back to when you opened the project.
        history({ depth: Infinity }),
        permanentIds(),
        markRevisions(),
        ...pages(),
        emptyLineHints(),
        spelling(this.#speller, preferences().spellcheck, preferences().words),
        find(),
        spotlight(),
        currentLineMark(),
        tagColours(),
        autoTag(() => preferences().autoTag),
        shotLinks(),
        keepPlan(),
        keepStickies(),
        followed(),
      ],
    });

    this.view = new EditorView(null, {
      state,
      attributes: { 'aria-label': 'Script', role: 'textbox', 'aria-multiline': 'true', spellcheck: 'false' },
      dispatchTransaction: (tr) => {
        const { doc } = this.view.state;
        const next = this.view.state.apply(tr);
        this.view.updateState(next);
        this.snapshot.set(describe(next, this.snapshot.value));
        const isTyped = isTyping(tr);
        if (tr.docChanged && isTyped && !this.#isCommand) this.#settleSoon();
        else if (tr.docChanged || this.#settling === undefined) this.settle();
        if (tr.docChanged) options.onChange(this.#typed.look(doc, next.doc, isTyped));
      },
      handleTextInput: (view, from, to, text) => {
        if (typeElement(view, from, to, text, isAutomatic())) return true;
        return preferences().smartQuotes && typeSmartly(view, from, to, text);
      },
      handlePaste: (view, event) => {
        // Text from other apps comes in as plain words, without their fonts and layout.
        const html = event.clipboardData?.getData('text/html') ?? '';
        const text = event.clipboardData?.getData('text/plain');
        if (!text || html.includes('data-pm-slice')) return false;
        // Holding Shift means you only want the words. Shift+Insert is another way to paste.
        const { shiftKey, lastKeyCode } = (view as unknown as { input: { shiftKey: boolean; lastKeyCode: number } }).input;
        this.pasteWords(text, !shiftKey || lastKeyCode === 45);
        return true;
      },
      clipboardTextParser: parsePlainText,
      clipboardTextSerializer: (slice) => plainText(slice.content),
      handleScrollToSelection: (view) => preferences().typewriter && centreCursor(view),
      handleDOMEvents: {
        contextmenu: (view, event) => {
          // Holding a finger down selects words, and brings up the device's own choices for them.
          if ((event as PointerEvent).pointerType === 'touch') return false;
          const place = view.posAtCoords({ left: event.clientX, top: event.clientY });
          const isOpen = isFromKeys(event) ? this.openMenu() : place && this.openMenu(place.pos, { x: event.clientX, y: event.clientY });
          if (!isOpen) return false;
          event.preventDefault();
          return true;
        },
      },
    });
    this.snapshot = new Store(describe(state, null));
    this.settled = new Store(this.snapshot.value);
  }

  /** Brings everything that waits for a pause up to date. */
  settle = (): void => {
    clearTimeout(this.#settling);
    this.#settling = undefined;
    this.settled.set(this.snapshot.value);
  };

  #settleSoon(): void {
    clearTimeout(this.#settling);
    this.#settling = setTimeout(this.settle, pause);
  }

  /** Changes something that isn't the next letter you type. */
  #command<Result>(act: () => Result): Result {
    this.#isCommand = true;
    try {
      return act();
    } finally {
      this.#isCommand = false;
    }
  }

  get state(): EditorState {
    return this.view.state;
  }

  get doc(): Node {
    return this.view.state.doc;
  }

  /** Puts in plain text, a line at a time, then offers to format it if there's anything to format. */
  pasteWords(text: string, canFormat = true): void {
    const { from } = this.state.selection;
    if (!this.view.pasteText(text) || !canFormat) return;
    const { detection, formatPastes } = this.options.preferences();
    if (detection === 'off' || !formatPastes) return;
    const pasted = readPaste(this.state, from, text);
    if (pasted) this.options.onRoughPaste(pasted);
  }

  /** Opens the menu for whatever's here: a spelling mistake, some words, or the line. */
  openMenu(pos = this.state.selection.head, at?: { x: number; y: number }): boolean {
    const { view } = this;
    const { selection, tr, doc } = view.state;
    const line = doc.resolve(pos).parent;
    if (line.type.name !== 'line') return false;
    // Keeps what you've selected if this is inside it. Otherwise the cursor goes here.
    const isInside = !selection.empty && selection.from <= pos && pos <= selection.to;
    if (!isInside) view.dispatch(tr.setSelection(TextSelection.create(doc, pos)));
    const mistake = mistakeAt(view.state, pos);
    // From the keyboard, you might have scrolled away from the cursor.
    if (!at) this.keepInView();
    if (mistake || !at) {
      const { left, bottom } = view.coordsAtPos(mistake ? mistake.from : pos);
      at = { x: left, y: bottom + 4 };
    }
    this.options.onMenu({ ...at, line: line.attrs.id, mistake, suggestions: mistake ? null : [] });
    return true;
  }

  /** Applies a change to the script, as one step to undo. Null means there was nothing to do. */
  apply(change: Transaction | null): boolean {
    if (change) this.#command(() => dispatchAlone(this.view, change.docChanged ? tagLater(change) : change));
    return change !== null;
  }

  /** The same, somewhere else in the script. It's brought into view, with the cursor in it. */
  applyThere(change: Transaction | null): boolean {
    if (!this.apply(change)) return false;
    this.#scrollToSelection('center');
    return true;
  }

  run(command: EditorCommand): boolean {
    return this.#command(() => command(this.view.state, (change) => dispatchAlone(this.view, change), this.view));
  }

  /** Puts you back in the script. On a touch screen that waits until you tap, so the keyboard only comes up when you want it. */
  focus(): void {
    if (!opensKeyboard()) this.view.focus();
  }

  undo = () => this.run(undo);
  redo = () => this.run(redo);

  /**
   * Undoes or redoes something about the film, such as its synopsis. False when the next change was
   * to the script, which you can't see from the film's own page.
   */
  undoForFilm(command: 'undo' | 'redo'): boolean {
    let change: Transaction | undefined;
    ({ undo, redo })[command](this.state, (tr) => (change = tr));
    const isForFilm = change?.steps.every(
      (step) => step instanceof DocAttrStep && (filmSettings as readonly string[]).includes(step.attr),
    );
    if (change && isForFilm) this.apply(change);
    return !change || Boolean(isForFilm);
  }
  toggleDual = () => this.run(toggleDual);
  setElement = (choice: ElementChoice) => this.run(setElement(choice));
  toggleExtension = (extension: Extension) => this.run(toggleExtension(extension));
  toggleMark = (mark: MarkName) => this.run(toggleMark(schema.marks[mark]));
  acceptSuggestion = (index: number) => accept(this.view, index);
  acceptOffer = () => acceptOffer(this.view);
  refuseOffer = () => refuseOffer(this.view);

  changeSettings(change: Partial<ScriptSettings>): void {
    const tr = this.state.tr;
    for (const [name, value] of Object.entries(change)) tr.setDocAttribute(name, value);
    this.apply(tr);
  }

  /**
   * Swaps in an older version as one change, so Undo brings this one back. What belongs to the whole
   * film stays as it is.
   */
  replaceScript(doc: Node): void {
    const tr = this.state.tr.replaceWith(0, this.doc.content.size, doc.content);
    const settings = { ...doc.attrs, ...filmSettingsOf(this.doc) };
    for (const [name, value] of Object.entries(settings)) tr.setDocAttribute(name, value);
    this.apply(tr.setSelection(Selection.atStart(tr.doc)).setMeta(unmarked, true));
  }

  /** Where the cursor is, in a way that still makes sense after the script changes. */
  get place(): { line: string; offset: number } | null {
    const { $head } = this.state.selection;
    const id = $head.parent.attrs.id as string | undefined;
    return id ? { line: id, offset: $head.parentOffset } : null;
  }

  /** Puts the cursor back where it was. */
  goToPlace({ line, offset }: { line: string; offset: number }): void {
    const found = this.#find(line);
    if (!found || found.node.type.name !== 'line') return;
    const position = found.pos + 1 + Math.min(offset, found.node.content.size);
    this.apply(this.state.tr.setSelection(TextSelection.create(this.doc, position)));
  }

  #find(id: string): { node: Node; pos: number } | null {
    let found: { node: Node; pos: number } | null = null;
    this.doc.descendants((node, pos) => {
      if (!found && node.attrs.id === id) found = { node, pos };
      return !found;
    });
    return found;
  }

  /** Whether there's a line in the script with this ID. */
  has(id: string): boolean {
    return this.#find(id) !== null;
  }

  showScene(id: string): void {
    if (!this.apply(goToScene(this.state, id))) return;
    this.#scrollToSelection();
  }

  showLine(id: string): void {
    const found = this.#find(id);
    if (!found) return;
    const end = found.pos + found.node.nodeSize - 1;
    this.apply(this.state.tr.setSelection(TextSelection.create(this.doc, end)));
    this.#scrollToSelection();
  }

  /** Selects some words and brings them into view. */
  showWords({ from, to }: { from: number; to: number }): void {
    this.apply(this.state.tr.setSelection(TextSelection.create(this.doc, from, to)));
    this.#scrollToSelection('center');
  }

  /** Puts the cursor where a tone note starts. */
  goToTone(id: string): void {
    const tone = listTones(this.doc).find((one) => one.id === id);
    if (tone) this.apply(this.state.tr.setSelection(TextSelection.create(this.doc, tone.from)));
  }

  /** Lights up some lines and brings them into view, without moving your cursor. */
  light(ids: string[]): void {
    this.apply(setSpotlight(this.state, ids));
    this.view.dom.querySelector('.spotlight')?.scrollIntoView({ block: 'center' });
  }

  /** Fades every scene that isn't in a storyline. Null brings them all back. */
  follow(storyline: string | null): void {
    this.apply(setFollowed(this.state, storyline));
  }

  /** Brings your place into view when a script opens. False when that's just the first line. */
  showCursor(): boolean {
    const { $head } = this.state.selection;
    if ($head.pos <= Selection.atStart(this.doc).from) return false;
    const line = this.view.nodeDOM($head.before());
    if (line instanceof HTMLElement) line.scrollIntoView({ block: 'center' });
    return true;
  }

  /** Scrolls just far enough to show the cursor, if it's out of view. */
  keepInView(): void {
    this.view.dispatch(this.state.tr.scrollIntoView());
  }

  /** The line at the top of what's in view, and how far down it is. Null when the script isn't showing. */
  get topLine(): TopLine | null {
    const desk = this.view.dom.closest('.desk');
    if (!desk?.clientHeight) return null;
    const { left, width } = this.view.dom.getBoundingClientRect();
    const { top } = desk.getBoundingClientRect();
    const found = this.view.posAtCoords({ left: left + width / 2, top: top + 20 });
    if (!found) return null;
    const $at = this.doc.resolve(found.pos);
    const pos = $at.depth > 0 ? $at.before() : $at.pos;
    const id = this.doc.nodeAt(pos)?.attrs.id;
    const element = this.view.nodeDOM(pos);
    return id && element instanceof HTMLElement ? { id, down: element.getBoundingClientRect().top - top } : null;
  }

  /** Scrolls until that line's the same way down again. */
  keepTopLine({ id, down }: TopLine): void {
    const desk = this.view.dom.closest('.desk');
    const found = this.#find(id);
    const element = found && this.view.nodeDOM(found.pos);
    if (desk && element instanceof HTMLElement) desk.scrollTop += element.getBoundingClientRect().top - desk.getBoundingClientRect().top - down;
  }

  #scrollToSelection(block: ScrollLogicalPosition = 'start'): void {
    const { selection } = this.state;
    const pos = selection instanceof NodeSelection ? selection.from : selection.$head.before();
    const element = this.view.nodeDOM(pos);
    if (element instanceof HTMLElement) element.scrollIntoView({ block });
  }

  search(search: Search | null): void {
    this.apply(setSearch(this.state, search));
  }

  selectMatch(direction: 1 | -1): boolean {
    return this.apply(selectMatch(this.state, direction));
  }

  setSpelling(change: { isOn?: boolean; words?: string[]; dictionary?: Preferences['dictionary'] }): void {
    if (change.dictionary) this.#speller.use(change.dictionary);
    this.apply(changeSpelling(this.state, change));
  }

  suggestSpellings(word: string): Promise<string[]> {
    return this.#speller.suggest(word);
  }

  replaceText(from: number, to: number, text: string): void {
    this.apply(this.state.tr.insertText(text, from, to));
  }

  close(): void {
    clearTimeout(this.#settling);
    this.#speller.stop();
    this.view.destroy();
  }
}

function withoutEnter(bindings: Record<string, EditorCommand>): Record<string, EditorCommand> {
  const { Enter: _enter, ...others } = bindings;
  return others;
}

function describe(state: EditorState, before: ScriptSnapshot | null): ScriptSnapshot {
  const { doc, selection } = state;
  const isSameDoc = before?.doc === doc;
  const scenes = isSameDoc ? before.scenes : listScenes(doc);
  const layout = layoutOf(state);
  const line = currentLine(state);
  // An omitted scene is selected as a whole, and its far end already belongs to the next scene.
  const place = selection instanceof NodeSelection ? selection.from : selection.head;
  const marksHere = state.storedMarks ?? selection.$head.marks();
  const has = (mark: MarkName) =>
    selection.empty
      ? schema.marks[mark].isInSet(marksHere) !== undefined
      : doc.rangeHasMark(selection.from, selection.to, schema.marks[mark]);
  return {
    doc,
    settings: settingsOf(doc),
    layout,
    scenes,
    scene: sceneAt(scenes, place),
    page: layout.pageAt(place),
    element: line && choiceFor(lineOf(line.node).type, lineOf(line.node).vo),
    marks: { bold: has('bold'), italic: has('italic'), underline: has('underline') },
    suggestions: suggestionsIn(state),
    offer: offerIn(state),
    find: findStateOf(state),
  };
}

/** Whether a change is you writing, instead of something being pasted, dropped, cut or undone. */
const isTyping = (tr: Transaction) => !isHistoryTransaction(tr) && !['paste', 'drop', 'cut'].includes(tr.getMeta('uiEvent'));

const linesIn = (text: string) => text.split(/\r\n?|\n/).map((part) => part.trimEnd());

/** Looks at several lines of plain text that have just gone in. Null when there's nothing to format. */
function readPaste({ doc, selection }: EditorState, from: number, text: string): Pasted | null {
  const lines = linesIn(text);
  const ids: string[] = [];
  const to = selection.head;
  doc.nodesBetween(from, to, (node) => {
    if (node.type.name === 'line') ids.push(node.attrs.id);
  });
  const words = lines.flatMap((line, index) => (line.trim() ? [index] : []));
  if (words.length < 2 || words.length !== ids.length) return null;
  // Blank lines aren't kept, but they say a lot about what belongs together.
  const spaced = new Set(ids.filter((_id, index) => index > 0 && words[index]! - words[index - 1]! > 1));
  const pasted = { from, to, spaced };
  const isRough = shape(readNotes(doc, from, to, pasted), {}).some(
    ({ isChange, finding }) => isChange || finding.confidence === 'unsure',
  );
  return isRough ? pasted : null;
}

/** Each line of plain text becomes a line in the script. Only INT. and EXT. are recognised. */
function parsePlainText(text: string, $at: ResolvedPos): Slice {
  const isInsideLine = $at.parent.type.name === 'line';
  const lines = linesIn(text).filter((part) => part.trim());
  if (lines.length === 1 && isInsideLine) {
    // In the middle of words linked to a shot, it's part of them.
    const links = $at.marks().filter(({ type }) => type === schema.marks.shot);
    return new Slice(Fragment.from(schema.text(lines[0]!, links)), 0, 0);
  }
  const nodes = lines.map((part) =>
    newLine(headingPrefix.test(part) ? 'scene' : 'action', part.replaceAll('\t', ' ')),
  );
  return new Slice(Fragment.from(nodes), isInsideLine ? 1 : 0, isInsideLine ? 1 : 0);
}

/** Typewriter mode: the page moves, and the line you're on stays in the middle. */
function centreCursor(view: EditorView): boolean {
  const scroller = view.dom.closest('.desk');
  if (!scroller) return false;
  const cursor = view.coordsAtPos(view.state.selection.head);
  const { top, height } = scroller.getBoundingClientRect();
  scroller.scrollTop += (cursor.top + cursor.bottom) / 2 - (top + height * 0.45);
  return true;
}
