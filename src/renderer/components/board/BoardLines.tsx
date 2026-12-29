import { memo, useRef } from 'react';
import type { Point } from '../../../shared/film/people';
import { type Box, clearOf, crossingsIn, drawRoute, headAt, middleOf, type Route, routeLinks } from '../../../shared/board/routes';
import type { BoardLink } from '../../../shared/script/board';
import type { LabelColour } from '../../../shared/script/schema';

/**
 * The way each connection goes around the cards. While something's being dragged, only the lines it's
 * in the way of move. They're all worked out again when you let go.
 */
export function useRoutes(boxes: Map<string, Box>, links: BoardLink[], moving: Set<string> | null): Route[] {
  // Typing in the script draws the board again too, so this only looks at what the lines depend on.
  const key = [
    moving ? 'moving' : 'still',
    ...[...boxes].map(([id, { x, y, height }]) => `${id} ${x} ${y} ${height}`),
    ...links.map(({ id, from, to }) => `${id} ${from} ${to}`),
  ].join('\n');
  const last = useRef<{ key: string; routes: Route[]; settled: Route[] }>({ key: '', routes: [], settled: [] });
  if (last.current.key !== key) {
    const { settled } = last.current;
    const routes = routeLinks(boxes, links, moving ? clearOf(settled, links, boxes, moving) : undefined);
    last.current = { key, routes, settled: moving ? settled : routes };
  }
  return last.current.routes;
}

interface Look {
  isSelected: boolean;
  isFaded: boolean;
  /** Set for lines in the storyline you're following. */
  storyline: { colour: LabelColour | null } | null;
}

export function BoardLines(props: {
  links: BoardLink[];
  routes: Route[];
  lookOf: (link: BoardLink) => Look;
  /** A connection you're still dragging. */
  drawing: [Point, Point] | null;
}) {
  const { links, routes, lookOf, drawing } = props;
  const crossings = crossingsIn(routes);
  const routeOf = new Map(routes.map((route) => [route.id, route.points]));
  return (
    <svg className="board-links" aria-hidden="true">
      {links.map((link) => {
        const points = routeOf.get(link.id);
        if (!points) return null;
        const { isSelected, isFaded, storyline } = lookOf(link);
        const middle = middleOf(points);
        return (
          <Line
            key={link.id}
            id={link.id}
            look={[isSelected && 'selected', isFaded && 'faded', storyline && 'followed'].filter(Boolean).join(' ')}
            colour={storyline ? storyline.colour : link.colour}
            reach={drawRoute(points)}
            path={drawRoute(points, crossings.filter(({ under }) => under === link.id))}
            head={link.direction === 'none' ? '' : headAt(points)}
            tail={link.direction === 'both' ? headAt(points, true) : ''}
            label={link.label}
            x={middle.x}
            y={middle.y}
          />
        );
      })}
      {drawing && <path className="link-line drawing" d={drawRoute(drawing)} />}
    </svg>
  );
}

const Line = memo(function Line(props: {
  id: string;
  look: string;
  colour: LabelColour | null;
  /** All the way along, to click on. */
  reach: string;
  /** With a small break wherever it goes under another one. */
  path: string;
  head: string;
  tail: string;
  label: string;
  x: number;
  y: number;
}) {
  const { id, look, colour, reach, path, head, tail, label, x, y } = props;
  return (
    <g data-link={id} data-label={colour ?? undefined} className={look || undefined}>
      <path className="link-reach" d={reach} />
      <path className="link-line" d={path} />
      {(head || tail) && <path className="link-head" d={head + tail} />}
      {label && (
        <text x={x} y={y} textAnchor="middle" dominantBaseline="central">
          {label}
        </text>
      )}
    </g>
  );
});
