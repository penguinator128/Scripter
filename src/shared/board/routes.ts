import type { Point } from '../film/people';

// Finds a way for every line on a board: out of one box, around the others, and into the next one.
// Lines only go across and down. They keep off each other where there's room, and cross where there isn't.

export interface Box extends Point {
  width: number;
  height: number;
}
export const overlaps = (one: Box, two: Box) =>
  one.x < two.x + two.width && two.x < one.x + one.width && one.y < two.y + two.height && two.y < one.y + one.height;

export interface Joined {
  id: string;
  from: string;
  to: string;
}
export interface Route {
  id: string;
  /** Every corner, from the edge of one box to the edge of the other. */
  points: Point[];
  /** There was no way around, because boxes are on top of each other or too close together. */
  isForced: boolean;
}

/** How far apart lines are, and how close they come to a box. */
export const gap = 10;

// What each thing costs, compared with going one step further.
const bend = 6;
const crossing = 7;
const alongside = 14;
const beside = 0.25;
const hugging = 0.15;
// A little more than a step, so a line only leaves the middle of a side to run straight.
const offCentre = 1.1;
const takenEnd = 8;
const nextToEnd = 2.5;

/** Across, down, back and up. Turning right adds one. */
const steps = [
  { x: 1, y: 0 },
  { x: 0, y: 1 },
  { x: -1, y: 0 },
  { x: 0, y: -1 },
] as const;
/** What each side costs. Lines like to leave on the right and arrive on the left, so a board reads the way a page does. */
const leaving = [0, 2, 4, 2];
const arriving = [4, 2, 0, 2];

/** A place on a box's edge where a line can start or end, and the first step outside it. */
interface End {
  edge: Point;
  cell: number;
  /** Which way it's facing, out of the box. */
  side: number;
  cost: number;
}

/** The board as a grid of small steps, with what's in each one. */
export class Grid {
  readonly step: number;
  readonly left: number;
  readonly top: number;
  readonly columns: number;
  readonly rows: number;
  /** How many boxes are there, or right next to it. */
  readonly blocked: Uint8Array;
  /** How many it's just far enough from. A line can go there, but looks better further out. */
  readonly near: Uint8Array;
  /** How many lines go across, and down, through each step. */
  readonly across: Uint8Array;
  readonly down: Uint8Array;
  /** How many lines start or end there. */
  readonly ends: Uint8Array;

  // The search's own notes. A number in `seen` says which search they're from, so nothing needs clearing.
  readonly #cost: Float32Array;
  readonly #before: Int32Array;
  readonly #seen: Uint32Array;
  readonly #done: Uint32Array;
  readonly #isEnd: Uint32Array;
  #search = 0;
  readonly #hurry: number;
  readonly #heap: { cost: number[]; state: number[] } = { cost: [], state: [] };

  /**
   * `around` is how much room to leave outside all of them. The more of a hurry it's in, the sooner
   * it settles for a way that might not be quite the best.
   */
  constructor(boxes: Iterable<Box>, { around = 10 * gap, hurry = 1.1 } = {}) {
    this.#hurry = hurry;
    let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
    const all = [...boxes];
    for (const { x, y, width, height } of all) {
      left = Math.min(left, x);
      top = Math.min(top, y);
      right = Math.max(right, x + width);
      bottom = Math.max(bottom, y + height);
    }
    let step = gap;
    const area = (right - left + 2 * around) * (bottom - top + 2 * around);
    while (area / step ** 2 > 400_000) step *= 2;
    this.step = step;
    this.left = Math.floor((left - around) / step) * step;
    this.top = Math.floor((top - around) / step) * step;
    this.columns = Math.ceil((right + around - this.left) / step) + 1;
    this.rows = Math.ceil((bottom + around - this.top) / step) + 1;
    const size = this.columns * this.rows;
    this.blocked = new Uint8Array(size);
    this.near = new Uint8Array(size);
    this.across = new Uint8Array(size);
    this.down = new Uint8Array(size);
    this.ends = new Uint8Array(size);
    this.#cost = new Float32Array(size * 4);
    this.#before = new Int32Array(size * 4);
    this.#seen = new Uint32Array(size * 4);
    this.#done = new Uint32Array(size * 4);
    this.#isEnd = new Uint32Array(size);
    for (const box of all) this.addBox(box);
  }

