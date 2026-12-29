import type { Node } from 'prosemirror-model';
import { printedRunsOf, type Run } from '../convert/inline';
import { type ElementType, isSpeech, voiceoverMark } from './elements';
import { listScenes, type Scene } from './scenes';
import { lineOf } from './schema';
import { listTones } from './tones';

// Finds what's different between two scripts, the way you would: which scenes are new, gone or somewhere
// else, then which lines in each scene, then which words in each line. It only reads. It never changes either.

/** A line from one of the two scripts. */
export interface ComparedLine {
  id: string;
  type: ElementType;
  /** What it says, the way it's printed. */
  text: string;
  runs: Run[];
  /** Tone notes that start in it, such as (getting quieter). */
  tones: string[];
  /** Where it starts in its own script. */
  pos: number;
  /** Which half of dual dialogue it's in. */
  half: 'left' | 'right' | null;
  isOmitted: boolean;
}

/** Some words in one style, and whether they're part of what changed. */
export interface Piece extends Run {
  isChanged: boolean;
}

export interface ComparedRow {
  kind: 'same' | 'added' | 'removed';
  line: ComparedLine;
  /** The line it used to be, or the one it is now, when it's been changed. */
  partner: ComparedLine | null;
  pieces: Piece[];
  /** Which change it belongs to, counted from 0, to go through them one at a time. */
  change: number | null;
}

export interface ComparedScene {
  /**
   * "moved" is a scene that's somewhere else now, whether or not anything in it is different, and "left"
   * is the place it used to be.
   */
  kind: 'same' | 'changed' | 'added' | 'removed' | 'moved' | 'left';
  /** Null for the older script when it's new, and for the newer one when it's gone. Lines before the first heading have neither. */
  older: Scene | null;
  newer: Scene | null;
  rows: ComparedRow[];
  /** For a scene that's moved, which change that is. */
  change: number | null;
}

export interface Comparison {
  scenes: ComparedScene[];
  /** How many changes there are to go through. */
  changes: number;
  lines: { added: number; removed: number; changed: number };
  moved: number;
}

interface Part {
  scene: Scene | null;
  lines: ComparedLine[];
  /** How much of each word it has, to tell how alike two scenes are. */
  words: Words;
}

/** Straight quotes, dashes and single spaces, so how a file was made never looks like a change. */
const plain = (text: string) =>
  text.replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\s?[—–]\s?|\s?--\s?/g, ' - ').replaceAll('…', '...').replace(/[ \t\u00a0]+/g, ' ').trim();

// How alike two pieces of writing are

type Words = { counts: Map<string, number>; total: number };

/** Longer words say more about whether two lines are the same one. */
const worthOf = (word: string) => Math.min(10, word.length);

