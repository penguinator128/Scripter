import { angleChoices, movementChoices, sizeChoices } from '../cleanup/shot-words';

// What's saved for the shot list. shots.ts puts it together with the script.

/** What goes in a column. */
export const ownKinds = {
  text: 'Text',
  number: 'Number',
  choice: 'Drop-Down',
  tick: 'Tick Box',
  time: 'Time',
  picture: 'Picture',
} as const;
/** The kinds of column you can add yourself. */
export type OwnKind = keyof typeof ownKinds;
export type ColumnKind = OwnKind | 'scene' | 'dialogue' | 'total';

/** Something to pick in a drop-down, and its full name if that's different. */
export interface Choice {
  value: string;
  name?: string;
}

interface Field {
  name: string;
  kind: ColumnKind;
  choices?: Choice[];
  /** In pixels. */
  width?: number;
  /** Whether it's in the table until you say otherwise. */
  isShown?: boolean;
  /** Only in the Inspector once it's switched on or filled in. */
  isExtra?: boolean;
}

const pick = (...values: string[]): Choice[] => values.map((value) => ({ value }));

const fields = {
  scene: { name: 'Scene', kind: 'scene', width: 150, isShown: true },
  description: { name: 'Description', kind: 'text', width: 280, isShown: true },
  size: { name: 'Size', kind: 'choice', width: 76, isShown: true, choices: sizeChoices.map(({ short, name }) => ({ value: short, name })) },
  angle: { name: 'Angle', kind: 'choice', isShown: true, choices: pick(...angleChoices) },
  movement: { name: 'Movement', kind: 'choice', isShown: true, choices: pick(...movementChoices) },
  camera: { name: 'Camera', kind: 'choice', width: 80, isShown: true, choices: pick('A', 'B', 'C', 'D') },
  dialogue: { name: 'Dialogue', kind: 'dialogue', width: 220, isShown: true },
  audio: { name: 'Audio', kind: 'text', isShown: true },
  notes: { name: 'Notes', kind: 'text', width: 180, isShown: true },
  setup: { name: 'Setup Time', kind: 'time', isShown: true },
  // It was "Est. time" before 0.3, so anything written there is still here.
  time: { name: 'Filming Time', kind: 'time', isShown: true },
  total: { name: 'Total Time', kind: 'total', isShown: true },
  lens: { name: 'Lens', kind: 'choice', choices: pick('14mm', '18mm', '24mm', '28mm', '35mm', '50mm', '85mm', '100mm', '135mm', 'Zoom', 'Macro') },
  equipment: { name: 'Equipment', kind: 'choice', width: 120, choices: pick('Tripod', 'Gimbal', 'Slider', 'Dolly', 'Shoulder rig', 'Drone', 'Reflector', 'Light kit', 'Boom mic', 'Lapel mic') },
  location: { name: 'Location', kind: 'text', width: 140 },
  cast: { name: 'Cast', kind: 'text', width: 140 },
  status: { name: 'Status', kind: 'choice', choices: pick('Idea', 'Planned', 'Ready', 'On hold', 'Film again', 'Cut') },
  image: { name: 'Reference', kind: 'picture' },
  frame: { name: 'Storyboard', kind: 'picture', width: 140 },
  type: { name: 'Shot Type', kind: 'choice', width: 130, isExtra: true, choices: pick('Master', 'Single', 'Two-shot', 'Group', 'Over the shoulder', 'Establishing', 'Insert', 'Cutaway', 'Reaction', 'POV', 'B-roll') },
  support: { name: 'Camera Support', kind: 'choice', width: 130, isExtra: true, choices: pick('Handheld', 'Tripod', 'Monopod', 'Slider', 'Dolly', 'Gimbal', 'Steadicam', 'Shoulder rig', 'Jib', 'Crane', 'Drone', 'Car mount') },
  rate: { name: 'Frame Rate', kind: 'choice', isExtra: true, choices: pick('24 fps', '25 fps', '30 fps', '48 fps', '50 fps', '60 fps', '100 fps', '120 fps') },
  lighting: { name: 'Lighting', kind: 'text', width: 160, isExtra: true },
  crew: { name: 'Crew', kind: 'text', width: 140, isExtra: true },
  props: { name: 'Props', kind: 'text', width: 140, isExtra: true },
  takes: { name: 'Takes', kind: 'number', width: 70, isExtra: true },
  priority: { name: 'Priority', kind: 'choice', isExtra: true, choices: pick('Must have', 'Would like', 'If there’s time') },
} as const satisfies Record<string, Field>;

