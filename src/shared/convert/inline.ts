import type { Mark, Node } from 'prosemirror-model';
import { capitals, elementLayouts, type ElementType } from '../script/elements';
import { lineOf, newId, schema, type LineAttributes } from '../script/schema';

/** Some words in one style. A new row inside a line is written as \n. */
export interface Run {
  text: string;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  /** Anything else about these words, such as the element they're tagged as. It isn't printed. */
  kept?: readonly Mark[];
}

const styles = new Set(['bold', 'italic', 'underline']);

/** The words in a line, as they're printed. */
export function runsOf(line: Node): Run[] {
  const { type } = lineOf(line);
  const runs: Run[] = [];
  line.forEach((node) => {
    const has = (name: string) => node.marks.some((mark) => mark.type.name === name);
    const words = node.isText ? node.text! : '\n';
    const text = elementLayouts[type].capitals ? capitals(words) : words;
    const kept = node.marks.filter(({ type }) => !styles.has(type.name));
    runs.push({ text, bold: has('bold'), italic: has('italic'), underline: has('underline'), ...(kept.length > 0 && { kept }) });
  });
  return runs;
}

/** The same, with only what another app would understand. */
export function printedRunsOf(line: Node): Run[] {
  const runs: Run[] = [];
  for (const { text, bold, italic, underline } of runsOf(line)) {
    const last = runs.at(-1);
    if (last && last.bold === bold && last.italic === italic && last.underline === underline) last.text += text;
    else runs.push({ text, bold, italic, underline });
  }
  return runs;
}

export function lineFrom(type: ElementType, runs: Run[], attributes: Partial<LineAttributes> = {}): Node {
  const { bold, italic, underline } = schema.marks;
  const content = runs.flatMap((run) => {
    const marks: Mark[] = [
      ...(run.bold ? [bold.create()] : []),
      ...(run.italic ? [italic.create()] : []),
      ...(run.underline ? [underline.create()] : []),
      ...(run.kept ?? []),
    ];
    return run.text.split('\n').flatMap((part, index) => [
      ...(index > 0 ? [schema.nodes.lineBreak.create()] : []),
      ...(part ? [schema.text(part, marks)] : []),
    ]);
  });
  return schema.nodes.line.create({ id: newId(), type, ...attributes }, content);
}

export const plainRun = (text: string): Run => ({ text, bold: false, italic: false, underline: false });
export const textOfRuns = (runs: Run[]) => runs.map(({ text }) => text).join('');

/** Takes a number of characters off each end, without touching the styles. */
export function trimRuns(runs: Run[], start: number, end: number): Run[] {
  const total = textOfRuns(runs).length;
  let at = 0;
  return runs
    .map((run) => {
      const from = Math.max(0, start - at);
      const to = Math.max(from, Math.min(run.text.length, total - end - at));
      at += run.text.length;
      return { ...run, text: run.text.slice(from, to) };
    })
    .filter(({ text }) => text);
}

/** The words on each row, where something has more than one. */
export function rowsIn(runs: Run[]): Run[][] {
  const rows: Run[][] = [[]];
  for (const run of runs) {
    run.text.split('\n').forEach((text, index) => {
      if (index > 0) rows.push([]);
      if (text) rows.at(-1)!.push({ ...run, text });
    });
  }
  return rows;
}

/** Adds one row's words after another's, with a space, or on a new row if that's how they were written. */
export function addWords(runs: Run[], more: Run[], isNewRow = false): Run[] {
  const last = runs.at(-1);
  const next = more[0];
  if (!last || !next) return [...runs, ...more];
  // A word that already had a hyphen can be split after it.
  const isSplit = /[\p{L}\p{N}]-$/u.test(last.text) && /^[\p{L}\p{N}]/u.test(next.text);
  const between = isNewRow ? '\n' : isSplit ? '' : ' ';
  const isSame = last.bold === next.bold && last.italic === next.italic && last.underline === next.underline;
  if (isSame) return [...runs.slice(0, -1), { ...last, text: last.text + between + next.text }, ...more.slice(1)];
  return [...runs.slice(0, -1), { ...last, text: last.text + between }, ...more];
}

/** NARRATOR (V.O.) by itself becomes the V.O. marker, the same as when you type it. */
export function cueFrom(runs: Run[]): Node {
  const match = /^(.*\S)\s*\(\s*v\.?\s?o\.?\s*\)\s*$/i.exec(textOfRuns(runs));
  if (!match || match[1]!.endsWith(')')) return lineFrom('character', runs);
  return lineFrom('character', trimRuns(runs, 0, textOfRuns(runs).length - match[1]!.length), { vo: true });
}
