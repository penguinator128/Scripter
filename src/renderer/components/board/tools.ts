import type { Shape } from '../../../shared/board/shapes';
import type { NodeKind } from '../../../shared/script/board';
import type { IconName } from '../Icon';

/** The cards you add by clicking where you'd like them. */
export type AddKind = Exclude<NodeKind, 'scene' | 'image'>;

interface Tool {
  name: string;
  /** The key that switches it on. */
  key: string;
  icon: IconName;
  hint: string;
}

/** These stay on until you're done, so you can add several in a row. */
export const addTools: Record<AddKind, Tool> = {
  idea: { name: 'Idea', key: 'I', icon: 'idea', hint: 'Anything you’re thinking about' },
  beat: { name: 'Beat', key: 'B', icon: 'beat', hint: 'Something that happens in your story. It’s in your plan too.' },
  shot: { name: 'Shot', key: 'S', icon: 'shot', hint: 'Something you’d like to see' },
  character: { name: 'Character', key: 'C', icon: 'character', hint: 'Somebody in your film' },
  note: { name: 'Note', key: 'N', icon: 'note', hint: 'A longer thought' },
};

export const areaTools: Record<Shape, Tool> = {
  rectangle: { name: 'Rectangle', key: 'R', icon: 'rectangle', hint: 'Drag to put a coloured area around things' },
  ellipse: { name: 'Circle', key: 'O', icon: 'circle', hint: 'Drag to put a round area around things' },
  drawn: { name: 'Draw', key: 'D', icon: 'draw', hint: 'Draw all the way around things, and it snaps into a clean shape' },
};

export const pictureKey = 'P';

/** On a touch screen, dragging empty space moves the board. "Several" is for picking a few things there instead. */
export type ToolChoice = 'select' | 'several' | AddKind | Shape;
export const isAddTool = (tool: ToolChoice): tool is AddKind => tool in addTools;
export const isAreaTool = (tool: ToolChoice): tool is Shape => tool in areaTools;

/** The tool a key switches on, if there is one. */
export function toolFor(key: string): ToolChoice | null {
  const letter = key.toUpperCase();
  if (letter === 'V') return 'select';
  const found = Object.entries({ ...addTools, ...areaTools }).find(([, tool]) => tool.key === letter);
  return (found?.[0] as ToolChoice | undefined) ?? null;
}
