import {
  type CSSProperties, type KeyboardEvent, memo, type PointerEvent as ReactPointerEvent, type RefObject, useCallback, useEffect, useLayoutEffect, useMemo,
  useRef, useState,
} from 'react';
import type { Box } from '../../shared/board/routes';
import type { Point } from '../../shared/film/people';
import { type DrawnArrow, type PlacedNote, routeArrows, settle, spreadOut } from '../../shared/script/arrow-routes';
import { arrowShapes } from '../../shared/script/arrow-shapes';
import { papers } from '../../shared/script/layout';
import {
  type Arrow, arrowPlaces, leastSticky, leftGap, type ListedSticky, listStickies, overlap, type Sticky, stickyName,
} from '../../shared/script/stickies';
import type { App } from '../app';
import { placeSticky, type Pointed } from '../editor/sticky-commands';
import type { Session } from '../session';
import {
  addNote, changeNote, colourNote, deleteNote, foldNote, noteMenu, pointAtSelection, pointNote, removeArrowFrom, writeNote,
} from '../stickies';
import { useStore } from '../store';
import { afterPress } from '../press';
import { keepFocus, tip } from './controls';
import { followPointer } from './follow-pointer';
import { Icon } from './Icon';
import { aimAt, onPage, type Ruler, rulerOn, targetOn } from './page-ruler';
import { isMoved, lineElement, useKeepBeside } from './page-parts';
import { usePassedOn } from './passed-on';
import { type MenuChoice, PopupMenu } from './PopupMenu';
import { StickySwatches } from './sticky-parts';

/** Sides and corners you can drag to change a note's size: left, right, bottom, and both ends of that. */
const grips = ['e', 'w', 's', 'se', 'sw'] as const;
type Grip = (typeof grips)[number];

/**
 * What the pointer's holding. It's drawn as it moves, and nothing in the script changes until it's let
 * go, so it's always one step to undo.
 */
type Held =
  | { kind: 'new'; box: Box; side: Sticky['side'] }
  | { kind: 'note' | 'size'; id: string; box: Box; side: Sticky['side'] }
  | { kind: 'arrow'; id: string; arrow: string | null; tip: Point; pointed: Pointed | null }
  | { kind: 'lines'; id: string; arrow: string; pointed: Pointed };

/** Everything on the page, the last time it was measured. */
interface Measured {
  /** Where each note belongs, before any move down to keep off each other. */
  notes: PlacedNote[];
  /** How wide the lines down the side of the page are. Notes on the left go past them. */
  strip: number;
}

/** What happens while something's held, in points on the page. */
interface Handling {
  move: (at: Point) => Held;
  drop: (now: Held) => void;
  click?: () => void;
  /** Undoes anything that was only drawn. The script hasn't changed. */
  putBack?: () => void;
  /** Whether a click picks it up too, for when holding a button down is awkward. */
  isLoose?: boolean;
}

/** What each part of a note calls when it's used. It always does the newest thing, so nothing needs redrawing for it. */
interface Hands {
  press: (event: ReactPointerEvent, sticky: Sticky) => void;
  size: (event: ReactPointerEvent, sticky: Sticky, grip: Grip) => void;
  arrow: (event: ReactPointerEvent, sticky: Sticky, arrow: string | null) => void;
  lines: (event: ReactPointerEvent, sticky: Sticky, arrow: Arrow, end: 'first' | 'last') => void;
  key: (event: KeyboardEvent, sticky: Sticky) => void;
  menu: (event: { clientX: number; clientY: number; preventDefault: () => void; stopPropagation: () => void }, choices: MenuChoice[]) => void;
}

/** The notes you can see now. */
export function useStickies(app: App, session: Session): ListedSticky[] {
  const { doc, scenes, settings } = useStore(session.editor.settled);
  const { showDoneNotes } = useStore(app.preferences);
  return useMemo(
    () => listStickies(doc, scenes, settings.stickies).filter(({ sticky }) => showDoneNotes || !sticky.isDone),
    [doc, scenes, settings.stickies, showDoneNotes],
  );
}

/** How far notes stick out from each side of the page, in points. */
export function roomForNotes(stickies: Pick<Sticky, 'side' | 'away' | 'width'>[]): { left: number; right: number } {
  const room = (side: Sticky['side']) => Math.max(0, ...stickies.filter((one) => one.side === side).map(({ away, width }) => away + width + 6));
  return { left: room('left'), right: room('right') };
}

