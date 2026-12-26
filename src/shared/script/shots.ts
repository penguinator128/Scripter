import type { Node } from 'prosemirror-model';
import { readShot } from '../cleanup/shot-words';
import { addTimes } from '../time';
import { eachLine, findNode, listScenes, type Scene } from './scenes';
import { lineOf, settingsOf, textOf } from './schema';
import {
  type OwnColumn, type ShotCells, type ShotColumn, shotColours, type ShotField, fieldNames, type ShotList, type ShotRow,
} from './shot-list';
import { linkedWords, type LinkedWords, linksInLine } from './shot-links';

// The shot list is built from the shots in your script. Anything you type into it is kept beside
// that, never mixed in, so the script can change without replacing your words.

export interface Shot extends Omit<ShotRow, 'colour'> {
  /** What's shown in each box. */
  cells: ShotCells;
  /** What the script says, for the boxes it can fill in. */
  written: ShotCells;
  /** Null when it was added by hand, or its line has gone. */
  line: string | null;
  /** Where it is in the script. Null until it's placed. */
  place: Place | null;
  /** The scene it's in, going by where it starts. */
  sceneId: string | null;
  /** The words that happen at the same time. */
  words: LinkedWords[];
  /** How many lines of dialogue it covers that aren't linked to it. */
  coversMore: number;
  /** Its colour in the script and on the list. */
  colour: string;
  /** The script has changed since you filled something in. */
  hasUpdate: boolean;
  /** Its line isn't in the script any more. */
  isGone: boolean;
  /** Its scene is omitted. It comes back when the scene does. */
  isOmitted: boolean;
}

/** The part of the script a shot covers, in whole lines. */
export interface Place {
  first: string;
  last: string;
  /** Where the first line starts, and where the last one ends. */
  from: number;
  to: number;
  /** How many lines that is. */
  lines: number;
}

export const newShot = (id: string): ShotRow => ({ id, isOwn: true, edits: {}, seen: '', isDone: false, number: '' });

interface ShotLine {
  id: string;
  text: string;
  scene: Scene | undefined;
}

/** The lines you've written or marked as a Shot. There are never any others. */
export function shotLines(doc: Node, scenes: Scene[]): ShotLine[] {
  const lines: ShotLine[] = [];
  doc.forEach((node, pos) => {
    if (node.type.name !== 'line' || lineOf(node).type !== 'shot' || !textOf(node).trim()) return;
    lines.push({ id: lineOf(node).id, text: textOf(node), scene: scenes.findLast(({ from }) => from <= pos) });
  });
  return lines;
}

/** Every line in the script that isn't in an omitted scene, in order. */
export function linesIn(doc: Node): { id: string; from: number; to: number; node: Node }[] {
  const lines: { id: string; from: number; to: number; node: Node }[] = [];
  eachLine(doc, (node, from) => lines.push({ id: lineOf(node).id, from, to: from + node.nodeSize, node }));
  return lines;
}

/** Whether something's said in a line, and it isn't linked to this shot. */
export const couldLink = (line: Node, shot: string): boolean =>
  lineOf(line).type === 'dialogue' && textOf(line).trim() !== '' && !linksInLine(line).some(({ id }) => id === shot);

/**
 * When a line's added in the middle of what a shot covers, the shot covers that too. So does the
 * second half of its last line, if you split it. Null when there's nothing to add.
 */
export function coverNewLines(before: Node, after: Node): ShotList | null {
  const { shotList: list } = settingsOf(after);
  // Typing in a line never adds one, so nearly every change stops here.
  if (before.childCount === after.childCount || !list.rows.some(({ covers }) => covers?.length)) return null;
  const old = new Set(linesIn(before).map(({ id }) => id));
  const lines = linesIn(after);
  const isNew = (index: number) => lines[index] !== undefined && !old.has(lines[index]!.id);
  if (!lines.some((_line, index) => isNew(index))) return null;
  const at = new Map(lines.map(({ id }, index) => [id, index]));
  const textAt = (doc: Node, id: string) => doc.textContent && textOf(findNode(doc, id)!.node);
  let hasMore = false;
  const rows = list.rows.map((row) => {
    const found = (row.covers ?? []).flatMap((id) => at.get(id) ?? []);
    if (found.length === 0) return row;
    let last = Math.max(...found);
    const more = lines.slice(Math.min(...found), last).flatMap(({ id }) => (old.has(id) ? [] : [id]));
    const { id } = lines[last]!;
    while (isNew(last + 1) && old.has(id)) {
      const half = lines[++last]!.id;
      const words = textAt(after, half).trim();
      if (!words || !textAt(before, id).trimEnd().endsWith(words) || textAt(after, id).includes(words)) break;
      more.push(half);
    }
    if (more.length === 0) return row;
    hasMore = true;
    return { ...row, covers: [...row.covers!, ...more] };
  });
  return hasMore ? { ...list, rows } : null;
}

