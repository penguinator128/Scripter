import { readFile, stat } from 'node:fs/promises';
import { dirname } from 'node:path';
import type { LocalFilm, LocalFilms } from '../../shared/drive/local-films';
import { FilmFileError } from '../../shared/film/file';
import { explain, type FilmStore, ifMissing, nameOf } from './film-store';
import { isInside, type Shelf, type ShelfFilm } from './shelf';
import type { FilmFiles } from './update-backups';

interface Needs {
  store: FilmStore;
  shelf: Shelf;
  /** Your projects folder, and any films you've opened from somewhere else. */
  places: () => { folder: string; others: string[] };
  /** Moves a file to the Bin. */
  bin: (path: string) => Promise<void>;
  /** A file has another name now, or it's gone. */
  onMove: (from: string, to: string | null) => Promise<void>;
}

const isThere = (path: string) => stat(path).then(() => true, () => false);

/** The same films as plain files, whether or not they can be read, for the backups made before an update. */
export function filmFiles({ store, shelf, places, bin, onMove }: Needs): FilmFiles {
  return {
    async list() {
      const { folder, others } = places();
      const { films, problems } = await shelf.list(folder, others, store.known);
      return [
        ...films.map(({ path, changedAt, summary: { id, editedAt } }) => ({ path, id, editedAt: editedAt || changedAt })),
        ...problems.map(({ path, changedAt }) => ({ path, id: null, editedAt: changedAt })),
      ];
    },
    copy: (path, to) => store.copyTo(path, to),
    replace: (path, bytes) => store.overwrite(path, bytes),
    add: (path, bytes) => store.putBack(path, places().folder, bytes),
    async remove(path) {
      await bin(path);
      await onMove(path, null);
    },
  };
}

/** The films on this computer, for Google Drive to keep in step with. */
export function filmsHere({ store, shelf, places, bin, onMove }: Needs): LocalFilms {
  const pathOf = ({ key, name }: LocalFilm): string => {
    const path = shelf.pathFor(key);
    if (!path) throw new FilmFileError(`“${name}” isn’t where it was. It may have been moved or deleted.`);
    return path;
  };
  const describe = (folder: string, isAway: boolean) => ({ key, path, changedAt, summary }: ShelfFilm): LocalFilm => ({
    id: summary.id, key, name: nameOf(path), revision: summary.revision, editedAt: summary.editedAt || changedAt,
    isInFolder: isInside(folder, path), isAway,
  });

  return {
    async list() {
      const { folder, others } = places();
      // If it's on a drive that's been unplugged, nothing's really gone, so nothing should be done about it.
      if (!(await isThere(folder)) && !(await isThere(dirname(folder)))) {
        throw new FilmFileError('Your projects folder can’t be found. If it’s on a drive that isn’t plugged in, plug that in, or choose another folder in Settings.');
      }
      const { films, away } = await shelf.list(folder, others, store.known);
      const written = films.filter(({ path }) => !store.isBlank(path));
      return [...written.map(describe(folder, false)), ...away.map(describe(folder, true))];
    },
    read: (film) => readFile(pathOf(film)).catch(ifMissing),
    async add(name, bytes) {
      const path = await store.add(places().folder, name, bytes);
      return { key: shelf.keyOf(path), name: nameOf(path) };
    },
    replace: (film, bytes) => store.replace(pathOf(film), film.revision, bytes),
    async rename(film, name) {
      const path = pathOf(film);
      const renamed = await store.renameLike(path, name);
      if (!renamed) return null;
      await onMove(path, renamed);
      return { key: shelf.keyOf(renamed), name: nameOf(renamed) };
    },
    backUp: ({ id, name }, bytes) => store.keep(id, name, bytes),
    async remove(film) {
      const path = pathOf(film);
      await bin(path);
      await onMove(path, null);
    },
    explain,
  };
}
