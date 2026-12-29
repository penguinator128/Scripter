import { type PanelName, panelNames, panels } from './panels';

/** Panels stacked in one place, with a tab for each. */
export interface Group {
  kind: 'group';
  id: string;
  tabs: PanelName[];
  active: PanelName;
  isCollapsed: boolean;
}

/** Groups side by side (row) or one above the other (column). */
export interface Split {
  kind: 'split';
  direction: 'row' | 'column';
  children: Dock[];
  /** How the space is shared. Only their proportions matter. */
  weights: number[];
}

export type Dock = Group | Split;
export type Side = 'middle' | 'left' | 'right' | 'top' | 'bottom';

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PlacedGroup extends Rect {
  group: Group;
  /** True when it's folded into a narrow strip down the side. */
  isStrip: boolean;
}

/** The thin bar between two neighbours, which you drag to resize them. */
export interface Handle extends Rect {
  path: number[];
  index: number;
  direction: 'row' | 'column';
  /** How many pixels the neighbours have to share, and how much weight. */
  room: number;
  weight: number;
  /** A panel you can see on each side of it, and how much of their room the first one has, from 0 to 1. */
  between: [PanelName, PanelName];
  share: number;
  /** The ID of the group that comes just before it. */
  after: string;
}

/** How tall a panel's tabs are, and how wide it is once it's folded into a strip, at the usual size. */
export const headerHeight = 26;
export const smallest = 120;
const gap = 1;

export const group = (id: string, ...tabs: PanelName[]): Group => ({
  kind: 'group',
  id,
  tabs,
  active: tabs[0]!,
  isCollapsed: false,
});
export const split = (direction: Split['direction'], ...parts: [Dock, number][]): Split => ({
  kind: 'split',
  direction,
  children: parts.map(([child]) => child),
  weights: parts.map(([, weight]) => weight),
});

/** Beside other panels, a stack that's all been folded is as narrow as one that has. */
const isFolded = (dock: Dock, isBeside: boolean) =>
  dock.kind === 'group' ? dock.isCollapsed : isBeside && groupsIn(dock).every(({ isCollapsed }) => isCollapsed);

/** Works out where everything goes in a window this big. */
export function arrange(dock: Dock, area: Rect, header = headerHeight): { groups: PlacedGroup[]; handles: Handle[] } {
  const groups: PlacedGroup[] = [];
  const handles: Handle[] = [];
  const place = (node: Dock, rect: Rect, path: number[], isStrip: boolean): void => {
    if (node.kind === 'group') {
      groups.push({ ...rect, group: node, isStrip });
      return;
    }
    if (isStrip) {
      const inside = groupsIn(node);
      const height = (rect.height - (inside.length - 1) * gap) / inside.length;
      return inside.forEach((one, index) => place(one, { ...rect, y: rect.y + index * (height + gap), height }, path, true));
    }
    const isRow = node.direction === 'row';
    const isAway = (child: Dock) => isFolded(child, isRow);
    const total = isRow ? rect.width : rect.height;
    const room = roomIn(node, total, header);
    const weight = node.children.reduce((sum, child, i) => sum + (isAway(child) ? 0 : node.weights[i]!), 0) || 1;
    let at = isRow ? rect.x : rect.y;
    node.children.forEach((child, index) => {
      const size = isAway(child) ? header : (room * node.weights[index]!) / weight;
      place(
        child,
        isRow ? { ...rect, x: at, width: size } : { ...rect, y: at, height: size },
        [...path, index],
        isRow && isAway(child),
      );
      at += size;
      if (index === node.children.length - 1) return;
      const bar = isRow ? { ...rect, x: at, width: gap } : { ...rect, y: at, height: gap };
      const next = node.children[index + 1]!;
      if (!isAway(child) && !isAway(next)) {
        const between: Handle['between'] = [groupsIn(child)[0]!.active, groupsIn(next)[0]!.active];
        const share = node.weights[index]! / (node.weights[index]! + node.weights[index + 1]!);
        handles.push({ ...bar, path, index, direction: node.direction, room, weight, between, share, after: groups.at(-1)!.group.id });
      }
      at += gap;
    });
  };
  place(dock, area, [], false);
  return { groups, handles };
}

/** What's left for the panels that aren't folded. */
function roomIn({ children, direction }: Split, total: number, header: number): number {
  const folded = children.filter((child) => isFolded(child, direction === 'row')).length;
  return Math.max(0, total - folded * header - (children.length - 1) * gap);
}

const foldAll = (dock: Dock): Dock =>
  dock.kind === 'group' ? { ...dock, isCollapsed: true } : { ...dock, children: dock.children.map(foldAll) };

/**
 * Where there isn't room for everything, such as on an iPad held upright, the panels beside the
 * script fold away by themselves. One at a time can be opened, by its group's ID. Your own layout is
 * never changed, so it's all back once there's room, and it's the same one if nothing had to fold.
 */
