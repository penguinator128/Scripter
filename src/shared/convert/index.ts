import type { Node } from 'prosemirror-model';
import { writeTonesOut } from '../script/tones';
import { fromFinalDraft, toFinalDraft } from './final-draft';
import { fromFountain, toFountain } from './fountain';
import { rowsIn } from './inline';
import { readParagraphs } from './read-lines';
import { type Imported, notesFrom, readText } from './text';
import { readTitleRows } from './title-rows';
import { readWord } from './word';

export type ScriptFormat = 'fdx' | 'fountain';

/** The script for another app. None of them have tiny grey notes, so tone notes become parentheticals. */
export function exportScript(script: Node, format: ScriptFormat): string {
  const doc = writeTonesOut(script);
  return format === 'fdx' ? toFinalDraft(doc) : toFountain(doc);
}

/** Reads a script from another app. Null means it isn't what its name says. */
export function importScript(text: string, format: ScriptFormat): Node | null {
  const doc = format === 'fdx' ? fromFinalDraft(text) : fromFountain(text);
  doc?.check();
  return doc;
}

export const biggestImport = 100e6;
export const tooBig = 'That file is too big to bring in. The most is 100 MB.';

const documents = ['doc', 'rtf', 'odt', 'pages'];
/** The kinds of file you can choose. Other documents can't be read, but choosing one says what to do instead. */
export const importEndings = ['fdx', 'fountain', 'spmd', 'txt', 'pdf', 'docx', ...documents];

/** A file you've chosen to bring in. */
export interface ImportFile {
  name: string;
  /** The end of its name, such as "pdf", which says what kind of file it is. */
  ending: string;
  bytes: Uint8Array;
}

export function importFileFrom(fileName: string, bytes: Uint8Array): ImportFile {
  const [, name = fileName, ending = ''] = /^(.*?)(?:\.([^.]*))?$/.exec(fileName) ?? [];
  return { name, ending: ending.toLowerCase(), bytes };
}

/** Reads any kind of file but a PDF. Text means it couldn't, and says why. */
export function readImport({ name, ending, bytes }: ImportFile): Imported | string {
  if (documents.includes(ending)) {
    return `“${name}” is a .${ending} file, which can’t be read. Open it in the app it came from, save it as a Word document (.docx) or a PDF, then import that.`;
  }
  if (ending && !importEndings.includes(ending)) {
    return `“${name}” is a .${ending} file, which isn’t a script. Final Draft, Fountain, PDF, Word (.docx) and plain text files all work.`;
  }
  const damaged = `“${name}” couldn’t be read as a script.`;
  try {
    if (ending === 'docx') return readWordFile(bytes) ?? damaged;
    const encoding = bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf-16le' : 'utf-8';
    const text = new TextDecoder(encoding).decode(bytes);
    if (ending === 'txt') return readText(text);
    const doc = importScript(text, ending === 'fdx' ? 'fdx' : 'fountain');
    return doc ? { kind: 'script', doc } : damaged;
  } catch {
    return damaged;
  }
}

function readWordFile(bytes: Uint8Array): Imported | null {
  const word = readWord(bytes);
  if (!word) return null;
  const { paragraphs, title, hasLayout } = word;
  const paper = word.paper ?? 'a4';
  if (hasLayout) return { kind: 'check', read: readParagraphs(paragraphs, title, paper) };
  const rows = paragraphs.flatMap(({ runs, isAfterGap }) => [...(isAfterGap ? [[]] : []), ...rowsIn(runs)]);
  return { kind: 'notes', ...notesFrom(rows, { paper, titlePage: readTitleRows(title) }) };
}
