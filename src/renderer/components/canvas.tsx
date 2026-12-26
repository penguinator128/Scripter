import { type Dispatch, type RefObject, type SetStateAction, useLayoutEffect, useRef, useState } from 'react';
import type { Point } from '../../shared/film/people';
import { grid } from '../../shared/script/board';
import { usePinch } from '../pinch';
import { Icon } from './Icon';

// A space to move around in and zoom, which the node board and the character map share.

export interface View extends Point {
  zoom: number;
}
export interface Area extends Point {
  width: number;
  height: number;
}

const furthest = { out: 0.2, in: 2 };
const limit = (zoom: number) => Math.min(furthest.in, Math.max(furthest.out, zoom));

/** The space around some boxes, or a small one when there aren't any. */
export function areaAround(boxes: Area[]): Area {
  if (boxes.length === 0) return { x: 0, y: 0, width: 400, height: 300 };
  const x = Math.min(...boxes.map((box) => box.x));
  const y = Math.min(...boxes.map((box) => box.y));
  const width = Math.max(...boxes.map((box) => box.x + box.width)) - x;
  return { x, y, width, height: Math.max(...boxes.map((box) => box.y + box.height)) - y };
}

export interface Canvas {
  element: RefObject<HTMLDivElement | null>;
  view: View;
  setView: Dispatch<SetStateAction<View>>;
  /** How big it is on screen. */
  size: { width: number; height: number };
  /** Where a click is, from its top left corner. */
  pointIn: (event: { clientX: number; clientY: number }) => Point;
  /** The same place, going by what's drawn there. */
  onCanvas: (point: Point) => Point;
  zoomTo: (zoom: number, at?: Point) => void;
  /** Shows everything at once, as long as that isn't smaller than you'd like. */
  fit: (smallest?: number) => void;
  centreOn: (point: Point) => void;
}

/** `showing` names what's drawn on it, and everything's fitted in whenever that changes. */
export function useCanvas(showing: string, everything: () => Area): Canvas {
  const element = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<View>({ x: 20, y: 20, zoom: 1 });
  const [size, setSize] = useState({ width: 0, height: 0 });
  const fitted = useRef('');

  const pointIn = (event: { clientX: number; clientY: number }): Point => {
    const { left, top } = element.current!.getBoundingClientRect();
    return { x: event.clientX - left, y: event.clientY - top };
  };
  const zoomTo = (zoom: number, at: Point = { x: size.width / 2, y: size.height / 2 }) => setView((now) => zoomed(now, zoom, at));
  const fit = (smallest = furthest.out) => {
    const { x, y, width, height } = everything();
    const zoom = Math.max(smallest, Math.min(1, (size.width - 40) / width, (size.height - 60) / height));
    // In the middle, or from the start when it's too big for that.
    const from = (room: number, length: number) => Math.max((room - length * zoom) / 2, length * zoom > room ? 20 : 0);
    setView({ zoom, x: from(size.width, width) - x * zoom, y: from(size.height, height) - y * zoom });
  };

  useLayoutEffect(() => {
    const canvas = element.current!;
    let before = { width: 0, height: 0 };
    const measure = () => {
      const now = { width: canvas.clientWidth, height: canvas.clientHeight };
      setSize((size) => (size.width === now.width && size.height === now.height ? size : now));
      if (now.width === 0 || now.height === 0) return;
      // What's in the middle stays there, so filling the window or putting it back doesn't lose your place.
      const by = { x: (now.width - before.width) / 2, y: (now.height - before.height) / 2 };
      if (before.width > 0 && (by.x || by.y)) setView((view) => ({ ...view, x: view.x + by.x, y: view.y + by.y }));
      before = now;
    };
    // Straight away too, so everything's drawn where it belongs from the start.
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(canvas);
    // React's own wheel events can't stop the window from zooming.
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      const at = pointIn(event);
      setView((now) => {
        if (!event.ctrlKey && !event.metaKey) return { ...now, x: now.x - event.deltaX, y: now.y - event.deltaY };
        return zoomed(now, now.zoom * Math.exp(-event.deltaY / 200), at);
      });
    };
    canvas.addEventListener('wheel', wheel, { passive: false });
    return () => {
      observer.disconnect();
      canvas.removeEventListener('wheel', wheel);
    };
  }, []);

  const pinched = useRef(view);
  usePinch(element, {
    start: () => (pinched.current = view),
    move: ({ scale, x, y }, first) => {
      const at = pointIn({ clientX: first.x, clientY: first.y });
      const next = zoomed(pinched.current, pinched.current.zoom * scale, at);
      setView({ ...next, x: next.x + x - first.x, y: next.y + y - first.y });
    },
  });

  useLayoutEffect(() => {
    if (size.width < 100 || fitted.current === showing) return;
    fitted.current = showing;
    // It's always big enough to read to start with.
    fit(0.6);
  });

  return {
    element,
    view,
    setView,
    size,
    pointIn,
    onCanvas: ({ x, y }) => ({ x: (x - view.x) / view.zoom, y: (y - view.y) / view.zoom }),
    zoomTo,
    fit,
    centreOn: (point) => setView((now) => ({ ...now, x: size.width / 2 - point.x * now.zoom, y: size.height / 2 - point.y * now.zoom })),
  };
}

/** Zooms in or out, keeping whatever's at a point where it is. */
function zoomed(now: View, zoom: number, at: Point): View {
  const next = limit(zoom);
  const scale = next / now.zoom;
  return { zoom: next, x: at.x - (at.x - now.x) * scale, y: at.y - (at.y - now.y) * scale };
}

/** Moves and zooms the dots behind everything too. */
export function dotsFor({ x, y, zoom }: View) {
  const apart = grid * zoom * (zoom < 0.5 ? 4 : 1);
  return { backgroundPosition: `${x}px ${y}px`, backgroundSize: `${apart}px ${apart}px` };
}

export const spaceFor = ({ x, y, zoom }: View) => ({ transform: `translate(${x}px, ${y}px) scale(${zoom})` });

export function ZoomButtons({ canvas: { view, zoomTo, fit }, all }: { canvas: Canvas; all: string }) {
  return (
    <>
      <button className="tool" aria-label="Zoom out" onClick={() => zoomTo(view.zoom / 1.25)}>
        <Icon name="less" />
      </button>
      <button className="tool with-text" data-tip="Back to 100%" onClick={() => zoomTo(1)}>
        {Math.round(view.zoom * 100)}%
      </button>
      <button className="tool" aria-label="Zoom in" onClick={() => zoomTo(view.zoom * 1.25)}>
        <Icon name="add" />
      </button>
      <button className="tool with-text" data-tip={all} onClick={() => fit()}>
        Fit
      </button>
    </>
  );
}