/** The columns that come with Scripter. */
export type ShotField = keyof typeof fields;
export const shotFields: Record<ShotField, Field> = fields;
export const fieldNames = Object.keys(fields) as ShotField[];

/** A column you've made yourself. */
export type OwnColumn = `own-${string}`;
export type ShotColumn = ShotField | OwnColumn;
export type ShotCells = Record<ShotField, string> & Partial<Record<OwnColumn, string>>;
export const isOwnColumn = (key: ShotColumn): key is OwnColumn => key.startsWith('own-');

/** What's in a box that's been ticked. */
export const ticked = 'yes';

export interface ShotRow {
  /** The same as its line in the script, or its own when you added it by hand. */
  id: string;
  isOwn: boolean;
  /** What you've typed, which always wins over what the script says. */
  edits: Partial<ShotCells>;
  /** The words in the script when you last looked at this shot, to notice when they change. */
  seen: string;
  isDone: boolean;
  /** Kept only while the numbers are locked. */
  number: string;
  /**
   * The lines it covers: everything from the first of these to the last. Only the ones still in the
   * script count, so nothing's lost while a line's cut or a scene's omitted. A shot from the script
   * covers its own line until you say otherwise, and one you've added isn't placed until it covers
   * something.
   */
  covers?: string[];
  /** The colour you've chosen for it. Without one, it's given one that's different from its neighbours'. */
  colour?: string;
}

export interface ShotColumnSetting {
  key: ShotColumn;
  width: number;
  isShown: boolean;
  /** Your own name for it. */
  name?: string;
  /** For a column you've made. */
  kind?: OwnKind;
  /** What you've added to its drop-down. For Scripter's own columns, that's kept with your settings. */
  choices?: string[];
}

export interface ShotList {
  rows: ShotRow[];
  /** Shots you took off the list. They're still in the script. */
  removed: string[];
  /** True once you've dragged a shot, so the script no longer decides the order. */
  isOrdered: boolean;
  isLocked: boolean;
  columns: ShotColumnSetting[];
}

const starting = (key: ShotField): ShotColumnSetting => {
  const { width = 100, isShown = false } = shotFields[key];
  return { key, width, isShown };
};
export const defaultColumns: ShotColumnSetting[] = fieldNames.map(starting);

export const emptyShotList: ShotList = { rows: [], removed: [], isOrdered: false, isLocked: false, columns: defaultColumns };

/** The columns before 0.3, to tell whether anybody had changed them. */
const olderColumns: ShotField[] = [
  'scene', 'description', 'size', 'angle', 'movement', 'audio', 'notes', 'lens', 'equipment', 'location', 'cast', 'time', 'status', 'image',
];
const olderWidths: Partial<Record<ShotColumn, number>> = { scene: 150, description: 300, notes: 180 };
const isOlder = (saved: ShotColumnSetting[]) =>
  saved.length === olderColumns.length &&
  saved.every(({ key, width, isShown }, index) => key === olderColumns[index] && width === (olderWidths[key] ?? 100) && isShown === index < 7);

/** One column, with everything there is to know about it. */
export interface Column extends Omit<ShotColumnSetting, 'kind'> {
  name: string;
  /** What it's called when you haven't renamed it. */
  usualName: string;
  kind: ColumnKind;
  isOwn: boolean;
}

