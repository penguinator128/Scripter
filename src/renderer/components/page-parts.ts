import type { EditorView } from 'prosemirror-view';

// For whatever's drawn beside the words on the page.

/** A line on the page. Knowing where it starts saves looking through the whole script for it. */
export function lineElement(view: EditorView, id: string, pos?: number): Element | null {
  const there = pos === undefined ? null : view.nodeDOM(pos);
  if (there instanceof HTMLElement && there.dataset.id === id) return there;
  return view.dom.querySelector(`.line[data-id="${id}"]`);
}

/** Keeps the page moving while you drag near its top or bottom. */
export function scrollNear(desk: Element, clientY: number): void {
  const { top, bottom } = desk.getBoundingClientRect();
  const edge = 36;
  const past = clientY < top + edge ? clientY - top - edge : clientY > bottom - edge ? clientY - bottom + edge : 0;
  if (past) desk.scrollBy({ top: past / 2 });
}
