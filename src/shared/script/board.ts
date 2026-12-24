import type { Point } from '../film/people';
import { isInShape, type Shaped } from '../board/shapes';
import type { LabelColour } from './schema';

// Planning boards. Moving things around here never changes the script by itself.

export const nodeKinds = {
  scene: 'Scene',
  beat: 'Beat',
  idea: 'Idea',
  shot: 'Shot',
  character: 'Character',
  note: 'Note',
  image: 'Picture',
} as const;
export type NodeKind = keyof typeof nodeKinds;

export interface BoardNode extends Point {
  id: string;
  kind: NodeKind;
  /** Your own words. A linked node shows the script's instead, and a beat's are in your plan. */
  text: string;
  /** The scene or shot in the script this stands for, or the beat in your plan. */
  link: string | null;
  colour: LabelColour | null;
  image: string;
  /** It stays where it is: Tidy leaves it alone, and it can't be dragged by mistake. */
  isLocked?: boolean;
  /** The storylines it's in. Scenes, beats and linked shots have the script's instead. */
  storylines?: string[];
}

export interface BoardLink {
  id: string;
  from: string;
  to: string;
  label: string;
  colour: LabelColour | null;
  direction: 'forward' | 'both' | 'none';
}

/** An area around some nodes. Moving it moves whatever is inside. */
export interface BoardFrame extends Shaped {
  id: string;
  name: string;
  colour: LabelColour | null;
}

export interface Board {
  id: string;
  name: string;
  /** True when every scene in the script turns up here by itself. */
  hasAllScenes: boolean;
  /** The same for the beats you've planned. */
  hasAllBeats?: boolean;
  /** Scenes you've taken off a board that would otherwise show them all. */
  removed: string[];
  nodes: BoardNode[];
  links: BoardLink[];
  frames: BoardFrame[];
}

export const grid = 20;
export const nodeWidth = 180;
export const nodeHeight = 80;
/** How tall a node is without knowing what it's linked to. */
export const heightOf = ({ image }: Pick<BoardNode, 'image'>) => (image ? 160 : nodeHeight);
/** How tall each node is, going by what's written on it. */
export type Heights = (node: BoardNode) => number;
export const snap = (value: number) => Math.round(value / grid) * grid;

export const blankNode = (id: string, kind: NodeKind, at: Point): BoardNode => ({
  id, kind, x: at.x, y: at.y, text: '', link: null, colour: null, image: '',
});
export const emptyBoard = (id: string, name: string, hasAllScenes = false): Board => ({
  id,
  name,
  hasAllScenes,
  removed: [],
  nodes: [],
  links: [],
  frames: [],
});
/** Every project starts with this one. */
export const firstBoards: Board[] = [emptyBoard('scenes', 'Scenes', true)];
/** There's always one of these too. It's only saved once you've moved something on it. */
export const beatBoard: Board = { ...emptyBoard('beats', 'Beats'), hasAllBeats: true };

/** Every board, with the one for beats after the first. */
export function boardsIn(saved: Board[]): Board[] {
  if (saved.some(({ hasAllBeats }) => hasAllBeats)) return saved;
  return (saved.length > 0 ? saved : firstBoards).toSpliced(1, 0, beatBoard);
}

/** In an order that keeps the first few easy to tell apart. */
const areaColours: LabelColour[] = ['blue', 'green', 'orange', 'purple', 'teal', 'red', 'yellow'];

const spaceX = nodeWidth + 3 * grid;
const spaceY = nodeHeight + 3 * grid;
const perRow = 4;

const nodeFor = (kind: 'scene' | 'beat', link: string) => (node: BoardNode) => node.kind === kind && node.link === link;

/**
 * The board with a node for every scene and beat that should be on it. New ones take the first free
 * space, and a beat is joined to the one before it if that's how the others are.
 */
