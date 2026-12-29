import { type BoardNode, grid, heightOf, type Heights, nodeKinds } from '../script/board';
import { formatEighths, type SceneLength } from '../script/layout';
import type { BeatNow } from '../script/plan';
import { characterName, type Scene } from '../script/scenes';
import type { LabelColour } from '../script/schema';

// What each card on a board says. It comes from whatever the card's linked to, so it's always up to date.

/** What there is in the script and the film for a card to be linked to. */
export interface Known {
  scenes: Map<string, Scene>;
  lengths: Map<string, SceneLength>;
  shots: Map<string, { number: string; text: string; picture: string; scene: Scene | undefined }>;
  beats: Map<string, BeatNow>;
  people: Map<string, { details: string; picture: string }>;
}

export interface Face {
  /** What it is, such as Idea or Scene 4. */
  label: string;
  title: string;
  text: string;
  /** Something short for the corner, such as how long a scene is. */
  detail: string;
  picture: string;
  /** Somebody's portrait, which is small and round beside their name. */
  isPerson: boolean;
  colour: LabelColour | null;
  storylines: string[];
  /** The scene it stands for, or is in. */
  scene: Scene | null;
}

export const formatPages = (eighths: number) => `${formatEighths(eighths)} ${eighths > 8 ? 'pages' : 'page'}`;

/** How long a beat is against how long you'd like it to be. Blank when there's nothing to say. */
export function beatLength({ goal, scene }: Pick<BeatNow, 'goal' | 'scene'>, lengths: Map<string, SceneLength>, isShort = false): string {
  const length = scene && lengths.get(scene.id)?.eighths;
  if (!length) return goal ? formatPages(goal) : '';
  return goal ? `${formatEighths(length)} of ${isShort ? formatEighths(goal) : formatPages(goal)}` : formatPages(length);
}

/** The first row is the title, unless it's all one long paragraph. */
function splitWords(words: string): Pick<Face, 'title' | 'text'> {
  const [first = '', ...rest] = words.trim().split('\n');
  if (rest.length === 0 && first.length > 60) return { title: '', text: first };
  return { title: first, text: rest.join('\n').trim() };
}

/** What a card says. Null when what it's linked to has gone, in case Undo brings it back. */
export function faceOf(node: BoardNode, known: Known): Face | null {
  const { kind, link, text, image, colour, storylines = [] } = node;
  const own: Face = {
    label: nodeKinds[kind], title: '', text: '', detail: '', picture: image, isPerson: false, colour, storylines, scene: null,
  };
  if (kind === 'scene' && link) {
    const scene = known.scenes.get(link);
    if (!scene) return null;
    const { synopsis, label, storylines: lines } = scene.info;
    const length = known.lengths.get(link);
    return {
      ...own, label: `Scene ${scene.number}`, title: scene.heading || 'Untitled scene', text: synopsis, scene, colour: label, storylines: lines,
      detail: length && !scene.omitted ? formatPages(length.eighths) : '',
    };
  }
  if (kind === 'beat') {
    const beat = link ? known.beats.get(link) : undefined;
    if (!beat) return null;
    const { title, scene } = beat;
    return {
      ...own, text: beat.text, scene, colour: beat.colour, storylines: beat.storylines,
      title: title || scene?.heading || '',
      label: scene ? `Beat · Scene ${scene.number}` : 'Beat',
      detail: beatLength(beat, known.lengths, true),
      picture: beat.picture || image,
    };
  }
  if (kind === 'shot' && link) {
    const shot = known.shots.get(link);
    if (!shot) return null;
    const { number, picture, scene } = shot;
    return {
      ...own, label: number ? `Shot ${number}` : 'Shot', title: shot.text, picture: image || picture, scene: scene ?? null,
      storylines: scene?.info.storylines ?? [],
    };
  }
  if (kind === 'character') {
    const person = known.people.get(characterName(text));
    return { ...own, title: text, text: person?.details ?? '', picture: image || person?.picture || '', isPerson: true };
  }
  if (kind === 'note') return { ...own, text };
  return { ...own, ...splitWords(text) };
}

/** How many rows some words take, going by how many letters usually fit. It's the same on every computer. */
function rowsOf(text: string, perRow: number, most: number): number {
  let rows = 0;
  for (const paragraph of text.split('\n')) {
    let used = 0;
    rows++;
    for (const word of paragraph.split(' ')) {
      if (used > 0 && used + 1 + word.length > perRow) {
        rows++;
        used = 0;
      }
      used += (used > 0 ? 1 : 0) + word.length;
      // A word too long for one row carries on to the next.
      for (; used > perRow; used -= perRow) rows++;
      if (rows >= most) return most;
    }
  }
  return text ? rows : 0;
}

/** The rows of words on a card, which are the only thing that makes one taller than another. */
export function rowsOn({ title, text, picture, isPerson }: Face): { title: number; text: number } {
  const narrower = isPerson ? 7 : 0;
  const rows = { title: rowsOf(title, 23 - narrower, 2), text: rowsOf(text, 26 - narrower, 3) };
  // A picture says plenty by itself.
  return picture && !isPerson ? { ...rows, text: Math.min(rows.text, 2) } : rows;
}

const edges = 40;
const rowHeight = 16;

export function cardHeight(face: Face): number {
  const rows = rowsOn(face);
  const words = edges + rowHeight * (rows.title + rows.text) + (rows.title > 0 && rows.text > 0 ? 2 : 0);
  const hasCover = face.picture && !face.isPerson;
  return Math.max(heightOf({ image: hasCover ? face.picture : '' }), Math.ceil((words + (hasCover ? 84 : 0)) / grid) * grid);
}

/** Remembers how tall every card is, until something it's linked to changes. */
export function heightsFor(known: Known): Heights {
  const found = new WeakMap<BoardNode, number>();
  return (node) => {
    let height = found.get(node);
    if (height === undefined) {
      const face = faceOf(node, known);
      found.set(node, (height = face ? cardHeight(face) : heightOf(node)));
    }
    return height;
  };
}