export function foldToFit(dock: Dock, width: number, least: { panel: number; script: number; header: number }, opened: string | null): Dock {
  if (dock.kind === 'group') return dock;
  const change = (sizes: number[], make = (child: Dock) => child, weights = dock.weights): Dock => {
    const children = dock.children.map((child, index) => foldToFit(make(child), sizes[index]!, least, opened));
    return weights === dock.weights && children.every((child, index) => child === dock.children[index]) ? dock : { ...dock, children, weights };
  };
  if (dock.direction === 'column') return change(dock.children.map(() => width));

  const room = roomIn(dock, width, least.header);
  const weight = dock.children.reduce((sum, child, i) => sum + (isFolded(child, true) ? 0 : dock.weights[i]!), 0) || 1;
  const sizes = dock.weights.map((one) => (room * one) / weight);
  const has = (child: Dock, wanted: (group: Group) => boolean) => groupsIn(child).some(wanted);
  const main = dock.children.find((child) => has(child, ({ tabs }) => tabs.includes('script')));
  const leastFor = (child: Dock) => (child === main ? least.script : least.panel);
  if (dock.children.every((child, index) => isFolded(child, true) || sizes[index]! >= leastFor(child))) return change(sizes);

  const chosen = dock.children.find((child) => child !== main && has(child, ({ id }) => id === opened));
  // With no script beside them, one of them always has to be open.
  const kept = [main, chosen].filter((child) => child !== undefined);
  if (kept.length === 0) kept.push(dock.children[0]!);
  const free = width - (dock.children.length - kept.length) * least.header - (dock.children.length - 1) * gap;
  const own = chosen ? sizes[dock.children.indexOf(chosen)]! : 0;
  const side = main && chosen ? Math.min(free / 2, Math.max(least.panel, own)) : 0;
  const now = dock.children.map((child) => (!kept.includes(child) ? least.header : child === main ? free - side : side || free));
  return change(now, (child) => (kept.includes(child) ? child : foldAll(child)), now);
}

export function groupsIn(dock: Dock): Group[] {
  return dock.kind === 'group' ? [dock] : dock.children.flatMap(groupsIn);
}

export const groupWith = (dock: Dock, panel: PanelName): Group | undefined =>
  groupsIn(dock).find(({ tabs }) => tabs.includes(panel));

function changeGroup(dock: Dock, id: string, change: (group: Group) => Dock | null): Dock | null {
  if (dock.kind === 'group') return dock.id === id ? change(dock) : dock;
  const parts = dock.children.flatMap((child, index): [Dock, number][] => {
    const next = changeGroup(child, id, change);
    return next ? [[next, dock.weights[index]!]] : [];
  });
  return tidy(split(dock.direction, ...parts));
}

/** Drops splits with nothing to split, and joins ones that go the same way. */
function tidy(dock: Split): Dock | null {
  const parts = dock.children.flatMap((child, index): [Dock, number][] => {
    const weight = dock.weights[index]!;
    if (child.kind === 'group' || child.direction !== dock.direction) return [[child, weight]];
    const total = child.weights.reduce((sum, one) => sum + one, 0);
    return child.children.map((inner, i) => [inner, (weight * child.weights[i]!) / total]);
  });
  if (parts.length === 0) return null;
  return parts.length === 1 ? parts[0]![0] : split(dock.direction, ...parts);
}

export function showTab(dock: Dock, panel: PanelName): Dock {
  const id = groupWith(dock, panel)?.id;
  if (!id) return dock;
  return changeGroup(dock, id, (found) => ({ ...found, active: panel, isCollapsed: false }))!;
}

export function foldGroup(dock: Dock, id: string): Dock {
  return changeGroup(dock, id, (found) =>
    found.tabs.includes('script') ? found : { ...found, isCollapsed: !found.isCollapsed },
  )!;
}

/** Closes a panel. The script always stays. */
export function closePanel(dock: Dock, panel: PanelName): Dock {
  const id = groupWith(dock, panel)?.id;
  if (panel === 'script' || !id) return dock;
  return changeGroup(dock, id, (found) => withoutTab(found, panel))!;
}

function withoutTab(from: Group, panel: PanelName): Group | null {
  const tabs = from.tabs.filter((tab) => tab !== panel);
  if (tabs.length === 0) return null;
  const at = Math.min(from.tabs.indexOf(panel), tabs.length - 1);
  return { ...from, tabs, active: from.active === panel ? tabs[at]! : from.active };
}

/** Moves a panel into another group, or to one side of it. */
export function movePanel(dock: Dock, panel: PanelName, targetId: string, side: Side, newId: string): Dock {
  const from = groupWith(dock, panel);
  if (from?.id === targetId && (side === 'middle' || from.tabs.length === 1)) return dock;
  const rest = from ? changeGroup(dock, from.id, (found) => withoutTab(found, panel)) : dock;
  if (!rest) return dock;
  return changeGroup(rest, targetId, (target) => {
    if (side === 'middle') {
      return { ...target, tabs: [...target.tabs, panel], active: panel, isCollapsed: false };
    }
    const added = group(newId, panel);
    const direction = side === 'left' || side === 'right' ? 'row' : 'column';
    // The script keeps more of the room than whatever goes beside it, unless that's another script.
    const share = target.tabs.includes('script') && panels[panel].home !== 'beside' ? 0.4 : 1;
    return side === 'left' || side === 'top'
      ? split(direction, [added, share], [target, 1])
      : split(direction, [target, 1], [added, share]);
  })!;
}

