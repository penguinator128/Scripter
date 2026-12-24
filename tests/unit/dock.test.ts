import { expect, test } from 'vitest';
import {
  arrange, closePanel, type Dock, foldGroup, groupsIn, movePanel, openPanel, readDock, resize, type Side,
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
