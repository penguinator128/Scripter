import type { Node } from 'prosemirror-model';
import type { EditorView } from 'prosemirror-view';
import { useEffect } from 'react';
import { device } from '../device';
import type { ScriptEditor } from '../editor/script-editor';

// For whatever's drawn beside the words on the page.

/** Lines things up with the script again after every change to it, and whenever its words move without one. */
export function useKeepBeside(editor: ScriptEditor, position: () => void): void {
  useEffect(() => {
    let { layout } = editor.snapshot.value;
    const stopWatching = editor.snapshot.watch(() => {
      const now = editor.snapshot.value.layout;
      if (now === layout) return;
      layout = now;
      position();
    });
    // Zooming does that, and so does a font arriving.
    const watcher = new ResizeObserver(position);
    watcher.observe(editor.view.dom);
    return () => {
      stopWatching();
      watcher.disconnect();
    };
  }, [editor, position]);
}

const looks = new WeakMap<Element, string>();

/** Whether something has to be drawn again. Most of it stays where it is while you type, so it isn't touched. */
export function isMoved(element: Element, look: string): boolean {
  if (looks.get(element) === look) return false;
  looks.set(element, look);
  return true;
}

const drawn = new WeakMap<EditorView, { doc: Node; lines: Map<string, HTMLElement> }>();

/** A line on the page, or an omitted scene. The script's only looked through once for each change. */
export function lineElement(view: EditorView, id: string): HTMLElement | undefined {
  const { doc } = view.state;
  const known = drawn.get(view);
  const found = known?.doc === doc ? known.lines.get(id) : undefined;
  if (found?.isConnected) return found;
  if (known?.doc === doc && !found) return undefined;
  const lines = new Map<string, HTMLElement>();
  for (const line of view.dom.querySelectorAll<HTMLElement>('.line[data-id], .omitted[data-id]')) lines.set(line.dataset.id!, line);
  drawn.set(view, { doc, lines });
  return lines.get(id);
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
