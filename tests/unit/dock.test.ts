import { expect, test } from 'vitest';
import {
  arrange, closePanel, type Dock, foldGroup, foldToFit, group, groupsIn, movePanel, openPanel, placesFor, readDock, resize, type Side, split, swapPanels,
} from '../../src/shared/dock';
import { panelNames } from '../../src/shared/panels';
import { allWorkspaces, builtInWorkspaces } from '../../src/shared/workspaces';

const writing = builtInWorkspaces[0]!.dock;
const area = { x: 0, y: 0, width: 1200, height: 700 };
const tabs = (dock: Dock) => groupsIn(dock).map((group) => group.tabs.join('+'));

test('fills the window exactly, with nothing overlapping', () => {
  for (const { dock } of builtInWorkspaces) {
    const { groups, handles } = arrange(dock, area);
    const size = [...groups, ...handles].reduce((sum, { width, height }) => sum + width * height, 0);
    expect(size).toBeCloseTo(area.width * area.height, 3);
  }
});

test('moves a panel beside, above or into another, and closes the gap it leaves', () => {
  expect(tabs(movePanel(writing, 'notes', 'left', 'middle', 'x'))).toEqual(['scenes+notes', 'script', 'details']);
  expect(tabs(movePanel(writing, 'scenes', 'right', 'top', 'x'))).toEqual(['script', 'scenes', 'details+notes']);
  expect(tabs(movePanel(writing, 'details', 'right', 'bottom', 'x'))).toEqual(['scenes', 'script', 'notes', 'details']);
  expect(movePanel(writing, 'scenes', 'left', 'left', 'x')).toBe(writing);
});

test('closes and reopens panels, but never the script', () => {
  const closed = closePanel(closePanel(closePanel(writing, 'scenes'), 'notes'), 'details');
  expect(tabs(closed)).toEqual(['script']);
  expect(closePanel(closed, 'script')).toBe(closed);
  expect(tabs(openPanel(closed, 'scenes', 'a'))).toEqual(['scenes', 'script']);
  expect(tabs(openPanel(openPanel(closed, 'notes', 'a'), 'details', 'b'))).toEqual(['script', 'notes+details']);
});

test('the outline opens just above the script', () => {
  expect(tabs(openPanel(writing, 'outline', 'a'))).toEqual(['scenes', 'outline', 'script', 'details+notes']);
  const { groups } = arrange(openPanel(writing, 'outline', 'a'), area);
  const [, outline, script] = groups;
  expect(outline!.x).toBe(script!.x);
  expect(outline!.width).toBe(script!.width);
  expect(outline!.height).toBeLessThan(script!.height / 2);
});

test('two things to read share one place, next to the script', () => {
  const reading = openPanel(split('row', [group('main', 'script'), 1], [group('side', 'details'), 0.3]), 'beside', 'a');
  expect(tabs(reading)).toEqual(['script', 'beside', 'details']);
  expect(tabs(openPanel(reading, 'compare', 'b'))).toEqual(['script', 'beside+compare', 'details']);
});

test('a bar knows what’s on each side of it, and how much of the room each has', () => {
  const { groups, handles } = arrange(writing, area);
  expect(handles.map(({ between }) => between)).toEqual([['scenes', 'script'], ['script', 'details']]);
  expect(handles.map(({ after }) => after)).toEqual(['left', 'main']);
  const [scenes, script] = groups;
  expect(handles[0]!.share).toBeCloseTo(scenes!.width / (scenes!.width + script!.width), 5);
  const [first] = arrange(resize(writing, handles[0]!, 100), area).handles;
  expect(first!.share).toBeGreaterThan(handles[0]!.share);
});