/**
 * Your sticky notes, in the space beside the page, with arrows to what they're about. Notes are never
 * part of the page, so they don't move a word.
 */
export function StickyNotes({ app, session, notes, hasGaps, strip }: {
  app: App;
  session: Session;
  notes: ListedSticky[];
  hasGaps: boolean;
  /** How wide the lines down the side of the page are, since notes on the left go past them. */
  strip: string | undefined;
}) {
  const { editor } = session;
  const { settings } = useStore(editor.settled);
  const inspected = useStore(session.inspected);
  const writing = useStore(session.stickyWriting);
  const toShow = useStore(session.stickyToShow);
  const { noteColour } = useStore(app.preferences);
  const root = useRef<HTMLDivElement>(null);
  const held = useRef<Held | null>(null);
  const measured = useRef<Measured>({ notes: [], strip: 0 });
  /** Where every note's drawn, which is what you're pointing at. */
  const shown = useRef<PlacedNote[]>([]);
  const [holding, setHolding] = useState<Held['kind'] | null>(null);
  const [pointedAt, setPointedAt] = useState<string | null>(null);
  const [menu, setMenu] = useState<{ x: number; y: number; choices: MenuChoice[] } | null>(null);
  const paper = papers[settings.paper];
  const picked = inspected.kind === 'sticky' ? inspected.id : null;
  const latest = useRef({ notes, paper, hasGaps });
  latest.current = { notes, paper, hasGaps };

  const ruler = useCallback((): Ruler => rulerOn(root.current!, latest.current.paper), []);

  /** Draws every note and arrow where it belongs, or where it's being held. */
  const draw = useCallback(() => {
    const around = root.current!;
    const { paper, hasGaps } = latest.current;
    const now = held.current;
    let placed = spreadOut(measured.current.notes);
    if (now?.kind === 'note' || now?.kind === 'size') {
      placed = placed.map((note) => (note.id === now.id ? { ...note, ...now.box, side: now.side } : note));
    }
    shown.current = placed;
    const cards = new Map([...around.querySelectorAll<HTMLElement>('.sticky')].map((card) => [card.dataset.note!, card]));
    for (const { id, ...note } of placed) {
      const [card, x, y] = [cards.get(id), note.x.toFixed(2), note.y.toFixed(2)];
      if (!card || !isMoved(card, `${x} ${y}`)) continue;
      card.style.setProperty('--x', x);
      card.style.setProperty('--y', y);
    }
    const arrows = new Map(routeArrows(placed, paper).map((arrow) => [arrow.id, arrow]));
    for (const group of around.querySelectorAll<SVGGElement>('.arrow[data-arrow]')) {
      const isHeld = now && 'arrow' in now && now.arrow === group.dataset.arrow;
      drawArrow(group, isHeld ? undefined : arrows.get(group.dataset.arrow!));
    }

    const aim = around.querySelector<SVGGElement>('.arrow.aim')!;
    const note = now && 'pointed' in now ? placed.find(({ id }) => id === now.id) : undefined;
    if (!note || !now || !('pointed' in now)) drawArrow(aim, undefined);
    else {
      const target = now.pointed && targetOn(editor, ruler(), now.pointed, hasGaps);
      const [snapped] = target ? routeArrows([{ ...note, arrows: [{ id: 'aim', target }] }], paper) : [];
      const old = now.arrow ? arrows.get(now.arrow)?.points[0] : undefined;
      const start = old ?? { x: note.side === 'right' ? note.x : note.x + note.width, y: note.y + Math.min(note.height / 2, 15) };
      drawArrow(aim, { boxes: snapped?.boxes ?? [], brackets: snapped?.brackets ?? [], points: now.kind === 'arrow' ? [start, now.tip] : (snapped?.points ?? []) });
    }

    const { style } = around.querySelector<HTMLElement>('.sticky-draft')!;
    style.display = now?.kind === 'new' ? '' : 'none';
    if (now?.kind === 'new') {
      // It can be wider than what you can see, but it's only drawn as far as that, or the page would start to slide.
      const desk = around.closest('.desk')!;
      const { left: edge } = desk.getBoundingClientRect();
      const [least, most] = [edge + 4, edge + desk.clientWidth - 4].map((x) => onPage(ruler(), x, 0).x) as [number, number];
      const left = Math.max(least, now.box.x);
      const drawn = { ...now.box, x: left, width: Math.max(0, Math.min(most, now.box.x + now.box.width) - left) };
      for (const [name, value] of Object.entries(drawn)) style.setProperty(`--${name}`, value.toFixed(2));
    }
  }, [editor, ruler]);

  /** Finds the line each note's beside and the words its arrows point at, then draws them all. */
  const position = useCallback(() => {
    const around = root.current;
    const { view } = editor;
    if (!around || view.isDestroyed) return;
    const { notes, paper, hasGaps } = latest.current;
    const now = ruler();
    // A page that isn't on screen yet has no size to measure by. This runs again as soon as it has.
    if (now.pt === 0) return;
    // Its words can have moved since the arrow was last drawn.
    const places = arrowPlaces(editor.doc);
    const strip = (around.parentElement!.querySelector<HTMLElement>('.structure')?.offsetWidth ?? 0) / now.pt;
    const cards = new Map([...around.querySelectorAll<HTMLElement>('.sticky')].map((card) => [card.dataset.note!, card]));
    const placed = notes.map(({ sticky, arrows }): PlacedNote => {
      const { id, line, side, away, width, down } = sticky;
      const top = lineElement(view, line)?.getBoundingClientRect().top;
      return {
        id, side, width,
        x: side === 'right' ? paper.width + away : -strip - away - width,
        y: Math.max(0, (top === undefined ? 0 : onPage(now, 0, top).y) + down),
        height: (cards.get(id)?.getBoundingClientRect().height ?? 0) / now.pt,
        arrows: arrows.flatMap(({ arrow }) => {
          const place = places.get(arrow.id);
          const target = place && targetOn(editor, now, { ...place, kind: arrow.kind }, hasGaps);
          return target ? [{ id: arrow.id, target }] : [];
        }),
      };
    });
    measured.current = { notes: placed, strip };
    draw();
    // Its buttons are above it, unless it's at the very top and there's no room.
    const card = around.querySelector('.sticky.picked');
    const bar = card?.querySelector('.sticky-bar');
    const above = card ? card.getBoundingClientRect().top - around.closest('.desk')!.getBoundingClientRect().top : 0;
    if (bar) bar.classList.toggle('below', above < bar.getBoundingClientRect().height + 12);
  }, [editor, ruler, draw]);

  useLayoutEffect(position, [position, paper, notes, hasGaps, strip, picked, writing, holding]);
  useKeepBeside(editor, position);
  useLayoutEffect(() => {
    if (!holding) return;
    // Everything on the desk shows that you're holding something, wherever the pointer goes.
    const { dataset } = root.current!.closest<HTMLElement>('.desk')!;
    dataset.holding = holding;
    return () => void delete dataset.holding;
  }, [holding]);
  const everyNote = notes.map(({ sticky }) => sticky.id).join(' ');
  useEffect(() => {
    // A note grows as you write in it.
    const watcher = new ResizeObserver(position);
    for (const card of root.current!.querySelectorAll('.sticky')) watcher.observe(card);
    return () => watcher.disconnect();
  }, [position, everyNote]);

  useEffect(() => {
    if (!toShow) return;
    session.stickyToShow.set(null);
    const card = root.current!.querySelector(`.sticky[data-note="${toShow}"]`);
    if (!card) return;
    const [seen, { top, bottom }] = [card.closest('.desk')!.getBoundingClientRect(), card.getBoundingClientRect()];
    const isSeen = top >= seen.top && bottom <= seen.bottom;
    card.scrollIntoView({ block: isSeen ? 'nearest' : 'center', inline: 'nearest' });
  }, [session, toShow]);
  const isWritingGone = writing !== null && !notes.some(({ sticky }) => sticky.id === writing.id);
  useEffect(() => {
    if (isWritingGone) session.stickyWriting.set(null);
  }, [session, isWritingGone]);
  useEffect(() => () => session.stickyWriting.set(null), [session]);

  /** Starts holding something, and follows the pointer until it's let go. */
  const hold = useCallback((event: PointerEvent, on: Handling) => {
    const desk = root.current!.closest<HTMLElement>('.desk')!;
    /** Puts everything back, and hands over what was being held. */
    const letGo = () => {
      const now = held.current;
      held.current = null;
      on.putBack?.();
      setHolding(null);
      return now;
    };
    const follower = {
      move: (x: number, y: number) => {
        held.current = on.move(onPage(ruler(), x, y));
        setHolding(held.current.kind);
        draw();
      },
      drop: () => {
        const now = letGo();
        if (now) on.drop(now);
      },
      click: on.click,
      cancel: () => void letGo(),
    };
    followPointer(desk, event, follower, on.isLoose);
  }, [draw, ruler]);

  /**
   * The line a note belongs with at a certain height: the first one an arrow of its points at, if that's
   * not far away, or whichever's beside it. It goes wherever that line goes.
   */
  const lineFor = useCallback((y: number, arrows: { line: string }[] = []): Pick<Sticky, 'line' | 'down'> => {
    const now = ruler();
    const topOf = (line: Element) => onPage(now, 0, line.getBoundingClientRect().top).y;
    for (const { line } of arrows) {
      const element = lineElement(editor.view, line);
      if (element && Math.abs(topOf(element) - y) < 180) return { line, down: y - topOf(element) };
    }
    let best = { line: '', down: 0, away: Infinity };
    for (const element of editor.view.dom.querySelectorAll<HTMLElement>('.line[data-id], .omitted[data-id]')) {
      const { top, bottom } = element.getBoundingClientRect();
      // Its first row is what's beside the line, and that's a little under its top edge.
      const [from, to] = [onPage(now, 0, top).y, onPage(now, 0, bottom).y];
      const away = Math.max(from - y - 14, y + 14 - to, 0);
      if (away < best.away) best = { line: element.dataset.id!, down: y - from, away };
    }
    return { line: best.line, down: best.down };
  }, [editor, ruler]);

  // Dragging in the empty space beside the page draws a new one. By touch, that scrolls instead.
  useEffect(() => {
    const desk = root.current!.closest<HTMLElement>('.desk')!;
    const press = (event: PointerEvent) => {
      const { button, pointerType } = event;
      if (button !== 0 || pointerType === 'touch' || !isBesidePage(desk, event)) return;
      const { paper } = latest.current;
      const start = onPage(ruler(), event.clientX, event.clientY);
      const side = start.x > paper.width / 2 ? 'right' : 'left';
      const outside = (x: number) => (side === 'right' ? Math.max(paper.width - overlap, x) : Math.min(-measured.current.strip - leftGap, x));
      hold(event, {
        move: (at) => {
          const [one, other] = [outside(start.x), outside(at.x)];
          return {
            kind: 'new', side,
            box: { x: Math.min(one, other), y: Math.min(start.y, at.y), width: Math.abs(one - other), height: Math.abs(start.y - at.y) },
          };
        },
        drop: (now) => {
          if (now.kind !== 'new') return;
          const { box } = now;
          const [width, height] = [Math.max(leastSticky.width, box.width), Math.max(leastSticky.height, box.height)];
          const away = side === 'right' ? box.x - paper.width : -measured.current.strip - box.x - box.width;
          addNote(app, session, { side, away, width, height, ...lineFor(box.y) });
        },
      });
    };
    desk.addEventListener('pointerdown', press);
    return () => desk.removeEventListener('pointerdown', press);
  }, [app, session, hold, lineFor, ruler]);

  const placeOf = (id: string) => shown.current.find((one) => one.id === id)!;
  const pointsAt = (id: string) => notes.find(({ sticky }) => sticky.id === id)?.arrows.flatMap(({ place }) => place ?? []) ?? [];

  const hands = useRef<Hands>(null!);
  hands.current = {
    press: (event, sticky) => {
      const { id } = sticky;
      session.inspect({ kind: 'sticky', id });
      const { clientX, clientY, nativeEvent } = event;
      const [start, before] = [onPage(ruler(), clientX, clientY), placeOf(id)];
      hold(nativeEvent, {
        click: () => writeNote(session, id, letterAt(clientX, clientY)),
        move: (at) => {
          const box = { x: before.x + at.x - start.x, y: before.y + at.y - start.y, width: before.width, height: before.height };
          return { kind: 'note', id, box, side: box.x + box.width / 2 < paper.width / 2 ? 'left' : 'right' };
        },
        drop: (now) => {
          if (now.kind !== 'note') return;
          const { box, side } = now;
          const { strip, notes: real } = measured.current;
          const away = side === 'right' ? Math.max(-overlap, box.x - paper.width) : Math.max(leftGap, -strip - box.x - box.width);
          const x = side === 'right' ? paper.width + away : -strip - away - box.width;
          const next = settle({ ...box, x, side, id }, shown.current.filter((one) => one.id !== id), new Map(real.map((one) => [one.id, one.y])));
          editor.apply(placeSticky(editor.state, id, { side, away, was: null, ...lineFor(next.y, pointsAt(id)) }, next.before));
          session.stickyToShow.set(id);
        },
      });
    },
    size: (event, sticky, grip) => {
      const { id } = sticky;
      event.stopPropagation();
      session.inspect({ kind: 'sticky', id });
      const [start, before] = [onPage(ruler(), event.clientX, event.clientY), placeOf(id)];
      const card = root.current!.querySelector<HTMLElement>(`.sticky[data-note="${id}"]`)!;
      const wear = (width: number, height: number) => {
        card.style.setProperty('--width', String(width));
        card.style.setProperty('--height', String(height));
      };
      const { strip } = measured.current;
      // Only the bottom changes how tall it is. The sides leave that to its words.
      let { height } = sticky;
      hold(event.nativeEvent, {
        move: (at) => {
          const [right, bottom] = [before.x + before.width, before.y + before.height];
          let { x, width } = before;
          if (grip.includes('e')) width = Math.max(leastSticky.width, (sticky.side === 'left' ? Math.min(at.x - start.x + right, -strip - leftGap) : at.x - start.x + right) - x);
          if (grip.includes('w')) {
            x = Math.min(right - leastSticky.width, sticky.side === 'right' ? Math.max(paper.width - overlap, at.x - start.x + x) : at.x - start.x + x);
            width = right - x;
          }
          if (grip.includes('s')) height = Math.max(leastSticky.height, at.y - start.y + bottom - before.y);
          wear(width, height);
          return { kind: 'size', id, side: sticky.side, box: { x, y: before.y, width, height: card.getBoundingClientRect().height / ruler().pt } };
        },
        putBack: () => wear(sticky.width, sticky.height),
        drop: (now) => {
          if (now.kind !== 'size') return;
          const { x, width } = now.box;
          const away = sticky.side === 'right' ? x - paper.width : -strip - x - width;
          changeNote(session, id, { width, away, ...(grip.includes('s') && { height }) });
        },
      });
    },
    arrow: (event, sticky, arrow) => {
      if (event.button !== 0) return;
      event.stopPropagation();
      event.preventDefault();
      const { id } = sticky;
      session.inspect({ kind: 'sticky', id });
      hold(event.nativeEvent, {
        isLoose: true,
        move: (at) => ({ kind: 'arrow', id, arrow, tip: at, pointed: aimAt(editor, ruler(), at) }),
        drop: (now) => {
          if (now.kind !== 'arrow' || !now.pointed) return;
          const { pointed } = now;
          const line = editor.doc.resolve(pointed.from).parent.attrs.id as string;
          // It goes with its first arrow, so that one decides which line it belongs to.
          const [first] = sticky.arrows.filter((one) => one.lost === null && one.id !== arrow);
          const { y } = measured.current.notes.find((one) => one.id === id)!;
          pointNote(session, id, arrow, pointed, first ? {} : { was: null, ...lineFor(y, [{ line }]) });
        },
      });
    },
    lines: (event, sticky, arrow, end) => {
      if (event.button !== 0) return;
      event.stopPropagation();
      event.preventDefault();
      const { id } = sticky;
      const place = notes.find((one) => one.sticky.id === id)?.arrows.find((one) => one.arrow.id === arrow.id)?.place;
      if (!place) return;
      // The row at the other end stays where it is.
      const layout = editor.snapshot.value.layout;
      const rows = layout.wordsAt(place.from, place.to);
      const row = end === 'first' ? rows.at(-1) : rows[0];
      const fixed = row && layout.wordsAt(...edgesOf(editor, row.from)).find(({ from, to }) => from <= row.from && row.to <= to);
      if (!fixed) return;
      let pointed: Pointed = { kind: 'lines', from: place.from, to: place.to };
      hold(event.nativeEvent, {
        move: (at) => {
          const row = aimAt(editor, ruler(), at, true);
          if (row) pointed = { kind: 'lines', from: Math.min(row.from, fixed.from), to: Math.max(row.to, fixed.to) };
          return { kind: 'lines', id, arrow: arrow.id, pointed };
        },
        drop: () => pointNote(session, id, arrow.id, pointed),
      });
    },
    key: (event, sticky) => {
      const { id, away, down, side } = sticky;
      const step = event.shiftKey ? 1 : 6;
      const across = { ArrowLeft: -step, ArrowRight: step }[event.key];
      const move = { ArrowUp: -step, ArrowDown: step }[event.key];
      if (event.key === 'Enter') writeNote(session, id);
      else if (event.key === 'Delete' || event.key === 'Backspace') deleteNote(app, session, id);
      else if (event.key === 'Escape') app.backToScript();
      else if (move) changeNote(session, id, { down: down + move });
      else if (across) changeNote(session, id, { away: Math.max(side === 'right' ? -overlap : leftGap, away + (side === 'right' ? across : -across)) });
      else return;
      event.preventDefault();
    },
    menu: (event, choices) => {
      event.preventDefault();
      event.stopPropagation();
      setMenu({ x: event.clientX, y: event.clientY, choices });
    },
  };

  return (
    <div ref={root} className="stickies">
      <div className="note-edge" />
      <svg className="arrows" viewBox="0 0 1 1" aria-hidden="true">
        {notes.map(({ sticky, arrows }) =>
          arrows.map(({ arrow, place }) => {
            if (!place) return null;
            const isPicked = sticky.id === picked;
            const look = ['arrow', isPicked && 'picked', sticky.id === pointedAt && 'pointed-at', sticky.isDone && 'done'].filter(Boolean).join(' ');
            return (
              <g key={arrow.id} className={look} data-arrow={arrow.id} data-colour={sticky.colour}>
                <ArrowParts />
                {isPicked && (
                  <>
                    <circle
                      className="arrow-tip"
                      r={5}
                      onPointerDown={(event) => hands.current.arrow(event, sticky, arrow.id)}
                      onContextMenu={(event) => hands.current.menu(event, arrowMenu(session, sticky, arrow))}
                    />
                    {arrow.kind === 'lines' &&
                      (['first', 'last'] as const).map((end) => (
                        <rect key={end} className="arrow-end" data-end={end} width={6} height={6} rx={1} onPointerDown={(event) => hands.current.lines(event, sticky, arrow, end)} />
                      ))}
                  </>
                )}
              </g>
            );
          }),
        )}
        <g className="arrow aim" data-colour={notes.find(({ sticky }) => sticky.id === picked)?.sticky.colour}>
          <ArrowParts />
        </g>
      </svg>
      <div className="sticky-draft" data-colour={noteColour} style={{ display: 'none' }} />
      {notes.map(({ sticky, arrows }) => (
        <Card
          key={sticky.id}
          app={app}
          session={session}
          sticky={sticky}
          lost={arrows.find(({ arrow, place, isOmitted }) => !place && !isOmitted && arrow.lost !== null)?.arrow.lost ?? null}
          isPicked={sticky.id === picked}
          writing={sticky.id === writing?.id ? writing : null}
          isHeld={sticky.id === picked && holding !== null}
          hands={hands}
          onPointAt={setPointedAt}
        />
      ))}
      {menu && <PopupMenu label="Sticky Note" x={menu.x} y={menu.y} choices={menu.choices} onClose={() => setMenu(null)} />}
    </div>
  );
}