export function fillBoard(board: Board, scenes: string[], beats: string[] = [], heights: Heights = heightOf): Board {
  const nodes = [...board.nodes];
  let from = 0;
  const place = (kind: 'scene' | 'beat', link: string): BoardNode => {
    let at = freeSpot(nodes, from, heights);
    // An area's only for what you've put in it yourself.
    while (board.frames.some((area) => isOver(area, at))) at = freeSpot(nodes, at.spot + 1, heights);
    from = at.spot + 1;
    const node = { ...blankNode(`${kind}-${link}`, kind, at), link };
    nodes.push(node);
    return node;
  };
  if (board.hasAllScenes) {
    const placed = new Set([...nodes.map(({ link }) => link), ...board.removed]);
    for (const id of scenes) if (!placed.has(id)) place('scene', id);
  }
  let filled = board;
  if (board.hasAllBeats) {
    const added = new Set<string>();
    beats.forEach((id, index) => {
      if (nodes.some(nodeFor('beat', id))) return;
      const node = place('beat', id);
      added.add(node.id);
      const beatNode = (at: number) => (beats[at] ? nodes.find(nodeFor('beat', beats[at])) : undefined);
      const [before, after] = [beatNode(index - 1), beatNode(index + 1)];
      const isOnlyOne = nodes.filter(({ kind }) => kind === 'beat').length <= 2;
      if (before && (isOnlyOne || added.has(before.id) || isJoined(filled, before.id))) filled = putInLine(filled, node.id, before.id, after?.id, true);
      else if (after && isJoined(filled, after.id)) filled = putInLine(filled, node.id, undefined, after.id);
    });
  }
  return nodes.length === board.nodes.length ? board : { ...filled, nodes };
}

const isJoined = ({ links }: Board, id: string) => links.some(({ from, to }) => from === id || to === id);
const isForward = ({ direction }: BoardLink) => direction === 'forward';
const newLink = (from: string, to: string, id = `${from}-${to}`): BoardLink => ({ id, from, to, label: '', colour: null, direction: 'forward' });

/** Takes a node off the line it's on, and joins up what was either side of it. */
export function takeOutOfLine(board: Board, id: string): Board {
  const [into, out] = [board.links.filter(({ to }) => to === id), board.links.filter(({ from }) => from === id)];
  const links = board.links.filter(({ from, to }) => from !== id && to !== id);
  const [first, last] = [into[0], out[0]];
  const isInMiddle = into.length === 1 && out.length === 1 && isForward(first!) && isForward(last!) && first!.from !== last!.to;
  if (!isInMiddle || links.some(({ from, to }) => from === first!.from && to === last!.to)) return { ...board, links };
  return { ...board, links: [...links, { ...first!, to: last!.to }] };
}

/** Puts a node on the line between two others that are joined, or on the end of a line. */
export function putInLine(board: Board, id: string, before?: string, after?: string, isAlways = false): Board {
  const direct = board.links.find((link) => link.from === before && link.to === after && isForward(link));
  if (direct) {
    return { ...board, links: [...board.links.filter((link) => link !== direct), { ...direct, to: id }, newLink(id, after!)] };
  }
  const isEnd = before && isJoined(board, before) && !board.links.some(({ from }) => from === before);
  const isStart = after && isJoined(board, after) && !board.links.some(({ to }) => to === after);
  if (before && (isEnd || isAlways)) return { ...board, links: [...board.links, newLink(before, id)] };
  return isStart ? { ...board, links: [...board.links, newLink(id, after)] } : board;
}

const isTaken = (nodes: BoardNode[], { x, y }: Point, heights: Heights, room: Point) =>
  nodes.some((node) => Math.abs(node.x - x) < nodeWidth + room.x && y < node.y + heights(node) + room.y && node.y < y + nodeHeight + room.y);

const isOver = (area: BoardFrame, { x, y }: Point) =>
  x < area.x + area.width && area.x < x + nodeWidth && y < area.y + area.height && area.y < y + nodeHeight;

/** The first empty place on a board, going across and then down. */
export function freeSpot(nodes: BoardNode[], from = 0, heights: Heights = heightOf): Point & { spot: number } {
  for (let spot = from; ; spot++) {
    const at = { x: (spot % perRow) * spaceX, y: Math.floor(spot / perRow) * spaceY };
    if (!isTaken(nodes, at, heights, { x: 2 * grid, y: grid })) return { ...at, spot };
  }
}

