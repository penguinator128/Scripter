import type { Node } from 'prosemirror-model';
import { cueFrom, lineFrom, plainRun, type Run, runsOf, textOfRuns, trimRuns } from '../convert/inline';
import { characterName, eachLine, saysVoiceover } from '../script/scenes';
import { lineOf, settingsOf, textOf } from '../script/schema';
import {
  type CleanType, cleanTypes, type Context, type Finding, type Heard, isDirection, nameKey, type Part, readLine,
} from './rules';
import { type Clue, listen, maybeSpoken, surelySpoken, type Voice } from './speech';

/** One row of the script. A line of rough notes with several rows is read a row at a time. */
export interface NoteRow {
  key: string;
  lineId: string;
  text: string;
  /** Styles are kept, so the words are carried across as they are. */
  runs: Run[];
  /** What it already is, when it's finished. Null means it's rough. */
  type: CleanType | null;
  /** True for a finished line that's spoken as a voiceover. */
  vo: boolean;
  /** Whether there's an empty line before it. */
  isSpaced: boolean;
}

export interface Notes {
  rows: NoteRow[];
  known: Set<string>;
  repeated: Set<string>;
  /** Lines with nothing in them. */
  empty: string[];
  /** Names already in the script, for choosing from. */
  names: string[];
  /** The ones who've had a voiceover. */
  narrators: Set<string>;
  /** Lines with no label that sound like somebody talking, by their keys. */
  heard: Map<string, Heard>;
  /** Titles you've said aren't shots. */
  titles: Set<string>;
}

/** What you've said about a line. Everything here is optional. */
export interface Answer {
  type?: CleanType;
  /** A name you chose or typed. */
  name?: string;
  isUsed?: boolean;
}
export type Answers = Record<string, Answer>;

export interface CleanLine {
  type: CleanType;
  runs: Run[];
  vo: boolean;
}

export interface Result {
  row: NoteRow;
  finding: Finding;
  type: CleanType;
  /** What it would become. */
  lines: CleanLine[];
  /** False when it's staying just as it is. */
  isChange: boolean;
  isUsed: boolean;
  /** True when somebody speaks and we don't know who. */
  needsName: boolean;
  /** Its neighbours that are part of the same speech, itself included. */
  group: string[];
}

/** Anything you've already given a type, or already cleaned, is finished. */
function isRough(line: Node): boolean {
  const { type, original } = lineOf(line);
  return (type === 'action' || type === 'general') && original === null;
}

const cut = (text: string, { from, to }: Part) => text.slice(from, to);
const noContext: Context = { known: new Set(), repeated: new Set(), after: '' };

/** How something you've told Scripter to leave alone is remembered. */
export const titleKey = (title: string) => `title:${nameKey(title)}`;

/**
 * Reads the lines between two places in the script. It never changes anything. Pasted text can say
 * which lines had a gap before them, and `readAgain` looks at one line as if it had no type yet.
 */
