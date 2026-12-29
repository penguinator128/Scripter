import type { Node } from 'prosemirror-model';
import { formatCount } from '../../shared/count';
import { type BoardChoices, printBoard } from '../../shared/print/board';
import {
  breakdown, type ItemChoices, type ItemDocument, itemList, itemRows, type ItemSource, notPacked, packingList,
} from '../../shared/print/items';
import { type Paperwork, printPaperwork } from '../../shared/print/paperwork';
import { characterProfiles, locationProfiles, type PeopleSource, type ProfileChoices } from '../../shared/print/people';
import type { PrintTools } from '../../shared/print/printer';
import { joinSheets, type Sheets } from '../../shared/print/sheet';
import {
  type Direction, isColumnEmpty, paperFor, printableColumns, shotList, type ShotSource, storyboard, type StoryboardChoices,
} from '../../shared/print/shots';
import { notesList, type NotesChoices, outline, type OutlineChoices } from '../../shared/print/story';
import { type Board, boardsIn } from '../../shared/script/board';
import { type Character, gatherCast, gatherLocations, type Location } from '../../shared/script/cast';
import { joinWithAnd } from '../../shared/script/credits';
import { papers } from '../../shared/script/layout';
import { makeSheets, type NoteChoices, scenesWith, type ToneStyle } from '../../shared/script/sheets';
import { columnsIn, type Column, type ShotColumn } from '../../shared/script/shot-list';
import { type Shot, shotsIn } from '../../shared/script/shots';
import { type GatheredItem, gatherItems } from '../../shared/script/tags';
import { hasTitlePage, type TitlePage } from '../../shared/script/title-page';
import { listTones, type Tone } from '../../shared/script/tones';
import { goesOn, type Watermark, withName } from '../../shared/script/watermark';
import type { ScriptSnapshot } from '../editor/script-editor';
import { filledBoard, knownIn } from '../known';

// What the export window can print, what you've chosen for each part of it, and how each one's made.

/** In the order they're printed when they're together. */
export const exportParts = {
  script: 'Script',
  shots: 'Shot List',
  storyboard: 'Storyboard',
  characters: 'Characters',
  locations: 'Locations',
  elements: 'Elements',
  board: 'Node Board',
  outline: 'Outline',
  notes: 'Notes',
} as const;
export type ExportPart = keyof typeof exportParts;
export const partNames = Object.keys(exportParts) as ExportPart[];

export interface ScriptChoices {
  which: 'all' | 'scenes' | 'character';
  /** Kept when you look at another way, so going back finds them again. */
  scenes: string[];
  character: string;
  hasTitlePage: boolean;
  tones: ToneStyle;
  /** Null for its note lines is whatever the script's own setting says. */
  notes: Omit<NoteChoices, 'lines'> & { lines: boolean | null };
}
export interface ShotChoices {
  /** Null is the ones you can see in the shot list, apart from any that are blank all the way down. */
  columns: ShotColumn[] | null;
  hasTicks: boolean;
  direction: Direction;
}
/** Everybody's in it, and so is anybody you add later, until you leave them out. */
export type PeopleChoices = ProfileChoices & { without: string[] };
export interface ElementChoices extends Omit<ItemChoices, 'without' | 'sceneIds'> {
  what: ItemDocument;
  which: 'all' | 'scenes';
  scenes: string[];
  /** Categories to leave out of each kind of list. */
  without: Record<ItemDocument, string[]>;
}

/** Everything you've chosen, kept while the film's open. */
export interface ExportChoices {
  parts: ExportPart[];
  isSeparate: boolean;
  /** Whether everyone on the list gets a copy with their own name on it. */
  hasCopies: boolean;
  script: ScriptChoices;
  shots: ShotChoices;
  storyboard: StoryboardChoices;
  characters: PeopleChoices;
  locations: PeopleChoices;
  elements: ElementChoices;
  /** Null is only the board you had open last. */
  board: BoardChoices & { boards: string[] | null };
  outline: OutlineChoices;
  notes: NotesChoices;
}