/** An empty place at some point, or as near as there is going across and then down. */
export function spotNear(nodes: BoardNode[], from: Point, heights: Heights = heightOf): Point {
  for (let spot = 0; ; spot++) {
    const at = { x: from.x + (spot % 3) * spaceX, y: from.y + Math.floor(spot / 3) * spaceY };
    if (!isTaken(nodes, at, heights, { x: grid, y: grid })) return at;
  }
}

/** Somewhere for the next one along: straight across from a node, or below whatever's there already. */
export function spotAfter(nodes: BoardNode[], node: BoardNode, heights: Heights = heightOf): Point {
  const at = { x: node.x + spaceX, y: node.y };
  while (isTaken(nodes, at, heights, { x: grid, y: 2 * grid })) at.y += grid;
  return at;
}

const middleOf = (node: BoardNode, heights: Heights): Point => ({ x: node.x + nodeWidth / 2, y: node.y + heights(node) / 2 });
export const isInArea = (node: BoardNode, area: BoardFrame, heights: Heights = heightOf) => isInShape(area, middleOf(node, heights));

/** Everything inside an area, with any smaller areas and what's inside those. */
export function insideOf(board: Board, area: BoardFrame, heights: Heights = heightOf): Set<string> {
  const size = ({ width, height }: BoardFrame) => width * height;
  const areas = board.frames.filter(
    (one) => one.id !== area.id && size(one) < size(area) && isInShape(area, { x: one.x + one.width / 2, y: one.y + one.height / 2 }),
  );
  const nodes = board.nodes.filter((node) => [area, ...areas].some((one) => isInArea(node, one, heights)));
  return new Set([...areas, ...nodes].map(({ id }) => id));
}

/** Moves what's selected. An area takes everything inside it along. */
export function moveItems(board: Board, ids: Set<string>, x: number, y: number, heights: Heights = heightOf): Board {
  if (x === 0 && y === 0) return board;
  const moving = new Set(ids);
  for (const frame of board.frames) if (ids.has(frame.id)) for (const id of insideOf(board, frame, heights)) moving.add(id);
  const shift = <T extends Point & { id: string }>(item: T): T => (moving.has(item.id) ? { ...item, x: item.x + x, y: item.y + y } : item);
  return { ...board, nodes: board.nodes.map(shift), frames: board.frames.map(shift) };
}

/** Takes things off the board. The scenes and shots stay in the script, and beats stay in your plan. */
export function removeItems(board: Board, ids: Set<string>): Board {
  const gone = board.nodes.filter(({ id }) => ids.has(id));
  const scenes = gone.flatMap(({ kind, link }) => (kind === 'scene' && link ? [link] : []));
  // Taking a beat out of the middle of a line leaves the rest of it joined up.
  const { links } = gone.filter(({ kind }) => kind === 'beat').reduce((now, { id }) => takeOutOfLine(now, id), board);
  return {
    ...board,
    removed: board.hasAllScenes ? [...board.removed, ...scenes] : board.removed,
    nodes: board.nodes.filter(({ id }) => !ids.has(id)),
    frames: board.frames.filter(({ id }) => !ids.has(id)),
    links: links.filter(({ id, from, to }) => !ids.has(id) && !ids.has(from) && !ids.has(to)),
  };
}

export function connect(board: Board, from: string, to: string, id: string): Board {
  if (from === to || board.links.some((link) => link.from === from && link.to === to)) return board;
  return { ...board, links: [...board.links, newLink(from, to, id)] };
}

/** A colour for a new area, which none of the others have if there's one left. */
export function areaColour({ frames }: Board): LabelColour {
  const used = frames.map(({ colour }) => colour);
  return areaColours.find((colour) => !used.includes(colour)) ?? areaColours[frames.length % areaColours.length]!;
}

/** Puts an area around some nodes. */
export function frameAround(board: Board, ids: Set<string>, id: string, heights: Heights = heightOf): Board {
  const nodes = board.nodes.filter((node) => ids.has(node.id));
  if (nodes.length === 0) return board;
  const left = Math.min(...nodes.map(({ x }) => x)) - grid;
  const top = Math.min(...nodes.map(({ y }) => y)) - 2 * grid;
  const right = Math.max(...nodes.map(({ x }) => x + nodeWidth)) + grid;
  const bottom = Math.max(...nodes.map((node) => node.y + heights(node))) + grid;
  const frame: BoardFrame = { id, name: '', x: left, y: top, width: right - left, height: bottom - top, colour: areaColour(board) };
  return { ...board, frames: [...board.frames, frame] };
}

