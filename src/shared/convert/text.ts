import type { Attrs, Node } from 'prosemirror-model';
import { headingPrefix } from '../script/scenes';
import { lineOf, schema } from '../script/schema';
import { fromFountain } from './fountain';
import { lineFrom, plainRun, type Run, textOfRuns } from './inline';
import { type PageOfText, readPages } from './pages';
import { isName, type ReadScript, readParagraphs } from './read-lines';

/** Rough notes, with nothing to say what each line is. They're brought in as they are, ready for Cleanup. */
export interface Notes {
  doc: Node;
  /** The lines with a gap above them. */
  spaced: ReadonlySet<string>;
}

/** What's in a text file, or in a document with nothing but words. */
export type Imported = { kind: 'script'; doc: Node } | { kind: 'check'; read: ReadScript } | ({ kind: 'notes' } & Notes);

export function readText(source: string): Imported {
  const text = source.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').replace(/\t/g, (_tab, index: number, all: string) => {
    const start = all.lastIndexOf('\n', index - 1) + 1;
    return ' '.repeat(8 - ((index - start) % 8));
  });
  const laidOut = readLaidOut(text);
  if (laidOut) return { kind: 'check', read: laidOut };

  const doc = fromFountain(source);
  let names = 0;
  let headings = 0;
  doc.descendants((node) => {
    if (node.type.name !== 'line') return true;
    const { type } = lineOf(node);
    if (type === 'character') names++;
    if (type === 'scene' && node.textContent) headings++;
    return false;
  });
  // With a few names or a title page it's Fountain, which already says what everything is.
  if (names > 1 || (names > 0 && headings > 0) || /^\s*title:/i.test(source)) return { kind: 'script', doc };
  return { kind: 'notes', ...notesFrom(text.split('\n').map((row) => [plainRun(row.trimEnd())])) };
}

/** Each row as a line of its own. Anything after an empty row is remembered, because Cleanup goes by the gaps. */
export function notesFrom(rows: Run[][], settings: Attrs | null = null): Notes {
  const lines: Node[] = [];
  const spaced = new Set<string>();
  let isAfterGap = false;
  for (const runs of rows) {
    const text = textOfRuns(runs);
    if (!text.trim()) {
      isAfterGap = true;
      continue;
    }
    const line = lineFrom(headingPrefix.test(text) ? 'scene' : 'action', runs);
    if (isAfterGap && lines.length > 0) spaced.add(lineOf(line).id);
    isAfterGap = false;
    lines.push(line);
  }
  return { doc: schema.nodes.doc.create(settings, lines.length > 0 ? lines : [lineFrom('scene', [])]), spaced };
}

const pageNumberRow = /^ {30,}(?:page )?\d{1,3}\.? *$/i;

/** Some scripts are saved as text with spaces to push each line across, the way it'd sit on a page. Null means this isn't one. */
function readLaidOut(text: string): ReadScript | null {
  const pages: string[][] = [[]];
  for (const part of text.split('\n')) {
    for (const [index, row] of part.split('\f').entries()) {
      if (index > 0) pages.push([]);
      if (pageNumberRow.test(row)) pages.push([]);
      else pages.at(-1)!.push(row);
    }
  }
  const insetOf = (row: string) => row.length - row.trimStart().length;
  const names = pages.flatMap((rows) =>
    rows.filter((row, index) => {
      const next = rows[index + 1] ?? '';
      return insetOf(row) >= 8 && isName(row.trim()) && !rows[index - 1]?.trim() && next.trim() !== '' && insetOf(next) > 2;
    }),
  );
  if (names.length < 2) return null;

  const letter = 7.2;
  const sheets = pages
    .filter((rows) => rows.some((row) => row.trim()))
    .map((rows): PageOfText => {
      // Room at the top and bottom, so no words are mistaken for a page number.
      const height = Math.max(792, (rows.length * 12) / 0.7);
      const texts = rows.flatMap((row, index) => {
        const words = row.trim();
        const x = 108 + insetOf(row) * letter;
        const y = height * 0.12 + index * 12;
        return words ? [{ text: words, x, y, width: words.length * letter, size: 12, bold: false, italic: false, underline: false }] : [];
      });
      return { width: 612, height, texts, boxes: [] };
    });
  const { paragraphs, title } = readPages(sheets);
  return readParagraphs(paragraphs, title, 'a4');
}