/** Everywhere else a panel could go: in with another group, or on any side of one. On its own, it's nowhere new beside itself. */
export function placesFor(dock: Dock, panel: PanelName): { target: Group; others: PanelName[]; sides: Side[] }[] {
  return groupsIn(dock).flatMap((target) => {
    const others = target.tabs.filter((tab) => tab !== panel);
    if (others.length === 0) return [];
    return [{ target, others, sides: [...(target.tabs.includes(panel) ? [] : (['middle'] as const)), 'left', 'right', 'top', 'bottom'] }];
  });
}

/** Opens a panel where it usually lives, next to others that live there. A touch screen gives one along the bottom more room, because everything in it's bigger. */
export function openPanel(dock: Dock, panel: PanelName, newId: string, isTouch = false): Dock {
  if (groupWith(dock, panel)) return showTab(dock, panel);
  const { home } = panels[panel];
  const script = groupWith(dock, 'script')!;
  if (home === 'top') return movePanel(dock, panel, script.id, 'top', newId);
  const neighbour = groupsIn(dock).find(({ tabs }) => tabs.some((tab) => panels[tab].home === home));
  if (neighbour) return movePanel(dock, panel, neighbour.id, 'middle', newId);
  if (home === 'beside') return movePanel(dock, panel, script.id, 'right', newId);
  const added = group(newId, panel);
  if (home === 'bottom') return tidy(split('column', [dock, 1], [added, isTouch ? 0.85 : 0.45]))!;
  return tidy(home === 'left' ? split('row', [added, 0.2], [dock, 1]) : split('row', [dock, 1], [added, 0.25]))!;
}

/** Puts two panels where each other was. Neighbours keep their own widths. */
export function swapPanels(dock: Dock, one: PanelName, other: PanelName): Dock {
  const [first, second] = [groupWith(dock, one), groupWith(dock, other)];
  if (!first || !second || first === second) return dock;
  const change = (node: Dock): Dock => {
    if (node === first) return second;
    if (node === second) return first;
    if (node.kind === 'group') return node;
    const { children, weights } = node;
    const [a, b] = [children.indexOf(first), children.indexOf(second)];
    const areNeighbours = a >= 0 && b >= 0;
    return {
      ...node,
      children: children.map(change),
      weights: areNeighbours ? weights.with(a, weights[b]!).with(b, weights[a]!) : weights,
    };
  };
  return change(dock);
}

/** Moves the bar between two neighbours. */
export function resize(dock: Dock, { path, index, room, weight }: Handle, pixels: number): Dock {
  const change = (node: Dock, depth: number): Dock => {
    if (node.kind === 'group') return node;
    if (depth < path.length) {
      const children = node.children.map((child, i) => (i === path[depth] ? change(child, depth + 1) : child));
      return { ...node, children };
    }
    const least = (Math.min(smallest, room / node.children.length) / room) * weight;
    const both = node.weights[index]! + node.weights[index + 1]!;
    const first = Math.max(least, Math.min(both - least, node.weights[index]! + (pixels / room) * weight));
    return { ...node, weights: node.weights.with(index, first).with(index + 1, both - first) };
  };
  return change(dock, 0);
}

/** Reads a saved layout. Anything that doesn't make sense is left out, and the script is always there. */
export function readDock(saved: unknown): Dock | null {
  const seen = new Set<string>();
  const read = (value: unknown): Dock | null => {
    const node = value as Partial<Group> & Partial<Split>;
    if (node?.kind === 'group' && Array.isArray(node.tabs) && typeof node.id === 'string') {
      const tabs = node.tabs.filter((tab) => panelNames.includes(tab) && !seen.has(tab));
      if (tabs.length === 0 || seen.has(node.id)) return null;
      for (const one of [...tabs, node.id]) seen.add(one);
      const active = tabs.includes(node.active!) ? node.active! : tabs[0]!;
      return { kind: 'group', id: node.id, tabs, active, isCollapsed: node.isCollapsed === true && !tabs.includes('script') };
    }
    if (node?.kind !== 'split' || !Array.isArray(node.children) || !Array.isArray(node.weights)) return null;
    const { weights } = node;
    const parts = node.children.flatMap((child, index): [Dock, number][] => {
      const next = read(child);
      const weight = weights[index];
      return next ? [[next, typeof weight === 'number' && weight > 0 ? weight : 1]] : [];
    });
    return tidy(split(node.direction === 'column' ? 'column' : 'row', ...parts));
  };
  const dock = read(saved);
  return dock && groupWith(dock, 'script') ? dock : null;
}
