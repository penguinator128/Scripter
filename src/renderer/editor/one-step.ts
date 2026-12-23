import { closeHistory } from 'prosemirror-history';
import type { Transaction } from 'prosemirror-state';
import type { EditorView } from 'prosemirror-view';

/**
 * Makes a change that's one step to undo, however quickly it comes before or after your typing. So
 * Undo takes back just that, and what you typed stays.
 */
export function dispatchAlone(view: EditorView, change: Transaction): void {
  view.dispatch(closeHistory(change));
  view.dispatch(closeHistory(view.state.tr));
}
