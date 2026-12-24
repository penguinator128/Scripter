import { describe, expect, test } from 'vitest';
import {
  beatBoard, blankNode, type Board, type BoardFrame, type BoardNode, boardOrder, boardsIn, connect, emptyBoard, fillBoard, firstBoards, frameAround, freeSpot, isInArea,
  moveItems, removeItems, spotAfter,
} from '../../src/shared/script/board';

const scenes = ['a', 'b', 'c', 'd', 'e'];
/** Scenes a to e, joined as in "a>b b>c". */
const boardOf = (joins: string, extra: Partial<Board> = {}): Board => {
  let board = fillBoard({ ...firstBoards[0]!, ...extra }, scenes);
  const idOf = (name: string) => (scenes.includes(name) ? `scene-${name}` : name);
  for (const join of joins.split(' ').filter(Boolean)) {
    const [from, to] = join.split('>') as [string, string];
    board = connect(board, idOf(from), idOf(to), join);
  }
  return board;
};
const order = (joins: string, answers = {}, extra = {}) => boardOrder(boardOf(joins, extra), scenes, answers);

test('every scene gets its own free space, and stays there as more are added', () => {
  const two = fillBoard(firstBoards[0]!, ['a', 'b']);
  const more = fillBoard(two, scenes);
  expect(more.nodes.slice(0, 2)).toEqual(two.nodes);
  expect(new Set(more.nodes.map(({ x, y }) => `${x} ${y}`)).size).toBe(5);
  const moved = fillBoard(moveItems(two, new Set(['scene-a']), 240, 0), ['a', 'b', 'c']);
  expect(moved.nodes[2]).toMatchObject({ x: 0, y: 0 });
  expect(fillBoard(emptyBoard('x', 'Mine'), scenes).nodes).toEqual([]);
});

test('a new scene never lands inside an area', () => {
  const area: BoardFrame = { id: 'f', x: 0, y: 0, width: 900, height: 300, name: 'Opening', colour: 'green' };
  const { nodes } = fillBoard({ ...firstBoards[0]!, frames: [area] }, ['a', 'b', 'c', 'd', 'e']);
  expect(nodes).toHaveLength(5);
  expect(nodes.filter((node) => isInArea(node, area))).toEqual([]);
});

test('something new goes in the first gap', () => {
  const { nodes } = fillBoard(firstBoards[0]!, ['a', 'b', 'c']);
  const [, second, third] = nodes;
  expect(freeSpot(nodes).spot).toBe(3);
  expect(freeSpot(nodes.filter((node) => node !== second))).toMatchObject({ x: second!.x, y: second!.y, spot: 1 });
  expect(freeSpot(nodes, 5).spot).toBe(5);
  expect(freeSpot([third!])).toEqual({ x: 0, y: 0, spot: 0 });
});

test('a removed scene stays off the board, and its connections go too', () => {
  const board = removeItems(boardOf('a>b b>c'), new Set(['scene-b']));
  expect(board.links).toEqual([]);
  expect(fillBoard(board, scenes).nodes.map(({ link }) => link)).toEqual(['a', 'c', 'd', 'e']);
});

test('an area takes what is inside it along, and nothing else', () => {
  const board = frameAround(boardOf(''), new Set(['scene-a', 'scene-b']), 'frame');
  const moved = moveItems(board, new Set(['frame']), 100, 40);
  expect(moved.nodes.map(({ x }, index) => x - board.nodes[index]!.x)).toEqual([100, 100, 0, 0, 0]);
});

describe('board order', () => {
  test('follows the connections and leaves other scenes where they are', () => {
    expect(order('')).toEqual({ order: scenes, questions: [] });
    expect(order('d>b b>a')).toEqual({ order: ['d', 'b', 'c', 'a', 'e'], questions: [] });
  });
  test('goes through ideas between scenes, and skips connections with no direction', () => {
    const idea = { id: 'idea', kind: 'idea' as const, x: 0, y: 900, text: '', link: null, colour: null, image: '' };
    expect(order('c>idea idea>a', {}, { nodes: [idea] }).order).toEqual(['c', 'b', 'a', 'd', 'e']);
    const board = boardOf('c>a');
    expect(boardOrder({ ...board, links: board.links.map((link) => ({ ...link, direction: 'both' as const })) }, scenes, {}).order).toEqual(scenes);
  });
  test('asks which way to go first at a branch, then comes back for the other', () => {
    const { questions } = order('a>c a>b b>d c>e');
    expect(questions).toEqual([{ key: 'branch a b c', kind: 'branch', after: 'a', options: ['b', 'c'] }]);
    expect(order('a>c a>b b>d c>e').order).toEqual(['a', 'b', 'd', 'c', 'e']);
    expect(order('a>c a>b b>d c>e', { 'branch a b c': 'c' }).order).toEqual(['a', 'c', 'e', 'b', 'd']);
    expect(order('a>c a>b b>d c>d', { 'branch a b c': 'c' }).order).toEqual(['a', 'c', 'b', 'd', 'e']);
  });
  test('asks where to start in a circle, and always finishes', () => {
    const { questions } = order('a>b b>c c>b c>d');
    expect(questions).toEqual([{ key: 'loop a b c', kind: 'loop', after: 'a', options: ['b', 'c'] }]);
    expect(order('a>b b>c c>a').questions[0]).toMatchObject({ kind: 'loop', options: ['a', 'b', 'c'] });
    expect(order('a>b b>c c>a', { 'loop  a b c': 'b' }).order).toEqual(['b', 'c', 'a', 'd', 'e']);
    for (const joins of ['a>b b>a c>d d>c a>c', 'a>b b>c c>a a>d d>e e>d', 'e>d d>c c>b b>a a>e c>e']) {
      expect(order(joins).order.toSorted()).toEqual(scenes);
    }
  });
});