test('a panel can go in with another one or on any side of it, but nowhere it already is', () => {
  const places = (panel: 'scenes' | 'notes') => placesFor(writing, panel).map(({ target, others, sides }) => [target.id, others, sides]);
  const around = ['left', 'right', 'top', 'bottom'];
  expect(places('scenes')).toEqual([['main', ['script'], ['middle', ...around]], ['right', ['details', 'notes'], ['middle', ...around]]]);
  // It shares a place with the Inspector, so it can go beside it but isn't offered the same place again.
  expect(places('notes')).toEqual([['left', ['scenes'], ['middle', ...around]], ['main', ['script'], ['middle', ...around]], ['right', ['details'], around]]);
  // Every one of them does something.
  for (const { target, sides } of placesFor(writing, 'notes')) {
    for (const side of sides) expect(movePanel(writing, 'notes', target.id, side, 'x')).not.toBe(writing);
  }
});

test('swaps what’s beside the script with it, and each keeps its own width', () => {
  const pair = split('row', [group('main', 'script'), 0.7], [group('a', 'beside', 'notes'), 0.3]);
  const swapped = swapPanels(pair, 'script', 'beside');
  expect(tabs(swapped)).toEqual(['beside+notes', 'script']);
  const width = (dock: Dock, id: string) => arrange(dock, area).groups.find(({ group }) => group.id === id)!.width;
  expect(width(swapped, 'main')).toBeCloseTo(width(pair, 'main'), 3);
  expect(swapPanels(swapped, 'beside', 'script')).toEqual(pair);

  // Even when they aren't next to each other.
  const apart = split('column', [split('row', [group('b', 'scenes'), 0.3], [group('main', 'script'), 0.7]), 0.6], [group('a', 'beside'), 0.4]);
  expect(tabs(swapPanels(apart, 'script', 'beside'))).toEqual(['scenes', 'beside', 'script']);
  // There's nothing to swap when they're in the same place, or one isn't open.
  const together = group('main', 'script', 'beside');
  expect(swapPanels(together, 'script', 'beside')).toBe(together);
  expect(swapPanels(pair, 'script', 'compare')).toBe(pair);
});

test('resizes only the two neighbours, and never past a usable size', () => {
  const [first] = arrange(writing, area).handles;
  const width = (dock: Dock) => arrange(dock, area).groups.map((group) => Math.round(group.width));
  const before = width(writing);
  const wider = width(resize(writing, first!, 50));
  expect(wider).toEqual([before[0]! + 50, before[1]! - 50, before[2]]);
  expect(width(resize(writing, first!, -5000))[0]).toBe(120);
});

test('folds a side panel into a strip, and gives the room to the others', () => {
  const [strip, script] = arrange(foldGroup(writing, 'left'), area).groups;
  expect(strip).toMatchObject({ width: 26, isStrip: true });
  expect(script!.width).toBeGreaterThan(arrange(writing, area).groups[1]!.width);
  expect(foldGroup(writing, 'main')).toEqual(writing);
});

test('any mix of moves keeps every panel once, and saves and reads back the same', () => {
  let state = 7;
  const random = (limit: number) => (state = (state * 48271) % 2147483647) % limit;
  const sides: Side[] = ['middle', 'left', 'right', 'top', 'bottom'];
  let dock = writing;
  for (let i = 0; i < 500; i++) {
    const panel = panelNames[random(panelNames.length)]!;
    const groups = groupsIn(dock);
    if (random(4) === 0) dock = closePanel(dock, panel);
    else if (random(4) === 0) dock = openPanel(dock, panel, `n${i}`);
    else dock = movePanel(dock, panel, groups[random(groups.length)]!.id, sides[random(5)]!, `n${i}`);
    const all = groupsIn(dock).flatMap((group) => group.tabs);
    expect(new Set(all).size).toBe(all.length);
    expect(all).toContain('script');
    expect(readDock(JSON.parse(JSON.stringify(dock)))).toEqual(dock);
  }
});

test('a damaged layout is ignored', () => {
  for (const bad of [null, 3, {}, { kind: 'group', id: 'a', tabs: ['scenes'] }, { kind: 'split', children: [null] }]) {
    expect(readDock(bad)).toBeNull();
  }
});

