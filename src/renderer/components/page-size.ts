import { type RefObject, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { characterWidth, type PaperSize } from '../../shared/script/layout';
import { type App, zoomSteps } from '../app';
import { device, sizeOnTouch } from '../device';
import { usePinch } from '../pinch';
import { useStore } from '../store';
import { phoneEdge } from './page-parts';

/** Any smaller than this and a whole page is hard to read. */
const smallestPage = 0.75;

/**
 * How big to draw a page. On a touch screen, 100% is as big as it goes without running off the side, up
 * to its real size. That's the whole page where there's room for one, such as on an iPad, and otherwise
 * whole lines of it. `beside` is how wide the lines down its left are, such as 6rem. The room there is
 * comes back too, because the page is put back in the middle whenever that changes.
 */
export function usePageSize(app: App, desk: RefObject<HTMLElement | null>, paper: PaperSize, beside = '0'): { zoom: number; room: number } {
  const { zoom, interfaceSize } = useStore(app.preferences);
  const { isTouch } = useStore(device);
  const [room, setRoom] = useState(innerWidth);
  useLayoutEffect(() => {
    if (!isTouch) return;
    const measure = () => setRoom((now) => desk.current!.clientWidth || now);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(desk.current!);
    return () => observer.disconnect();
  }, [desk, isTouch]);
  if (!isTouch) return { zoom, room: 0 };
  const strip = parseFloat(beside) * 10 * sizeOnTouch(isTouch) * interfaceSize;
  const sizeFor = (points: number, taken = 0) => (room - taken - 2 * phoneEdge) / ((points * 4) / 3);
  const whole = sizeFor(paper.width, strip);
  return { zoom: zoom * Math.min(1, whole >= smallestPage ? whole : sizeFor(paper.columns * characterWidth)), room };
}

/**
 * Two fingers make the pages bigger or smaller, and whatever was between them stays there. The pages
 * are only stretched until you let go, because drawing a long script at every size on the way is slow.
 */
export function usePinchToZoom(app: App, desk: RefObject<HTMLElement | null>): void {
  const pinched = useRef<{ pages: HTMLElement; scale: number; x: number; y: number; across: number; down: number } | null>(null);
  usePinch(desk, {
    start: ({ x, y }) => {
      const pages = desk.current!.querySelector<HTMLElement>('.pages')!;
      const { left, top, width, height } = pages.getBoundingClientRect();
      pinched.current = { pages, scale: 1, x, y, across: (x - left) / width, down: (y - top) / height };
      pages.style.transformOrigin = `${x - left}px ${y - top}px`;
    },
    move: ({ scale, x, y }, first) => {
      const now = pinched.current!;
      const { zoom } = app.preferences.value;
      now.scale = Math.min(zoomSteps.at(-1)!, Math.max(zoomSteps[0]!, zoom * scale)) / zoom;
      Object.assign(now, { x, y });
      now.pages.style.transform = `translate(${x - first.x}px, ${y - first.y}px) scale(${now.scale})`;
    },
    end: () => {
      const { pages, scale, x, y, across, down } = pinched.current!;
      pinched.current = null;
      pages.style.transform = '';
      pages.style.transformOrigin = '';
      flushSync(() => app.changePreferences({ zoom: Math.round(app.preferences.value.zoom * scale * 100) / 100 }));
      const { left, top, width, height } = pages.getBoundingClientRect();
      desk.current!.scrollBy({ left: left + across * width - x, top: top + down * height - y, behavior: 'instant' });
    },
  });
}
