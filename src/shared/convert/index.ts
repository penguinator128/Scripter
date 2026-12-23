import type { Node } from 'prosemirror-model';
import { fromFinalDraft, toFinalDraft } from './final-draft';
import { fromFountain, toFountain } from './fountain';

export type ScriptFormat = 'fdx' | 'fountain';

export const exportScript = (doc: Node, format: ScriptFormat): string =>
  format === 'fdx' ? toFinalDraft(doc) : toFountain(doc);

/** Reads a script from another app. Null means it isn't what its name says. */
export function importScript(text: string, format: ScriptFormat): Node | null {
  const doc = format === 'fdx' ? fromFinalDraft(text) : fromFountain(text);
  doc?.check();
  return doc;
}
