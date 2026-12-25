import { layOut } from '../script/layout';
import { type FilmIndex, readFilmSettings, readIndex, readPart } from './film';
import { type Parts, scriptPart } from './parts';

export interface ScriptSummary {
  id: string;
  name: string;
  pages: number;
  editedAt: number;
  isPinned: boolean;
}

/** What the first screen shows about a film, so it never has to be opened to be listed. */
export interface FilmSummary {
  id: string;
  /** Which version of the film this is about. */
  revision: string;
  title: string;
  scripts: ScriptSummary[];
  /** The script you were in last. */
  open: string;
  createdAt: number;
  editedAt: number;
  logline: string;
  genre: string;
  status: string;
  deadline: string;
  /** The name of its small picture. */
  picture: string | null;
}

/** Films from before 0.3 don't say how long they are, so their pages are counted here. */
function pagesIn(parts: Parts, id: string): number {
  try {
    return layOut(readPart(parts, scriptPart(id))).pageCount;
  } catch {
    return 0;
  }
}

export function summaryOf(parts: Parts, index: FilmIndex = readIndex(parts)): FilmSummary {
  const { logline, genre, status, deadline, smallPicture } = readFilmSettings(parts).details;
  const scripts = index.scripts.map(({ id, name, pages, editedAt, isPinned }) => ({
    id, name, pages: pages || pagesIn(parts, id), editedAt, isPinned,
  }));
  return {
    id: index.id,
    revision: index.revision,
    title: index.title,
    scripts,
    open: index.open,
    createdAt: Math.min(...index.scripts.map(({ createdAt }) => createdAt)),
    editedAt: index.editedAt,
    logline,
    genre,
    status,
    deadline,
    picture: smallPicture,
  };
}

/** Pinned scripts first, and the rest in the order they were made. */
export const pinnedFirst = <Entry extends { isPinned: boolean }>(scripts: Entry[]): Entry[] =>
  scripts.toSorted((a, b) => Number(b.isPinned) - Number(a.isPinned));

export const filmOrders = { edited: 'Last edited', name: 'Name', pages: 'Length', deadline: 'Deadline', created: 'Newest' };
export type FilmOrder = keyof typeof filmOrders;

type Listed = Pick<FilmSummary, 'id' | 'scripts' | 'open' | 'createdAt' | 'editedAt' | 'logline' | 'genre' | 'status' | 'deadline'> & {
  name: string;
};

/** The pages in the script you were in last, or in a pinned one. */
export function pagesOf({ scripts, open }: Pick<Listed, 'scripts' | 'open'>): number {
  return (scripts.find(({ isPinned }) => isPinned) ?? scripts.find(({ id }) => id === open))?.pages ?? 0;
}

const byName = new Intl.Collator('en-AU', { numeric: true, sensitivity: 'base' });
const orders: Record<FilmOrder, (a: Listed, b: Listed) => number> = {
  edited: (a, b) => b.editedAt - a.editedAt,
  name: (a, b) => byName.compare(a.name, b.name),
  pages: (a, b) => pagesOf(b) - pagesOf(a),
  // The soonest first, then the films without one.
  deadline: (a, b) => (a.deadline || '9999').localeCompare(b.deadline || '9999'),
  created: (a, b) => b.createdAt - a.createdAt,
};

/** Every word you've typed has to be somewhere in what's known about the film. */
export function sortFilms<Film extends Listed>(films: Film[], search: string, order: FilmOrder): Film[] {
  const wanted = search.toLowerCase().split(/\s+/).filter(Boolean);
  const matches = ({ name, logline, genre, status, scripts }: Film) => {
    const words = [name, logline, genre, status, ...scripts.map((script) => script.name)].join('\n').toLowerCase();
    return wanted.every((word) => words.includes(word));
  };
  return films.filter(matches).sort((a, b) => orders[order](a, b) || orders.edited(a, b) || byName.compare(a.name, b.name));
}