/** Every column, in your order. Ones that are newer than the list are there too, waiting to be switched on. */
export function columnsIn(saved: ShotColumnSetting[]): Column[] {
  const all = isOlder(saved) ? defaultColumns : [...saved];
  for (const [index, key] of fieldNames.entries()) {
    if (all.some((column) => column.key === key)) continue;
    const before = fieldNames.slice(0, index).findLast((one) => all.some((column) => column.key === one));
    // The dialogue box is on every shot, so it's the one that shows by itself.
    const column = { ...starting(key), isShown: key === 'dialogue' };
    all.splice(before ? all.findIndex((one) => one.key === before) + 1 : 0, 0, column);
  }
  return all.flatMap((column): Column[] => {
    const { key } = column;
    const isOwn = isOwnColumn(key);
    const field = isOwn ? { name: column.name ?? 'Untitled', kind: column.kind ?? 'text' } : shotFields[key];
    if (!field) return [];
    return [{ ...column, isOwn, name: column.name || field.name, usualName: field.name, kind: field.kind }];
  });
}

/** Only what needs to be saved about each column. */
export const saveColumns = (columns: Column[]): ShotColumnSetting[] =>
  columns.map(({ key, width, isShown, name, usualName, kind, choices, isOwn }) => ({
    key,
    width,
    isShown,
    ...((isOwn || name !== usualName) && { name }),
    ...(isOwn && { kind: kind as OwnKind }),
    ...(choices?.length && { choices }),
  }));

/** Columns you've arranged and kept, to use in any script. */
export interface ShotLayout {
  name: string;
  columns: ShotColumnSetting[];
}

/** Swaps in another arrangement. A column of yours that isn't part of it is only hidden, so nothing in it is lost. */
export function applyLayout(now: ShotColumnSetting[], layout: ShotColumnSetting[]): ShotColumnSetting[] {
  const others = columnsIn(now).filter(({ key, isOwn }) => isOwn && !layout.some((one) => one.key === key));
  return [...layout, ...saveColumns(others.map((column) => ({ ...column, isShown: false })))];
}

/** Everything a drop-down offers: what it comes with, what you've added, and what this list already uses. */
export function choicesFor(column: Pick<Column, 'key' | 'choices'>, added: string[], used: string[]): Choice[] {
  const usual = isOwnColumn(column.key) ? [] : (shotFields[column.key].choices ?? []);
  const choices = [...usual];
  for (const value of [...(column.choices ?? []), ...added, ...used]) {
    const isThere = choices.some((one) => one.value.toLowerCase() === value.trim().toLowerCase());
    if (value.trim() && !isThere) choices.push({ value });
  }
  return choices;
}

/** The colours shots are marked with, chosen to be easy to tell apart on a light or a dark page. */
export const shotColours: Record<string, string> = {
  Blue: '#3f7fd6',
  Orange: '#d9782f',
  Green: '#3d9657',
  Pink: '#cf5a9c',
  Teal: '#259a99',
  Purple: '#8a62cc',
  Gold: '#b58a1c',
  Red: '#cb4f47',
};

/** Frames a film can be shot in, from the widest. */
export const frameShapes: Choice[] = [
  { value: '2.39:1', name: 'Widescreen' },
  { value: '1.85:1', name: 'Cinema' },
  { value: '16:9', name: 'TV and online' },
  { value: '3:2', name: 'Photo' },
  { value: '4:3', name: 'Classic TV' },
  { value: '1:1', name: 'Square' },
  { value: '4:5', name: 'Portrait' },
  { value: '9:16', name: 'Phone' },
];
export const usualFrame = '16:9';

/** How wide a frame is for each part of its height, such as 1.78 for 16:9. Null when it doesn't make sense. */
export function readFrame(shape: string): number | null {
  const [, width, height = '1'] = /^\s*(\d+(?:\.\d+)?)\s*(?:[:x×/]\s*(\d+(?:\.\d+)?))?\s*$/i.exec(shape) ?? [];
  const ratio = Number(width) / Number(height);
  return ratio >= 0.2 && ratio <= 5 ? ratio : null;
}
