import { describe, expect, test } from 'vitest';
import { type Board, boardOrder, connect, emptyBoard, fillBoard, firstBoards, frameAround, freeSpot, moveItems, removeItems } from '../../src/shared/script/board';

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

test('a frame takes what is inside it along, and nothing else', () => {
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
