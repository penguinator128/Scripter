import type { LabelColour } from './schema';

// Planning boards. Moving things around here never changes the script by itself.

export const nodeKinds = {
  scene: 'Scene',
  idea: 'Idea',
  shot: 'Shot',
  character: 'Character',
  note: 'Note',
  image: 'Image',
} as const;
export type NodeKind = keyof typeof nodeKinds;

export interface BoardNode {
  id: string;
  kind: NodeKind;
  x: number;
  y: number;
  /** Your own words. A linked node shows the script's instead. */
  text: string;
  /** The scene or shot in the script this stands for. */
  link: string | null;
  colour: LabelColour | null;
  image: string;
}

export interface BoardLink {
  id: string;
  from: string;
  to: string;
  label: string;
  colour: LabelColour | null;
  direction: 'forward' | 'both' | 'none';
}

/** A titled box around some nodes. Moving it moves whatever is inside. */
export interface BoardFrame {
  id: string;
  name: string;
  x: number;
  y: number;
  width: number;
  height: number;
  colour: LabelColour | null;
}

export interface Board {
  id: string;
  name: string;
  /** True when every scene in the script turns up here by itself. */
  hasAllScenes: boolean;
  /** Scenes you've taken off a board that would otherwise show them all. */
  removed: string[];
  nodes: BoardNode[];
  links: BoardLink[];
  frames: BoardFrame[];
}

export const grid = 20;
export const nodeWidth = 180;
export const nodeHeight = 80;
export const heightOf = ({ image }: BoardNode) => (image ? 160 : nodeHeight);
export const snap = (value: number) => Math.round(value / grid) * grid;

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

const spaceX = nodeWidth + 3 * grid;
const spaceY = nodeHeight + 3 * grid;
const perRow = 4;

/** The board with a node for every scene that should be on it. New ones take the first free space. */
export function fillBoard(board: Board, sceneIds: string[]): Board {
  if (!board.hasAllScenes) return board;
  const placed = new Set([...board.nodes.map(({ link }) => link), ...board.removed]);
  const missing = sceneIds.filter((id) => !placed.has(id));
  if (missing.length === 0) return board;
  const nodes = [...board.nodes];
  let from = 0;
  for (const link of missing) {
    const { spot, ...place } = freeSpot(nodes, from);
    from = spot + 1;
    nodes.push({ id: `scene-${link}`, kind: 'scene', ...place, text: '', link, colour: null, image: '' });
  }
  return { ...board, nodes };
}

/** The first empty place on a board, going across and then down. */
export function freeSpot(nodes: BoardNode[], from = 0): { x: number; y: number; spot: number } {
  for (let spot = from; ; spot++) {
    const [x, y] = [(spot % perRow) * spaceX, Math.floor(spot / perRow) * spaceY];
    const isTaken = nodes.some(
      (node) => Math.abs(node.x - x) < spaceX - grid && y < node.y + heightOf(node) + grid && node.y < y + nodeHeight + grid,
    );
    if (!isTaken) return { x, y, spot };
  }
}

const isInside = (node: BoardNode, frame: BoardFrame) => {
  const x = node.x + nodeWidth / 2;
  const y = node.y + heightOf(node) / 2;
  return x > frame.x && x < frame.x + frame.width && y > frame.y && y < frame.y + frame.height;
};

/** Moves what's selected. A frame takes the nodes inside it along. */
export function moveItems(board: Board, ids: Set<string>, x: number, y: number): Board {
  if (x === 0 && y === 0) return board;
  const frames = board.frames.filter(({ id }) => ids.has(id));
  const shift = <T extends { x: number; y: number }>(item: T): T => ({ ...item, x: item.x + x, y: item.y + y });
  return {
    ...board,
    nodes: board.nodes.map((node) => (ids.has(node.id) || frames.some((frame) => isInside(node, frame)) ? shift(node) : node)),
    frames: board.frames.map((frame) => (ids.has(frame.id) ? shift(frame) : frame)),
  };
}

/** Takes things off the board. The scenes and shots stay in the script. */
export function removeItems(board: Board, ids: Set<string>): Board {
  const gone = board.nodes.filter(({ id }) => ids.has(id));
  const scenes = gone.flatMap(({ kind, link }) => (kind === 'scene' && link ? [link] : []));
  return {
    ...board,
    removed: board.hasAllScenes ? [...board.removed, ...scenes] : board.removed,
    nodes: board.nodes.filter(({ id }) => !ids.has(id)),
    frames: board.frames.filter(({ id }) => !ids.has(id)),
    links: board.links.filter(({ id, from, to }) => !ids.has(id) && !ids.has(from) && !ids.has(to)),
  };
}

export function connect(board: Board, from: string, to: string, id: string): Board {
  if (from === to || board.links.some((link) => link.from === from && link.to === to)) return board;
  return { ...board, links: [...board.links, { id, from, to, label: '', colour: null, direction: 'forward' }] };
}

export function frameAround(board: Board, ids: Set<string>, id: string): Board {
  const nodes = board.nodes.filter((node) => ids.has(node.id));
  if (nodes.length === 0) return board;
  const left = Math.min(...nodes.map(({ x }) => x)) - grid;
  const top = Math.min(...nodes.map(({ y }) => y)) - 2 * grid;
  const right = Math.max(...nodes.map(({ x }) => x + nodeWidth)) + grid;
  const bottom = Math.max(...nodes.map((node) => node.y + heightOf(node))) + grid;
  const frame = { id, name: '', x: left, y: top, width: right - left, height: bottom - top, colour: null };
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
 */
export function boardOrder(
  board: Board,
  scenes: string[],
  answers: Record<string, string>,
): { order: string[]; questions: OrderQuestion[] } {
  const nodes = new Map(board.nodes.map((node) => [node.id, node]));
  const sceneOf = (id: string) => {
    const node = nodes.get(id);
    return node?.kind === 'scene' && node.link && scenes.includes(node.link) ? node.link : null;
  };
  const links = board.links.filter(({ direction }) => direction === 'forward');

  // An idea or note between two scenes still joins them.
  const next = new Map<string, Set<string>>();
  const connected = new Set<string>();
  for (const { id } of board.nodes) {
    const scene = sceneOf(id);
    if (!scene) continue;
    const found = new Set<string>();
    const seen = new Set([id]);
    const waiting = [id];
    for (let at = waiting.pop(); at; at = waiting.pop()) {
      for (const { to } of links.filter(({ from }) => from === at)) {
        if (seen.has(to)) continue;
        seen.add(to);
        const other = sceneOf(to);
        if (other) found.add(other);
        else waiting.push(to);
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