test('a saved workspace can replace a built-in one', () => {
  const mine = { name: 'Review', dock: writing };
  const all = allWorkspaces([mine, { name: 'Mine', dock: writing }]);
  expect(all.map(({ name }) => name)).toEqual(['Writing', 'Planning', 'Outline', 'Review', 'Side by Side', 'Mine']);
  expect(all[3]).toBe(mine);
});

test('a stack beside the script that’s all folded is one narrow strip', () => {
  const planning = builtInWorkspaces[1]!.dock;
  const { groups, handles } = arrange(foldGroup(foldGroup(planning, 'left'), 'left-2'), area);
  const [scenes, inspector, script] = groups;
  expect([scenes, inspector].map((placed) => [placed!.x, placed!.width, placed!.isStrip])).toEqual([[0, 26, true], [0, 26, true]]);
  expect(scenes!.height + 1 + inspector!.height).toBeCloseTo(area.height, 3);
  expect(inspector!.y).toBeCloseTo(scenes!.height + 1, 3);
  expect(script!.x).toBe(27);
  // Only the ones that are open can be resized.
  expect(handles.map(({ direction }) => direction)).toEqual(['column', 'row']);
});

test('panels fold away by themselves when there isn’t room, one at a time stays open, and the layout’s never changed', () => {
  const least = { panel: 220, script: 480, header: 40 };
  const seen = (dock: Dock, width: number, opened: string | null = null) =>
    arrange(foldToFit(dock, width, least, opened), { ...area, width }, 40).groups.map(({ group, width, isStrip }) => [group.tabs[0], Math.round(width), isStrip]);
  expect(foldToFit(writing, 1600, least, null)).toBe(writing);
  expect(seen(writing, 820)).toEqual([['scenes', 40, true], ['script', 738, false], ['details', 40, true]]);
  expect(seen(writing, 820, 'left')).toEqual([['scenes', 220, false], ['script', 558, false], ['details', 40, true]]);
  expect(seen(writing, 820, 'right')).toEqual([['scenes', 40, true], ['script', 558, false], ['details', 220, false]]);

  // What's above or under the script keeps its place, and so does a panel you folded yourself.
  const planning = foldGroup(builtInWorkspaces[1]!.dock, 'right');
  expect(foldToFit(planning, 820, least, null)).toBe(planning);
  expect(seen(planning, 700)).toEqual([
    ['scenes', 40, true], ['details', 40, true], ['script', 618, false], ['board', 618, false], ['notes', 40, true],
  ]);
  expect(seen(planning, 700, 'left-2').slice(0, 3)).toEqual([['scenes', 222, false], ['details', 222, false], ['script', 436, false]]);

  // Two things that aren't the script: one of them's always open.
  const below = split('column', [group('main', 'script'), 1], [split('row', [group('a', 'board'), 0.8], [group('b', 'shots'), 0.2]), 1]);
  expect(seen(below, 700)).toEqual([['script', 700, false], ['board', 659, false], ['shots', 40, true]]);
  expect(seen(below, 700, 'b')).toEqual([['script', 700, false], ['board', 40, true], ['shots', 659, false]]);
  for (const { dock } of builtInWorkspaces) {
    for (let width = 640; width < 1500; width += 20) {
      const { groups, handles } = arrange(foldToFit(dock, width, least, 'right'), { ...area, width }, 40);
      const size = [...groups, ...handles].reduce((sum, one) => sum + one.width * one.height, 0);
      // The thin gaps beside strips aren't handles, so they're all that's missing.
      expect(size).toBeGreaterThan(width * area.height - 5 * area.height);
      expect(size).toBeLessThanOrEqual(width * area.height + 0.001);
      expect(groups.find(({ group }) => group.tabs.includes('script'))!.isStrip).toBe(false);
    }
  }
});