  /** Puts a box on the grid, or takes it off again when `by` is -1. */
  addBox({ x, y, width, height }: Box, by = 1): void {
    const { step, columns, rows } = this;
    // Just inside this is too close. Exactly on it is fine.
    const [first, last] = [Math.floor((x - gap - this.left) / step) + 1, Math.ceil((x + width + gap - this.left) / step) - 1];
    const [top, bottom] = [Math.floor((y - gap - this.top) / step) + 1, Math.ceil((y + height + gap - this.top) / step) - 1];
    for (let row = Math.max(0, top - 1); row <= Math.min(rows - 1, bottom + 1); row++) {
      for (let column = Math.max(0, first - 1); column <= Math.min(columns - 1, last + 1); column++) {
        const isInside = row >= top && row <= bottom && column >= first && column <= last;
        (isInside ? this.blocked : this.near)[row * columns + column]! += by;
      }
    }
  }

  pointAt(cell: number): Point {
    return { x: this.left + (cell % this.columns) * this.step, y: this.top + Math.floor(cell / this.columns) * this.step };
  }

  /** Every place a line could leave a box, or arrive at it. The middle of each side is best. */
  endsOf({ x, y, width, height }: Box, costs: readonly number[]): End[] {
    const { step, left, top, columns } = this;
    const ends: End[] = [];
    const add = (side: number) => {
      const isAcross = side === 0 || side === 2;
      const [start, length] = isAcross ? [y, height] : [x, width];
      const middle = start + length / 2;
      const origin = isAcross ? top : left;
      // Not right at a corner, unless the box is too small to have anywhere else.
      const inset = Math.min(gap, length / 2);
      const [first, last] = [Math.ceil((start + inset - origin) / step), Math.floor((start + length - inset - origin) / step)];
      const out = side === 0 ? Math.ceil((x + width + gap - left) / step)
        : side === 2 ? Math.floor((x - gap - left) / step)
        : side === 1 ? Math.ceil((y + height + gap - top) / step)
        : Math.floor((y - gap - top) / step);
      const edge = side === 0 ? x + width : side === 2 ? x : side === 1 ? y + height : y;
      for (let at = first; at <= last; at++) {
        const cell = isAcross ? at * columns + out : out * columns + at;
        if (this.blocked[cell]) continue;
        const along = origin + at * step;
        const aside = isAcross ? columns : 1;
        const isTight = this.ends[cell - aside] || this.ends[cell + aside];
        const cost = costs[side]! + (Math.abs(along - middle) / step) * offCentre + this.ends[cell]! * takenEnd + (isTight ? nextToEnd : 0);
        ends.push({ edge: isAcross ? { x: edge, y: along } : { x: along, y: edge }, cell, side, cost });
      }
    };
    for (let side = 0; side < 4; side++) add(side);
    return ends;
  }

