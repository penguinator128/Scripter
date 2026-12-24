import type { PanelName } from '../shared/panels';
import {
  type Column, columnsIn, isOwnColumn, saveColumns, type ShotColumn, shotColours, type ShotField, shotFields, type ShotList,
} from '../shared/script/shot-list';
import {
  cellOf, changeCell, colourShot, duplicateShot, placeShot, type Shot, shotsIn, stepShot,
} from '../shared/script/shots';
import type { Speech } from '../shared/script/speeches';
import { newId } from '../shared/id';
import type { App } from './app';
import { formatCount } from './components/format';
import type { MenuChoice } from './components/PopupMenu';
import {
  areLinked, changeShots, deleteShot, dialogueToLink, linesHere, linkWords, makeShot, unlinkWords, type Words, wordsIn, wordsToLink,
} from './editor/shot-commands';
import type { Session } from './session';

// What you can do with a shot. The shot list, storyboard, Inspector and script all use these, so it
// works the same everywhere.

/** A shot as it is right now. Panels don't draw again for every letter you type, so what they hold can be a little old. */
export const shotNow = ({ editor }: Session, id: string): Shot | undefined => shotsIn(editor.doc).find((shot) => shot.id === id);

export const changeShotList = ({ editor }: Session, make: (list: ShotList, shots: Shot[]) => ShotList): boolean =>
  editor.apply(changeShots(editor.state, make));

export const fillIn = (session: Session, id: string, column: ShotColumn, value: string) =>
  changeShotList(session, (list, shots) => changeCell(list, shots, id, column, value));

export const changeColumns = (session: Session, make: (columns: Column[]) => Column[]) =>
  changeShotList(session, (list) => ({ ...list, columns: saveColumns(make(columnsIn(list.columns))) }));

export const shorten = (text: string, most = 40) => (text.length > most ? `${text.slice(0, most - 2).trim()}…` : text);

/** A few words to know a shot by. */
export const shotName = ({ number, cells }: Pick<Shot, 'number' | 'cells'>): string =>
  [number, shorten(cells.description || cells.size)].filter(Boolean).join(' · ');

/** Writes something of your own in a drop-down, and offers it from then on. */
export function chooseOwn(app: App, session: Session, id: string, column: Column, value: string): void {
  const words = value.trim();
  const { key } = column;
  if (isOwnColumn(key)) {
    changeShotList(session, (list, shots) => {
      const next = changeCell(list, shots, id, key, words);
      return words ? { ...next, columns: withChoice(next, key, words) } : next;
    });
    return;
  }
  fillIn(session, id, key, words);
  rememberChoice(app, key, words);
}

/** Offers something you've written in one of Scripter's own drop-downs from then on, in every film. */
export function rememberChoice(app: App, key: ShotField, words: string): void {
  const { shotChoices } = app.preferences.value;
  const known = [...(shotFields[key].choices ?? []).map((one) => one.value), ...(shotChoices[key] ?? [])];
  if (!words || known.some((one) => one.toLowerCase() === words.toLowerCase())) return;
  app.changePreferences({ shotChoices: { ...shotChoices, [key]: [...(shotChoices[key] ?? []), words] } });
}

const withChoice = (list: ShotList, key: ShotColumn, value: string) =>
  list.columns.map((column) =>
    column.key === key && !column.choices?.some((one) => one.toLowerCase() === value.toLowerCase())
      ? { ...column, choices: [...(column.choices ?? []), value] }
      : column,
  );

// Adding

/** Puts a new shot in, and shows it ready to be filled in. */
function add(session: Session, options: Parameters<typeof makeShot>[1], panel?: PanelName): string {
  const { change, id } = makeShot(session.editor.state, options);
  session.editor.apply(change);
  session.inspect({ kind: 'shot', id });
  session.shotToShow.set({ id, writeIn: panel });
  return id;
}

/** Adds one beside the line you last clicked. */
export const addShotHere = (session: Session, panel?: PanelName): string =>
  add(session, { covers: linesHere(session.editor.state) }, panel);

/** Adds one just before or after another, beside the same part of the script. */
export function addShotBy(session: Session, id: string, side: 'above' | 'below', panel?: PanelName): void {
  const shots = shotsIn(session.editor.doc);
  const index = shots.findIndex((shot) => shot.id === id);
  if (index < 0) return;
  const { place } = shots[index]!;
  const line = side === 'above' ? place?.first : place?.last;
  add(session, { covers: line ? [line] : [], index: side === 'above' ? index : index + 1 }, panel);
}

