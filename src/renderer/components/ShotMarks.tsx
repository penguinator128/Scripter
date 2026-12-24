import type { EditorView } from 'prosemirror-view';
import { type CSSProperties, type KeyboardEvent, type PointerEvent, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { giveLanes } from '../../shared/script/lanes';
import { type Place, placeShot, type Shot } from '../../shared/script/shots';
import type { App } from '../app';
import { linesBetween, moveEnds } from '../editor/shot-commands';
import type { Session } from '../session';
import { changeShotList, isDraggingWords, linkDragged, openShot, shotMenu, shotName } from '../shots';
import { formatCount } from './format';
import { PopupMenu } from './PopupMenu';
import { shotDrag, useShots } from './shot-parts';

/** Where the space for the markers ends, in points from the edge of the page. Scene numbers start just after it. */
const room = 52;
const widest = 13;

/** Which lines a marker's beside, and where those start in the script when that's known. */
type Ends = Pick<Place, 'first' | 'last'> & Partial<Pick<Place, 'from' | 'lastFrom'>>;

interface Mark {
  shot: Shot;
  place: Ends;
  /** 0 is the one nearest the words. */
  lane: number;
  /** How many are side by side here. */
  lanes: number;
}

/** A line in the script while something's being dragged: its place in the order, and where it is on the page. */
interface Spot {
  id: string;
  top: number;
  bottom: number;
}

type Grip = 'first' | 'last' | 'both';
interface Drag {
  id: string;
  grip: Grip;
  startY: number;
  /** Which line was grabbed. */
  grabbed: number;
  hasMoved: boolean;
}

/**
 * A coloured marker beside the script for each shot, showing exactly which lines it covers. They're
 * drawn over the page's empty edge, so nothing on it ever moves.
 */
export function ShotMarks({ app, session }: { app: App; session: Session }) {
  const { editor } = session;
  const { shots, chosen } = useShots({ app, session });
  const root = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const spots = useRef<Spot[]>([]);
  /** Where a marker's been dragged to so far. Without an ID, it's a shot on its way here from the list. */
  const [preview, setPreview] = useState<{ id: string; first: string; last: string } | null>(null);
  const [pointedAt, setPointedAt] = useState<string | null>(null);
  const [linkTo, setLinkTo] = useState<string | null>(null);
  const [menu, setMenu] = useState<{ x: number; y: number; id: string } | null>(null);

  const placed = shots.flatMap((shot) => {
    const place = shot.id === preview?.id ? preview : shot.place;
    return place ? [{ shot, place }] : [];
  });
  // While one's being dragged the others stay where they are, and it goes back in beside them after.
  const lanes = giveLanes(placed.map(({ shot }) => shot.place ?? { from: -1, to: -1 }));
  const marks = placed.map((mark, index): Mark => ({ ...mark, ...lanes[index]! }));
  const bands = marks.filter(({ shot: { id } }) => id === chosen || id === pointedAt || id === preview?.id);
  const landing = preview?.id === '' ? preview : null;
  /** What each thing that's drawn is beside, in the order they're drawn. */
  const ends = useRef<Ends[]>([]);
  ends.current = [...bands.map(({ place }) => place), ...(landing ? [landing] : []), ...marks.map(({ place }) => place)];

  /** Lines up every marker with the words it's for. */
  const position = useCallback(() => {
    const around = root.current;
    if (!around || editor.view.isDestroyed) return;
    const { top: pageTop } = around.getBoundingClientRect();
    const rects = ends.current.map(({ first, last, from, lastFrom }) => {
      const [start, end] = [lineElement(editor.view, first, from), lineElement(editor.view, last, lastFrom)];
      if (!start || !end) return null;
      const { top } = start.getBoundingClientRect();
      return { top: top - pageTop, height: end.getBoundingClientRect().bottom - top };
    });
    around.querySelectorAll<HTMLElement>('[data-beside]').forEach(({ style }, index) => {
      const rect = rects[index];
      style.display = rect ? '' : 'none';
      if (!rect) return;
      style.top = `${rect.top}px`;
      style.height = `${rect.height}px`;
    });
  }, [editor]);
  useLayoutEffect(position);
  useEffect(() => {
    // Zooming, or a font arriving, moves the words without changing any of them.
    const watcher = new ResizeObserver(position);
    watcher.observe(editor.view.dom);
    return () => watcher.disconnect();
  }, [editor, position]);

  /** Looks up where every line is, once, as a drag starts. */
  const measure = useCallback(() => {
    const { top } = root.current!.getBoundingClientRect();
    spots.current = [...editor.view.dom.querySelectorAll<HTMLElement>('.line[data-id]')].map((line) => {
      const rect = line.getBoundingClientRect();
      return { id: line.dataset.id!, top: rect.top - top, bottom: rect.bottom - top };
    });
  }, [editor]);
  /** The line nearest a point on the screen. */
  const lineAt = useCallback((clientY: number): number => {
    const y = clientY - root.current!.getBoundingClientRect().top;
    let nearest = 0;
    let least = Infinity;
    spots.current.forEach(({ top, bottom }, index) => {
      const away = y < top ? top - y : y > bottom ? y - bottom : 0;
      if (away < least) [nearest, least] = [index, away];
    });
    return nearest;
  }, []);

  // Shots dragged from the list, and words dragged on to a marker.
  useEffect(() => {
    const desk = root.current!.closest<HTMLElement>('.desk')!;
    const markAt = (event: DragEvent) => (event.target as Element).closest?.<HTMLElement>('.shot-mark')?.dataset.mark ?? null;
    const isShot = ({ dataTransfer }: DragEvent) => dataTransfer?.types.includes(shotDrag) ?? false;
    const over = (event: DragEvent) => {
      if (isShot(event)) {
        event.preventDefault();
        event.stopPropagation();
        event.dataTransfer!.dropEffect = 'move';
        if (spots.current.length === 0) measure();
        const line = spots.current[lineAt(event.clientY)];
        if (line) setPreview((now) => (now?.first === line.id ? now : { id: '', first: line.id, last: line.id }));
        return;
      }
      const id = isDraggingWords(session) ? markAt(event) : null;
      setLinkTo(id);
      if (!id) return;
      event.preventDefault();
      event.dataTransfer!.dropEffect = 'copy';
    };
    const finish = () => {
      spots.current = [];
      setPreview(null);
      setLinkTo(null);
    };
    const leave = (event: DragEvent) => desk.contains(event.relatedTarget as Node | null) || finish();
    const drop = (event: DragEvent) => {
      const id = isDraggingWords(session) ? markAt(event) : null;
      if (id || isShot(event)) {
        event.preventDefault();
        event.stopPropagation();
      }
      if (id) linkDragged(session, id);
      else if (isShot(event)) {
        const moved = event.dataTransfer!.getData(shotDrag);
        const line = spots.current[lineAt(event.clientY)];
        if (line && changeShotList(session, (list, shots) => placeShot(list, shots, moved, [line.id]))) session.inspect({ kind: 'shot', id: moved });
      }
      finish();
    };
    // Safari only says "enter" at first, so letting go straight away would be missed without it.
    desk.addEventListener('dragenter', over, true);
    desk.addEventListener('dragover', over, true);
    desk.addEventListener('drop', drop, true);
    desk.addEventListener('dragleave', leave);
    return () => {
      desk.removeEventListener('dragenter', over, true);
      desk.removeEventListener('dragover', over, true);
      desk.removeEventListener('drop', drop, true);
      desk.removeEventListener('dragleave', leave);
    };
  }, [session, measure, lineAt]);

  /** Where the marker would be if it were let go now. */
  const placeAt = (clientY: number, { shot }: Mark): { first: string; last: string } => {
    const { grip, grabbed } = drag.current!;
    const lines = spots.current;
    const { first, last } = shot.place!;
    const [start, end] = [first, last].map((id) => lines.findIndex((line) => line.id === id)) as [number, number];
    if (start < 0 || end < 0) return { first, last };
    const now = lineAt(clientY);
    if (grip === 'both') {
      const by = Math.max(-start, Math.min(lines.length - 1 - end, now - grabbed));
      return { first: lines[start + by]!.id, last: lines[end + by]!.id };
    }
    // An end can be dragged past the other one, and then it's the other end.
    const fixed = grip === 'first' ? end : start;
    return { first: lines[Math.min(fixed, now)]!.id, last: lines[Math.max(fixed, now)]!.id };
  };

  const press = (event: PointerEvent, { shot }: Mark) => {
    if (event.button !== 0) return;
    event.stopPropagation();
    event.preventDefault();
    const { currentTarget, target, clientY, pointerId } = event;
    currentTarget.setPointerCapture(pointerId);
    (currentTarget as HTMLElement).focus({ preventScroll: true });
    measure();
    const grip = ((target as HTMLElement).dataset.end ?? 'both') as Grip;
    drag.current = { id: shot.id, grip, startY: clientY, grabbed: lineAt(clientY), hasMoved: false };
  };
  const move = (event: PointerEvent, mark: Mark) => {
    const now = drag.current;
    if (!now) return;
    if (!now.hasMoved && Math.abs(event.clientY - now.startY) < 4) return;
    now.hasMoved = true;
    scrollNear(root.current!.closest('.desk')!, event.clientY);
    const next = placeAt(event.clientY, mark);
    setPreview((before) => (before?.first === next.first && before.last === next.last ? before : { id: now.id, ...next }));
  };
  const release = (event: PointerEvent, mark: Mark) => {
    const now = drag.current;
    if (!now) return;
    const next = now.hasMoved ? placeAt(event.clientY, mark) : null;
    drag.current = null;
    spots.current = [];
    setPreview(null);
    if (!next) return openShot(app, session, now.id);
    changeShotList(session, (list, shots) => placeShot(list, shots, now.id, linesBetween(editor.doc, next.first, next.last)));
    session.inspect({ kind: 'shot', id: now.id });
  };
  const cancel = () => {
    drag.current = null;
    spots.current = [];
    setPreview(null);
  };
  const key = (event: KeyboardEvent, { shot }: Mark) => {
    event.stopPropagation();
    const step = { ArrowUp: -1, ArrowDown: 1 }[event.key];
    if (event.key === 'Enter' || event.key === ' ') openShot(app, session, shot.id);
    else if (event.key === 'Escape') {
      if (drag.current) cancel();
      else app.backToScript();
    }
    else if (step) {
      const covers = moveEnds(editor.doc, shot.place!, event.shiftKey ? { last: step } : { first: step, last: step });
      if (covers) changeShotList(session, (list, shots) => placeShot(list, shots, shot.id, covers));
    }
    event.preventDefault();
  };

  return (
    <div ref={root} className="shot-marks">
      {bands.map(({ shot: { id, colour } }) => (
        <span key={id} data-beside="" className="shot-band" style={{ '--shot': colour } as CSSProperties} />
      ))}
      {landing && <span data-beside="" className="shot-band landing" />}
      {marks.map((mark) => {
        const { shot, lane, lanes } = mark;
        const { id, number, colour } = shot;
        const width = Math.min(widest, room / lanes);
        // Numbers that would run into each other go one under the other instead.
        const step = lane % Math.ceil(widest / width);
        const style = { '--shot': colour, '--left': room - (lane + 1) * width, '--width': width, '--step': step } as CSSProperties;
        return (
          <button
            key={id}
            type="button"
            className={['shot-mark', id === chosen && 'chosen', id === linkTo && 'link-here'].filter(Boolean).join(' ')}
            data-beside=""
            data-mark={id}
            style={style}
            tabIndex={id === chosen ? 0 : -1}
            aria-label={`Shot ${number}, beside ${formatCount(shot.place?.lines ?? 1, 'line')}`}
            data-tip={`Shot ${shotName(shot)}`}
            data-tip-hint="Click to open it. Drag either end to cover more or fewer lines."
            onMouseDown={(event) => event.stopPropagation()}
            onPointerDown={(event) => press(event, mark)}
            onPointerMove={(event) => move(event, mark)}
            onPointerUp={(event) => release(event, mark)}
            onPointerCancel={cancel}
            onPointerEnter={() => setPointedAt(id)}
            onPointerLeave={() => setPointedAt(null)}
            onKeyDown={(event) => key(event, mark)}
            onContextMenu={(event) => {
              event.preventDefault();
              event.stopPropagation();
              setMenu({ x: event.clientX, y: event.clientY, id });
            }}
          >
            <span className="shot-mark-number">{number}</span>
            <span className="shot-mark-end" data-end="first" />
            <span className="shot-mark-end" data-end="last" />
          </button>
        );
      })}
      {menu && (
        <PopupMenu label="Shot" x={menu.x} y={menu.y} choices={shotMenu(app, session, menu.id)} onClose={() => setMenu(null)} />
      )}
    </div>
  );
}

/** A line on the page. Knowing where it starts saves looking through the whole script for it. */
function lineElement(view: EditorView, id: string, pos?: number): Element | null {
  const there = pos === undefined ? null : view.nodeDOM(pos);
  if (there instanceof HTMLElement && there.dataset.id === id) return there;
  return view.dom.querySelector(`.line[data-id="${id}"]`);
}

/** Keeps the page moving while you drag near its top or bottom. */
function scrollNear(desk: Element, clientY: number): void {
  const { top, bottom } = desk.getBoundingClientRect();
  const edge = 36;
  const past = clientY < top + edge ? clientY - top - edge : clientY > bottom - edge ? clientY - bottom + edge : 0;
  if (past) desk.scrollBy({ top: past / 2 });
}