/** Whether a press was in the empty space around the page, or right on its edge. The scroll bars are in that space too. */
export function isBesidePage(desk: HTMLElement, { target, clientX, clientY }: MouseEvent): boolean {
  if (target !== desk && !(target instanceof HTMLElement && target.matches('.pages, .note-edge'))) return false;
  const { left, top } = desk.getBoundingClientRect();
  return clientX - left < desk.clientWidth && clientY - top < desk.clientHeight;
}

/** The start and the end of the line some words are in. */
function edgesOf({ doc }: Session['editor'], pos: number): [from: number, to: number] {
  const $pos = doc.resolve(pos);
  return [$pos.start(), $pos.end()];
}

const ArrowParts = () => (
  <>
    <path className="arrow-round" />
    <path className="arrow-bracket" />
    <path className="arrow-shaft" />
    <path className="arrow-head" />
  </>
);

function drawArrow(group: SVGGElement, arrow: Pick<DrawnArrow, 'points' | 'boxes' | 'brackets'> | undefined): void {
  const { round, bracket, line, head } = arrow ? arrowShapes(arrow) : { round: '', bracket: '', line: '', head: '' };
  const shapes = [round, bracket, line, head];
  // It has handles to drag while its note's picked.
  if (!isMoved(group, [group.childElementCount, ...shapes].join())) return;
  group.style.display = arrow ? '' : 'none';
  if (!arrow) return;
  const { points, brackets } = arrow;
  group.querySelectorAll('path').forEach((path, index) => path.setAttribute('d', shapes[index]!));
  const tip = points.at(-1);
  const handle = group.querySelector('.arrow-tip');
  if (tip && handle) {
    handle.setAttribute('cx', String(tip.x));
    handle.setAttribute('cy', String(tip.y));
  }
  const ends = [brackets[0]?.[1], brackets.at(-1)?.[2]];
  group.querySelectorAll('.arrow-end').forEach((end, index) => {
    end.setAttribute('x', String((ends[index]?.x ?? 0) - 3));
    end.setAttribute('y', String((ends[index]?.y ?? 0) - 3));
  });
}