export const startingChoices: ExportChoices = {
  parts: ['script'],
  isSeparate: false,
  hasCopies: false,
  script: {
    which: 'all', scenes: [], character: '', hasTitlePage: true, tones: 'tiny',
    notes: { stickies: false, done: false, highlights: false, lines: null },
  },
  shots: { columns: null, hasTicks: true, direction: 'auto' },
  storyboard: { across: 3, details: ['shot', 'description'], isOnlyPictures: false },
  characters: { without: [], hasPictures: true, isPageEach: false, hasTones: true },
  locations: { without: [], hasPictures: true, isPageEach: false },
  elements: {
    what: 'list', which: 'all', scenes: [], order: 'category',
    // People aren't packed, so that list starts without them.
    without: { list: [], packing: notPacked, breakdown: [] }, hasPictures: true, hasEmptyBoxes: false,
  },
  board: { boards: null, size: 'auto', hasFullText: true },
  outline: { hasChart: true, hasPictures: true, hasStorylines: true, hasOtherScenes: true },
  notes: { hasStickies: true, hasDone: false, hasSceneNotes: true, hasNoteLines: true },
};

/** Ready to export one part. If it's already ticked, everything stays just as you left it. */
export const withPart = (choices: ExportChoices, part: ExportPart): ExportChoices =>
  choices.parts.includes(part) ? choices : { ...choices, parts: [part] };

/** Everything in the film that can be printed. */
export interface ExportSource {
  /** What the film's called, or the script when there's more than one. */
  film: string;
  snapshot: ScriptSnapshot;
  shots: Shot[];
  columns: Column[];
  cast: Character[];
  locations: Location[];
  tones: Tone[];
  items: GatheredItem[];
  /** Ones with something on them, just as they're drawn. */
  boards: Board[];
  /** The ID of the board you had open last. */
  boardInFront: string;
}

/** Gathers it all from the script that's open. Each part's already known if a panel has shown it. */
export function exportSource(film: string, now: ScriptSnapshot, boardInFront: string): ExportSource {
  const { doc, settings } = now;
  // The blank line every script starts with isn't a scene to print yet.
  const isBlank = doc.childCount === 1 && !doc.firstChild!.isAtom && !doc.textContent.trim();
  const snapshot = isBlank ? { ...now, scenes: [] } : now;
  const { scenes } = snapshot;
  const boards = boardsIn(settings.boards).map((board) => filledBoard(snapshot, board)).filter(({ nodes, frames }) => nodes.length + frames.length > 0);
  return {
    film, snapshot, boards,
    shots: shotsIn(doc, scenes),
    columns: printableColumns(columnsIn(settings.shotList.columns)),
    cast: gatherCast(doc, scenes),
    locations: gatherLocations(doc, scenes),
    tones: listTones(doc),
    items: gatherItems(doc, scenes, settings),
    boardInFront: boards.some(({ id }) => id === boardInFront) ? boardInFront : (boards[0]?.id ?? ''),
  };
}

const itemSource = ({ film, items, snapshot: { scenes, settings, layout } }: ExportSource): ItemSource => ({ film, items, scenes, settings, layout });
const shotSource = ({ film, shots, columns, snapshot: { scenes, settings } }: ExportSource): ShotSource => ({
  film, shots, columns, scenes, frameShape: settings.frameShape,
});
const peopleSource = ({ film, cast, locations, tones, snapshot: { settings, layout } }: ExportSource): PeopleSource => ({
  film, cast, locations, tones, settings, layout,
});
const storySource = ({ film, snapshot }: ExportSource) => {
  const { doc, scenes, settings, layout } = snapshot;
  return { film, doc, scenes, settings, layout, known: knownIn(snapshot) };
};

/** How much there is of something, such as "12 shots". It's blank when there's nothing to print yet. */
export function amountOf(part: ExportPart, source: ExportSource, choices: ExportChoices): string {
  const { shots, cast, locations, items, boards, snapshot: { scenes, settings } } = source;
  const count = (number: number, one: string) => (number > 0 ? formatCount(number, one) : '');
  switch (part) {
    case 'script':
      // It can always be printed, even if that's only its title page.
      return count(scenes.length, 'scene') || 'No scenes yet';
    case 'shots':
    case 'storyboard':
      return count(shots.length, 'shot');
    case 'characters':
      return count(cast.length, 'character');
    case 'locations':
      return count(locations.length, 'location');
    case 'elements':
      // Breakdown sheets have boxes to write in, so they only need a scene.
      return count(items.length, 'element') || (scenes.length > 0 ? 'None tagged yet' : '');
    case 'board': {
      const chosen = boardsFor(source, choices.board.boards).length;
      return `${chosen < boards.length ? `${chosen} of ` : ''}${count(boards.length, 'board')}`;
    }
    case 'outline': {
      const beats = settings.plan.filter(({ kind }) => kind === 'beat').length;
      return count(beats, 'beat') || count(scenes.length, 'scene');
    }
    case 'notes':
      return count(notesIn(notesList(storySource(source), { hasStickies: true, hasDone: true, hasSceneNotes: true, hasNoteLines: true })), 'note');
  }
}
const notesIn = ({ blocks }: Paperwork) => blocks.reduce((total, block) => total + (block.kind === 'cards' ? block.cards.length : 0), 0);