export function readNotes(
  doc: Node,
  from: number,
  to: number,
  { spaced, readAgain }: { spaced?: ReadonlySet<string>; readAgain?: string } = {},
): Notes {
  const names = new Set<string>();
  const narrators = new Set<string>();
  eachLine(doc, (line) => {
    const name = characterName(textOf(line));
    if (lineOf(line).type !== 'character' || lineOf(line).id === readAgain || !name) return;
    names.add(name);
    if (saysVoiceover(line)) narrators.add(name);
  });

  const rows: NoteRow[] = [];
  const empty: string[] = [];
  let isSpaced = false;
  let vo = false;
  doc.forEach((line, pos) => {
    if (line.type.name !== 'line') return;
    const { id, type } = lineOf(line);
    if (type === 'character') vo = saysVoiceover(line);
    if (pos + line.nodeSize <= from || pos >= to) return;
    const text = textOf(line);
    const runs = runsOf(line);
    const isBlank = !text.trim();
    const whole = { key: `${id}/0`, lineId: id, text, runs, vo, isSpaced: isSpaced || (spaced?.has(id) ?? false) };
    isSpaced = isBlank;
    if (!isRough(line) && id !== readAgain) {
      const isKnown = (cleanTypes as readonly string[]).includes(type);
      rows.push({ ...whole, type: isKnown ? (type as CleanType) : 'action' });
      return;
    }
    if (isBlank) {
      empty.push(id);
      return;
    }
    // A paragraph with its own line breaks is only taken apart when one of its rows has a clear label.
    const parts = text.split('\n');
    const isLabelled = (part: string) => {
      const { type, confidence } = readLine(part, noContext);
      return type !== 'action' && confidence === 'sure';
    };
    if (parts.length === 1) rows.push({ ...whole, type: null });
    else if (!parts.some(isLabelled)) rows.push({ ...whole, type: 'action' });
    else {
      let start = 0;
      parts.forEach((part, index) => {
        const partRuns = trimRuns(runs, start, text.length - start - part.length);
        if (part.trim()) rows.push({ ...whole, key: `${id}/${index}`, text: part, runs: partRuns, type: null });
        start += part.length + 1;
      });
    }
  });

  const counts = new Map<string, number>();
  for (const { text } of rows) counts.set(nameKey(text), (counts.get(nameKey(text)) ?? 0) + 1);
  const repeated = new Set([...counts].filter(([, count]) => count > 1).map(([text]) => text));

  // Names found the first time through help with the rest: "SAM:" on one line explains "sam:" on another.
  const known = new Set(names);
  const seen = new Set<string>();
  for (const { text, type } of rows) {
    if (type) continue;
    const { name, confidence } = readLine(text, { ...noContext, known });
    if (!name || confidence === 'unsure') continue;
    const found = nameKey(cut(text, name));
    if (confidence === 'sure' || seen.has(found)) known.add(found);
    seen.add(found);
  }
  const titles = new Set(settingsOf(doc).ignored.flatMap((one) => (one.startsWith('title:') ? [one.slice(6)] : [])));
  return {
    rows, known, repeated, empty, titles, narrators,
    names: [...names].sort((a, b) => a.localeCompare(b)),
    heard: hear(rows, known, repeated),
  };
}

/** Enough lines on either side to understand one in the middle. */
const nearby = 15;

export interface Reading {
  notes: Notes;
  /** What everything nearby looks like. */
  results: Result[];
  /** What the line itself looks like. */
  result: Result;
}

/** Reads one line as if it had no type yet, going by what's around it. Null when there's nothing to read. */
export function readAround(doc: Node, id: string): Reading | null {
  const lines: { at: number; end: number; id: string }[] = [];
  let index = -1;
  doc.forEach((line, at, place) => {
    if (line.attrs.id === id && line.type.name === 'line') index = place;
    lines.push({ at, end: at + line.nodeSize, id: line.attrs.id });
  });
  if (index < 0) return null;
  const from = lines[Math.max(0, index - nearby)]!.at;
  const to = lines[Math.min(lines.length - 1, index + nearby)]!.end;
  const notes = readNotes(doc, from, to, { readAgain: id });
  const results = shape(notes, {});
  const result = results.find(({ row }) => row.lineId === id);
  return result ? { notes, results, result } : null;
}

const list = new Intl.ListFormat('en-AU');
/** Each clue in words, for one line and for a few together. */
const clueWords: Record<Clue, [string, string]> = {
  past: ['it’s in the past tense', 'they’re in the past tense'],
  thought: ['it sounds like a thought', 'they sound like thoughts'],
  starts: ['it starts the way people talk', 'they start the way people talk'],
  asks: ['it asks something', 'they ask something'],
};

function reasonsFor(voices: Voice[], isNearVoiceover: boolean): string {
  const isOne = voices.length === 1;
  const says = [...new Set(voices.flatMap((voice) => voice.says))].slice(0, 2).map((word) => `“${word}”`);
  const reasons = [
    ...(says.length > 0 ? [`${isOne ? 'it says' : 'they say'} ${list.format(says)}`] : []),
    ...[...new Set(voices.flatMap(({ clues }) => clues))].map((clue) => clueWords[clue][isOne ? 0 : 1]),
  ].slice(0, 3);
  if (isNearVoiceover) reasons.push(`the line beside ${isOne ? 'it' : 'them'} is a voiceover`);
  const text = list.format(reasons);
  return `${isOne ? '' : 'These go together. '}${text[0]!.toUpperCase()}${text.slice(1)}.`;
}