/** Adds one while you're in the script, and says where it went. */
export function addShotFromScript(app: App, session: Session, words?: Words[]): void {
  const id = words ? add(session, { words }) : addShotHere(session);
  const { number, place } = shotNow(session, id)!;
  const where = place ? (place.lines > 1 ? 'covers these lines' : 'is beside this line') : 'isn’t placed yet';
  app.say(`Shot ${number} ${where}.${place ? ' Drag either end of its marker to change that.' : ''}`, {
    name: 'Fill It In',
    run: () => {
      app.showPanel('shots');
      session.shotToShow.set({ id, writeIn: 'shots' });
    },
  });
}

// Finding

/** Shows a shot in the Inspector, and in the shot list or storyboard if they're open. */
export function openShot(app: App, session: Session, id: string): void {
  app.inspect({ kind: 'shot', id });
  session.shotToShow.set({ id });
}

/** Goes to where a shot is in the script. */
export function goToShot(app: App, session: Session, id: string): void {
  const place = shotNow(session, id)?.place;
  if (!place) return;
  app.goToLine(place.first);
  session.inspect({ kind: 'shot', id });
}

/** Goes to some words linked to a shot, and selects them. */
export function goToWords(app: App, session: Session, id: string, index: number): void {
  const words = shotNow(session, id)?.words[index];
  if (!words) return;
  session.editor.showWords(words);
  app.backToScript();
  session.inspect({ kind: 'shot', id });
}

// Placing

/** Puts a shot beside the line you last clicked. */
export function placeHere(app: App, session: Session, id: string): void {
  const covers = linesHere(session.editor.state);
  if (covers.length === 0) return app.say('There’s nothing written to put it beside yet.');
  if (changeShotList(session, (list, shots) => placeShot(list, shots, id, covers))) goToShot(app, session, id);
}

export function deleteShotRow(app: App, session: Session, id: string): void {
  const shot = shotNow(session, id);
  if (!shot || !session.editor.apply(deleteShot(session.editor.state, id))) return;
  if (session.inspected.value.kind === 'shot') session.inspect({ kind: 'cursor' });
  app.sayWithUndo(
    shot.isOwn ? `Shot ${shotName(shot)} is deleted.` : `Shot ${shotName(shot)} is off the list. The line in your script hasn’t changed.`,
    session,
  );
}

// Menus

/** Everything you can do with a shot. */
export function shotMenu(app: App, session: Session, id: string, panel?: PanelName): MenuChoice[] {
  const { editor } = session;
  const shots = shotsIn(editor.doc);
  const index = shots.findIndex((one) => one.id === id);
  const shot = shots[index];
  if (!shot) return [];
  const { place, isOwn, colour } = shot;
  const said = dialogueToLink(editor.doc, shot);
  const step = (by: 1 | -1) => () => void changeShotList(session, (list, all) => stepShot(list, all, id, by));
  // Cards go across, and rows go down.
  const [above, below, up, down] =
    panel === 'storyboard' ? ['Before', 'After', 'Earlier', 'Later'] : ['Above', 'Below', 'Up', 'Down'];
  return [
    ...(place ? [{ name: 'Go to It in the Script', run: () => goToShot(app, session, id) }] : []),
    { name: place ? 'Move It to Your Line' : 'Put It Beside Your Line', run: () => placeHere(app, session, id) },
    ...(place && isOwn
      ? [{ name: 'Take It Off the Script', run: () => void changeShotList(session, (list, all) => placeShot(list, all, id, [])) }]
      : []),
    ...(place && !isOwn && place.lines > 1
      ? [{ name: 'Only Its Own Line', run: () => void changeShotList(session, (list, all) => placeShot(list, all, id, [id])) }]
      : []),
    ...(said.length > 0
      ? [
          {
            name: `Link ${formatCount(said.length, 'Line')} of Dialogue It Covers`,
            run: () => void editor.apply(linkWords(editor.state, dialogueToLink(editor.doc, shotNow(session, id)!), id)),
          },
        ]
      : []),
    {
      name: 'Colour',
      choices: Object.entries(shotColours).map(([name, value]) => ({
        name,
        colour: value,
        isTicked: value === colour,
        run: () => void changeShotList(session, (list, all) => colourShot(list, all, id, value)),
      })),
    },
    { name: `Add a Shot ${above}`, separate: true, run: () => addShotBy(session, id, 'above', panel) },
    { name: `Add a Shot ${below}`, run: () => addShotBy(session, id, 'below', panel) },
    { name: 'Duplicate', run: () => duplicate(session, id) },
    { name: `Move ${up}`, separate: true, isOff: index === 0, run: step(-1) },
    { name: `Move ${down}`, isOff: index === shots.length - 1, run: step(1) },
    { name: 'Delete Shot', separate: true, run: () => deleteShotRow(app, session, id) },
  ];
}

