import { type CSSProperties, type MouseEvent, type ReactNode, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { beatLength, formatPages } from '../../shared/board/faces';
import { type Act, actName, storylineName } from '../../shared/script/plan';
import type { LabelColour } from '../../shared/script/schema';
import { type Place, structureOf } from '../../shared/script/structure';
import type { App } from '../app';
import { knownIn } from '../known';
import { actChoices, beatMenu, follow, storylineMenu } from '../plan';
import type { Session } from '../session';
import { useStore } from '../store';
import { keepFocus } from './controls';
import { formatCount } from './format';
import { isMoved, lineElement, useKeepBeside } from './page-parts';
import { type MenuChoice, PopupMenu } from './PopupMenu';
import { useFollowed } from './storyline-parts';

/** This many storylines get as much room as they like. Any more than that share it. */
const roomy = 5;

type Ends = { from: Place; to: Place };

/** Everything there is to draw beside the page, and how wide that makes it. Null when there's nothing planned. */
export function useStructure({ editor }: Session) {
  const snapshot = useStore(editor.settled);
  const { plan, storylines } = snapshot.settings;
  const { story, beats: beatById, scenes: sceneById } = knownIn(snapshot);
  const { rows, acts, beats, lanes } = structureOf(
    story, plan, storylines, ({ kind, id }) => (kind === 'scene' ? sceneById.get(id)?.info.storylines : beatById.get(id)?.storylines) ?? [],
  );
  const lines = storylines.flatMap((line, index) => {
    const runs = lanes.get(line.id)!;
    return runs.length > 0 ? [{ line, name: storylineName(line, index), runs }] : [];
  });
  if (acts.length + beats.length + lines.length === 0) return null;
  const laneWidth = 0.7 * Math.min(1, roomy / Math.max(1, lines.length));
  const linesWidth = lines.length * laneWidth;
  const bars = [acts, beats].filter((list) => list.length > 0).length;
  return { rows, acts, beats, lines, laneWidth, linesWidth, width: `${1.2 + linesWidth + bars * 1.9}rem` };
}

/**
 * Your acts, beats and storylines, running down the side of the script. They're beside the page and
 * not on it, so they never move a word, and they're only on screen.
 */
export function StructureLines({ app, session, structure }: { app: App; session: Session; structure: NonNullable<ReturnType<typeof useStructure>> }) {
  const { editor } = session;
  const snapshot = useStore(editor.settled);
  const inspected = useStore(session.inspected);
  const followed = useFollowed(session);
  const root = useRef<HTMLDivElement>(null);
  const [menu, setMenu] = useState<{ x: number; y: number; label: string; choices: MenuChoice[] } | null>(null);
  const { scenes, settings, layout } = snapshot;
  const { beats: beatById } = knownIn(snapshot);
  const { rows, acts, beats, lines, laneWidth, linesWidth } = structure;

  /** What each thing that's drawn is beside, in the order they're drawn. */
  const ends = useRef<Ends[]>([]);
  ends.current = [];
  const beside = (place: Ends) => {
    ends.current.push(place);
    return { 'data-beside': '' };
  };
  const latest = useRef({ scenes, rows });
  latest.current = { scenes, rows };

  /** Lines everything up with the scenes it's about. */
  const position = useCallback(() => {
    const around = root.current;
    if (!around || editor.view.isDestroyed) return;
    const { scenes, rows } = latest.current;
    const { top: pageTop } = around.getBoundingClientRect();
    const words = [...editor.view.dom.children].findLast((one) => one.matches('.line, .dual, .omitted'));
    let top = (words?.getBoundingClientRect().bottom ?? pageTop) - pageTop;
    const tops = [top];
    for (const { id } of scenes.toReversed()) {
      // A scene you've only just taken out starts where the next one does.
      const line = lineElement(editor.view, id);
      if (line) top = line.getBoundingClientRect().top - pageTop;
      tops.push(top);
    }
    tops.reverse();
    // Small rows go above the scene they're before, or under the end of the script.
    const down = ({ at, row }: Place) => ({ pixels: tops[at] ?? 0, small: at === scenes.length ? row : row - (rows[at] ?? 0) });
    around.querySelectorAll<HTMLElement>('[data-beside]').forEach((bar, index) => {
      const place = ends.current[index];
      if (!place) return;
      const [from, to] = [down(place.from), down(place.to)];
      const top = `calc(${from.pixels.toFixed(2)}px + ${from.small} * var(--small-row))`;
      const height = `calc(${(to.pixels - from.pixels).toFixed(2)}px + ${to.small - from.small} * var(--small-row) - 3px)`;
      if (isMoved(bar, `${top} ${height}`)) Object.assign(bar.style, { top, height });
    });
  }, [editor]);
  useLayoutEffect(position);
  useKeepBeside(editor, position);

  // A beat that isn't written yet has its place in the script too.
  const stepToShow = useStore(session.stepToShow);
  const shown = useRef(stepToShow);
  useEffect(() => {
    if (shown.current === stepToShow) return;
    shown.current = stepToShow;
    root.current!.querySelector(`[data-step="${stepToShow!.id}"]`)?.scrollIntoView({ block: 'center' });
  }, [stepToShow]);

  const openMenu = (event: MouseEvent, label: string, choices: MenuChoice[]) => {
    event.preventDefault();
    event.stopPropagation();
    setMenu({ x: event.clientX, y: event.clientY, label, choices });
  };
  const button = (
    key: string,
    place: Ends,
    part: {
      look: (string | false | null | undefined)[]; colour: LabelColour | null; name: string; hint?: string; style?: CSSProperties; step?: string;
      choices: () => MenuChoice[]; onClick: () => void; children?: ReactNode;
    },
  ) => (
    <button
      key={key}
      data-step={part.step}
      type="button"
      className={part.look.filter(Boolean).join(' ')}
      style={part.style}
      data-label={part.colour ?? undefined}
      aria-label={part.name}
      data-tip={part.name}
      data-tip-hint={part.hint || undefined}
      // It's quicker with the outline from the keyboard. This way Tab still belongs to the script.
      tabIndex={-1}
      onMouseDown={keepFocus}
      onClick={part.onClick}
      onContextMenu={(event) => openMenu(event, part.name, part.choices())}
      {...beside(place)}
    >
      {part.children}
    </button>
  );
  const isChosen = (kind: 'act' | 'beat', id: string) => inspected.kind === kind && inspected.id === id && 'chosen';
  const actById = new Map(settings.plan.flatMap((item): [string, Act][] => (item.kind === 'act' ? [[item.id, item]] : [])));
  const lengthOf = (from: number, to: number) => scenes.slice(from, to).reduce((sum, { id }) => sum + (layout.scenes.get(id)?.eighths ?? 0), 0);

  return (
    <div
      ref={root}
      className="structure"
      role="group"
      aria-label="Structure lines"
      data-beats={beats.length > 0 || undefined}
      style={{ '--lines': `${linesWidth}rem`, '--lane-width': `${laneWidth}rem` } as CSSProperties}
    >
      {acts.map((stretch, index) => {
        const act = actById.get(stretch.id)!;
        const name = actName(act, index);
        const { from, to, isWaiting } = stretch;
        const here = formatCount(to.at - from.at, 'scene');
        return button(act.id, stretch, {
          look: ['structure-bar', isWaiting && 'waiting', isChosen('act', act.id)],
          colour: act.colour,
          name,
          hint: isWaiting ? 'Nothing in it’s written yet' : `${here}, ${formatPages(lengthOf(from.at, to.at))}`,
          choices: () => actChoices(app, session, act),
          onClick: () => app.inspect({ kind: 'act', id: act.id }),
          children: !isWaiting && <span className="bar-name">{name}</span>,
        });
      })}
      {beats.map((stretch) => {
        const beat = beatById.get(stretch.id)!;
        const { scene, goal, title } = beat;
        const name = title.trim() || scene?.heading || 'Untitled beat';
        const length = beatLength(beat, layout.scenes);
        const now = scene ? (layout.scenes.get(scene.id)?.eighths ?? 0) : 0;
        const isFaded = followed && !beat.storylines.includes(followed.id);
        return button(beat.id, stretch, {
          look: ['structure-bar beat', stretch.isWaiting && 'waiting', isFaded && 'faded', isChosen('beat', beat.id)],
          colour: beat.colour,
          name,
          hint: stretch.isWaiting ? [length, 'Not in the script yet'].filter(Boolean).join('. ') : length,
          step: stretch.isWaiting ? beat.id : undefined,
          choices: () => beatMenu(app, session, beat.id),
          onClick: () => app.inspect({ kind: 'beat', id: beat.id }),
          children: stretch.isWaiting ? '+' : (
            <>
              <span className="bar-name">{name}</span>
              {goal && <span className="bar-done" style={{ height: `${Math.min(1, now / goal) * 100}%` }} />}
            </>
          ),
        });
      })}
      {lines.map(({ line, name, runs }, index) => {
        const isFollowed = followed?.id === line.id;
        const look = followed && !isFollowed && 'faded';
        // The first is the furthest from the page, so they're in the same order as in the outline.
        const style = { '--lane': lines.length - 1 - index } as CSSProperties;
        return [
          <span
            key={`${line.id} thread`} className={['structure-thread', look].filter(Boolean).join(' ')} data-label={line.colour ?? undefined} style={style}
            {...beside({ from: runs[0]!.from, to: runs.at(-1)!.to })}
          />,
          ...runs.map((run) =>
            button(`${line.id} ${run.from.at}.${run.from.row}`, run, {
              look: ['structure-line', run.isWaiting && 'waiting', isFollowed && 'chosen', look],
              colour: line.colour,
              name,
              hint: isFollowed ? 'Click to stop following it' : 'Click to follow it through the script',
              style,
              choices: () => storylineMenu(app, session, line),
              onClick: () => follow(session, isFollowed ? null : line),
            }),
          ),
        ];
      })}
      {menu && <PopupMenu {...menu} onClose={() => setMenu(null)} />}
    </div>
  );
}
