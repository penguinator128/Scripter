import { lineOf, settingsOf } from '../shared/script/schema';
import { newSticky, type Sticky, type StickyColour, stickyColours } from '../shared/script/stickies';
import { stickyPalette } from '../shared/script/sticky-colours';
import type { App } from './app';
import type { MenuChoice } from './components/PopupMenu';
import {
  addSticky, changeSticky, highlight, highlightAt, type Pointed, pointArrow, removeArrow, removeSticky, selectedWords,
} from './editor/sticky-commands';
import type { Session } from './session';

export const stickyColourNames: Record<StickyColour, string> = {
  yellow: 'Yellow', orange: 'Orange', pink: 'Pink', purple: 'Purple', blue: 'Blue', green: 'Green',
};

const find = ({ editor }: Session, id: string) => settingsOf(editor.doc).stickies.find((one) => one.id === id);

/** Adds a note, ready to write in. */
export function addNote(app: App, session: Session, part: Pick<Sticky, 'line'> & Partial<Sticky>, pointed?: Pointed): void {
  const { editor } = session;
  const sticky = newSticky({ colour: app.preferences.value.noteColour, ...part });
  app.isFocused.set(false);
  if (!app.preferences.value.showNotes) app.changePreferences({ showNotes: true });
  editor.apply(addSticky(editor.state, sticky, pointed));
  writeNote(session, sticky.id);
  session.stickyToShow.set(sticky.id);
}

/** Adds one beside the line you're on, pointing at whatever you've selected. */
export function addNoteHere(app: App, session: Session): void {
  const { editor } = session;
  const { doc, selection } = editor.state;
  const pointed = selectedWords(editor.state) ?? undefined;
  const line = pointed ? lineOf(doc.resolve(pointed.from).parent).id : (editor.place?.line ?? doc.nodeAt(selection.from)?.attrs.id);
  // A little higher than the line, so an arrow to it goes straight across.
  if (line) addNote(app, session, { line, down: -8 }, pointed);
}

/** Puts the cursor in a note. */
export function writeNote(session: Session, id: string, at: number | null = null): void {
  session.inspect({ kind: 'sticky', id });
  session.stickyWriting.set({ id, at });
}

export function changeNote({ editor }: Session, id: string, part: Partial<Sticky>): void {
  editor.apply(changeSticky(editor.state, id, part));
}

/** The next note you add is this colour too. */
export function colourNote(app: App, session: Session, id: string, colour: StickyColour): void {
  app.changePreferences({ noteColour: colour });
  changeNote(session, id, { colour });
}

/** Folding a note stops you writing in it, because that's what keeps it open. */
export function foldNote(session: Session, { id, isFolded }: Sticky): void {
  if (session.stickyWriting.value?.id === id) session.stickyWriting.set(null);
  changeNote(session, id, { isFolded: !isFolded });
}

export function deleteNote(app: App, session: Session, id: string): void {
  const { editor } = session;
  session.finishTyping();
  if (!editor.apply(removeSticky(editor.state, id))) return;
  session.inspect({ kind: 'cursor' });
  editor.focus();
  app.sayWithUndo('Note deleted.', session);
}

/** Points a note at whatever's selected in the script. */
export function pointAtSelection(app: App, session: Session, id: string): void {
  const { editor } = session;
  const pointed = selectedWords(editor.state);
  if (!pointed) return app.say('Select some of the script first, and then choose this again.');
  pointNote(session, id, null, pointed);
}

/** Points an arrow at some of the script. A new one takes the place of one that's lost what it was pointing at. */
export function pointNote({ editor }: Session, id: string, arrow: string | null, pointed: Pointed, part: Partial<Sticky> = {}): void {
  const lost = settingsOf(editor.doc).stickies.find((one) => one.id === id)?.arrows.find((one) => one.lost !== null);
  editor.apply(pointArrow(editor.state, id, arrow ?? lost?.id ?? null, pointed, part));
}

export function removeArrowFrom({ editor }: Session, id: string, arrow: string): void {
  editor.apply(removeArrow(editor.state, id, arrow));
}

/** What you can do with a note, besides writing in it. */
export function noteMenu(app: App, session: Session, id: string): MenuChoice[] {
  const sticky = find(session, id);
  if (!sticky) return [];
  return [
    {
      name: 'Colour',
      choices: stickyColours.map((colour) => ({
        name: stickyColourNames[colour], colour: stickyPalette[colour].dot, isTicked: sticky.colour === colour,
        run: () => colourNote(app, session, id, colour),
      })),
    },
    { name: 'Point at What’s Selected', isOff: !selectedWords(session.editor.state), run: () => pointAtSelection(app, session, id) },
    { name: 'Folded', separate: true, isTicked: sticky.isFolded, run: () => foldNote(session, sticky) },
    { name: 'Done', isTicked: sticky.isDone, run: () => changeNote(session, id, { isDone: !sticky.isDone }) },
    { name: 'Delete Note', separate: true, run: () => deleteNote(app, session, id) },
  ];
}

/** Colours in what's selected, or the word you're in. The colour's ready to use again. */
export function highlightWith(app: App, session: Session, colour: StickyColour | null): void {
  const { editor } = session;
  const { showNotes } = app.preferences.value;
  if (colour) app.changePreferences({ highlightColour: colour, ...(!showNotes && { showNotes: true }) });
  if (!editor.apply(highlight(editor.state, colour)) && colour) app.say('Select some of the script first, or click in a word.');
  editor.focus();
}

/** The highlighter's colours. Your last one's ticked, so Enter uses it again. */
export function highlightMenu(app: App, session: Session): MenuChoice[] {
  const now = highlightAt(session.editor.state);
  const ticked = now?.colour ?? app.preferences.value.highlightColour;
  return [
    ...stickyColours.map((colour) => ({
      name: stickyColourNames[colour], colour: stickyPalette[colour].dot, isTicked: colour === ticked,
      run: () => highlightWith(app, session, colour),
    })),
    { name: 'No Highlight', separate: true, run: () => highlightWith(app, session, null) },
  ];
}
