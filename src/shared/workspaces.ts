import { type Dock, group, split } from './dock';

export interface Workspace {
  name: string;
  dock: Dock;
}

/** The ones that come with the app. */
export const builtInWorkspaces: Workspace[] = [
  {
    name: 'Writing',
    dock: split(
      'row',
      [group('left', 'scenes'), 0.165],
      [group('main', 'script'), 0.665],
      [group('right', 'details', 'notes'), 0.17],
    ),
  },
  {
    name: 'Planning',
    dock: split(
      'row',
      [split('column', [group('left', 'scenes'), 0.6], [group('left-2', 'details', 'tracker'), 0.4]), 0.27],
      [split('column', [group('main', 'script'), 0.5], [group('bottom', 'board', 'shots', 'storyboard', 'characters', 'elements'), 0.5]), 0.53],
      [group('right', 'notes'), 0.2],
    ),
  },
  {
    name: 'Outline',
    dock: split(
      'row',
      [group('left', 'scenes'), 0.165],
      [split('column', [group('top', 'outline'), 0.3], [group('main', 'script'), 0.7]), 0.635],
      [group('right', 'details', 'notes'), 0.2],
    ),
  },
  {
    name: 'Review',
    dock: split(
      'row',
      [group('main', 'script'), 0.72],
      [split('column', [group('right', 'checks', 'revisions'), 0.5], [group('right-2', 'notes', 'details'), 0.5]), 0.28],
    ),
  },
  {
    name: 'Side by Side',
    dock: split('row', [group('main', 'script'), 0.5], [group('beside', 'beside'), 0.5]),
  },
];

/** The built-in ones, with any you've changed, then your own. */
export function allWorkspaces(saved: Workspace[]): Workspace[] {
  const isBuiltIn = (name: string) => builtInWorkspaces.some((one) => one.name === name);
  return [
    ...builtInWorkspaces.map((one) => saved.find(({ name }) => name === one.name) ?? one),
    ...saved.filter(({ name }) => !isBuiltIn(name)),
  ];
}