export interface OrderQuestion {
  key: string;
  kind: 'branch' | 'loop';
  /** The scene the choices come after, if there is one. */
  after: string | null;
  options: string[];
}

/**
 * The scenes in the order the connections put them. Scenes with no connections stay in the place
 * they have now. Where the connections split or go round in a circle, it asks instead of guessing.
 * With beats in the list as well, `linkOf` says which of them a node stands for.
 */
export function boardOrder(
  board: Board,
  scenes: string[],
  answers: Record<string, string>,
  linkOf = ({ kind, link }: BoardNode): string | null => (kind === 'scene' ? link : null),
): { order: string[]; questions: OrderQuestion[] } {
  const known = new Set(scenes);
  const nodes = new Map(board.nodes.map((node) => [node.id, node]));
  const sceneOf = (id: string) => {
    const node = nodes.get(id);
    const link = node ? linkOf(node) : null;
    return link && known.has(link) ? link : null;
  };
  const links = board.links.filter(isForward);

  // An idea or note between two scenes still joins them.
  const next = new Map<string, Set<string>>();
  const connected = new Set<string>();
  for (const { id } of board.nodes) {
    const scene = sceneOf(id);
    if (!scene) continue;
    const found = next.get(scene) ?? new Set<string>();
    const seen = new Set([id]);
    const waiting = [id];
    for (let at = waiting.pop(); at; at = waiting.pop()) {
      for (const { to } of links.filter(({ from }) => from === at)) {
        if (seen.has(to)) continue;
        seen.add(to);
        const other = sceneOf(to);
        if (!other) waiting.push(to);
        else if (other !== scene) found.add(other);
      }
    }
    next.set(scene, found);
    if (found.size > 0) for (const one of [scene, ...found]) connected.add(one);
  }
  const before = new Map(scenes.map((scene) => [scene, scenes.filter((other) => next.get(other)?.has(scene))]));

  const order: string[] = [];
  const questions: OrderQuestion[] = [];
  const waiting = new Set(scenes.filter((scene) => connected.has(scene)));
  const ask = (kind: OrderQuestion['kind'], after: string | null, options: string[]) => {
    if (options.length === 1) return options[0]!;
    const key = [kind, after, ...options].join(' ');
    questions.push({ key, kind, after, options });
    const answer = answers[key];
    return answer && options.includes(answer) ? answer : options[0]!;
  };
  const isReachable = (from: string, to: string) => {
    const seen = new Set<string>();
    const left = [from];
    for (let at = left.pop(); at; at = left.pop()) {
      for (const one of next.get(at) ?? []) {
        if (one === to) return true;
        if (!waiting.has(one) || seen.has(one)) continue;
        seen.add(one);
        left.push(one);
      }
    }
    return false;
  };
  while (waiting.size > 0) {
    const left = [...waiting];
    const ready = left.filter((scene) => before.get(scene)!.every((one) => !waiting.has(one)));
    const after = order.findLast((scene) => ready.some((one) => next.get(scene)?.has(one))) ?? null;
    let choice: string;
    if (after) choice = ask('branch', after, ready.filter((one) => next.get(after)!.has(one)));
    else if (ready.length > 0) choice = ready[0]!;
    else {
      // Only circles are left at the front. Take one that nothing outside it leads to.
      const start = left.find((scene) => left.every((one) => !isReachable(one, scene) || isReachable(scene, one)))!;
      const circle = left.filter((one) => one === start || (isReachable(start, one) && isReachable(one, start)));
      choice = ask('loop', order.findLast((scene) => circle.some((one) => next.get(scene)?.has(one))) ?? null, circle);
    }
    order.push(choice);
    waiting.delete(choice);
  }
  let place = 0;
  return { order: scenes.map((scene) => (connected.has(scene) ? order[place++]! : scene)), questions };
}