/** The columns a shot list has until you choose your own. */
export const usualColumns = ({ columns, shots }: ExportSource): ShotColumn[] =>
  columns.filter((column) => column.isShown && !isColumnEmpty(shots, column)).map(({ key }) => key);

/** Null for the whole script. */
export function scenesFor({ which, scenes, character }: ScriptChoices, doc: Node): string[] | null {
  if (which === 'all') return null;
  return which === 'scenes' ? scenes : scenesWith(doc, character).map(({ id }) => id);
}

export const itemChoices = ({ what, which, scenes, without, ...rest }: ElementChoices): ItemChoices => ({
  ...rest, without: without[what], sceneIds: which === 'scenes' ? scenes : null,
});
/** An elements list's rows, for a spreadsheet. */
export const elementRows = (source: ExportSource, choices: ElementChoices): string[][] =>
  itemRows(choices.what, itemSource(source), itemChoices(choices));

export const elementDocuments: Record<ItemDocument, { name: string; hint: string; make: typeof itemList }> = {
  list: { name: 'Element List', hint: 'Everything about each one, in a table.', make: itemList },
  packing: { name: 'Packing Checklist', hint: 'What to bring, with a box to tick beside each thing.', make: packingList },
  breakdown: { name: 'Breakdown Sheets', hint: 'A page for each scene, with everything it needs.', make: breakdown },
};

/** What a part's called on its own file. The whole script is only called what the film is. */
export function nameOfPart(part: ExportPart, { script, elements, board }: ExportChoices, source: ExportSource): string | undefined {
  if (part === 'elements') return elementDocuments[elements.what].name;
  if (part === 'script') return script.which === 'character' ? script.character : script.which === 'scenes' ? 'chosen scenes' : undefined;
  const [only, ...others] = part === 'board' ? boardsFor(source, board.boards) : [];
  return only && others.length === 0 ? only.name.trim() || exportParts.board : exportParts[part];
}
const boardsFor = ({ boards, boardInFront }: ExportSource, chosen: string[] | null) =>
  boards.filter(({ id }) => (chosen ? chosen.includes(id) : id === boardInFront));

/** A file that's about to be made. */
export interface PlannedFile {
  sheets: Sheets;
  /** Kept in the PDF's details. */
  title: string;
  author: string;
  /** What each PDF of it is called, after the film's name, and the watermark on it. There's one for everybody, or one for each person. */
  copies: { name: string | undefined; design: Watermark | null }[];
}

/** Works out the files to make from finished pages: all together or one for each part, and a copy for each person. */
export function plannedFiles(
  shown: { id: ExportPart; printed: Printed }[],
  choices: ExportChoices,
  source: ExportSource,
  watermark: Watermark | null,
  people: string[],
): PlannedFile[] {
  const { settings } = source.snapshot;
  const ready = shown.flatMap(({ id, printed: { work } }) => (work ? [{ parts: [id], sheets: work }] : []));
  const together = { parts: ready.flatMap(({ parts }) => parts), sheets: joinSheets(ready.map(({ sheets }) => sheets), papers[settings.paper]) };
  const files = choices.isSeparate || ready.length < 2 ? ready : [together];
  return files.map(({ parts, sheets }) => {
    const hasScript = parts.includes('script');
    const names = (hasScript ? (['script'] as const) : parts).map((part) => nameOfPart(part, choices, source));
    const name = names.length > 3 ? 'Paperwork' : joinWithAnd(names.filter((one) => one !== undefined)) || undefined;
    const copies = people
      .map((person) => ({ name: name ? `${name} - ${person}` : person, design: withName(watermark, person) }))
      // Nobody needs a copy of their own of something that doesn't say whose it is.
      .filter(({ design }) => sheets.sheets.some((sheet) => goesOn(design, sheet)));
    return {
      sheets,
      title: name ? `${source.film} - ${name}` : source.film,
      author: hasScript ? authorOf(settings.titlePage) : '',
      copies: copies.length > 0 ? copies : [{ name, design: watermark }],
    };
  });
}