/** The lines kept inside omitted scenes. */
function omittedLines(doc: Node): Set<string> {
  const ids = new Set<string>();
  const look = (node: { attrs?: { id?: string }; content?: object[] }) => {
    if (node.attrs?.id) ids.add(node.attrs.id);
    node.content?.forEach(look);
  };
  doc.forEach((node) => {
    if (node.type.name === 'omitted') (node.attrs.lines as object[]).forEach(look);
  });
  return ids;
}

const blank = Object.fromEntries(fieldNames.map((key) => [key, ''])) as Record<ShotField, string>;

const sceneName = ({ number, heading }: Scene) => `${number} ${heading}`.trim();

/** The heading a shot goes under. */
export function nameOfScene({ sceneId, cells, edits, place, isOmitted }: Shot, scenes: Scene[]): string {
  const scene = scenes.find(({ id }) => id === sceneId);
  if (edits.scene === undefined && scene) return `${scene.number}. ${scene.heading || 'Untitled scene'}`;
  if (cells.scene) return cells.scene;
  return isOmitted ? 'In an omitted scene' : place ? 'Before the first scene' : 'Not placed yet';
}

/** What the script knows about a shot by where it is. */
const saysAbout = (scene: Scene | undefined): Partial<ShotCells> =>
  scene ? { scene: sceneName(scene), location: scene.location } : {};

/** Whether the shots and the words linked to them can't have changed, which is so for nearly everything you type. */
export function hasSameShots(before: Node, after: Node): boolean {
  if (before.attrs !== after.attrs || before.childCount !== after.childCount) return false;
  for (let index = 0; index < after.childCount; index++) {
    const [was, is] = [before.child(index), after.child(index)];
    if (was === is) continue;
    if (is.type.name !== 'line' || !is.sameMarkup(was) || lineOf(is).type === 'shot') return false;
    if (linksInLine(was).length > 0 || linksInLine(is).length > 0) return false;
  }
  return true;
}

const gathered = new WeakMap<Node, Shot[]>();

/** The shots in a script, put together once however many panels ask. */
export function shotsIn(doc: Node, scenes?: Scene[]): Shot[] {
  let shots = gathered.get(doc);
  if (!shots) gathered.set(doc, (shots = gatherShots(doc, scenes ?? listScenes(doc), settingsOf(doc).shotList)));
  return shots;
}

