import type { Node } from 'prosemirror-model';
import { writeTonesOut } from '../script/tones';
import { fromFinalDraft, toFinalDraft } from './final-draft';
import { fromFountain, toFountain } from './fountain';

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

export const biggestImport = 50e6;

/** The words in a file from another app, and what kind of file it is. */
export function readImportFile(fileName: string, bytes: Uint8Array): { name: string; format: ScriptFormat; text: string } {
  const [, name = fileName, ending = ''] = /^(.*?)(\.[^.]*)?$/.exec(fileName) ?? [];
  const encoding = bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf-16le' : 'utf-8';
  return {
    name,
    format: ending.toLowerCase() === '.fdx' ? 'fdx' : 'fountain',
    text: new TextDecoder(encoding).decode(bytes),
  };
}
