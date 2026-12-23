import { closeHistory } from 'prosemirror-history';
import type { EditorView } from 'prosemirror-view';

/** Quotes open after a space, a bracket, a dash or another opening quote. Everywhere else they close. */
const opens = /(^|[\s([{—–\-“‘])$/;

function curlyFor(typed: string, before: string): { text: string; replaces: number } | null {
  if (typed === '"') return { text: opens.test(before) ? '“' : '”', replaces: 1 };
  if (typed === "'") return { text: opens.test(before) ? '‘' : '’', replaces: 1 };
  if (typed === '-' && /(^|[^-—])-$/.test(before)) return { text: '—', replaces: 2 };
  return null;
}

/**
 * Types a quote or a dash, then swaps in the curly or long one as a change of its own, so Undo gives
 * back exactly what you typed. Returns false for everything else.
 */
export function typeSmartly(view: EditorView, from: number, to: number, typed: string): boolean {
  const { $from } = view.state.selection;
  const before = $from.parent.textBetween(0, $from.parentOffset, undefined, '\n').slice(-3);
  const curly = curlyFor(typed, before);
  if (!curly) return false;
  view.dispatch(view.state.tr.insertText(typed, from, to));
  const end = from + typed.length;
  view.dispatch(closeHistory(view.state.tr).insertText(curly.text, end - curly.replaces, end).scrollIntoView());
  return true;
}