/** Puts the script and everything you've typed together, in the order they're shown. */
export function gatherShots(doc: Node, scenes: Scene[], list: ShotList): Shot[] {
  const written = shotLines(doc, scenes).filter(({ id }) => !list.removed.includes(id));
  const byId = new Map(written.map((line) => [line.id, line]));
  const kept = new Map(list.rows.map((row) => [row.id, row]));
  const lines = linesIn(doc);
  const at = new Map(lines.map(({ id }, index) => [id, index]));
  const words = linkedWords(doc);
  const omitted = omittedLines(doc);

  const placeOf = (id: string): Place | null => {
    const covers = kept.get(id)?.covers?.filter((line) => at.has(line)) ?? [];
    const found = (covers.length > 0 ? covers : byId.has(id) ? [id] : []).map((line) => at.get(line)!);
    if (found.length === 0) return null;
    const [first, last] = [Math.min(...found), Math.max(...found)];
    const [start, end] = [lines[first]!, lines[last]!];
    return { first: start.id, last: end.id, from: start.from, to: end.to, lines: last - first + 1 };
  };
  const linkable = (id: string, place: Place | null) =>
    place ? lines.slice(at.get(place.first), at.get(place.last)! + 1).filter(({ node }) => couldLink(node, id)).length : 0;
  const places = new Map([...byId.keys(), ...kept.keys()].map((id) => [id, placeOf(id)]));

  const shots = orderOf(list, written.map(({ id }) => id), places).flatMap((id): Shot[] => {
    const line = byId.get(id);
    const { colour, ...row } = kept.get(id) ?? { ...newShot(id), isOwn: false };
    const place = places.get(id) ?? null;
    const scene = place ? scenes.findLast(({ from }) => from <= place.from) : undefined;
    const isOmitted = !place && (row.covers ?? [id]).some((one) => omitted.has(one));
    const isGone = !line && !row.isOwn && !isOmitted;
    const hasDetails = Object.keys(row.edits).length > 0;
    // Once its line's deleted, there's nothing left of a shot you never did anything with.
    if (isGone && !hasDetails && !row.isDone && !row.covers?.length && !words.has(id)) return [];
    const description = line?.text ?? (row.isOwn ? '' : row.seen);
    const says: ShotCells = { ...blank, ...(line && readShot(line.text)), description, ...saysAbout(scene) };
    const cells = { ...says, ...row.edits };
    const shot = {
      ...row,
      cells,
      written: says,
      line: line?.id ?? null,
      place,
      sceneId: scene?.id ?? null,
      words: words.get(id) ?? [],
      coversMore: linkable(id, place),
      colour: colour ?? '',
      hasUpdate: line !== undefined && hasDetails && row.seen !== '' && row.seen !== line.text,
      isGone,
      isOmitted,
    };
    return [shot];
  });
  numberShots(shots, list.isLocked);
  colourShots(shots);
  return shots;
}

/** Your order if you've dragged them about. Otherwise it's the script's, with any that aren't placed at the end. */
function orderOf(list: ShotList, written: string[], places: Map<string, Place | null>): string[] {
  const rows = list.rows.map(({ id }) => id);
  if (!list.isOrdered) {
    const start = (id: string) => places.get(id)?.from ?? Infinity;
    const all = [...new Set([...written, ...rows])];
    return all.sort((a, b) => (start(a) === start(b) ? 0 : start(a) - start(b)));
  }
  // New shots from the script go in after whatever they follow there.
  const order = [...rows];
  written.forEach((id, index) => {
    if (order.includes(id)) return;
    const before = written.slice(0, index).findLast((other) => order.includes(other));
    order.splice(before === undefined ? 0 : order.indexOf(before) + 1, 0, id);
  });
  return order;
}

/** 1, 2, 3, or while the numbers are locked, 2A for a shot added after 2. */
function numberShots(shots: { number: string }[], isLocked: boolean): void {
  if (!isLocked) {
    shots.forEach((shot, index) => (shot.number = String(index + 1)));
    return;
  }
  const taken = new Set(shots.map(({ number }) => number).filter(Boolean));
  let before = '0';
  for (const shot of shots) {
    if (!shot.number) {
      const [, digits] = /^(\d+)/.exec(before) ?? ['', '0'];
      let letter = 0;
      let number: string;
      do number = digits + letters(letter++);
      while (taken.has(number));
      shot.number = number;
      taken.add(number);
    }
    before = shot.number;
  }
}

/** A to Z, then AA, AB and so on. */
function letters(index: number): string {
  const last = String.fromCharCode(65 + (index % 26));
  return index < 26 ? last : letters(Math.floor(index / 26) - 1) + last;
}

const colours = Object.values(shotColours);

/** How many shots on each side should look different. */
const nearby = 3;

/** A colour that isn't one of these. It goes by the shot's ID, so it's the same every time. */
function pickColour(id: string, taken: (string | undefined)[]): string {
  let choice = [...id].reduce((total, letter) => (total * 31 + letter.charCodeAt(0)) % 9973, 7) % colours.length;
  while (taken.includes(colours[choice])) choice = (choice + 1) % colours.length;
  return colours[choice]!;
}

/** Gives each shot without a colour of its own one that's different from the few before it. */
function colourShots(shots: Shot[]): void {
  shots.forEach((shot, index) => {
    shot.colour ||= pickColour(shot.id, shots.slice(Math.max(0, index - nearby), index).map(({ colour }) => colour));
  });
}

