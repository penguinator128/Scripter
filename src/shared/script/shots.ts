import type { Node } from 'prosemirror-model';
import { readShot } from '../cleanup/shot-words';
import type { Scene } from './scenes';
import { lineOf, textOf } from './schema';
import { type ShotCells, type ShotColumn, shotColumns, type ShotList, type ShotRow } from './shot-list';

// The shot list is built from the shots in your script. Anything you type into it is kept beside
// that, never mixed in, so the script can change without replacing your words.

export interface Shot extends ShotRow {
  /** What's shown in each box. */
  cells: ShotCells;
  /** What the script says, for the boxes it can fill in. */
  written: ShotCells;
  /** Null when it was added by hand, or its line has gone. */
  line: string | null;
  sceneId: string | null;
  /** The script has changed since you filled something in. */
  hasUpdate: boolean;
  isGone: boolean;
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

const blank = Object.fromEntries(Object.keys(shotColumns).map((key) => [key, ''])) as ShotCells;

function written({ text, scene }: ShotLine): ShotCells {
  return {
    ...blank,
    ...readShot(text),
    description: text,
    scene: scene ? `${scene.number} ${scene.heading}`.trim() : '',
    location: scene?.location ?? '',
  };
}

/** Puts the script and everything you've typed together, in the order they're shown. */
export function gatherShots(doc: Node, scenes: Scene[], list: ShotList): Shot[] {
  const lines = shotLines(doc, scenes).filter(({ id }) => !list.removed.includes(id));
  const byId = new Map(lines.map((line) => [line.id, line]));
  const kept = new Map(list.rows.map((row) => [row.id, row]));

  // Starts with your order or the script's, then slots the rest in after whatever they follow.
  const order: string[] = list.isOrdered ? list.rows.map(({ id }) => id) : lines.map(({ id }) => id);
  const others = list.isOrdered ? lines.map(({ id }) => id) : list.rows.map(({ id }) => id);
  others.forEach((id, index) => {
    if (order.includes(id)) return;
    const before = others.slice(0, index).findLast((other) => order.includes(other));
    order.splice(before === undefined ? (list.isOrdered ? 0 : order.length) : order.indexOf(before) + 1, 0, id);
  });

  const shots = order.map((id): Shot => {
    const line = byId.get(id);
    const row = kept.get(id) ?? { id, isOwn: false, edits: {}, seen: '', isDone: false, number: '' };
    const isGone = !line && !row.isOwn;
    const says = line ? written(line) : { ...blank, description: row.isOwn ? '' : row.seen };
    const hasDetails = Object.keys(row.edits).length > 0;
    return {
      ...row,
      cells: { ...says, ...row.edits },
      written: says,
      line: line?.id ?? null,
      sceneId: line?.scene?.id ?? null,
      hasUpdate: line !== undefined && hasDetails && row.seen !== '' && row.seen !== line.text,
      isGone,
    };
  });
  numberShots(shots, list.isLocked);
  return shots;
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

const rowOf = ({ id, isOwn, edits, seen, isDone, number }: Shot, isLocked: boolean): ShotRow => ({
  id,
  isOwn,
  edits,
  seen,
  isDone,
  number: isLocked ? number : '',
});

const textIn = (shot: Shot) => (shot.line ? shot.written.description : shot.seen);

/** Remembers one shot's own details, without fixing the order of the others. */
function keepRow(list: ShotList, shots: Shot[], changed: ShotRow): ShotList {
  if (list.isOrdered || list.isLocked) {
    const rows = shots.map((shot) => (shot.id === changed.id ? { ...changed, number: rowOf(shot, list.isLocked).number } : rowOf(shot, list.isLocked)));
    return { ...list, rows };
  }
  const rows = list.rows.some(({ id }) => id === changed.id)
    ? list.rows.map((row) => (row.id === changed.id ? changed : row))
    : [...list.rows, changed];
  return { ...list, rows };
}

export function changeCell(list: ShotList, shots: Shot[], id: string, column: ShotColumn, value: string): ShotList {
  const shot = shots.find((one) => one.id === id);
  if (!shot || shot.cells[column] === value) return list;
  const edits = { ...shot.edits, [column]: value };
  // Typing the script's own words back in means it isn't an edit any more.
  if (value === shot.written[column]) delete edits[column];
  return keepRow(list, shots, { ...rowOf(shot, false), edits, seen: shot.hasUpdate ? shot.seen : textIn(shot) });
}

export function tickShot(list: ShotList, shots: Shot[], id: string, isDone: boolean): ShotList {
  const shot = shots.find((one) => one.id === id);
  return shot ? keepRow(list, shots, { ...rowOf(shot, false), isDone, seen: shot.seen || textIn(shot) }) : list;
}

/** What the script can fill in by itself. */
const fromScript: ShotColumn[] = ['description', 'size', 'angle', 'movement', 'scene', 'location'];

/** After the script changes: take its words, or keep yours. */
export function settleUpdate(list: ShotList, shots: Shot[], id: string, takeScript: boolean): ShotList {
  const shot = shots.find((one) => one.id === id);
  if (!shot) return list;
  const edits = { ...shot.edits };
  if (takeScript) for (const column of fromScript) delete edits[column];
  return keepRow(list, shots, { ...rowOf(shot, false), edits, seen: textIn(shot) });
}

/** Keeps every shot just where it is, so one can be added or moved. */
const fixOrder = (list: ShotList, shots: Shot[]): ShotList => ({
  ...list,
  isOrdered: true,
  rows: shots.map((shot) => ({ ...rowOf(shot, list.isLocked), seen: shot.seen || textIn(shot) })),
});

export function addShot(list: ShotList, shots: Shot[], row: ShotRow, index: number): ShotList {
  const fixed = fixOrder(list, shots);
  const rows = fixed.rows.toSpliced(index, 0, { ...row });
  // A locked number is given once, and kept.
  if (list.isLocked) numberShots(rows, true);
  return { ...fixed, rows };
}

export function duplicateShot(list: ShotList, shots: Shot[], id: string, newId: string): ShotList {
  const index = shots.findIndex((shot) => shot.id === id);
  const shot = shots[index];
  if (!shot) return list;
  const edits = Object.fromEntries(Object.entries(shot.cells).filter(([, value]) => value));
  return addShot(list, shots, { ...newShot(newId), edits }, index + 1);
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
  const rows = shots.map((shot) => ({ ...rowOf(shot, isLocked), seen: shot.seen || textIn(shot) }));
  return { ...next, rows, isOrdered: list.isOrdered || shots.some(({ isOwn }) => isOwn) };
}

/** Back to the order the script has them in. Shots you added go at the end. */
export const useScriptOrder = (list: ShotList): ShotList => ({ ...list, isOrdered: false });
