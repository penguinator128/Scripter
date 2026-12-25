import { type KeyboardEvent, type PointerEvent, type ReactNode, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { beatLength, formatPages } from '../../../shared/board/faces';
import {
  type Act, actName, beatsByScene, type BeatNow, type Gap, gapNear, lengthsOf, moveStep, plannedLength, sameOrder, type Span, type Step, stepsOfAct, storylineName,
} from '../../../shared/script/plan';
import type { Scene } from '../../../shared/script/scenes';
import type { App } from '../../app';
import { steady } from '../../device';
import { changeBeat, removeAct } from '../../editor/plan-commands';
import { knownIn } from '../../known';
import { type OutlineZoom, rulerStep, sizeOf } from '../../outline-zoom';
import { usePinch } from '../../pinch';
import {
  actChoices, addBeat, beatMenu, colourChoices, deleteBeats, follow, goToStep, makeStoryline, moveInStory, nameIt, setStorylines, startAct, stepAfterScene,
  storylineChoices, storylineMenu, storyNow,
} from '../../plan';
import type { Session } from '../../session';
import { useStore } from '../../store';
import { changeSceneInfo } from '../../editor/scene-commands';
import { tip, useLetGo } from '../controls';
import { formatCount } from '../format';
import { Icon } from '../Icon';
import { ProposedOrder } from '../plan-parts';
import { type MenuChoice, PopupMenu } from '../PopupMenu';
import { useFollowed } from '../storyline-parts';
import { Block } from './Block';

type Drag = { startX: number; startY: number; x: number; hasMoved: boolean } & (
  | {
      kind: 'move';
      row: string;
      step: string;
      /** Everything that goes with it. An act takes what's in it along. */
      ids: string[];
      gap: Gap | null;
      /** The storyline it's been dragged on to. */
      lane: string | null;
    }
  /** The size stays as it was, so the end of the beat stays under the pointer when the whole story's fitted in. */
  | { kind: 'goal'; id: string; was: number; goal: number; size: number }
  /** Somewhere with nothing there yet, or the page numbers. */
  | { kind: 'space'; row: string; id: string }
);

/** An empty space under a scene that a click would fill. */
interface Slot {
  row: string;
  id: string;
}

/**
 * Your whole story by length: acts, scenes and beats, with a lane for each storyline. Beats and acts
 * move straight away. Anything that would move part of the script is only shown until you agree.
 */
export function OutlinePanel({ app, session }: { app: App; session: Session }) {
  const { editor } = session;
  const snapshot = useStore(editor.snapshot);
  const moves = useStore(session.proposed);
  const inspected = useStore(session.inspected);
  const zoom = useStore(session.outlineZoom);
  const stepToShow = useStore(session.stepToShow);
  const followed = useFollowed(session);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [slot, setSlot] = useState<Slot | null>(null);
  const [menu, setMenu] = useState<{ x: number; y: number; label: string; choices: MenuChoice[] } | null>(null);
  const [room, setRoom] = useState(0);
  const scroller = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLDivElement>(null);
  /** The place that stays still while the size changes, and how far across it is. */
  const held = useRef<{ at: number; across: number } | null>(null);

  const { scene: current, scenes, settings, layout } = snapshot;
  const { storylines } = settings;
  const { beats, scenes: sceneById } = knownIn(snapshot);
  const plan = drag?.kind === 'goal' ? settings.plan.map((item) => (item.id === drag.id ? { ...item, goal: drag.goal } : item)) : settings.plan;
  const lengths = useMemo(() => new Map([...layout.scenes].map(([id, { eighths }]) => [id, eighths])), [layout]);
  const story = storyNow(session, moves);
  const spans = lengthsOf(story, plan, lengths);
  const steps = new Map([...spans.scenes, ...spans.beats].map((span) => [span.id, span]));
  const size = drag?.kind === 'goal' ? drag.size : sizeOf(zoom, room, spans.end);
  const written = beatsByScene(plan);
  const acts = story.flatMap(({ kind, id }) => (kind === 'act' ? [plan.find((item): item is Act => item.kind === 'act' && item.id === id)!] : []));
  const order = story.filter(({ kind }) => kind !== 'act');
  const stayed = moves.length > 0 ? sameOrder(scenes.map(({ id }) => id), order.map(({ id }) => id)) : null;
  const linesOf = ({ kind, id }: Step) => (kind === 'scene' ? sceneById.get(id)?.info.storylines : beats.get(id)?.storylines) ?? [];

  // Room and size

  useLayoutEffect(() => {
    const element = scroller.current!;
    const measure = () => setRoom(element.clientWidth - (element.querySelector<HTMLElement>('.row-name')?.offsetWidth ?? 0) - 24);
    // Straight away too, so it's never drawn at one size and then another.
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const placeAt = (clientX: number) => (clientX - field.current!.getBoundingClientRect().left) / size;
  const zoomTo = (next: OutlineZoom, clientX?: number) => {
    const { left, width } = scroller.current!.getBoundingClientRect();
    const across = (clientX ?? left + width / 2) - left;
    held.current = { at: placeAt(left + across), across };
    session.outlineZoom.set(next);
  };
  const latest = useRef({ size, zoomTo });
  latest.current = { size, zoomTo };
  useLayoutEffect(() => {
    const { left } = scroller.current!.getBoundingClientRect();
    const { at, across } = held.current ?? { at: 0, across: 0 };
    if (held.current) scroller.current!.scrollLeft += field.current!.getBoundingClientRect().left + at * size - left - across;
    held.current = null;
  }, [size]);
  useEffect(() => {
    const element = scroller.current!;
    // React's own wheel events can't stop the window from zooming.
    const wheel = (event: WheelEvent) => {
      const { deltaX, deltaY, clientX } = event;
      if (event.ctrlKey || event.metaKey) latest.current.zoomTo(latest.current.size * Math.exp(-deltaY / 200), clientX);
      // A plain mouse wheel goes along the story when there's nothing above or below.
      else if (Math.abs(deltaY) > Math.abs(deltaX) && element.scrollHeight <= element.clientHeight) element.scrollLeft += deltaY;
      else return;
      event.preventDefault();
    };
    element.addEventListener('wheel', wheel, { passive: false });
    return () => element.removeEventListener('wheel', wheel);
  }, []);

  const pinched = useRef(size);
  usePinch(scroller, {
    start: () => (pinched.current = size),
    move: ({ scale, x }) => zoomTo(pinched.current * scale, x),
  });

  /** Where the cursor is in the story. */
  const here = current && steps.get(current.id);
  const through = current ? Math.min(1, Math.max(0, (editor.state.selection.head - current.from) / Math.max(1, current.to - current.from))) : 0;
  const playhead = here ? here.from + (here.to - here.from) * through : null;
  const show = (from: number, to = from) => {
    const element = scroller.current!;
    const names = element.querySelector<HTMLElement>('.row-name')!.offsetWidth;
    const [left, right] = [element.scrollLeft, element.scrollLeft + element.clientWidth - names];
    if (from * size < left || to * size > right) element.scrollTo({ left: from * size - (right - left) / 3, behavior: 'smooth' });
  };
  useEffect(() => {
    if (playhead !== null && !drag) show(playhead);
    // Only when you've gone somewhere else, and not for every letter.
  }, [current?.id]);
  useEffect(() => {
    const span = stepToShow && [...steps.values(), ...spans.acts].find(({ id }) => id === stepToShow.id);
    if (span) show(span.from, Math.min(span.to, span.from + 40 / size));
  }, [stepToShow]);

  // What's in each row

  const isFaded = (step: Step) => Boolean(followed && !linesOf(step).includes(followed.id));
  const isMoving = (id: string) => drag?.kind === 'move' && drag.hasMoved && drag.ids.includes(id);
  const block = (
    row: string,
    { id, from, to }: Span,
    part: { step?: string; colour: Scene['info']['label']; look: (string | false | null | undefined)[]; name: string; hint?: string; done?: number; grip?: 'start' | 'goal'; children?: ReactNode },
  ) => {
    const step = part.step ?? id;
    const isHeld = isMoving(step) && drag?.kind === 'move' && drag.row === row && drag.step === step;
    return (
      <Block
        key={id}
        step={step}
        colour={part.colour}
        look={[...part.look, isHeld ? 'held' : isMoving(step) && 'going'].filter(Boolean).join(' ')}
        name={part.name}
        hint={part.hint}
        left={from * size}
        width={(to - from) * size}
        shift={isHeld && drag ? drag.x - drag.startX : 0}
        done={part.done}
        grip={part.grip}
      >
        {part.children}
      </Block>
    );
  };
  const sceneHint = ({ id, info }: Scene) => [formatPages(lengths.get(id) ?? 0), info.synopsis].filter(Boolean).join(' · ');
  const goalText = (beat: BeatNow) => (beat.goal === null ? 'No page goal yet' : formatPages(beat.goal));
  const beatName = (beat: BeatNow) => beat.title.trim() || beat.scene?.heading || 'Untitled beat';

  const actBlocks = spans.acts.map((span, index) => {
    const act = acts[index]!;
    const name = actName(act, index);
    const look = [inspected.kind === 'act' && inspected.id === act.id && 'selected'];
    return block('acts', span, { colour: act.colour, look, name, hint: `${formatPages(span.to - span.from)}. Drag it to move everything in it, or drag its start.`, grip: 'start', children: name });
  });
  const sceneBlocks = spans.scenes.map((span) => {
    const scene = sceneById.get(span.id)!;
    const look = [scene.id === current?.id && 'current', scene.omitted && 'omitted-scene', stayed && !stayed.has(scene.id) && 'moved', isFaded({ kind: 'scene', id: scene.id }) && 'faded'];
    return block('scenes', span, {
      colour: scene.info.label, look, name: [scene.number, scene.heading || 'Untitled scene'].join('. '), hint: sceneHint(scene),
      children: (
        <>
          <b>{scene.number}</b> {scene.omitted ? 'Omitted' : scene.location || scene.heading}
        </>
      ),
    });
  });
  const beatBlocks = order.flatMap((step) => {
    const beat = beats.get(step.kind === 'beat' ? step.id : (written.get(step.id)?.id ?? ''));
    if (!beat) return [];
    const span = steps.get(step.id)!;
    const { scene } = beat;
    const goal = drag?.kind === 'goal' && drag.id === beat.id ? drag.goal : beat.goal;
    const now = scene ? (lengths.get(scene.id) ?? 0) : 0;
    const isShown = (inspected.kind === 'beat' && inspected.id === beat.id) || (drag?.kind === 'goal' && drag.id === beat.id);
    return block('beats', { ...span, id: beat.id }, {
      step: step.id, colour: beat.colour, look: ['beat', !scene && 'waiting', goal === null && 'guess', isShown && 'selected', isFaded(step) && 'faded'],
      name: beatName(beat),
      hint: scene ? beatLength(beat, layout.scenes) : `${goalText(beat)}. Not in the script yet.`,
      done: scene && goal ? Math.min(1, now / goal) : undefined,
      grip: scene ? undefined : 'goal',
      children: drag?.kind === 'goal' && drag.id === beat.id ? formatPages(drag.goal) : beatName(beat),
    });
  });
  const laneBlocks = (id: string, colour: Scene['info']['label'], name: string) =>
    order.flatMap((step) => {
      if (!linesOf(step).includes(id)) return [];
      const scene = sceneById.get(step.id);
      const stepName = scene ? `${scene.number}. ${scene.heading}` : beatName(beats.get(step.id)!);
      return block(id, steps.get(step.id)!, { colour, look: [step.kind === 'beat' && 'waiting', step.id === current?.id && 'current'], name: stepName, hint: `In “${name}”` });
    });
  /** A thin line from the first thing in a storyline to the last, so it's easy to follow. */
  const thread = (id: string) => {
    const all = order.filter((step) => linesOf(step).includes(id)).map((step) => steps.get(step.id)!);
    if (all.length < 2) return null;
    return <span className="thread" style={{ left: all[0]!.from * size, width: (all.at(-1)!.to - all[0]!.from) * size }} />;
  };

  // The pointer

  const rowAt = (element: Element | null) => element?.closest<HTMLElement>('[data-row]')?.dataset.row ?? null;
  const isLane = (row: string | null): row is string => storylines.some(({ id }) => id === row);
  /** An empty place that a click would put something in. */
  const slotAt = ({ target, clientX }: PointerEvent): Slot | null => {
    const row = rowAt(target as Element);
    if (!row || (target as Element).closest('.block, .row-name')) return null;
    const at = placeAt(clientX);
    const span = [...steps.values()].find(({ from, to }) => at >= from && at < to);
    const step = span && order.find(({ id }) => id === span.id);
    if (!step) return null;
    const isFree =
      row === 'ruler' || (row === 'acts' ? !spans.acts.some(({ from, to }) => at >= from && at < to) : row === 'beats' ? step.kind === 'scene' && !written.has(step.id) : isLane(row));
    return isFree ? { row, id: step.id } : null;
  };
  /** Where something would land, unless it'd make no difference. */
  const landing = (ids: string[], at: number): Gap | null => {
    const gap = gapNear(story, spans, at, ids.length > 1);
    if (gap.before !== null && ids.includes(gap.before)) return null;
    const next = ids.map((id) => ({ id, before: gap.before })).reduce(moveStep, story);
    return next.every(({ id }, index) => id === story[index]!.id) ? null : gap;
  };

  const press = (event: PointerEvent<HTMLDivElement>) => {
    const target = event.target as Element;
    if (event.button !== 0 || target.closest('button')) return;
    const start = { startX: event.clientX, startY: event.clientY, x: event.clientX, hasMoved: false };
    const found = target.closest<HTMLElement>('.block');
    const row = rowAt(target);
    const begin = (next: Drag) => {
      event.currentTarget.setPointerCapture(event.pointerId);
      setDrag(next);
    };
    if (!found || !row) {
      const space = slotAt(event);
      return space ? begin({ kind: 'space', ...space, ...start }) : undefined;
    }
    found.focus({ preventScroll: true });
    const step = found.dataset.step!;
    const grip = target.closest<HTMLElement>('[data-grip]')?.dataset.grip;
    if (grip === 'goal') {
      const was = steps.get(step)!.to - steps.get(step)!.from;
      return begin({ kind: 'goal', id: step, was, goal: was, size, ...start });
    }
    const ids = row === 'acts' && grip !== 'start' ? stepsOfAct(story, step).map(({ id }) => id) : [step];
    begin({ kind: 'move', row, step, ids, gap: null, lane: null, ...start });
  };
  const move = (event: PointerEvent<HTMLDivElement>) => {
    if (!drag) {
      const next = slotAt(event);
      return setSlot((now) => (now?.id === next?.id && now?.row === next?.row ? now : next));
    }
    const { clientX: x, clientY: y } = event;
    if (!drag.hasMoved && Math.hypot(x - drag.startX, y - drag.startY) <= steady()) return;
    const now = { x, hasMoved: true };
    if (drag.kind === 'space') return setDrag({ ...drag, ...now });
    if (drag.kind === 'goal') return setDrag({ ...drag, ...now, goal: Math.max(1, Math.round(drag.was + (x - drag.startX) / size)) });
    const { left, right } = scroller.current!.getBoundingClientRect();
    const past = x < left + 160 ? x - left - 160 : x > right - 40 ? x - right + 40 : 0;
    if (past) scroller.current!.scrollLeft += past / 4;
    const over = rowAt(document.elementFromPoint(x, y));
    const lane = isLane(over) && over !== drag.row && drag.row !== 'acts' ? over : null;
    setDrag({ ...drag, ...now, lane, gap: lane ? null : landing(drag.ids, placeAt(x)) });
  };
  const release = () => {
    if (!drag) return;
    setDrag(null);
    setSlot(null);
    if (!drag.hasMoved) return drag.kind === 'space' ? fill(drag) : open(drag.kind === 'move' ? drag.row : 'beats', drag.kind === 'move' ? drag.step : drag.id);
    if (drag.kind === 'goal' && drag.goal !== drag.was) editor.apply(changeBeat(editor.state, drag.id, { goal: drag.goal }));
    if (drag.kind !== 'move') return;
    const step = order.find(({ id }) => id === drag.step);
    if (drag.lane && step) {
      const others = linesOf(step).filter((id) => id !== drag.row);
      setStorylines(session, step, [...others, drag.lane]);
    } else if (drag.gap) {
      const { before } = drag.gap;
      moveInStory(session, ...drag.ids.map((id) => ({ id, before })));
    }
  };

  const letGo = useLetGo(move, release);

  /** Goes to whatever a block stands for. */
  const open = (row: string, id: string) => {
    if (row === 'acts') return session.inspect({ kind: 'act', id });
    const beat = row === 'beats' ? (written.get(id)?.id ?? id) : null;
    if (!beat) return goToStep(app, session, order.find((step) => step.id === id)!);
    if (beat !== id) editor.showScene(id);
    session.inspect({ kind: 'beat', id: beat });
  };
  /** Puts something in an empty place. */
  const fill = ({ row, id }: Slot) => {
    const step = order.find((one) => one.id === id)!;
    if (row === 'ruler') goToStep(app, session, step);
    else if (row === 'acts') startAct(session, id);
    else if (row === 'beats') nameIt(session, { kind: 'beat', id: addBeat(session, null, { scene: id }) });
    else setStorylines(session, step, [...linesOf(step), row]);
  };

  const sceneMenu = (scene: Scene): MenuChoice[] => [
    { name: 'Go to It in the Script', run: () => app.goToScene(scene.id) },
    { name: 'Start an Act Here', separate: true, run: () => startAct(session, scene.id) },
    ...(written.has(scene.id) ? [] : [{ name: 'Add a Beat for It', run: () => fill({ row: 'beats', id: scene.id }) }]),
    { name: 'Add a Beat after It', run: () => nameIt(session, { kind: 'beat', id: addBeat(session, stepAfterScene(session, scene.id)) }) },
    {
      name: 'Storylines',
      separate: true,
      choices: storylineChoices(app, session, [scene.info.storylines], (id) => {
        const step: Step = { kind: 'scene', id: scene.id };
        const now = knownIn(editor.snapshot.value).scenes.get(scene.id)!.info.storylines;
        setStorylines(session, step, now.includes(id) ? now.filter((one) => one !== id) : [...now, id]);
      }),
    },
    { name: 'Label', choices: colourChoices(session, scene.info.label, (label) => void editor.apply(changeSceneInfo(editor.state, scene.id, { label }))) },
  ];
  const menuFor = (row: string, id: string): MenuChoice[] => {
    const act = acts.find((one) => one.id === id);
    const step = order.find((one) => one.id === id);
    if (act) return actChoices(app, session, act);
    if (!step) return [];
    const about = row === 'beats' || step.kind === 'beat' ? beatMenu(app, session, written.get(id)?.id ?? id) : sceneMenu(sceneById.get(id)!);
    const line = storylines.find((one) => one.id === row);
    if (!line) return about;
    const out = `Take It Out of “${storylineName(line, storylines.indexOf(line))}”`;
    return [{ name: out, run: () => setStorylines(session, step, linesOf(step).filter((one) => one !== row)) }, ...about.map((choice, index) => (index === 0 ? { ...choice, separate: true } : choice))];
  };

  const key = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape' && drag) return setDrag(null);
    const found = (event.target as Element).closest<HTMLElement>('.block');
    if (!found) return;
    const row = rowAt(found)!;
    const id = found.dataset.step!;
    const across = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    const down = { ArrowUp: -1, ArrowDown: 1 }[event.key];
    if (event.key === 'Enter' || event.key === ' ') open(row, id);
    else if (across && event.altKey) {
      // Past the next thing in the story, or back before the last one.
      const at = story.findIndex((step) => step.id === id);
      const before = across < 0 ? story[at - 1]?.id : (story[at + 2]?.id ?? null);
      if (before !== undefined && (across < 0 || at < story.length - 1)) moveInStory(session, { id, before });
    } else if (across) {
      const all = [...found.parentElement!.querySelectorAll<HTMLElement>('.block')];
      all[all.indexOf(found) + across]?.focus();
    } else if (down) {
      const rows = [...scroller.current!.querySelectorAll<HTMLElement>('.track')].filter((track) => track.querySelector('.block'));
      const next = rows[rows.indexOf(found.parentElement!) + down];
      const middle = found.offsetLeft + found.offsetWidth / 2;
      const away = (one: HTMLElement) => Math.abs(one.offsetLeft + one.offsetWidth / 2 - middle);
      [...(next?.querySelectorAll<HTMLElement>('.block') ?? [])].sort((a, b) => away(a) - away(b))[0]?.focus();
    } else if (event.key === 'Delete' || event.key === 'Backspace') {
      const step = order.find((one) => one.id === id);
      if (row === 'acts') editor.apply(removeAct(editor.state, id));
      else if (row === 'beats') deleteBeats(app, session, [written.get(id)?.id ?? id]);
      else if (isLane(row) && step) setStorylines(session, step, linesOf(step).filter((one) => one !== row));
      else return;
    } else return;
    event.preventDefault();
  };

  // Drawing it

  const width = spans.end * size + 24;
  const length = plannedLength(story, plan, lengths);
  const slotIn = (row: string) => {
    const place = drag?.kind === 'move' && drag.lane === row ? drag.step : !drag && slot?.row === row ? slot.id : null;
    const span = place === null || row === 'ruler' ? undefined : steps.get(place);
    return span && <span className="slot" style={{ left: span.from * size, width: Math.max(4, (span.to - span.from) * size) }}>+</span>;
  };
  const step = rulerStep(size);
  const pages = Math.max(1, Math.ceil(spans.end / 8));
  const numbers = Array.from({ length: Math.floor(pages / step) + 1 }, (_one, index) => index * step || 1).filter((page, index, all) => page <= pages && all.indexOf(page) === index);
  const row = (name: string, label: string, title: ReactNode, blocks: ReactNode, colour?: Scene['info']['label'], look = '') => (
    <div key={name} className={`outline-row ${look || `${name}-row`}`} data-row={name} data-label={colour ?? undefined} role="group" aria-label={label}>
      <div className="row-name">{title}</div>
      <div className="track" style={{ width }}>
        {blocks}
        {slotIn(name)}
      </div>
    </div>
  );
  const addHere = () => {
    const at = current ? stepAfterScene(session, current.id) : null;
    nameIt(session, { kind: 'beat', id: addBeat(session, at) });
  };
  const addAct = () => {
    // Where you're writing, unless there's an act starting there already.
    const at = current && story[story.findIndex(({ id }) => id === current.id) - 1]?.kind !== 'act' ? current.id : null;
    startAct(session, at);
  };

  return (
    <div className="outline">
      <div className="outline-scroll" ref={scroller}>
        {/* Everything inside works with the pointer from here, and each block takes the keyboard. */}
        <div
          className={['outline-rows', drag?.hasMoved && 'dragging', drag?.kind === 'goal' && 'sizing'].filter(Boolean).join(' ')}
          onPointerDown={press}
          onPointerMove={move}
          onPointerUp={letGo}
          onPointerCancel={() => setDrag(null)}
          onPointerLeave={() => !drag && setSlot(null)}
          onKeyDown={key}
          onContextMenu={(event) => {
            const target = event.target as Element;
            const name = rowAt(target);
            const found = target.closest<HTMLElement>('.block');
            const line = !found && storylines.find(({ id }) => id === name);
            event.preventDefault();
            const choices = found ? menuFor(name!, found.dataset.step!) : line ? storylineMenu(app, session, line) : [];
            const { left, bottom } = (found ?? target).getBoundingClientRect();
            // From the keyboard it opens under what's picked.
            const at = event.clientX || event.clientY ? { x: event.clientX, y: event.clientY } : { x: left, y: bottom };
            if (choices.length > 0) setMenu({ ...at, label: 'Outline', choices });
          }}
        >
          {row(
            'ruler',
            'Pages',
            <>
              <button className="tiny" aria-label="Smaller" data-tip="Smaller" onClick={() => zoomTo(size / 1.4)}>
                −
              </button>
              <button className="tiny" aria-label="Fit" {...tip('Fit', 'Shows your whole story at once')} onClick={() => session.outlineZoom.set('fit')}>
                Fit
              </button>
              <button className="tiny" aria-label="Bigger" data-tip="Bigger" onClick={() => zoomTo(size * 1.4)}>
                +
              </button>
              {length > 0 && (
                <small className="quiet" data-tip="Pages" data-tip-hint="What’s written, plus the page goals of beats that aren’t yet">
                  {formatPages(length)}
                </small>
              )}
            </>,
            numbers.map((page) => (
              <span key={page} className="page-mark" style={{ left: (page - 1) * 8 * size }}>
                {page}
              </span>
            )),
          )}
          {row('acts', 'Acts', <RowName name="Acts" hint="Click above a scene to start one there" add="Start an act where you’re writing" onAdd={addAct} />, actBlocks)}
          {row('scenes', 'Scenes', <RowName name="Scenes" hint="Drag one to try it somewhere else. The script only changes if you say so." />, [
            ...spans.beats.map(({ id, from, to }) => <span key={id} className="unwritten" style={{ left: from * size, width: (to - from) * size }} />),
            ...sceneBlocks,
            story.length === 0 && (
              <p key="empty" className="quiet outline-empty">
                Your scenes turn up here as you write them. To plan first, add a beat with the + beside Beats.
              </p>
            ),
          ])}
          {row(
            'beats',
            'Beats',
            <RowName name="Beats" hint="Click under a scene to add a beat for it. Drag the end of one that isn’t written yet to change its page goal." add="Add a beat after this scene" onAdd={addHere} />,
            beatBlocks,
          )}
          {storylines.map((line, index) => {
            const name = storylineName(line, index);
            const isOn = followed?.id === line.id;
            return row(
              line.id,
              name,
              <>
                <button
                  className="lane-name with-dot"
                  aria-pressed={isOn}
                  data-tip={isOn ? `Stop following ${name}` : `Follow ${name}`}
                  data-tip-hint="Click under a scene to put it in this storyline"
                  onClick={() => (isOn ? follow(session, null) : app.followStoryline(line))}
                >
                  <span className="dot" />
                  <span>{name}</span>
                </button>
                <button
                  className="tiny"
                  aria-label={`More for ${name}`}
                  data-tip="Name, colour and order"
                  aria-haspopup="menu"
                  onClick={({ currentTarget }) => {
                    const { left, bottom } = currentTarget.getBoundingClientRect();
                    setMenu({ x: left, y: bottom + 2, label: name, choices: storylineMenu(app, session, line) });
                  }}
                >
                  ⋯
                </button>
              </>,
              [thread(line.id), ...laneBlocks(line.id, line.colour, name)],
              line.colour,
              `lane-row${followed && !isOn ? ' faded' : ''}`,
            );
          })}
          <div className="outline-row more-row">
            <div className="row-name">
              <button className="link" {...tip('Add a Storyline', 'A lane of its own, with a name and a colour')} onClick={() => void makeStoryline(app, session)}>
                <Icon name="add" /> Storyline
              </button>
            </div>
          </div>
          <div ref={field} className="outline-marks" style={{ width }}>
            {playhead !== null && <span className="playhead" style={{ left: playhead * size }} />}
            {drag?.kind === 'move' && drag.gap && <span className="landing-line" style={{ left: drag.gap.at * size }} />}
          </div>
        </div>
      </div>
      <ProposedOrder app={app} session={session} />
      {menu && <PopupMenu {...menu} onClose={() => setMenu(null)} />}
      <span className="unseen" role="status">
        {drag?.kind === 'goal' ? formatCount(Math.round((drag.goal / 8) * 10) / 10, 'page') : ''}
      </span>
    </div>
  );
}

function RowName({ name, hint, add, onAdd }: { name: string; hint: string; add?: string; onAdd?: () => void }) {
  return (
    <>
      <span data-tip={name} data-tip-hint={hint}>
        {name}
      </span>
      {add && (
        <button className="tiny" aria-label={add} data-tip={add} onClick={onAdd}>
          <Icon name="add" />
        </button>
      )}
    </>
  );
}