const arrowMenu = (session: Session, { id }: Sticky, arrow: Arrow): MenuChoice[] => [
  { name: 'Remove Arrow', run: () => removeArrowFrom(session, id, arrow.id) },
];

/** Which letter of a note is under the pointer. Null when it isn't on the words. */
function letterAt(x: number, y: number): number | null {
  const place = document.caretPositionFromPoint?.(x, y);
  const range = place ? null : document.caretRangeFromPoint?.(x, y);
  const [node, offset] = place ? [place.offsetNode, place.offset] : range ? [range.startContainer, range.startOffset] : [null, 0];
  return node?.parentElement?.matches('.sticky:not(.folded) .sticky-text:not(.empty)') ? offset : null;
}

const Card = memo(function Card(props: {
  app: App;
  session: Session;
  sticky: Sticky;
  /** What it was pointing at, if that's gone. */
  lost: string | null;
  isPicked: boolean;
  writing: { at: number | null } | null;
  /** Whether it, or one of its arrows, is being dragged. */
  isHeld: boolean;
  hands: RefObject<Hands>;
  onPointAt: (id: string | null) => void;
}) {
  const { app, session, sticky, lost, isPicked, writing, isHeld, hands, onPointAt } = props;
  const { id, text, colour, side, width, height, isDone } = sticky;
  const card = useRef<HTMLDivElement>(null);
  const isFolded = sticky.isFolded && !writing;
  const look = ['sticky', isPicked && 'picked', isFolded && 'folded', isDone && 'done'].filter(Boolean).join(' ');
  return (
    <div
      ref={card}
      role="note"
      aria-label={`${stickyName(sticky)}${isDone ? ', done' : ''}`}
      className={look}
      data-note={id}
      data-colour={colour}
      data-side={side}
      tabIndex={isPicked && !writing ? 0 : -1}
      style={{ '--width': width, '--height': isFolded ? 0 : height } as CSSProperties}
      onPointerDown={(event) => {
        const isOwn = !(event.target as Element).closest('textarea, button, .sticky-bar');
        if (event.button === 0 && isOwn) hands.current.press(event, sticky);
      }}
      onPointerEnter={() => onPointAt(id)}
      onPointerLeave={() => onPointAt(null)}
      onKeyDown={(event) => {
        if (event.target === event.currentTarget) hands.current.key(event, sticky);
      }}
      onContextMenu={(event) => {
        if ((event.target as Element).closest('textarea')) return;
        session.inspect({ kind: 'sticky', id });
        hands.current.menu(event, noteMenu(app, session, id));
      }}
    >
      {writing ? (
        <Writing session={session} sticky={sticky} writing={writing} onLeave={() => card.current?.focus({ preventScroll: true })} />
      ) : (
        <div className={text.trim() ? 'sticky-text' : 'sticky-text empty'}>{(isFolded ? text.trim().split('\n')[0] : text) || 'Empty note'}</div>
      )}
      {isDone && (
        <span className="sticky-tick" data-tip="Done">
          <Icon name="tick" />
        </span>
      )}
      {lost !== null && !isFolded && (
        <div className="sticky-lost" {...tip('Not attached to anything', `It was pointing at “${lost}”. Drag from its round handle to point it at something else.`)}>
          <Icon name="unlinked" />
          <span>“{lost}”</span>
        </div>
      )}
      {!isFolded && grips.map((grip) => <span key={grip} className="sticky-grip" data-grip={grip} onPointerDown={(event) => event.button === 0 && hands.current.size(event, sticky, grip)} />)}
      <button
        type="button"
        className="sticky-handle"
        tabIndex={-1}
        {...tip('Draw an arrow', 'Drag it to a word, or to the side of a line')}
        aria-label="Draw an arrow"
        onPointerDown={(event) => hands.current.arrow(event, sticky, null)}
      />
      {isPicked && !isHeld && <Bar app={app} session={session} sticky={sticky} hands={hands} />}
    </div>
  );
});