function wordsOf(text: string): Words {
  const counts = new Map<string, number>();
  let total = 0;
  for (const word of plain(text).toLowerCase().match(/[\p{L}\p{N}]+(?:'[\p{L}]+)?/gu) ?? []) {
    counts.set(word, (counts.get(word) ?? 0) + 1);
    total += worthOf(word);
  }
  return { counts, total };
}

/** From 0, for nothing in common, to 1. */
function alike(one: Words, other: Words): number {
  if (one.total === 0 || other.total === 0) return one.total === other.total ? 1 : 0;
  const [fewer, more] = one.counts.size < other.counts.size ? [one, other] : [other, one];
  let shared = 0;
  for (const [word, count] of fewer.counts) shared += Math.min(count, more.counts.get(word) ?? 0) * worthOf(word);
  return (2 * shared) / (one.total + other.total);
}

// Pairing two lists up in order

/** Neighbours that go together are worth a little more, so pairs stay in tidy runs. */
const together = 0.5;
/** Past this many combinations, there can't be much that's alike, and looking would take too long. */
const mostCells = 2e6;
/** Up to this many, lines that are only partly the same are looked at too. */
const mostLookedAt = 2e5;

/** Pairs up two lists, keeping their order, so that the pairs are worth as much as possible. */
function pairUp(olderCount: number, newerCount: number, worth: (older: number, newer: number) => number): [number, number][] {
  const pairs: [number, number][] = [];
  if (olderCount === 0 || newerCount === 0 || olderCount * newerCount > mostCells) return pairs;
  const width = newerCount + 1;
  /** The most the rest is worth from here, and the most when these two are a pair. */
  const best = new Float64Array((olderCount + 1) * width);
  const paired = new Float64Array((olderCount + 1) * width).fill(-1);
  for (let older = olderCount - 1; older >= 0; older--) {
    for (let newer = newerCount - 1; newer >= 0; newer--) {
      const at = older * width + newer;
      const next = at + width + 1;
      const value = worth(older, newer);
      if (value > 0) paired[at] = value + Math.max(best[next]!, paired[next]! >= 0 ? paired[next]! + together : 0);
      best[at] = Math.max(paired[at]!, best[at + width]!, best[at + 1]!);
    }
  }
  let isAfterPair = false;
  for (let older = 0, newer = 0; older < olderCount && newer < newerCount; ) {
    const at = older * width + newer;
    if (paired[at]! >= 0 && paired[at]! + (isAfterPair ? together : 0) >= best[at]!) {
      pairs.push([older++, newer++]);
      isAfterPair = true;
      continue;
    }
    isAfterPair = false;
    if (best[at + width]! >= best[at + 1]!) older++;
    else newer++;
  }
  return pairs;
}

/** The pairs that are worth the most without any of them crossing. They come in order of the older one. */
function inOrder<Pair extends { older: number; newer: number; worth: number }>(pairs: Pair[]): Pair[] {
  const best: number[] = [];
  const before: number[] = [];
  let last = -1;
  pairs.forEach(({ newer, worth }, index) => {
    best[index] = worth;
    before[index] = -1;
    for (let earlier = 0; earlier < index; earlier++) {
      if (pairs[earlier]!.newer >= newer || best[earlier]! + worth <= best[index]!) continue;
      best[index] = best[earlier]! + worth;
      before[index] = earlier;
    }
    if (last < 0 || best[index]! > best[last]!) last = index;
  });
  const kept: Pair[] = [];
  for (let index = last; index >= 0; index = before[index]!) kept.push(pairs[index]!);
  return kept.reverse();
}

// Lines

const keys = new WeakMap<ComparedLine, string>();
const lineWords = new WeakMap<ComparedLine, Words>();
const remember = <Value>(known: WeakMap<ComparedLine, Value>, line: ComparedLine, make: () => Value): Value => {
  let value = known.get(line);
  if (value === undefined) known.set(line, (value = make()));
  return value;
};
const styleOf = ({ bold, italic, underline }: Run) => `${Number(bold)}${Number(italic)}${Number(underline)}`;
const isPlain = (runs: Run[]) => runs.every((run) => styleOf(run) === '000');
/** Two lines are the same when these are. */
const keyOf = (line: ComparedLine) =>
  remember(keys, line, () => {
    const styles = isPlain(line.runs) ? '' : line.runs.map((run) => `${styleOf(run)}${run.text.length}`).join();
    return [line.type, line.half ?? '', plain(line.text), styles, ...line.tones].join('|');
  });
const wordsIn = (line: ComparedLine) => remember(lineWords, line, () => wordsOf(line.text));

const closest = new Map<string, number>();
/** How alike two names are, letter by letter, so SAM and SAMANTHA are close. */
function closeness(one: string, other: string): number {
  const both = `${one}|${other}`;
  let close = closest.get(both);
  if (close === undefined) {
    const pairs = pairUp(one.length, other.length, (a, b) => Number(one[a] === other[b]));
    close = (2 * pairs.length) / (one.length + other.length || 1);
    if (closest.size > 5000) closest.clear();
    closest.set(both, close);
  }
  return close;
}

/** What two lines are worth as a pair. 0 means they have nothing to do with each other. */
function worthAsPair(older: ComparedLine, newer: ComparedLine, isQuick: boolean): number {
  const size = 1 + Math.min(200, (older.text.length + newer.text.length) / 2) / 20;
  const isSameLine = older.id === newer.id;
  if (keyOf(older) === keyOf(newer)) return 2 + size + Number(isSameLine);
  if (isQuick) return 0;
  if ((older.type === 'scene') !== (newer.type === 'scene') || older.isOmitted !== newer.isOmitted) return 0;
  if (older.type === 'character' && newer.type === 'character') {
    const close = closeness(older.text, newer.text);
    return isSameLine || close >= 0.6 ? 0.5 + close : 0.05;
  }
  const near = alike(wordsIn(older), wordsIn(newer)) * (older.type === newer.type ? 1 : 0.9);
  return near >= (isSameLine ? 0.2 : 0.45) ? near * size : 0;
}

/** Pairs up the lines in two versions of a scene: the ones that are the same, and the ones that have been changed. */
function pairLines(older: ComparedLine[], newer: ComparedLine[]): [number, number][] {
  // Lines that are certain come first. They split the rest into short stretches that are easy to compare.
  const places = (lines: ComparedLine[]) => {
    const found = new Map<string, number>();
    lines.forEach((line, index) => found.set(keyOf(line), found.has(keyOf(line)) ? -1 : index));
    return found;
  };
  const [olderPlaces, newerPlaces] = [places(older), places(newer)];
  const newerIds = new Map(newer.map(({ id }, index) => [id, index]));
  const certain = older.flatMap((line, index) => {
    const key = keyOf(line);
    const same = newerIds.get(line.id);
    const isSame = same !== undefined && keyOf(newer[same]!) === key;
    const at = isSame ? same : olderPlaces.get(key) === index ? (newerPlaces.get(key) ?? -1) : -1;
    return at < 0 ? [] : [{ older: index, newer: at, worth: 1 + Math.min(200, line.text.length) / 20 + (isSame ? 1 : 0) }];
  });
  const pairs: [number, number][] = [];
  let [atOlder, atNewer] = [0, 0];
  const fill = (toOlder: number, toNewer: number) => {
    const [olderCount, newerCount] = [toOlder - atOlder, toNewer - atNewer];
    const isQuick = olderCount * newerCount > mostLookedAt;
    const worth = (a: number, b: number) => worthAsPair(older[atOlder + a]!, newer[atNewer + b]!, isQuick);
    for (const [a, b] of pairUp(olderCount, newerCount, worth)) pairs.push([atOlder + a, atNewer + b]);
  };
  for (const pair of inOrder(certain)) {
    fill(pair.older, pair.newer);
    pairs.push([pair.older, pair.newer]);
    [atOlder, atNewer] = [pair.older + 1, pair.newer + 1];
  }
  fill(older.length, newer.length);
  // A name by itself says nothing. It's only the same one when what's said goes together too, or what's just above.
  const partnerOf = new Map(pairs);
  const endOfSpeech = (lines: ComparedLine[], start: number) => {
    let end = start + 1;
    while (isSpeech(lines[end]?.type)) end++;
    return end;
  };
  return pairs.filter(([a, b]) => {
    if (older[a]!.type !== 'character' || newer[b]!.type !== 'character') return true;
    if (keyOf(older[a]!) === keyOf(newer[b]!) && partnerOf.get(a - 1) === b - 1) return true;
    const end = endOfSpeech(newer, b);
    for (let line = a + 1; line < endOfSpeech(older, a); line++) {
      const partner = partnerOf.get(line);
      if (partner !== undefined && partner > b && partner < end) return true;
    }
    return false;
  });
}

// Words

interface Word {
  key: string;
  from: number;
  to: number;
}

function splitWords(runs: Run[]): Word[] {
  const words: Word[] = [];
  let start = 0;
  for (const run of runs) {
    const text = run.text.replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[—–]/g, '-');
    for (const { 0: word, index } of text.matchAll(/[\p{L}\p{N}]+(?:['.-][\p{L}\p{N}]+)*|-+|[^\s]/gu)) {
      words.push({ key: `${styleOf(run)}${word.replace(/^-+$/, '-')}`, from: start + index, to: start + index + word.length });
    }
    start += run.text.length;
  }
  return words;
}

/** The runs of a line, cut wherever a change in the words starts or ends. */
function marked(runs: Run[], words: Word[], isSame: (index: number) => boolean): Piece[] {
  const text = runs.map((run) => run.text).join('');
  const ranges: { from: number; to: number }[] = [];
  words.forEach(({ from, to }, index) => {
    if (isSame(index)) return;
    const last = ranges.at(-1);
    // A scrap between two changes is easier to read as part of them.
    if (last && text.slice(last.to, from).trim().length <= 2) last.to = to;
    else ranges.push({ from, to });
  });
  const pieces: Piece[] = [];
  let start = 0;
  for (const run of runs) {
    const end = start + run.text.length;
    let at = start;
    const add = (to: number, isChanged: boolean) => {
      if (to > at) pieces.push({ ...run, text: run.text.slice(at - start, to - start), isChanged });
      at = Math.max(at, to);
    };
    for (const { from, to } of ranges) {
      if (to <= start || from >= end) continue;
      add(Math.max(from, start), false);
      add(Math.min(to, end), true);
    }
    add(end, false);
    start = end;
  }
  return pieces;
}

const unmarked = (line: ComparedLine): Piece[] => line.runs.map((run) => ({ ...run, isChanged: false }));

/** The words of two versions of a line, with the ones that are different picked out. */
function compareWords(older: ComparedLine, newer: ComparedLine): [Piece[], Piece[]] {
  const [before, after] = [splitWords(older.runs), splitWords(newer.runs)];
  const isWord = ({ key }: Word) => /[\p{L}\p{N}]$/u.test(key);
  let start = 0;
  while (start < before.length && start < after.length && before[start]!.key === after[start]!.key) start++;
  let end = 0;
  while (end < before.length - start && end < after.length - start && before.at(-1 - end)!.key === after.at(-1 - end)!.key) end++;
  const middle = pairUp(before.length - start - end, after.length - start - end, (a, b) => {
    const word = before[start + a]!;
    return word.key === after[start + b]!.key ? (isWord(word) ? 1 + word.key.length / 10 : 0.2) : 0;
  });
  const isEdge = (index: number, words: Word[]) => index < start || index >= words.length - end;
  const olderSame = new Set(middle.map(([a]) => start + a));
  const newerSame = new Set(middle.map(([, b]) => start + b));
  return [
    marked(older.runs, before, (index) => isEdge(index, before) || olderSame.has(index)),
    marked(newer.runs, after, (index) => isEdge(index, after) || newerSame.has(index)),
  ];
}

// Scenes

function partsOf(doc: Node): Part[] {
  const scenes = new Map(listScenes(doc).map((scene) => [scene.id, scene]));
  const tones = new Map<string, string[]>();
  for (const { line, above, below } of listTones(doc)) tones.set(line, [...(tones.get(line) ?? []), above, below].filter(Boolean));
  const parts: { scene: Scene | null; lines: ComparedLine[] }[] = [{ scene: null, lines: [] }];
  const add = (line: Node, pos: number, half: ComparedLine['half']) => {
    const { id, type, vo } = lineOf(line);
    const runs = printedRunsOf(line);
    if (vo && type === 'character') runs.push({ text: voiceoverMark, bold: false, italic: false, underline: false });
    const text = runs.map((run) => run.text).join('');
    // An empty line isn't a change.
    if (!text.trim() && type !== 'scene') return;
    parts.at(-1)!.lines.push({ id, type, text, runs, tones: tones.get(id) ?? [], pos, half, isOmitted: false });
  };
  doc.forEach((node, pos) => {
    if (node.type.name === 'dual') {
      node.forEach((side, sidePos, index) =>
        side.forEach((line, linePos) => add(line, pos + sidePos + linePos + 2, index === 0 ? 'left' : 'right')),
      );
      return;
    }
    if (node.type.name === 'line') {
      if (lineOf(node).type === 'scene') parts.push({ scene: scenes.get(lineOf(node).id) ?? null, lines: [] });
      return add(node, pos, null);
    }
    const text = 'OMITTED';
    const runs = [{ text, bold: false, italic: false, underline: false }];
    parts.push({
      scene: scenes.get(node.attrs.id) ?? null,
      lines: [{ id: node.attrs.id, type: 'scene', text, runs, tones: [], pos, half: null, isOmitted: true }],
    });
  });
  return parts
    .filter(({ scene, lines }) => scene || lines.length > 0)
    .map((part) => ({ ...part, words: wordsOf(part.lines.filter(({ type }) => type !== 'scene').map(({ text }) => text).join('\n')) }));
}

const sizeOf = ({ lines }: Part) => 1 + lines.reduce((total, { text }) => total + text.length, 0);
const headingWords = ({ scene }: Part) => wordsOf(scene?.heading ?? '');

/** Finds each scene's other version: the same one by its ID, or whichever says nearly the same things. */
function pairScenes(older: Part[], newer: Part[]): Map<number, number> {
  const pairs = new Map<number, number>();
  const taken = new Set<number>();
  const pair = (a: number, b: number) => {
    pairs.set(a, b);
    taken.add(b);
  };
  const newerIds = new Map(newer.map(({ scene }, index) => [scene?.id ?? '', index]));
  older.forEach(({ scene }, index) => {
    const at = newerIds.get(scene?.id ?? '');
    if (at !== undefined) pair(index, at);
  });

  // Scripts from different apps don't share IDs, so the rest are told apart by what they say.
  const left = older.flatMap((_part, index) => (pairs.has(index) ? [] : [index]));
  const right = newer.flatMap((_part, index) => (taken.has(index) ? [] : [index]));
  const headings = [older.map(headingWords), newer.map(headingWords)] as const;
  const found = left.flatMap((a) =>
    right.flatMap((b) => {
      const [one, other] = [older[a]!, newer[b]!];
      const inside = one.words.total > 0 && other.words.total > 0 ? alike(one.words, other.words) : 0;
      const heading = alike(headings[0][a]!, headings[1][b]!);
      const score = inside * 0.7 + heading * 0.3;
      return inside >= 0.55 || (inside >= 0.3 && heading >= 0.6) ? [{ a, b, score }] : [];
    }),
  );
  for (const { a, b } of found.sort((one, other) => other.score - one.score || Math.abs(one.a - one.b) - Math.abs(other.a - other.b))) {
    if (!pairs.has(a) && !taken.has(b)) pair(a, b);
  }

  // What's left in the same place, under the same sort of heading, is the same scene written again.
  const known = inOrder(
    [...pairs].sort(([a], [b]) => a - b).map(([a, b]) => ({ older: a, newer: b, worth: sizeOf(older[a]!) })),
  );
  const ends = [{ older: -1, newer: -1 }, ...known, { older: older.length, newer: newer.length }];
  for (let index = 1; index < ends.length; index++) {
    const [start, end] = [ends[index - 1]!, ends[index]!];
    const [olds, news] = [[start.older, end.older, older.length], [start.newer, end.newer, newer.length]].map(([from, to]) =>
      Array.from({ length: to! - from! - 1 }, (_, i) => from! + 1 + i),
    ) as [number[], number[]];
    const olderLeft = olds.filter((one) => !pairs.has(one));
    const newerLeft = news.filter((one) => !taken.has(one));
    const again = pairUp(olderLeft.length, newerLeft.length, (a, b) => {
      const heading = alike(headings[0][olderLeft[a]!]!, headings[1][newerLeft[b]!]!);
      return heading >= 0.6 ? heading : 0;
    });
    for (const [a, b] of again) pair(olderLeft[a]!, newerLeft[b]!);
  }
  return pairs;
}

function compareLines(older: ComparedLine[], newer: ComparedLine[]): ComparedRow[] {
  const rows: ComparedRow[] = [];
  let [atOlder, atNewer] = [0, 0];
  const removed = (line: ComparedLine) => rows.push({ kind: 'removed', line, partner: null, pieces: unmarked(line), change: null });
  const added = (line: ComparedLine) => rows.push({ kind: 'added', line, partner: null, pieces: unmarked(line), change: null });
  const upTo = (toOlder: number, toNewer: number) => {
    while (atOlder < toOlder) removed(older[atOlder++]!);
    while (atNewer < toNewer) added(newer[atNewer++]!);
  };
  for (const [a, b] of pairLines(older, newer)) {
    upTo(a, b);
    [atOlder, atNewer] = [a + 1, b + 1];
    const [before, after] = [older[a]!, newer[b]!];
    if (keyOf(before) === keyOf(after)) {
      rows.push({ kind: 'same', line: after, partner: before, pieces: unmarked(after), change: null });
      continue;
    }
    const [olderPieces, newerPieces] = compareWords(before, after);
    rows.push({ kind: 'removed', line: before, partner: after, pieces: olderPieces, change: null });
    rows.push({ kind: 'added', line: after, partner: before, pieces: newerPieces, change: null });
  }
  upTo(older.length, newer.length);
  return rows;
}

/** Everything that's different between two scripts, in the order of the newer one. */
export function compareScripts(older: Node, newer: Node): Comparison {
  const [before, after] = [partsOf(older), partsOf(newer)];
  const pairs = pairScenes(before, after);
  // Whatever's out of order has moved. When two have swapped, that's the shorter one.
  const stayed = new Map(
    inOrder([...pairs].sort(([a], [b]) => a - b).map(([a, b]) => ({ older: a, newer: b, worth: sizeOf(before[a]!) }))).map(
      (pair) => [pair.older, pair.newer],
    ),
  );
  const olderOf = new Map([...pairs].map(([a, b]) => [b, a]));

  /** What to show straight after each scene of the newer script, because it was there before. */
  const between = new Map<number, ComparedScene[]>();
  let last = -1;
  before.forEach((part, index) => {
    const now = stayed.get(index);
    if (now !== undefined) return void (last = now);
    const at = pairs.get(index);
    const gone: ComparedScene =
      at === undefined
        ? { kind: 'removed', older: part.scene, newer: null, rows: compareLines(part.lines, []), change: null }
        : { kind: 'left', older: part.scene, newer: after[at]!.scene, rows: [], change: null };
    between.set(last, [...(between.get(last) ?? []), gone]);
  });

  const scenes = [...(between.get(-1) ?? [])];
  after.forEach((part, index) => {
    const from = olderOf.get(index);
    const rows = compareLines(from === undefined ? [] : before[from]!.lines, part.lines);
    const isMoved = from !== undefined && !stayed.has(from);
    const isSame = rows.every(({ kind }) => kind === 'same');
    const kind = from === undefined ? 'added' : isMoved ? 'moved' : isSame ? 'same' : 'changed';
    scenes.push({ kind, older: from === undefined ? null : before[from]!.scene, newer: part.scene, rows, change: null });
    scenes.push(...(between.get(index) ?? []));
  });

  const lines = { added: 0, removed: 0, changed: 0 };
  let changes = 0;
  for (const scene of scenes) {
    if (scene.kind === 'moved') scene.change = changes++;
    let isOpen = false;
    for (const row of scene.rows) {
      if (row.kind === 'same') {
        isOpen = false;
        continue;
      }
      if (!isOpen) changes++;
      isOpen = true;
      row.change = changes - 1;
      if (!row.partner) lines[row.kind]++;
      else if (row.kind === 'added') lines.changed++;
    }
  }
  return { scenes, changes, lines, moved: scenes.filter(({ kind }) => kind === 'moved').length };
}

/**
 * How much two scripts have in common, from 0 to 1. Drafts of the same script share most of their lines,
 * even when they've come from different apps.
 */
export function likeness(one: Node, other: Node): number {
  const linesIn = (doc: Node) => {
    const counts = new Map<string, number>();
    let total = 0;
    for (const { lines } of partsOf(doc)) {
      for (const { text, isOmitted } of lines) {
        const words = plain(text).toUpperCase();
        // Names and short headings turn up in any script.
        if (isOmitted || words.length < 15) continue;
        counts.set(words, (counts.get(words) ?? 0) + 1);
        total += words.length;
      }
    }
    return { counts, total };
  };
  const [first, second] = [linesIn(one), linesIn(other)];
  if (first.total === 0 || second.total === 0) return 0;
  let shared = 0;
  for (const [text, count] of first.counts) shared += Math.min(count, second.counts.get(text) ?? 0) * text.length;
  // A draft can be twice as long as the last one, so this goes by the shorter of the two.
  return shared / Math.min(first.total, second.total);
}