  /** The cheapest way from any of some ends to any of some others, as the steps it takes. */
  find(starts: End[], targets: End[]): { cells: number[]; start: End; target: End } | null {
    const { columns, blocked, near, across, down } = this;
    const [cost, before, seen, done, isEnd] = [this.#cost, this.#before, this.#seen, this.#done, this.#isEnd];
    const search = ++this.#search;
    const hurry = this.#hurry;
    const heap = this.#heap;
    heap.cost.length = heap.state.length = 0;
    const arrivals = new Map<number, End[]>();
    let [left, right, top, bottom] = [Infinity, -Infinity, Infinity, -Infinity];
    for (const end of targets) {
      const here = arrivals.get(end.cell);
      if (here) here.push(end);
      else arrivals.set(end.cell, [end]);
      isEnd[end.cell] = search;
      const [column, row] = [end.cell % columns, Math.floor(end.cell / columns)];
      left = Math.min(left, column);
      right = Math.max(right, column);
      top = Math.min(top, row);
      bottom = Math.max(bottom, row);
    }
    /** The least it could possibly still cost, counting turns, which keeps the search heading the right way. */
    const atLeast = (state: number) => {
      const cell = state >> 2;
      const column = cell % columns;
      const row = (cell - column) / columns;
      const x = column < left ? left - column : column > right ? right - column : 0;
      const y = row < top ? top - row : row > bottom ? bottom - row : 0;
      if (x === 0 && y === 0) return 0;
      const { x: headingX, y: headingY } = steps[state & 3]!;
      const isTowards = headingX * x > 0 || headingY * y > 0;
      const isAway = headingX * x < 0 || headingY * y < 0;
      const turns = x !== 0 && y !== 0 ? (isTowards ? 1 : 2) : isTowards ? 0 : isAway ? 2 : 1;
      return (Math.abs(x) + Math.abs(y) + turns * bend) * hurry;
    };
    const reach = (state: number, total: number, from: number) => {
      if (seen[state] === search && cost[state]! <= total) return;
      seen[state] = search;
      cost[state] = total;
      before[state] = from;
      push(heap, total + atLeast(state), state);
    };
    const firsts = new Map<number, End>();
    for (const end of starts) {
      const state = end.cell * 4 + end.side;
      if (seen[state] !== search || cost[state]! > end.cost) firsts.set(state, end);
      reach(state, end.cost, -1);
    }
    let best: { total: number; state: number; target: End } | null = null;
    while (heap.state.length > 0) {
      const lowest = heap.cost[0]!;
      if (best && best.total <= lowest) break;
      const state = pop(heap);
      if (done[state] === search) continue;
      done[state] = search;
      const [cell, way] = [state >> 2, state & 3];
      const soFar = cost[state]!;
      if (isEnd[cell] === search) {
        for (const target of arrivals.get(cell)!) {
          // It goes in the opposite way to how that side of the box faces.
          const inwards = (target.side + 2) % 4;
          if (way === target.side) continue;
          const total = soFar + target.cost + (way === inwards ? 0 : bend);
          if (!best || total < best.total) best = { total, state, target };
        }
      }
      const column = cell % columns;
      for (let turn = -1; turn <= 1; turn++) {
        const next = (way + turn + 4) % 4;
        const { x, y } = steps[next]!;
        const to = cell + y * columns + x;
        if ((x < 0 && column === 0) || (x > 0 && column === columns - 1) || to < 0 || to >= blocked.length || blocked[to]) continue;
        const [same, other, side] = y === 0 ? [across, down, columns] : [down, across, 1];
        let total = soFar + 1 + (turn === 0 ? 0 : bend) + (near[to] ? hugging : 0);
        if (same[to]) total += alongside;
        else {
          if (other[to]) total += crossing;
          if (same[to - side] || same[to + side]) total += beside;
        }
        reach(to * 4 + next, total, state);
      }
    }
    if (!best) return null;
    const cells: number[] = [];
    let state = best.state;
    while (true) {
      cells.push(state >> 2);
      const from = before[state]!;
      if (from < 0) break;
      state = from;
    }
    return { cells: cells.reverse(), start: firsts.get(state)!, target: best.target };
  }

  /** Marks where a line goes, so the ones after it keep clear. Takes the marks off when `by` is -1. */
  mark(cells: number[], by = 1): void {
    if (cells.length === 0) return;
    this.ends[cells[0]!]! += by;
    this.ends[cells.at(-1)!]! += by;
    for (let index = 0; index < cells.length; index++) {
      const cell = cells[index]!;
      const [last, next] = [cells[index - 1] ?? cell, cells[index + 1] ?? cell];
      const isAcross = Math.abs(cell - last) === 1 || Math.abs(next - cell) === 1;
      const isDown = Math.abs(cell - last) > 1 || Math.abs(next - cell) > 1;
      if (isAcross || !isDown) this.across[cell]! += by;
      if (isDown || !isAcross) this.down[cell]! += by;
    }
  }

  /** The best way from one box to another, with everything else where it is now. It isn't marked. */
  route(id: string, start: Box, target: Box): { route: Route; cells: number[] } {
    const found = this.find(this.endsOf(start, leaving), this.endsOf(target, arriving));
    if (!found) {
      const points = [edgeTowards(start, centreOf(target)), edgeTowards(target, centreOf(start))];
      return { route: { id, points, isForced: true }, cells: [] };
    }
    const points = cornersOf([found.start.edge, ...found.cells.map((cell) => this.pointAt(cell)), found.target.edge]);
    return { route: { id, points, isForced: false }, cells: found.cells };
  }

  /** The steps a line that was found earlier goes through. */
  cellsOf({ points, isForced }: Route): number[] {
    if (isForced) return [];
    const { step, left, top, columns, rows } = this;
    const places = points.map(({ x, y }) => ({ column: Math.round((x - left) / step), row: Math.round((y - top) / step) }));
    const cells: number[] = [];
    places.slice(1).forEach((to, index) => {
      const from = places[index]!;
      const length = Math.max(Math.abs(to.column - from.column), Math.abs(to.row - from.row));
      for (let at = index === 0 ? 0 : 1; at <= length; at++) {
        const column = from.column + Math.sign(to.column - from.column) * at;
        const row = from.row + Math.sign(to.row - from.row) * at;
        if (column >= 0 && row >= 0 && column < columns && row < rows) cells.push(row * columns + column);
      }
    });
    // The first and last are on the boxes themselves.
    return cells.slice(1, -1);
  }
}

function push({ cost, state }: { cost: number[]; state: number[] }, price: number, item: number): void {
  let at = cost.length;
  cost.push(price);
  state.push(item);
  while (at > 0) {
    const up = (at - 1) >> 1;
    if (cost[up]! <= price) break;
    cost[at] = cost[up]!;
    state[at] = state[up]!;
    at = up;
  }
  cost[at] = price;
  state[at] = item;
}

function pop({ cost, state }: { cost: number[]; state: number[] }): number {
  const first = state[0]!;
  const price = cost.pop()!;
  const item = state.pop()!;
  const { length } = cost;
  if (length === 0) return first;
  let at = 0;
  while (true) {
    let down = 2 * at + 1;
    if (down >= length) break;
    if (down + 1 < length && cost[down + 1]! < cost[down]!) down++;
    if (cost[down]! >= price) break;
    cost[at] = cost[down]!;
    state[at] = state[down]!;
    at = down;
  }
  cost[at] = price;
  state[at] = item;
  return first;
}

const centreOf = ({ x, y, width, height }: Box): Point => ({ x: x + width / 2, y: y + height / 2 });

/** Where a straight line from the middle of a box leaves it. */
function edgeTowards(box: Box, to: Point): Point {
  const { x, y } = centreOf(box);
  const [across, down] = [to.x - x, to.y - y];
  if (across === 0 && down === 0) return { x, y };
  const scale = Math.min(box.width / 2 / Math.abs(across || 1e-9), box.height / 2 / Math.abs(down || 1e-9), 1);
  return { x: x + across * scale, y: y + down * scale };
}

/** Leaves only the places where a line turns. */
function cornersOf(points: Point[]): Point[] {
  return points.filter((point, index) => {
    const [before, after] = [points[index - 1], points[index + 1]];
    if (!before || !after) return true;
    const isStraight = (before.x === point.x && point.x === after.x) || (before.y === point.y && point.y === after.y);
    return !isStraight;
  });
}

/**
 * Finds a way for every line, in order. Earlier ones choose first, and pass under later ones. While
 * something's being dragged, `kept` has the ones that aren't in its way, which stay as they are.
 */
export function routeLinks(boxes: Map<string, Box>, links: Joined[], kept: Map<string, Route> = new Map()): Route[] {
  if (links.length === 0) return [];
  const grid = new Grid(boxes.values());
  for (const route of kept.values()) grid.mark(grid.cellsOf(route));
  const found = links.map(({ id, from, to }) => {
    const before = kept.get(id);
    if (before) return { route: before, cells: null };
    const next = grid.route(id, boxes.get(from)!, boxes.get(to)!);
    grid.mark(next.cells);
    return next;
  });
  // The first ones didn't know where the others would go, so any that got crossed look again.
  for (let pass = 0; pass < 2; pass++) {
    const crossed = new Set(crossingsIn(found.map(({ route }) => route)).flatMap(({ under, over }) => [under, over]));
    let isBetter = false;
    links.forEach(({ id, from, to }, index) => {
      const { route, cells } = found[index]!;
      if (!cells || !crossed.has(id)) return;
      grid.mark(cells, -1);
      const next = grid.route(id, boxes.get(from)!, boxes.get(to)!);
      grid.mark(next.cells);
      found[index] = next;
      isBetter ||= next.route.points.length !== route.points.length || next.route.points.some(({ x, y }, at) => x !== route.points[at]!.x || y !== route.points[at]!.y);
    });
    if (!isBetter) break;
  }
  return found.map(({ route }) => route);
}

/** The lines that have nothing to do with some boxes: they don't join them, or pass through where they are now. */
export function clearOf(routes: Route[], links: Joined[], boxes: Map<string, Box>, moved: Set<string>): Map<string, Route> {
  const joined = new Map(links.map((link) => [link.id, link]));
  const inTheWay = [...moved].flatMap((id) => boxes.get(id) ?? []);
  return new Map(
    routes.flatMap((route) => {
      const link = joined.get(route.id);
      if (!link || moved.has(link.from) || moved.has(link.to)) return [];
      return inTheWay.some((box) => passesThrough(route, box)) ? [] : [[route.id, route] as const];
    }),
  );
}

const between = (a: number, b: number) => (a < b ? [a, b] : [b, a]) as [number, number];

/** Whether a line goes through a box, or too close to it. */
export function passesThrough({ points }: Route, { x, y, width, height }: Box): boolean {
  return points.slice(1).some((to, index) => {
    const from = points[index]!;
    const [left, right] = between(from.x, to.x);
    const [top, bottom] = between(from.y, to.y);
    return left < x + width + gap && right > x - gap && top < y + height + gap && bottom > y - gap;
  });
}

/** A place where one line goes under another: which stretch of it, and how far along. */
export interface Crossing {
  /** The line underneath, and the one on top. */
  under: string;
  over: string;
  stretch: number;
  along: number;
}

/** Everywhere two lines cross. The later one's on top. */
export function crossingsIn(routes: Route[]): Crossing[] {
  const found: Crossing[] = [];
  routes.forEach((under, index) => {
    for (const over of routes.slice(index + 1)) {
      for (let stretch = 1; stretch < under.points.length; stretch++) {
        const [a, b] = [under.points[stretch - 1]!, under.points[stretch]!];
        for (let other = 1; other < over.points.length; other++) {
          const at = meeting(a, b, over.points[other - 1]!, over.points[other]!);
          if (at) found.push({ under: under.id, over: over.id, stretch: stretch - 1, along: Math.hypot(at.x - a.x, at.y - a.y) });
        }
      }
    }
  });
  return found;
}

/** Where two stretches cross, somewhere in the middle of both. */
function meeting(a: Point, b: Point, c: Point, d: Point): Point | null {
  const [firstX, firstY] = [b.x - a.x, b.y - a.y];
  const [secondX, secondY] = [d.x - c.x, d.y - c.y];
  const turn = firstX * secondY - firstY * secondX;
  if (turn === 0) return null;
  const along = ((c.x - a.x) * secondY - (c.y - a.y) * secondX) / turn;
  const other = ((c.x - a.x) * firstY - (c.y - a.y) * firstX) / turn;
  if (along <= 0 || along >= 1 || other <= 0 || other >= 1) return null;
  return { x: a.x + firstX * along, y: a.y + firstY * along };
}

/** How far two lines run on top of each other. */
export function overlapOf(one: Route, two: Route): number {
  let total = 0;
  for (let i = 1; i < one.points.length; i++) {
    const [a, b] = [one.points[i - 1]!, one.points[i]!];
    for (let j = 1; j < two.points.length; j++) {
      const [c, d] = [two.points[j - 1]!, two.points[j]!];
      if (a.y === b.y && c.y === d.y && a.y === c.y) total += shared(a.x, b.x, c.x, d.x);
      if (a.x === b.x && c.x === d.x && a.x === c.x) total += shared(a.y, b.y, c.y, d.y);
    }
  }
  return total;
}
function shared(a: number, b: number, c: number, d: number): number {
  const [first, second] = [between(a, b), between(c, d)];
  return Math.max(0, Math.min(first[1], second[1]) - Math.max(first[0], second[0]));
}

const roundness = 8;
/** Half the width of the break in a line that goes under another one. */
const opening = 5;

/** Draws a line with rounded corners, and a small break wherever it goes under another. */
export function drawRoute(points: Point[], breaks: Pick<Crossing, 'stretch' | 'along'>[] = [], most = roundness): string {
  const lengths = points.slice(1).map((to, index) => Math.hypot(to.x - points[index]!.x, to.y - points[index]!.y));
  const round = (corner: number) =>
    corner === 0 || corner === points.length - 1 ? 0 : Math.min(most, lengths[corner - 1]! / 2, lengths[corner]! / 2);
  let path = '';
  lengths.forEach((length, stretch) => {
    const [from, to] = [points[stretch]!, points[stretch + 1]!];
    const place = (along: number) => {
      const part = length === 0 ? 0 : along / length;
      return `${tidyNumber(from.x + (to.x - from.x) * part)} ${tidyNumber(from.y + (to.y - from.y) * part)}`;
    };
    const [start, end] = [round(stretch), length - round(stretch + 1)];
    path += stretch === 0 ? `M${place(0)}` : `Q${tidyNumber(from.x)} ${tidyNumber(from.y)} ${place(start)}`;
    const here = breaks.filter((one) => one.stretch === stretch).sort((a, b) => a.along - b.along);
    for (const { along } of here) {
      const [stop, go] = [Math.min(end, Math.max(start, along - opening)), Math.min(end, Math.max(start, along + opening))];
      if (go > stop) path += `L${place(stop)}M${place(go)}`;
    }
    path += `L${place(end)}`;
  });
  return path;
}

/** An arrowhead at the end of a line, pointing the way it was going. */
export function headAt(points: Point[], isStart = false, size = 8): string {
  const [from, to] = isStart ? [points[1]!, points[0]!] : [points.at(-2)!, points.at(-1)!];
  const length = Math.hypot(to.x - from.x, to.y - from.y) || 1;
  const [along, across] = [{ x: (to.x - from.x) / length, y: (to.y - from.y) / length }, size * 0.5625];
  const back = { x: to.x - along.x * size, y: to.y - along.y * size };
  const corner = (side: number) => `${tidyNumber(back.x - along.y * across * side)} ${tidyNumber(back.y + along.x * across * side)}`;
  return `M${tidyNumber(to.x + along.x)} ${tidyNumber(to.y + along.y)}L${corner(1)}L${corner(-1)}Z`;
}
const tidyNumber = (value: number) => Math.round(value * 100) / 100;

/** The middle of a line, going along it. That's where its label goes. */
export function middleOf(points: Point[]): Point {
  const lengths = points.slice(1).map((to, index) => Math.hypot(to.x - points[index]!.x, to.y - points[index]!.y));
  let left = lengths.reduce((sum, one) => sum + one, 0) / 2;
  for (const [index, length] of lengths.entries()) {
    if (left <= length) {
      const [from, to] = [points[index]!, points[index + 1]!];
      const part = length === 0 ? 0 : left / length;
      return { x: from.x + (to.x - from.x) * part, y: from.y + (to.y - from.y) * part };
    }
    left -= length;
  }
  return points[0]!;
}
