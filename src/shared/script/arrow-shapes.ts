import { type Box, drawRoute, headAt } from '../board/routes';
import type { Point } from '../film/people';
import type { DrawnArrow } from './arrow-routes';

// What sticky notes and their arrows look like, on screen and in print. Everything's in points on the page.

/** How big an arrowhead is. */
const headSize = 6;
/** How wide its lines are, and the one round some words. */
export const arrowLine = 1.1;
export const roundLine = 0.8;

/** A box with slightly rounded corners. */
export function boxPath({ x, y, width, height }: Box, corner = 1.5): string {
  const [across, down] = [width - 2 * corner, height - 2 * corner];
  return `M${x + corner} ${y}h${across}q${corner} 0 ${corner} ${corner}v${down}q0 ${corner} ${-corner} ${corner}h${-across}q${-corner} 0 ${-corner} ${-corner}v${-down}q0 ${-corner} ${corner} ${-corner}z`;
}

const linePath = (points: Point[]) => points.map(({ x, y }, index) => `${index ? 'L' : 'M'}${x} ${y}`).join('');

/** A line that stops inside its arrowhead, so the point stays sharp. */
function shaft(points: Point[]): string {
  const [from, to] = [points.at(-2)!, points.at(-1)!];
  const length = Math.hypot(to.x - from.x, to.y - from.y);
  const short = Math.max(0, length - headSize / 2) / (length || 1);
  return drawRoute([...points.slice(0, -1), { x: from.x + (to.x - from.x) * short, y: from.y + (to.y - from.y) * short }], [], 5);
}

/** Every part of an arrow: the boxes round exact words, brackets beside whole lines, then the line and its head. */
export function arrowShapes({ points, boxes, brackets }: Pick<DrawnArrow, 'points' | 'boxes' | 'brackets'>) {
  const hasShaft = points.length > 1;
  return {
    round: boxes.map((box) => boxPath(box)).join(''),
    bracket: brackets.map(linePath).join(''),
    line: hasShaft ? shaft(points) : '',
    head: hasShaft ? headAt(points, false, headSize) : '',
  };
}
