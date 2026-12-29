import type { Point } from '../film/people';
import { type Box, crossingsIn, gap, Grid, type Joined, overlapOf, passesThrough, type Route, routeLinks } from './routes';

// Untangles a board by nudging as few boxes as it can, as little as it can.

export interface TidyBox extends Box {
  /** Locked, or inside an area, so it's where it is on purpose. */
  isFixed: boolean;
}

// What each kind of clash is worth, against moving something to be rid of it.
const cost = {
  /** Two boxes on top of each other, or too close for a line to fit between them. */
  crowded: 30,
  /** A line with no way around. */
  forced: 40,
  crossing: 10,
  /** Two lines on top of each other, for every step they are. */
  together: 2,
  /** Something else having to move at all, and then for every step. */
  moving: 3,
  step: 0.5,
  /** Only enough to choose the straighter of two ways that are just as good. */
  length: 0.002,
  corner: 0.05,
};

const stepSize = 20;
const furthest = 6;
/** Every small move to try, nearest first. */
const nudges: Point[] = [];
for (let x = -furthest; x <= furthest; x++) {
  for (let y = -furthest; y <= furthest; y++) {
    // Straight across and down first, and not far diagonally.
    if ((x === 0 && y === 0) || (x !== 0 && y !== 0 && Math.abs(x) + Math.abs(y) > 4)) continue;
    nudges.push({ x: x * stepSize, y: y * stepSize });
  }
}
nudges.sort((a, b) => Math.hypot(a.x, a.y) - Math.hypot(b.x, b.y));

const isWithin = (a: Box, b: Box, apart: number) =>
  a.x < b.x + b.width + apart && b.x < a.x + a.width + apart && a.y < b.y + b.height + apart && b.y < a.y + a.height + apart;

/** How many things are wrong that somebody would notice: boxes and lines that are on each other, or cross. */
export function clashesIn(boxes: Map<string, Box>, routes: Route[]): number {
  const all = [...boxes.values()];
  const crowded = all.flatMap((one, index) => all.slice(index + 1).filter((other) => isWithin(one, other, 2 * gap)));
  return crowded.length + routes.filter(({ isForced }) => isForced).length + crossingsIn(routes).length;
}

interface Line {
  link: Joined;
  route: Route;
  cells: number[];
}

/** A board that things can be moved on to see what happens, and moved back again. */
class Trial {
  readonly boxes: Map<string, TidyBox>;
  readonly lines: Line[];
  readonly #grid: Grid;
  readonly #areas: Box[];

  constructor(boxes: Map<string, TidyBox>, links: Joined[], routes: Route[], areas: Box[]) {
    this.boxes = new Map(boxes);
    this.#areas = areas;
    this.#grid = new Grid(boxes.values(), { around: 10 * gap + furthest * stepSize, hurry: 1.7 });
    this.lines = links.map((link, index) => {
      const route = routes[index]!;
      const cells = this.#grid.cellsOf(route);
      this.#grid.mark(cells);
      return { link, route, cells };
    });
  }

