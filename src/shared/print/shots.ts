import { formatCount } from '../count';
import type { Scene } from '../script/scenes';
import { type Column, readFrame, type ShotColumn, ticked, usualFrame } from '../script/shot-list';
import { cellOf, nameOfScene, type Shot, totalTime } from '../script/shots';
import { addTimes, timeText } from '../time';
import type { PrintFrame } from './blocks';
import type { Paperwork } from './paperwork';
import { margin, type Measure } from './printer';
import type { Size } from './sheet';
import { type Cell, fitsAcross, type PrintColumn, type PrintRow, type PrintTable } from './table';

/** Which way round the paper goes. */
export const directions = { auto: 'Whichever fits best', upright: 'Upright', sideways: 'Sideways' } as const;
export type Direction = keyof typeof directions;
export const sideways = ({ width, height }: Size): Size => ({ width: height, height: width });

export interface ShotSource {
  film: string;
  shots: Shot[];
  scenes: Scene[];
  columns: Column[];
  frameShape: string;
}

/** Shots in a row that are from the same scene. One that's been moved away from the rest gets its own part. */
export function shotsByScene(shots: Shot[], scenes: Scene[]): { name: string; shots: Shot[] }[] {
  const parts: { name: string; shots: Shot[] }[] = [];
  for (const shot of shots) {
    const name = nameOfScene(shot, scenes);
    const last = parts.at(-1);
    if (last?.name === name) last.shots.push(shot);
    else parts.push({ name, shots: [shot] });
  }
  return parts;
}

/** How long some shots take altogether. Blank when none of them say. */
const timeFor = (shots: Shot[]): string => {
  const time = addTimes(shots.flatMap(({ cells }) => [cells.setup, cells.time]));
  return time === null ? '' : timeText(time);
};
const said = ({ words }: Shot) => words.map(({ speaker, text }) => `${speaker ? `${speaker}: ` : ''}${text.trim()}`).join('\n');

/** What's in one box, as words. */
export function wordsInCell(shot: Shot, { key, kind }: Pick<Column, 'key' | 'kind'>): string {
  if (kind === 'dialogue') return said(shot);
  if (kind !== 'total') return cellOf(shot, key);
  const time = totalTime(shot);
  return time === null ? '' : timeText(time);
}

/** Columns that can be printed. The scene's name is over its shots, so it doesn't need one. */
export const printableColumns = (columns: Column[]): Column[] => columns.filter(({ kind }) => kind !== 'scene');
export const isColumnEmpty = (shots: Shot[], column: Column): boolean => !shots.some((shot) => wordsInCell(shot, column).trim());

/** How wide a column is compared with the others, and how narrow it can be. */
function widthOf({ kind, key }: Column): Omit<PrintColumn, 'title'> {
  if (kind === 'picture') return { width: 74 };
  if (kind === 'tick') return { width: 42 };
  if (kind === 'dialogue') return { share: 2.4, least: 100 };
  if (kind !== 'text') return { share: 1, least: 36, isOneRow: kind !== 'choice' };
  return key === 'description' ? { share: 3.2, least: 110 } : { share: 1.8, least: 64 };
}

export interface ShotListChoices {
  columns: ShotColumn[];
  /** A box beside each shot to tick once you've got it. */
  hasTicks: boolean;
}

/** The shot list as a table, with the columns you've chosen in the order you have them. */
export function shotList({ film, shots, scenes, columns: all }: ShotSource, { columns, hasTicks }: ShotListChoices): Paperwork {
  const chosen = printableColumns(all).filter(({ key }) => columns.includes(key));
  const rowOf = (shot: Shot): PrintRow => ({
    cells: [
      ...(hasTicks ? [{ isTicked: shot.isDone }] : []),
      { text: shot.number, isBold: true },
      ...chosen.map((column): Cell => {
        const words = wordsInCell(shot, column);
        return column.kind === 'picture' ? { picture: words } : column.kind === 'tick' ? { isTicked: words === ticked } : words;
      }),
    ],
  });
  const table: PrintTable = {
    kind: 'table',
    columns: [...(hasTicks ? [{ title: '', width: 20 }] : []), { title: 'Shot', share: 0 }, ...chosen.map((column) => ({ title: column.name, ...widthOf(column) }))],
    groups: shotsByScene(shots, scenes).map(({ name, shots }) => ({
      title: name,
      detail: [formatCount(shots.length, 'shot'), timeFor(shots)].filter(Boolean).join(' · '),
      rows: shots.map(rowOf),
    })),
  };
  return {
    title: 'Shot List',
    detail: [film, formatCount(shots.length, 'shot'), timeFor(shots)].filter(Boolean).join(' · '),
    footer: `${film} · Shot List`,
    blocks: [table],
  };
}

/** Turns the paper on its side when a table's too wide for it the other way. */
export function paperFor({ blocks }: Paperwork, paper: Size, direction: Direction, measure: Measure): Size {
  if (direction === 'upright') return paper;
  const isWide = blocks.some((block) => block.kind === 'table' && !fitsAcross(block, paper.width - margin * 2, measure));
  return direction === 'sideways' || isWide ? sideways(paper) : paper;
}

/** What can go with each picture on a storyboard. */
export const frameDetails = { shot: 'Size, angle and movement', description: 'Description', dialogue: 'Dialogue', notes: 'Notes' } as const;
export type FrameDetail = keyof typeof frameDetails;

export interface StoryboardChoices {
  across: number;
  details: FrameDetail[];
  /** Leaves out shots without a picture. */
  isOnlyPictures: boolean;
}

/** A card for every shot, with its picture. One without a picture has an empty frame to draw in. */
export function storyboard({ film, shots, scenes, frameShape }: ShotSource, { across, details, isOnlyPictures }: StoryboardChoices): Paperwork {
  const shown = isOnlyPictures ? shots.filter(({ cells }) => cells.frame) : shots;
  const has = (detail: FrameDetail) => details.includes(detail);
  const cardOf = (shot: Shot): PrintFrame => {
    const { number, colour, cells } = shot;
    return {
      title: number,
      colour,
      picture: cells.frame,
      facts: has('shot') ? [cells.size, cells.angle, cells.movement].map((one) => one.trim()).filter(Boolean).join(' · ') : '',
      words: [
        ...(has('description') ? [{ text: cells.description }] : []),
        ...(has('dialogue') ? [{ text: said(shot), isSmall: true }] : []),
        ...(has('notes') ? [{ text: cells.notes, isSmall: true }] : []),
      ].filter(({ text }) => text.trim()),
    };
  };
  return {
    title: 'Storyboard',
    detail: [film, formatCount(shown.length, 'shot')].join(' · '),
    footer: `${film} · Storyboard`,
    blocks: [
      {
        kind: 'frames',
        across,
        shape: readFrame(frameShape) ?? readFrame(usualFrame)!,
        groups: shotsByScene(shown, scenes).map(({ name, shots }) => ({ title: name, frames: shots.map(cardOf) })),
      },
    ],
  };
}
