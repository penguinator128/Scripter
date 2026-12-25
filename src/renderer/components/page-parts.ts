import type { EditorView } from 'prosemirror-view';
import { device } from '../device';

// For whatever's drawn beside the words on the page.

/** A line on the page. Knowing where it starts saves looking through the whole script for it. */
export function lineElement(view: EditorView, id: string, pos?: number): Element | null {
  const there = pos === undefined ? null : view.nodeDOM(pos);
  if (there instanceof HTMLElement && there.dataset.id === id) return there;
  return view.dom.querySelector(`.line[data-id="${id}"]`);
}

/** What's left either side of the page on a touch screen, or of the words when they're all there's room for. In pixels. */
export const phoneEdge = 8;

/** Keeps the page moving while you drag near its top or bottom. */
export function scrollNear(desk: Element, clientY: number): void {
  const { top, bottom } = desk.getBoundingClientRect();
  const edge = 36;
  const past = clientY < top + edge ? clientY - top - edge : clientY > bottom - edge ? clientY - bottom + edge : 0;
  if (past) desk.scrollBy({ top: past / 2 });
}

/** How wide a page is on screen, with the lines and the notes that stick out beside it. */
export function roomBeside(page: Element): { wide: number; strip: number; left: number; right: number } {
  const { width: wide } = page.getBoundingClientRect();
  const style = getComputedStyle(page);
  const read = (name: string) => Number(style.getPropertyValue(name)) || 0;
  const pt = wide / read('--paper-width');
  return {
    wide,
    strip: page.querySelector<HTMLElement>('.structure')?.offsetWidth ?? 0,
    left: read('--left-notes') * pt,
    right: read('--right-notes') * pt,
  };
}

/** Decides what you see when there isn't room for everything: the page first, then the notes on its right, and then the ones on its left. */
export function bringInPage(desk: HTMLElement, page: Element): void {
  const { wide, strip, right } = roomBeside(page);
  const words = page.querySelector('.ProseMirror');
  const isWordsOnly = words !== null && device.value.isTouch && wide > desk.clientWidth;
  desk.toggleAttribute('data-words-only', isWordsOnly);
  // On a phone there's only room for the words. What's beside them is a small swipe away.
  if (isWordsOnly) {
    desk.scrollLeft += words.getBoundingClientRect().left - desk.getBoundingClientRect().left - phoneEdge;
    return;
  }
  const space = device.value.isTouch ? phoneEdge : parseFloat(getComputedStyle(desk).paddingLeft);
  const start = desk.scrollLeft + page.getBoundingClientRect().left - desk.getBoundingClientRect().left;
  desk.scrollLeft = Math.min(start - Math.max(space, strip), start + wide + Math.max(space, right) - desk.clientWidth);
}
