// What's saved for the shot list. shots.ts puts it together with the script.

export const shotColumns = {
  scene: 'Scene',
  description: 'Description',
  size: 'Size',
  angle: 'Angle',
  movement: 'Movement',
  audio: 'Audio',
  notes: 'Notes',
  lens: 'Lens',
  equipment: 'Equipment',
  location: 'Location',
  cast: 'Cast',
  time: 'Est. time',
  status: 'Status',
  image: 'Reference',
} as const;
export type ShotColumn = keyof typeof shotColumns;
export type ShotCells = Record<ShotColumn, string>;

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
}

export interface ShotColumnSetting {
  key: ShotColumn;
  width: number;
  isShown: boolean;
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

const optional = new Set<ShotColumn>(['lens', 'equipment', 'location', 'cast', 'time', 'status', 'image']);
const wide: Partial<Record<ShotColumn, number>> = { scene: 150, description: 300, notes: 180 };
export const defaultColumns: ShotColumnSetting[] = (Object.keys(shotColumns) as ShotColumn[]).map((key) => ({
  key,
  width: wide[key] ?? 100,
  isShown: !optional.has(key),
}));

export const emptyShotList: ShotList = { rows: [], removed: [], isOrdered: false, isLocked: false, columns: defaultColumns };
