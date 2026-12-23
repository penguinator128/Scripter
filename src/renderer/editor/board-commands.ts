import type { EditorState, Transaction } from 'prosemirror-state';
import { type Board, fillBoard } from '../../shared/script/board';
import type { Scene } from '../../shared/script/scenes';
import { settingsOf } from '../../shared/script/schema';

/** Changes a node board. Scenes that showed up on it by themselves are kept where they are from then on. */
export function changeBoard(
  state: EditorState,
  scenes: Scene[],
  board: Board,
  make: (board: Board) => Board,
  tr = state.tr,
): Transaction | null {
  const { boards } = settingsOf(state.doc);
  const now = boards.find(({ id }) => id === board.id) ?? board;
  const next = make(fillBoard(now, scenes.map(({ id }) => id)));
  if (next === now) return tr.docChanged ? tr : null;
  const isKept = boards.some(({ id }) => id === board.id);
  return tr.setDocAttribute('boards', isKept ? boards.map((one) => (one.id === board.id ? next : one)) : [...boards, next]);
}
