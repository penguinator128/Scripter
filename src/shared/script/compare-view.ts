import type { ComparedRow, ComparedScene, Comparison } from './compare';
import { isSpeech } from './elements';

/** Something to draw when you're looking at what's changed. */
export type Entry =
  /** Says that a scene is new, gone or somewhere else. */
  | { kind: 'scene'; key: string; scene: ComparedScene }
  | { kind: 'row'; key: string; scene: ComparedScene; row: ComparedRow }
  /** Lines that are the same in both, folded away until you want them. */
  | { kind: 'fold'; key: string; rows: Extract<Entry, { kind: 'row' }>[]; label: string };

/** How many lines to show on each side of a change, so it's clear where it is. */
const around = 2;
/** Fewer lines than this aren't worth hiding. */
const fewest = 3;

/** Whether each row is worth showing: anything that's changed, and enough around it to follow. */
function shownIn({ kind, rows }: ComparedScene): boolean[] {
  const shown = rows.map(() => false);
  if (kind === 'same') return shown;
  rows.forEach((row, index) => {
    if (row.line.type === 'scene') shown[index] = true;
    if (row.kind === 'same') return;
    for (let near = Math.max(0, index - around); near <= Math.min(rows.length - 1, index + around); near++) shown[near] = true;
    // Whoever's speaking.
    let name = index;
    while (name > 0 && isSpeech(rows[name]!.line.type)) name--;
    if (rows[name]!.line.type === 'character') shown[name] = true;
  });
  return shown;
}

const plural = (count: number, one: string) => `${count.toLocaleString('en-AU')} ${one}${count === 1 ? '' : 's'}`;

function labelFor(rows: Extract<Entry, { kind: 'row' }>[]): string {
  const whole = [...new Set(rows.map(({ scene }) => scene))].filter(({ kind, newer }) => kind === 'same' && newer);
  const inside = new Set(whole);
  const lines = rows.filter(({ scene }) => !inside.has(scene)).length;
  if (whole.length === 0) return `${plural(lines, 'line')} the same`;
  const [first, last] = [whole[0]!.newer!.number, whole.at(-1)!.newer!.number];
  const scenes = whole.length === 1 ? `cene ${first}` : `cenes ${first} ${whole.length === 2 ? 'and' : 'to'} ${last}`;
  if (lines > 0) return `${plural(lines, 'line')} and s${scenes} are the same`;
  return `S${scenes} ${whole.length === 1 ? 'is' : 'are'} the same`;
}

/** What to draw, in order, with whatever's the same in both folded away. */
export function entriesOf({ scenes }: Comparison, isEverything = false): Entry[] {
  const entries: Entry[] = [];
  let hidden: Extract<Entry, { kind: 'row' }>[] = [];
  const fold = () => {
    if (hidden.length < fewest) entries.push(...hidden);
    else entries.push({ kind: 'fold', key: `fold ${hidden[0]!.key}`, rows: hidden, label: labelFor(hidden) });
    hidden = [];
  };
  scenes.forEach((scene, at) => {
    if (scene.kind !== 'same' && scene.kind !== 'changed') {
      fold();
      entries.push({ kind: 'scene', key: `scene ${at}`, scene });
    }
    const shown = shownIn(scene);
    scene.rows.forEach((row, index) => {
      const entry = { kind: 'row', key: `${row.kind} ${row.line.id}`, scene, row } as const;
      if (!isEverything && !shown[index]) return void hidden.push(entry);
      fold();
      entries.push(entry);
    });
  });
  fold();
  return entries;
}

/**
 * The lines a change is about in each script, by ID. When it's only in one of them, the other one has
 * the last line above it that they share.
 */
export function placesOf({ scenes }: Comparison, change: number): { older: string[]; newer: string[] } {
  const above: { older: string[]; newer: string[] } = { older: [], newer: [] };
  for (const { rows, change: move, older, newer } of scenes) {
    if (move === change && older && newer) return { older: [older.id], newer: [newer.id] };
    if (!rows.some((row) => row.change === change)) {
      for (const { kind, line, partner } of rows) {
        if (kind !== 'removed') above.newer = [line.id];
        if (kind !== 'added') above.older = [(kind === 'same' ? partner! : line).id];
      }
      continue;
    }
    const lines = (kind: ComparedRow['kind']) => rows.filter((row) => row.change === change && row.kind === kind).map(({ line }) => line.id);
    const [removed, added] = [lines('removed'), lines('added')];
    const last = rows.slice(0, rows.findIndex((row) => row.change === change)).findLast(({ kind }) => kind === 'same');
    return {
      older: removed.length > 0 ? removed : last ? [last.partner!.id] : above.older,
      newer: added.length > 0 ? added : last ? [last.line.id] : above.newer,
    };
  }
  return above;
}

/** Whether anything about the line itself has changed, not only which side of the page it's on. */
const isRewritten = ({ line, partner, pieces }: ComparedRow) =>
  partner !== null && (pieces.some(({ isChanged }) => isChanged) || line.type !== partner.type || line.tones.join() !== partner.tones.join() || partner.text !== line.text);

/**
 * What can be brought back in a scene, by the row it starts at. Everything someone said comes back
 * together, name and all, and so does dual dialogue. Anything else comes back a line at a time.
 */
export function bringBackable({ kind, rows }: ComparedScene): Map<ComparedRow, ComparedRow[]> {
  const found = new Map<ComparedRow, ComparedRow[]>();
  if (kind === 'removed') return found;
  for (let index = 0; index < rows.length; ) {
    const row = rows[index]!;
    index++;
    if (row.kind !== 'removed') continue;
    if (row.partner) {
      if (isRewritten(row)) found.set(row, [row]);
      continue;
    }
    const unit = [row];
    const { half } = row.line;
    let isRight = half === 'right';
    while (row.line.type === 'character') {
      const next = rows[index];
      if (next?.kind !== 'removed' || next.partner) break;
      const startsRight = half === 'left' && !isRight && next.line.half === 'right' && next.line.type === 'character';
      if (!startsRight && !(isSpeech(next.line.type) && next.line.half === (isRight ? 'right' : half))) break;
      isRight ||= startsRight;
      unit.push(next);
      index++;
    }
    found.set(row, unit);
  }
  return found;
}
