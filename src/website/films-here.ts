import type { LocalFilm, LocalFilms } from '../shared/drive/local-films';
import { FilmFileError, packFilm, unpackFilm } from '../shared/film/file';
import { readIndex } from '../shared/film/film';
import { safeFileName } from '../shared/film/names';
import { isBig, type Parts } from '../shared/film/parts';
import { summaryOf } from '../shared/film/summary';
import { explain } from './explain';
import type { FilmRecord, Library } from './library';
import { claimFilm } from './locks';
import { clearNote, readNote } from './unsaved';

export interface Tab {
  /** Lets one thing at a time open a film, or change one that isn't open. */
  inTurn: <Result>(work: () => Promise<Result>) => Promise<Result>;
  /** Whether this tab has a film open. */
  isOpen: (id: string) => boolean;
  /** Puts back the last words from any tabs that closed before they could save them. */
  recover: () => Promise<void>;
  /** Lets old backups go once there are too many. */
  tidy: () => Promise<void>;
}

/** What's kept about a film besides its parts. */
export function detailsOf(parts: Parts): Pick<FilmRecord, 'index' | 'summary' | 'pictures'> {
  const index = readIndex(parts);
  return { index, summary: summaryOf(parts, index), pictures: Object.keys(parts).filter(isBig) };
}

/** The films in this browser, for Google Drive to keep in step with. */
export function filmsHere(library: Library, { inTurn, isOpen, recover, tidy }: Tab): LocalFilms {
  /** Does something to a film that isn't open anywhere. If it is, `otherwise` says what instead. */
  const alone = <Result>(id: string, otherwise: (where: 'here' | 'another tab') => Result, work: () => Promise<Result>): Promise<Result> =>
    inTurn(async () => {
      if (isOpen(id)) return otherwise('here');
      const release = await claimFilm(id, 0);
      if (!release) return otherwise('another tab');
      try {
        return await work();
      } finally {
        release();
      }
    });

  return {
    async list() {
      await recover();
      const films = (await library.films()).filter(({ isNew }) => !isNew);
      return films.map(({ id, name, index: { revision, editedAt }, savedAt }): LocalFilm => ({
        id, key: id, name, revision, editedAt: editedAt || savedAt, isInFolder: true, isAway: false,
      }));
    },
    async read({ id }) {
      const found = await library.read(id);
      return found && packFilm(found.parts);
    },
    add: (wanted, bytes) =>
      inTurn(async () => {
        const parts = unpackFilm(bytes);
        const details = detailsOf(parts);
        const { id, editedAt } = details.index;
        const name = await library.freeName(safeFileName(wanted));
        const now = Date.now();
        const record = { id, name, ...details, createdAt: now, openedAt: 0, savedAt: editedAt || now, isNew: false, copied: null };
        if (!(await library.add(record, parts))) throw new FilmFileError(`“${name}” is in this browser already.`);
        return { key: id, name };
      }),
    async replace({ id, revision }, bytes) {
      const isRight = async () => {
        const record = await library.film(id);
        const note = readNote(id);
        return record?.index.revision === revision && !(note && note.at > record.savedAt) ? record : null;
      };
      if (!(await isRight())) return 'changed';
      return alone<'done' | 'changed' | 'open' | 'busy'>(id, (where) => (where === 'here' ? 'open' : 'busy'), async () => {
        const record = await isRight();
        if (!record) return 'changed';
        const parts = unpackFilm(bytes);
        const details = detailsOf(parts);
        const isDone = await library.replace({ ...record, ...details, savedAt: details.index.editedAt || Date.now() }, parts, revision);
        if (!isDone) return 'changed';
        clearNote(id, Infinity);
        void tidy();
        return 'done';
      });
    },
    rename: ({ id }, wanted) =>
      alone(id, () => null, async () => {
        const record = await library.film(id);
        if (!record) return null;
        const name = await library.freeName(safeFileName(wanted), id);
        await library.write({ ...record, name }, {}, []);
        return { key: id, name };
      }),
    async backUp(film, bytes) {
      await library.keepBackup(film, unpackFilm(bytes));
      void tidy();
    },
    remove: ({ id, name }) =>
      alone(
        id,
        (where) => {
          throw new FilmFileError(`“${name}” is open ${where === 'here' ? 'here' : 'in another tab or window'}. Close it first.`);
        },
        async () => {
          const found = await library.read(id);
          if (found) await library.retire(found.record, found.parts);
          clearNote(id, Infinity);
        },
      ),
    explain,
  };
}
