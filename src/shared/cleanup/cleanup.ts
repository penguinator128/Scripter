import type { Node } from 'prosemirror-model';
import { cueFrom, lineFrom, plainRun, type Run, runsOf, textOfRuns, trimRuns } from '../convert/inline';
import { characterName, eachLine } from '../script/scenes';
import { lineOf, textOf } from '../script/schema';
import { type CleanType, cleanTypes, type Context, type Finding, nameKey, type Part, readLine } from './rules';

/** One row of the script. A line of rough notes with several rows is read a row at a time. */
export interface NoteRow {
  key: string;
  lineId: string;
  text: string;
  /** Styles are kept, so the words are carried across as they are. */
  runs: Run[];
  /** What it already is, when it's finished. Null means it's rough. */
  type: CleanType | null;
}

export interface Notes {
  rows: NoteRow[];
  known: Set<string>;
  repeated: Set<string>;
  /** Lines with nothing in them. */
  empty: string[];
  /** Names already in the script, for choosing from. */
  names: string[];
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
}

/** Anything you've already given a type, or already cleaned, is finished. */
function isRough(line: Node): boolean {
  const { type, original } = lineOf(line);
  return (type === 'action' || type === 'general') && original === null;
}

const cut = (text: string, { from, to }: Part) => text.slice(from, to);
const noContext: Context = { known: new Set(), repeated: new Set(), before: null, after: '' };

/** Reads the lines between two places in the script. It never changes anything. */
export function readNotes(doc: Node, from: number, to: number): Notes {
  const names = new Set<string>();
  eachLine(doc, (line) => {
    if (lineOf(line).type === 'character') names.add(characterName(textOf(line)));
  });
  names.delete('');

  const rows: NoteRow[] = [];
  const empty: string[] = [];
  doc.forEach((line, pos) => {
    if (pos + line.nodeSize <= from || pos >= to || line.type.name !== 'line') return;
    const { id, type } = lineOf(line);
    const text = textOf(line);
    const runs = runsOf(line);
    const whole = { key: `${id}/0`, lineId: id, text, runs };
    if (!isRough(line)) {
      const isKnown = (cleanTypes as readonly string[]).includes(type);
      rows.push({ ...whole, type: isKnown ? (type as CleanType) : 'action' });
      return;
    }
    if (!text.trim()) {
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
        if (part.trim()) rows.push({ key: `${id}/${index}`, lineId: id, text: part, runs: partRuns, type: null });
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
  return { rows, known, repeated, empty, names: [...names].sort((a, b) => a.localeCompare(b)) };
}

const cues = new Set<CleanType>(['character', 'parenthetical', 'dialogue', 'voiceover']);
/** Types whose words come after a name. */
export const isSpoken = (type: CleanType) => type === 'dialogue' || type === 'voiceover';

/** Works out what every rough line would become, taking your answers into account. */
export function shape({ rows, known, repeated }: Notes, answers: Answers): Result[] {
  const results: Result[] = [];
  let before: CleanType | null = null;
  rows.forEach((row, index) => {
    if (row.type) {
      before = row.type;
      return;
    }
    const { text, runs, key } = row;
    const finding = readLine(text, { known, repeated, before, after: rows[index + 1]?.text ?? '' });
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
    if (isSpoken(type)) {
      const isVoiceover = type === 'voiceover';
      const given = answer.name?.trim();
      const name = given ? [plainRun(given)] : finding.name && isSameKind ? wordsAt(finding.name) : null;
      const isFollowing = !name && !isVoiceover && before !== null && cues.has(before);
      if (!isFollowing) add('character', name ?? [], isVoiceover);
      needsName = !isFollowing && !name;
      if (finding.direction && isSameKind) add('parenthetical', wordsAt(finding.direction));
      if (words.length > 0) add('dialogue', words);
    } else add(type, words);

    const isChange = type !== 'action' || textOfRuns(words) !== text;
    const isAnswered = answer.type !== undefined || answer.name !== undefined;
    const isUsed = answer.isUsed ?? (isAnswered || finding.confidence !== 'unsure');
    before = isUsed && isChange ? lines.at(-1)!.type : 'action';
    results.push({ row, finding, type, lines, isChange, isUsed, needsName });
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