/**
 * Shots keep their colours when one's added, moved or taken out beside them, and a new one gets a
 * colour that isn't its neighbours'. Null when that's how it turns out by itself.
 */
export function keepColours(before: Shot[], shots: Shot[], list: ShotList): ShotList | null {
  const were = new Map(before.map(({ id, colour }) => [id, colour]));
  const chosen = new Map(list.rows.map(({ id, colour }) => [id, colour]));
  const known = shots.map(({ id }) => chosen.get(id) ?? were.get(id));
  let next = list;
  shots.forEach(({ id }, index) => {
    const earlier = known.slice(Math.max(0, index - nearby), index);
    const colour = (known[index] ??= pickColour(id, [...earlier, ...known.slice(index + 1, index + 1 + nearby)]));
    if (!chosen.get(id) && colour !== pickColour(id, earlier)) next = colourShot(next, shots, id, colour);
  });
  return next === list ? null : next;
}

/** What's in one box. Your own columns are blank until you write in them. */
export const cellOf = ({ cells }: Pick<Shot, 'cells'>, column: ShotColumn): string => cells[column as ShotField] ?? '';

/** Setting up and filming, added together, in seconds. */
export const totalTime = ({ cells }: Pick<Shot, 'cells'>): number | null => addTimes([cells.setup, cells.time]);

const rowOf = ({ id, isOwn, edits, seen, isDone, number, covers }: Shot, { isLocked, rows }: ShotList): ShotRow => {
  const colour = rows.find((row) => row.id === id)?.colour;
  return { id, isOwn, edits, seen, isDone, number: isLocked ? number : '', ...(covers && { covers }), ...(colour && { colour }) };
};

const textIn = (shot: Shot) => (shot.line ? shot.written.description : shot.seen);

/** Changes one shot's own details, without fixing the order of the others. */
function changeRow(list: ShotList, shots: Shot[], id: string, change: (shot: Shot) => Partial<ShotRow>): ShotList {
  const shot = shots.find((one) => one.id === id);
  if (!shot) return list;
  const changed = { ...rowOf(shot, list), ...change(shot) };
  if (list.isOrdered || list.isLocked) {
    return { ...list, rows: shots.map((one) => (one.id === id ? changed : rowOf(one, list))) };
  }
  const rows = list.rows.some((row) => row.id === id)
    ? list.rows.map((row) => (row.id === id ? changed : row))
    : [...list.rows, changed];
  return { ...list, rows };
}

export function changeCell(list: ShotList, shots: Shot[], id: string, column: ShotColumn, value: string): ShotList {
  return changeCells(list, shots, id, { [column]: value });
}

export function changeCells(list: ShotList, shots: Shot[], id: string, values: Partial<ShotCells>): ShotList {
  const shot = shots.find((one) => one.id === id);
  const changed = Object.entries(values).filter(([column, value]) => shot && cellOf(shot, column as ShotColumn) !== value);
  if (!shot || changed.length === 0) return list;
  const edits: Record<string, string | undefined> = { ...shot.edits, ...Object.fromEntries(changed) };
  for (const [column, value] of changed) {
    // Typing the script's own words back in means it isn't an edit any more.
    if (value === (shot.written[column as ShotField] ?? '')) delete edits[column];
  }
  return changeRow(list, shots, id, () => ({ edits, seen: shot.hasUpdate ? shot.seen : textIn(shot) }));
}

export const tickShot = (list: ShotList, shots: Shot[], id: string, isDone: boolean): ShotList =>
  changeRow(list, shots, id, (shot) => ({ isDone, seen: shot.seen || textIn(shot) }));

export const colourShot = (list: ShotList, shots: Shot[], id: string, colour: string): ShotList =>
  changeRow(list, shots, id, (shot) => ({ colour, seen: shot.seen || textIn(shot) }));

/** Says which lines a shot covers. None takes one you've added off the script. */
export const placeShot = (list: ShotList, shots: Shot[], id: string, covers: string[]): ShotList =>
  changeRow(list, shots, id, (shot) => ({ covers, seen: shot.seen || textIn(shot) }));

/** What the script can fill in by itself. */
const fromScript: ShotColumn[] = ['description', 'size', 'angle', 'movement', 'scene', 'location'];