  /** What's wrong with a line: having no way around, and every other line it meets. */
  #clashCost({ route, link }: Line, others: Line[]): number {
    let total = route.isForced ? cost.forced : 0;
    for (const other of others) {
      if (other.link === link) continue;
      total += cost.crossing * crossingsIn([route, other.route]).length + (cost.together * overlapOf(route, other.route)) / gap;
    }
    return total;
  }

  #lineCost(line: Line, others: Line[]): number {
    const { points } = line.route;
    let total = this.#clashCost(line, others) + cost.corner * (points.length - 2);
    for (let index = 1; index < points.length; index++) {
      total += cost.length * (Math.abs(points[index]!.x - points[index - 1]!.x) + Math.abs(points[index]!.y - points[index - 1]!.y));
    }
    return total;
  }

  /** Everything wrong with a box and its lines, which is the most that moving it could put right. */
  troubleWith(id: string): number {
    const lines = this.lines.filter(({ link }) => link.from === id || link.to === id);
    return this.#boxCost(id) + lines.reduce((total, line) => total + this.#clashCost(line, this.lines), 0);
  }

  #boxCost(id: string): number {
    const box = this.boxes.get(id)!;
    let total = 0;
    for (const [other, one] of this.boxes) if (other !== id && isWithin(box, one, 2 * gap)) total += cost.crowded;
    return total;
  }

  /** The boxes that could move to help, with the ones in the most clashes first. */
  inClashes(): string[] {
    const clashes = new Map<string, number>();
    const add = (id: string, by: number) => {
      if (!this.boxes.get(id)!.isFixed) clashes.set(id, (clashes.get(id) ?? 0) + by);
    };
    for (const id of this.boxes.keys()) if (this.#boxCost(id) > 0) add(id, 3);
    const ends = new Map(this.lines.map(({ link }) => [link.id, link]));
    const both = (id: string, by: number) => {
      const { from, to } = ends.get(id)!;
      add(from, by);
      add(to, by);
    };
    for (const { route } of this.lines) if (route.isForced) both(route.id, 3);
    for (const { under, over } of crossingsIn(this.lines.map(({ route }) => route))) {
      both(under, 1);
      both(over, 1);
    }
    return [...clashes].sort((a, b) => b[1] - a[1]).map(([id]) => id);
  }

  /** Whether a box can go somewhere without ending up in an area it isn't in, or on another box. */
  isFree(id: string, to: Point): boolean {
    const box = this.boxes.get(id)!;
    const next = { ...box, ...to };
    if (this.#areas.some((area) => isWithin(next, area, 0) && !isWithin(box, area, 0))) return false;
    return ![...this.boxes].some(([other, one]) => other !== id && isWithin(next, one, 2 * gap) && !isWithin(box, one, 2 * gap));
  }

  /** Moves a box, and finds new ways for the lines that joins or gets in the way of. Gives back how much better that is. */
  move(id: string, to: Point): number {
    const box = this.boxes.get(id)!;
    const next = { ...box, ...to };
    const changing = this.lines.filter(({ link, route }) => link.from === id || link.to === id || route.isForced || passesThrough(route, next));
    const others = this.lines.filter((line) => !changing.includes(line));
    const all = () =>
      this.#boxCost(id) +
      changing.reduce((total, line, index) => total + this.#lineCost(line, [...others, ...changing.slice(index + 1)]), 0);
    const before = all();
    for (const { cells } of changing) this.#grid.mark(cells, -1);
    this.#grid.addBox(box, -1);
    this.#grid.addBox(next);
    this.boxes.set(id, next);
    for (const line of changing) {
      Object.assign(line, this.#grid.route(line.link.id, this.boxes.get(line.link.from)!, this.boxes.get(line.link.to)!));
      this.#grid.mark(line.cells);
    }
    return before - all();
  }

  /** What a move would do, without leaving it there. */
  tryMove(id: string, to: Point): number {
    const kept = this.lines.map(({ route, cells }) => ({ route, cells }));
    const from = this.boxes.get(id)!;
    const better = this.move(id, to);
    const moved = this.boxes.get(id)!;
    this.lines.forEach((line, index) => {
      if (line.route === kept[index]!.route) return;
      this.#grid.mark(line.cells, -1);
      Object.assign(line, kept[index]);
      this.#grid.mark(line.cells);
    });
    this.#grid.addBox(moved, -1);
    this.#grid.addBox(from);
    this.boxes.set(id, from);
    return better;
  }
}

export interface Tidied {
  /** Where the boxes that need to move should go. */
  moves: Map<string, Point>;
  /** How many clashes there were, and how many are left. */
  before: number;
  after: number;
}

/** How many moves to try altogether, so a board that can't be untangled doesn't take forever. */
const mostTries = 700;

/**
 * Finds the smallest moves that stop lines and boxes clashing. Boxes that are fixed never move, and
 * nothing goes into one of the areas.
 */
export function tidy(boxes: Map<string, TidyBox>, links: Joined[], areas: Box[] = []): Tidied {
  let now = boxes;
  let routes = routeLinks(boxes, links);
  const before = clashesIn(boxes, routes);
  let left = before;
  const isMoved = (id: string, { x, y }: Point) => x !== boxes.get(id)!.x || y !== boxes.get(id)!.y;
  const away = (id: string, { x, y }: Point) => {
    const start = boxes.get(id)!;
    return (cost.step * (Math.abs(x - start.x) + Math.abs(y - start.y))) / stepSize;
  };
  /** Moves something if that really does leave fewer clashes, or no more than there were. */
  const move = (id: string, to: Point, most: number): boolean => {
    const next = new Map(now).set(id, { ...now.get(id)!, ...to });
    const nextRoutes = routeLinks(next, links);
    const clashes = clashesIn(next, nextRoutes);
    if (clashes > most) return false;
    [now, routes, left] = [next, nextRoutes, clashes];
    return true;
  };
  let tries = mostTries;
  /** What was wrong with each box when moving it didn't help, so it isn't tried again until that's different. */
  const stuck = new Map<string, number>();
  while (left > 0 && tries > 0) {
    const trial = new Trial(now, links, routes, areas);
    const troubles = trial.inClashes().map((id) => ({ id, trouble: trial.troubleWith(id) }));
    const looking = troubles.filter(({ id, trouble }) => stuck.get(id) !== trouble).slice(0, 5);
    if (looking.length === 0) break;
    const good: { id: string; to: Point; better: number }[] = [];
    for (const { id, trouble } of looking) {
      const box = now.get(id)!;
      let best = 1;
      for (const nudge of nudges) {
        const to = { x: box.x + nudge.x, y: box.y + nudge.y };
        const price = (isMoved(id, box) ? 0 : cost.moving) + away(id, to) - away(id, box);
        // Even putting everything right wouldn't be worth it this far away.
        if (trouble + 1 - price < best || !trial.isFree(id, to)) continue;
        tries--;
        const better = trial.tryMove(id, to) - price;
        if (better <= best) continue;
        best = better;
        good.push({ id, to, better });
      }
    }
    good.sort((a, b) => b.better - a.better);
    const isBetter = good.slice(0, 6).some(({ id, to }) => move(id, to, left - 1));
    if (!isBetter) for (const { id, trouble } of looking) stuck.set(id, trouble);
  }
  // Something moved early on might not have needed to in the end.
  for (const [id, box] of now) if (isMoved(id, box)) move(id, { x: boxes.get(id)!.x, y: boxes.get(id)!.y }, left);
  const moves = [...now].filter(([id, box]) => isMoved(id, box)).map(([id, { x, y }]) => [id, { x, y }] as const);
  return { moves: new Map(moves), before, after: left };
}