describe('beats on their own board', () => {
  const beats = ['p', 'q', 'r'];
  const joins = (board: Board) => board.links.map(({ from, to }) => `${from.replace('beat-', '')}>${to.replace('beat-', '')}`).sort().join(' ');
  test('there’s always one, just after the first board', () => {
    expect(boardsIn(firstBoards).map(({ id }) => id)).toEqual(['scenes', 'beats']);
    expect(boardsIn([]).map(({ id }) => id)).toEqual(['scenes', 'beats']);
    const ideas = emptyBoard('x', 'Ideas');
    expect(boardsIn([...firstBoards, ideas]).map(({ name }) => name)).toEqual(['Scenes', 'Beats', 'Ideas']);
    const own = [ideas, { ...beatBoard, name: 'Mine' }];
    expect(boardsIn(own)).toBe(own);
  });
  test('they turn up in order, joined to each other', () => {
    const board = fillBoard(beatBoard, scenes, beats);
    expect(board.nodes.map(({ id }) => id)).toEqual(['beat-p', 'beat-q', 'beat-r']);
    expect(joins(board)).toBe('p>q q>r');
    // A new one in the middle goes on the line between its neighbours.
    expect(joins(fillBoard(board, scenes, ['p', 'new', 'q', 'r']))).toBe('new>q p>new q>r');
    expect(joins(fillBoard(board, scenes, ['new', ...beats]))).toBe('new>p p>q q>r');
    expect(fillBoard(board, scenes, beats)).toBe(board);
  });
  test('ones you’ve left loose stay loose, and so does the next one', () => {
    const board = { ...fillBoard(beatBoard, scenes, beats), links: [] };
    expect(joins(fillBoard(board, scenes, [...beats, 's']))).toBe('');
  });
  test('the line joins up again around one that’s taken away', () => {
    const board = fillBoard(beatBoard, scenes, beats);
    expect(joins(removeItems(board, new Set(['beat-q'])))).toBe('p>r');
    expect(joins(removeItems(board, new Set(['beat-p', 'beat-q'])))).toBe('');
  });
});

describe('areas', () => {
  const area = (id: string, x: number, y: number, width: number, height: number): BoardFrame => ({ id, name: id, x, y, width, height, colour: null });
  test('take everything inside along, even smaller areas and what’s in them', () => {
    const board: Board = { ...boardOf(''), frames: [area('big', -40, -40, 520, 200), area('small', 200, -20, 260, 140), area('else', 460, -40, 400, 200)] };
    const moved = moveItems(board, new Set(['big']), 40, 0);
    expect(moved.frames.map(({ x }, index) => x - board.frames[index]!.x)).toEqual([40, 40, 0]);
    expect(moved.nodes.map(({ x }, index) => x - board.nodes[index]!.x)).toEqual([40, 40, 0, 0, 0]);
    // The big one stays where it is when only the small one moves.
    expect(moveItems(board, new Set(['small']), 40, 0).frames.map(({ x }) => x)).toEqual([-40, 240, 460]);
  });
  test('go by their shape, so something in the corner of a circle isn’t inside', () => {
    const { nodes } = boardOf('');
    const circle = { ...area('circle', 0, 0, 660, 440), shape: 'ellipse' as const };
    expect(nodes.map((node) => isInArea(node, circle))).toEqual([false, true, false, false, true]);
    expect(isInArea(nodes[0]!, area('box', 0, 0, 660, 440))).toBe(true);
  });
});

test('the next one along goes straight across, or below what’s there', () => {
  const { nodes } = fillBoard(firstBoards[0]!, ['a', 'b']);
  expect(spotAfter(nodes, nodes[1]!)).toEqual({ x: 480, y: 0 });
  expect(spotAfter(nodes, nodes[0]!)).toEqual({ x: 240, y: 120 });
});

test('beats go in order with the scenes when you follow the connections', () => {
  const node = (id: string, kind: BoardNode['kind'], link: string): BoardNode => ({ ...blankNode(id, kind, { x: 0, y: 900 }), link });
  const board = { ...boardOf('c>one one>a'), nodes: [...boardOf('').nodes, node('one', 'beat', 'waiting'), node('two', 'beat', 'written')] };
  const linkOf = ({ kind, link }: BoardNode) => (kind === 'beat' && link === 'written' ? 'e' : link);
  const story = ['a', 'b', 'waiting', 'c', 'd', 'e'];
  expect(boardOrder(board, story, {}, linkOf).order).toEqual(['c', 'b', 'waiting', 'a', 'd', 'e']);
  // The beat for scene e counts as scene e.
  expect(boardOrder(connect(board, 'two', 'scene-a', 'x'), story, {}, linkOf).order).toEqual(['c', 'b', 'waiting', 'e', 'd', 'a']);
});