/** Where you write a note. A hidden copy of the words behind it keeps it just big enough for them. */
function Writing({ session, sticky, writing, onLeave }: { session: Session; sticky: Sticky; writing: { at: number | null }; onLeave: () => void }) {
  const { id, text } = sticky;
  const box = usePassedOn<HTMLTextAreaElement>(text, (now) => changeNote(session, id, { text: now }), session);
  const copy = useRef<HTMLSpanElement>(null);
  const fit = () => {
    copy.current!.textContent = `${box.current!.value}\u200b`;
  };
  useLayoutEffect(fit);
  useEffect(() => {
    const { at } = writing;
    const element = box.current!;
    element.focus({ preventScroll: true });
    element.setSelectionRange(at ?? element.value.length, at ?? element.value.length);
  }, [box, writing]);
  return (
    <div className="sticky-text writing">
      <span ref={copy} aria-hidden="true" />
      <textarea
        ref={box}
        aria-label="Sticky note"
        placeholder="Write a note"
        defaultValue={text}
        rows={1}
        onInput={fit}
        onKeyDown={(event) => {
          if (event.key !== 'Escape') return;
          event.preventDefault();
          event.stopPropagation();
          session.stickyWriting.set(null);
          onLeave();
        }}
        onBlur={() =>
          afterPress(() => {
            // Going to another window and back leaves you where you were.
            if (document.hasFocus() && document.activeElement !== box.current && session.stickyWriting.value === writing) session.stickyWriting.set(null);
          })
        }
      />
    </div>
  );
}