/** Finds speech with no label, and puts neighbouring lines together so you're only asked once. */
function hear(rows: NoteRow[], known: Set<string>, repeated: Set<string>): Map<string, Heard> {
  /** What's already clear about each row: a kind of speech, or a voice that might be one. */
  const read = rows.map((row, index): { kind: 'voiceover' | 'dialogue' | null; voice: Voice | null; isJoin: boolean } => {
    if (row.type) return { kind: row.type === 'dialogue' ? (row.vo ? 'voiceover' : 'dialogue') : null, voice: null, isJoin: false };
    if (isDirection(row.text)) return { kind: null, voice: null, isJoin: true };
    const { type, confidence } = readLine(row.text, { known, repeated, after: rows[index + 1]?.text ?? '' });
    if (isSpoken(type)) return { kind: type as 'voiceover' | 'dialogue', voice: null, isJoin: false };
    // "Maybe" can start a note or a thought, so it's listened to as well.
    const isOpen = type === 'action' || (type === 'note' && confidence !== 'sure');
    return { kind: null, voice: isOpen ? listen(row.text) : null, isJoin: false };
  });
  const beside = (index: number, step: 1 | -1) => {
    let next = index + step;
    while (read[next]?.isJoin) next += step;
    return next;
  };

  const spoken = new Set(read.flatMap(({ voice }, index) => (voice && voice.score >= maybeSpoken ? [index] : [])));
  // A plain line in the past tense beside a voiceover is usually part of it.
  for (let last = -1; last !== spoken.size; ) {
    last = spoken.size;
    read.forEach(({ voice }, index) => {
      if (!voice || voice.score < 1 || voice.lean <= 0 || spoken.has(index)) return;
      const isNear = ([1, -1] as const).some((step) => {
        const next = beside(index, step);
        return read[next]?.kind === 'voiceover' || (spoken.has(next) && read[next]!.voice!.score >= surelySpoken);
      });
      if (isNear) spoken.add(index);
    });
  }

  const heard = new Map<string, Heard>();
  const done = new Set<number>();
  for (const start of [...spoken].sort((a, b) => a - b)) {
    if (done.has(start)) continue;
    const group = [start];
    for (let next = beside(start, 1); spoken.has(next); next = beside(next, 1)) group.push(next);
    for (const index of group) done.add(index);
    const voices = group.map((index) => read[index]!.voice!);
    const around = [read[beside(group[0]!, -1)]?.kind, read[beside(group.at(-1)!, 1)]?.kind];
    const isNearVoiceover = around.includes('voiceover');
    const average = voices.reduce((total, { lean }) => total + lean, 0) / voices.length;
    const lean =
      average + Math.min(1.5, (voices.length - 1) / 2) + (isNearVoiceover ? 2 : 0) - (around.includes('dialogue') ? 1 : 0);
    const type = lean >= 0 ? 'voiceover' : 'dialogue';
    const isSure = Math.abs(lean) >= 1.5 && (isNearVoiceover || voices.some(({ score }) => score >= surelySpoken));
    const keys = group.map((index) => rows[index]!.key);
    const isReminder = voices.length === 1 && /\b(?:need|have|want|remember|don['’]t forget) to\b/i.test(rows[start]!.text);
    const found: Heard = {
      keys,
      type,
      confidence: isSure ? 'likely' : 'unsure',
      options: [type, type === 'voiceover' ? 'dialogue' : 'voiceover', 'action', ...(isReminder ? (['note'] as const) : [])],
      why: reasonsFor(voices, isNearVoiceover),
    };
    for (const key of keys) heard.set(key, found);
  }
  return heard;
}

const cues = new Set<CleanType>(['character', 'parenthetical', 'dialogue', 'voiceover']);
/** Types whose words come after a name. */
export const isSpoken = (type: CleanType) => type === 'dialogue' || type === 'voiceover';

/** Works out what every rough line would become, taking your answers into account. */
export function shape({ rows, known, repeated, heard, titles }: Notes, answers: Answers): Result[] {
  const results: Result[] = [];
  const hasGaps = rows.some(({ isSpaced }, index) => index > 0 && isSpaced);
  let before: CleanType | null = null;
  /** True after a name, and any (quietly) under it, until they've said something. */
  let isCued = false;
  /** What's being said just above, if somebody's still talking. */
  let speech: 'voiceover' | 'dialogue' | null = null;
  let lastSaid = '';
  /** True after a name on its own row, where everything up to the next gap is what they say. */
  let isBlock = false;
  rows.forEach((row, index) => {
    if (row.type) {
      before = row.type;
      isCued = before === 'character' || (before === 'parenthetical' && isCued);
      speech = cues.has(row.type) ? (row.vo ? 'voiceover' : 'dialogue') : null;
      lastSaid = row.key;
      isBlock = false;
      return;
    }
    const { text, runs, key } = row;
    if (row.isSpaced) isBlock = false;
    const isInBlock = hasGaps && isBlock && speech !== null;
    const next = rows.slice(index + 1).find((one) => one.type || !isDirection(one.text));
    const goesOn = next !== undefined && ((isInBlock && !next.isSpaced) || (!next.type && heard.has(next.key)) || next.type === 'dialogue');
    // Once the first line of a speech is settled, the rest of it follows along.
    let voice = heard.get(key);
    if (voice?.keys.includes(lastSaid) && speech && speech !== voice.type) {
      voice = { ...voice, type: speech, confidence: 'likely', options: [speech, ...voice.options.filter((one) => one !== speech)] };
    }
    const following = rows[index + 1];
    const isLead = hasGaps && (index === 0 || row.isSpaced) && following !== undefined && !following.isSpaced;
    const finding = readLine(text, {
      known, repeated, isCued, speech, goesOn, isInBlock, isLead, titles, heard: voice, after: following?.text ?? '',
    });
    const answer = answers[key] ?? {};
    const type = answer.type ?? finding.type;
    const isSameKind = type === finding.type || (isSpoken(type) && isSpoken(finding.type));
    // Choosing another type puts back a label or name that was only right for the first one.
    const isLabelKept = !isSameKind && finding.type !== 'action' && (finding.confidence !== 'unsure' || finding.name !== null);
    const whole = { from: text.length - text.trimStart().length, to: text.trimEnd().length };
    const wordsAt = (part: Part) => tidy(trimRuns(runs, part.from, text.length - part.to));
    const words = wordsAt(isLabelKept ? whole : finding.words);

    const lines: CleanLine[] = [];
    const add = (type: CleanType, runs: Run[], vo = false) => void lines.push({ type, runs, vo });
    let needsName = false;
    let isFollowing = false;
    if (isSpoken(type)) {
      const isVoiceover = type === 'voiceover';
      const hasLabel = finding.type === 'voiceover' && finding.confidence === 'sure';
      const given = answer.name?.trim();
      const name = given ? [plainRun(given)] : finding.name && isSameKind ? wordsAt(finding.name) : null;
      const isAfterName = before === 'character' || before === 'parenthetical';
      isFollowing =
        !name && (isVoiceover ? speech === 'voiceover' && !hasLabel : isAfterName || (speech === 'dialogue' && before === 'dialogue'));
      if (!isFollowing) add('character', name ?? [], isVoiceover);
      needsName = !isFollowing && !name;
      if (finding.direction && isSameKind) add('parenthetical', wordsAt(finding.direction));
      if (words.length > 0) add('dialogue', words);
    } else add(type, words);

    const isChange = type !== 'action' || textOfRuns(words) !== text;
    const isAnswered = answer.type !== undefined || answer.name !== undefined;
    const isUsed = answer.isUsed ?? (isAnswered || finding.confidence !== 'unsure');
    before = isUsed && isChange ? lines.at(-1)!.type : 'action';
    isCued = before === 'character' || (before === 'parenthetical' && (isCued || lines.length > 1));
    if (!isUsed) speech = null;
    else if (isSpoken(type)) speech = isFollowing && speech ? speech : (type as 'voiceover' | 'dialogue');
    else if (type === 'character') speech = /\(\s*v\.?\s?o\.?\s*\)/i.test(text) ? 'voiceover' : 'dialogue';
    else if (type !== 'parenthetical') speech = null;
    if (speech === null) isBlock = false;
    else if (type === 'character' || (isSpoken(type) && words.length === 0)) isBlock = true;
    if (speech && !finding.isDirection) lastSaid = key;
    const group = heard.get(key)?.keys ?? [key];
    results.push({ row, finding, type, lines, isChange, isUsed, needsName, group });
  });
  return results;
}

/** Two spaces in a row become one. Nothing else about the words is touched. */
function tidy(runs: Run[]): Run[] {
  let last = '';
  const tidied = runs.map((run) => {
    let text = '';
    for (const character of run.text.replaceAll('\t', ' ')) {
      if (character !== ' ' || last !== ' ') text += character;
      last = character;
    }
    return { ...run, text };
  });
  return tidied.filter(({ text }) => text);
}

/** A finished line, ready for the script. */
export function toNode({ type, runs, vo }: CleanLine): Node {
  if (type !== 'character') return lineFrom(type === 'voiceover' ? 'dialogue' : type, runs);
  return vo ? lineFrom('character', runs, { vo: true }) : cueFrom(runs);
}