/** Whoever wrote the script. */
function authorOf({ credits }: TitlePage): string {
  const written = credits.find(({ role }) => role === 'written') ?? credits[0];
  return written ? joinWithAnd(written.names.map((name) => name.trim()).filter(Boolean)) : '';
}

/** Finished pages, or what to say when there's nothing to put on them. */
export type Printed = { work: Sheets; instead: null } | { work: null; instead: string };

/** Makes the pages for one part. Nothing in the film is changed. */
export function printPart(part: ExportPart, source: ExportSource, choices: ExportChoices, tools: PrintTools): Printed {
  const { doc, scenes, settings } = source.snapshot;
  const paper = papers[settings.paper];
  const instead = (words: string): Printed => ({ work: null, instead: words });
  const made = (work: Sheets): Printed => ({ work, instead: null });
  const print = (work: Paperwork) => made(printPaperwork(work, paper, tools));

  switch (part) {
    case 'script': {
      const { hasTitlePage: wantsTitlePage, tones, notes } = choices.script;
      const sceneIds = scenesFor(choices.script, doc)?.filter((id) => scenes.some((scene) => scene.id === id)) ?? null;
      if (sceneIds?.length === 0) return instead(choices.script.which === 'character' ? 'They aren’t in any scenes.' : 'Choose at least one scene to see it here.');
      return made(
        makeSheets(doc, {
          titlePage: wantsTitlePage && hasTitlePage(settings.titlePage), sceneIds, tones, tools,
          notes: { ...notes, lines: notes.lines ?? settings.printNotes },
        }),
      );
    }
    case 'shots': {
      const { columns, hasTicks, direction } = choices.shots;
      const work = shotList(shotSource(source), { columns: columns ?? usualColumns(source), hasTicks });
      return made(printPaperwork(work, paperFor(work, paper, direction, tools.measure), tools));
    }
    case 'storyboard': {
      const { isOnlyPictures } = choices.storyboard;
      if (isOnlyPictures && !source.shots.some(({ cells }) => cells.frame)) return instead('None of your shots have a picture yet.');
      return print(storyboard(shotSource(source), choices.storyboard));
    }
    case 'characters': {
      const chosen = source.cast.filter(({ name }) => !choices.characters.without.includes(name));
      return chosen.length > 0 ? print(characterProfiles(peopleSource(source), chosen, choices.characters)) : instead('Choose at least one character to see them here.');
    }
    case 'locations': {
      const chosen = source.locations.filter(({ name }) => !choices.locations.without.includes(name));
      return chosen.length > 0 ? print(locationProfiles(peopleSource(source), chosen, choices.locations)) : instead('Choose at least one location to see it here.');
    }
    case 'elements': {
      const { what, which } = choices.elements;
      const chosen = itemChoices(choices.elements);
      if (which === 'scenes' && !scenes.some(({ id }) => chosen.sceneIds!.includes(id))) return instead('Choose at least one scene to see it here.');
      const isEmpty = what === 'breakdown' ? scenes.every(({ omitted }) => omitted) : elementRows(source, choices.elements).length < 2;
      return isEmpty ? instead('There’s nothing to print here yet.') : print(elementDocuments[what].make(itemSource(source), chosen));
    }
    case 'board': {
      const boards = boardsFor(source, choices.board.boards);
      if (boards.length === 0) return instead('Choose at least one board to see it here.');
      const known = knownIn(source.snapshot);
      return made(joinSheets(boards.map((board) => printBoard({ film: source.film, board, known, storylines: settings.storylines }, choices.board, paper, tools)), paper));
    }
    case 'outline':
      return print(outline(storySource(source), choices.outline));
    case 'notes': {
      const work = notesList(storySource(source), choices.notes);
      return notesIn(work) > 0 ? print(work) : instead('There aren’t any notes of these kinds.');
    }
  }
}