/** Everything you can do to a note, just above it. */
function Bar({ app, session, sticky, hands }: { app: App; session: Session; sticky: Sticky; hands: RefObject<Hands> }) {
  const { id, colour, isFolded, isDone } = sticky;
  return (
    <div className="sticky-bar" role="toolbar" aria-label="Sticky note" onMouseDown={keepFocus}>
      <StickySwatches colour={colour} onChoose={(next) => colourNote(app, session, id, next)} />
      <span className="divider" />
      <button
        type="button"
        className="tool"
        aria-label="Add an arrow"
        {...tip('Add an arrow', 'Click a word, or beside a line')}
        onPointerDown={(event) => hands.current.arrow(event, sticky, null)}
        // With the keyboard there's no pointing, so it goes to what's selected.
        onClick={({ detail }) => detail === 0 && pointAtSelection(app, session, id)}
      >
        <Icon name="point-at" />
      </button>
      <button type="button" className="tool" aria-label="Fold" aria-pressed={isFolded} {...tip(isFolded ? 'Unfold' : 'Fold', 'Only shows its first few words')} onClick={() => foldNote(session, sticky)}>
        <Icon name={isFolded ? 'expand' : 'fold'} />
      </button>
      <button type="button" className="tool" aria-label="Done" aria-pressed={isDone} data-tip={isDone ? 'Not done yet' : 'Mark as done'} onClick={() => changeNote(session, id, { isDone: !isDone })}>
        <Icon name="tick" />
      </button>
      <button type="button" className="tool" aria-label="Delete note" data-tip="Delete" onClick={() => deleteNote(app, session, id)}>
        <Icon name="bin" />
      </button>
    </div>
  );
}