/** After the script changes: take its words, or keep yours. */
export function settleUpdate(list: ShotList, shots: Shot[], id: string, takeScript: boolean): ShotList {
  return changeRow(list, shots, id, (shot) => {
    const edits: Record<string, string | undefined> = { ...shot.edits };
    if (takeScript) for (const column of fromScript) delete edits[column];
    return { edits, seen: textIn(shot) };
  });
}

/** Keeps every shot just where it is, so one can be added or moved. */
const fixOrder = (list: ShotList, shots: Shot[]): ShotList => ({
  ...list,
  isOrdered: true,
  rows: shots.map((shot) => ({ ...rowOf(shot, list), seen: shot.seen || textIn(shot) })),
});

/** Where a shot goes by itself: after everything that starts before it does, or last if it isn't placed. */
function naturalIndex(shots: Shot[], from: number | null): number {
  if (from === null) return shots.length;
  return shots.findLastIndex(({ place }) => place !== null && place.from <= from) + 1;
}

/** Adds a shot between two others, or wherever its place in the script puts it. */
export function addShot(list: ShotList, shots: Shot[], row: ShotRow, where: number | { from: number | null }): ShotList {
  const index = typeof where === 'number' ? where : naturalIndex(shots, where.from);
  const rows = fixOrder(list, shots).rows.toSpliced(index, 0, { ...row });
  // A locked number is given once, and kept.
  if (list.isLocked) numberShots(rows, true);
  if (typeof where === 'number' || list.isOrdered) return { ...list, isOrdered: true, rows };
  // The script still decides the order, so there's nothing to remember about the others.
  return { ...list, rows: list.isLocked ? rows : [...list.rows, row] };
}

/** Copies a shot, except for whether it's done. */
export function duplicateShot(list: ShotList, shots: Shot[], id: string, newId: string): ShotList {
  const index = shots.findIndex((shot) => shot.id === id);
  const shot = shots[index];
  if (!shot) return list;
  const edits = Object.fromEntries(Object.entries(shot.cells).filter(([, value]) => value)) as Record<string, string>;
  // Where it is says which scene it's in, unless you've written something else.
  for (const key of ['scene', 'location'] as const) if (edits[key] === shot.written[key] && shot.place) delete edits[key];
  const covers = shot.covers ?? (shot.line ? [shot.line] : undefined);
  return addShot(list, shots, { ...newShot(newId), edits, ...(covers && { covers }) }, index + 1);
}

export function moveShot(list: ShotList, shots: Shot[], id: string, beforeId: string | null): ShotList {
  if (id === beforeId) return list;
  const fixed = fixOrder(list, shots);
  const row = fixed.rows.find((one) => one.id === id);
  if (!row) return list;
  const rows = fixed.rows.filter((one) => one !== row);
  const index = rows.findIndex((one) => one.id === beforeId);
  return { ...fixed, rows: rows.toSpliced(index < 0 ? rows.length : index, 0, row) };
}

/** One place earlier or later in the list. */
export function stepShot(list: ShotList, shots: Shot[], id: string, step: 1 | -1): ShotList {
  const index = shots.findIndex((shot) => shot.id === id);
  if (index < 0 || !shots[index + step]) return list;
  return moveShot(list, shots, id, shots[step < 0 ? index - 1 : index + 2]?.id ?? null);
}

export function removeShot(list: ShotList, id: string): ShotList {
  const row = list.rows.find((one) => one.id === id);
  return {
    ...list,
    rows: list.rows.filter((one) => one !== row),
    removed: row?.isOwn ? list.removed : [...list.removed, id],
  };
}

export function lockShots(list: ShotList, shots: Shot[], isLocked: boolean): ShotList {
  const next = { ...list, isLocked };
  return { ...next, rows: shots.map((shot) => ({ ...rowOf(shot, next), seen: shot.seen || textIn(shot) })) };
}

/** Back to the order the script has them in. Shots that aren't placed go at the end. */
export const useScriptOrder = (list: ShotList): ShotList => ({ ...list, isOrdered: false });

/** Takes a column of yours away for good, along with everything in it. */
export const deleteColumn = (list: ShotList, key: OwnColumn): ShotList => ({
  ...list,
  columns: list.columns.filter((column) => column.key !== key),
  rows: list.rows.map((row) => {
    const { [key]: _gone, ...edits } = row.edits;
    return { ...row, edits };
  }),
});