function duplicate(session: Session, id: string): void {
  const copy = newId();
  changeShotList(session, (list, shots) => duplicateShot(list, shots, id, copy));
  session.inspect({ kind: 'shot', id: copy });
  session.shotToShow.set({ id: copy });
}

/** The shots you can link the words you're on to. Null when there aren't any words. */
export function linkMenu(app: App, session: Session): { message: string; choices: MenuChoice[] } | null {
  const { editor } = session;
  const { state, doc } = editor;
  const words = wordsToLink(state);
  if (words.length === 0) return null;
  const shots = shotsIn(doc);
  const { scenes } = editor.snapshot.value;
  const sceneId = scenes.findLast(({ from }) => from <= words[0]!.from)?.id ?? null;
  const choice = (shot: Shot): MenuChoice => {
    const isLinked = areLinked(doc, words, shot.id);
    return {
      name: shotName(shot),
      colour: shot.colour,
      isTicked: isLinked,
      detail: shot.place ? undefined : 'Not placed',
      run: () => void editor.apply(isLinked ? unlinkWords(editor.state, shot.id, words) : linkWords(editor.state, words, shot.id)),
    };
  };
  const here = shots.filter((shot) => !shot.place || shot.sceneId === sceneId);
  const others = scenes.flatMap(({ id, number, heading }) => {
    const there = id === sceneId ? [] : shots.filter((shot) => shot.place && shot.sceneId === id);
    return there.length > 0 ? [{ name: shorten(`${number}. ${heading || 'Untitled scene'}`), choices: there.map(choice) }] : [];
  });
  return {
    message: `“${shorten(wordsIn(doc, words))}”`,
    choices: [
      ...here.map(choice),
      { name: 'New Shot', separate: here.length > 0, run: () => addShotFromScript(app, session, wordsToLink(editor.state)) },
      ...(others.length > 0 ? [{ name: 'Other Scenes', choices: others }] : []),
    ],
  };
}

/** What everybody says, to link to a shot from the shot list. */
export function speechMenu(session: Session, id: string, speeches: Speech[]): MenuChoice[] {
  const { editor } = session;
  const shot = shotNow(session, id);
  if (!shot) return [];
  const wordsOf = ({ lines }: Speech): Words[] => {
    const ids = new Set(lines.map((line) => line.id));
    const found: Words[] = [];
    editor.doc.descendants((node, pos) => {
      if (node.type.name === 'line' && ids.has(node.attrs.id)) found.push({ from: pos + 1, to: pos + 1 + node.content.size });
      return node.type.name !== 'line';
    });
    return found;
  };
  const choice = (speech: Speech): MenuChoice => {
    const isLinked = areLinked(editor.doc, wordsOf(speech), id);
    return {
      name: shorten(`${speech.name || 'Somebody'}: ${speech.lines.map(({ text }) => text).join(' ')}`, 56),
      isTicked: isLinked,
      run: () => {
        const words = wordsOf(speech);
        editor.apply(isLinked ? unlinkWords(editor.state, id, words) : linkWords(editor.state, words, id));
      },
    };
  };
  const spoken = speeches.filter(({ lines }) => lines.length > 0);
  const here = spoken.filter(({ scene }) => scene?.id === shot.sceneId);
  const others = new Map<string, Speech[]>();
  for (const speech of spoken) {
    if (here.includes(speech)) continue;
    const name = shorten(speech.scene ? `${speech.scene.number}. ${speech.scene.heading || 'Untitled scene'}` : 'Before the first scene');
    others.set(name, [...(others.get(name) ?? []), speech]);
  }
  const elsewhere = [...others].map(([name, speeches]) => ({ name, choices: speeches.map(choice) }));
  if (here.length === 0) return elsewhere;
  return [...here.map(choice), ...(elsewhere.length > 0 ? [{ name: 'Other Scenes', separate: true, choices: elsewhere }] : [])];
}

/** What's in each box of one column, for a drop-down to offer again. */
export const usedIn = (shots: Shot[], key: ShotColumn): string[] => [...new Set(shots.map((shot) => cellOf(shot, key)))];

/** Whether words are being dragged from the script, which can be dropped on a shot to link them. */
export const isDraggingWords = ({ editor }: Session): boolean => editor.view.dragging !== null;

/** Links whatever's being dragged from the script. It's always what's selected there. */
export function linkDragged({ editor }: Session, id: string): boolean {
  // The words are drawn again once they're linked, so the editor never hears that the drag has ended.
  editor.view.dragging = null;
  return editor.apply(linkWords(editor.state, wordsToLink(editor.state), id));
}
