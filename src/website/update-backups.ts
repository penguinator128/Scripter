import { checkParts, FilmFileError } from '../shared/film/file';
import { titleFor } from '../shared/film/names';
import { type Preferences, readPreferences } from '../shared/preferences';
import { setsToRemove } from '../shared/updates/keep';
import type { BackedUpFilm, BackupSet, BringBackAnswer, Wanted } from '../shared/updates/state';
import { explain } from './explain';
import type { Tab } from './films-here';
import type { FilmRecord, Library, SetRecord } from './library';
import { claimFilm } from './locks';
import { changeSettings, settingsText } from './settings';
import { clearNote } from './unsaved';
import { bringBackWriting, writingText } from './writing';

const nameFor = ({ index, name }: FilmRecord) => titleFor(index.title, name);

const describe = ({ films, settings, added: _added, writing: _writing, ...about }: SetRecord): BackupSet => ({
  ...about, films: films.length, hasSettings: settings !== null, missed: [],
});

/** Copies of every film and your settings, kept in this browser from before each newer version of the website. */
export class UpdateBackups {
  constructor(
    private readonly library: Library,
    private readonly tab: Pick<Tab, 'inTurn' | 'isOpen' | 'tidy'>,
  ) {}

  /** The newest first. */
  async list(): Promise<BackupSet[]> {
    return (await this.library.sets()).map(describe);
  }

  make(version: string | null, before: string): Promise<BackupSet> {
    return this.tab.inTurn(async () => {
      const set = await this.library.makeSet({ version, before, settings: settingsText(), writing: writingText() });
      await this.#removeOld();
      return describe(set);
    });
  }

  remove(key: string): Promise<void> {
    return this.library.removeSet(key);
  }

  async lookIn(key: string): Promise<BackedUpFilm[]> {
    const found: BackedUpFilm[] = [];
    for (const film of (await this.#find(key)).films) {
      found.push({ file: film.id, name: nameFor(film), editedAt: film.index.editedAt || film.savedAt, now: await this.#compare(film) });
    }
    return found;
  }

  /** Puts back what you've chosen. Whatever that changes is kept in a set of its own first. */
  bringBack(key: string, wanted: Wanted, version: string): Promise<BringBackAnswer> {
    return this.#changeFilms(async () => {
      const set = await this.#find(key);
      const chosen = set.films.filter(({ id }) => wanted.films.includes(id));
      const different: FilmRecord[] = [];
      for (const film of chosen) {
        if ((await this.#compare(film)) !== 'same') different.push({ ...film, name: await this.library.freeName(film.name, film.id) });
      }
      const settings = wanted.settings ? set.settings : null;
      const { mine, others, release } = await this.#claim(different);
      try {
        const isChange = settings !== null || mine.length > 0;
        const about = { version, before: null, settings: settings === null ? null : settingsText() };
        const kept = isChange ? await this.library.bringBack(set, mine, about) : null;
        for (const { id } of mine) clearNote(id, Infinity);
        const missed = others.map(nameFor);
        const films = chosen.map(nameFor).filter((name) => !missed.includes(name));
        return { kind: 'done', films, missed, settings: settings === null ? null : useSettings(set), undo: kept?.key ?? null };
      } finally {
        release();
      }
    });
  }

  /** Puts everything back how it was before `bringBack`. */
  undo(key: string): Promise<BringBackAnswer> {
    return this.#changeFilms(async () => {
      const set = await this.#find(key);
      const added = (await this.library.films()).filter(({ id }) => set.added.includes(id));
      const { mine, others, release } = await this.#claim([...set.films, ...added]);
      try {
        const isMine = new Set(mine.map(({ id }) => id));
        await this.library.undoBringBack({ ...set, films: set.films.filter(({ id }) => isMine.has(id)), added: set.added.filter((id) => isMine.has(id)) });
        for (const id of isMine) clearNote(id, Infinity);
        return { kind: 'done', films: mine.map(nameFor), missed: others.map(nameFor), settings: set.settings === null ? null : useSettings(set), undo: null };
      } finally {
        release();
      }
    });
  }

  async #changeFilms(work: () => Promise<BringBackAnswer>): Promise<BringBackAnswer> {
    try {
      const answer = await this.tab.inTurn(work);
      await this.#removeOld();
      return answer;
    } catch (error) {
      return { kind: 'problem', message: explain(error) };
    }
  }

  async #find(key: string): Promise<SetRecord> {
    const set = (await this.library.sets()).find((one) => one.key === key);
    if (!set) throw new FilmFileError('That backup is no longer there.');
    return set;
  }

  /** How the film that's here now compares with one in a backup. */
  async #compare({ id, index }: FilmRecord): Promise<BackedUpFilm['now']> {
    const found = await this.library.read(id);
    if (!found) return 'gone';
    try {
      checkParts(found.parts);
    } catch {
      return 'damaged';
    }
    return found.record.index.revision === index.revision ? 'same' : 'changed';
  }

  /** Makes sure films aren't open anywhere. Any that are get left alone. */
  async #claim(films: FilmRecord[]): Promise<{ mine: FilmRecord[]; others: FilmRecord[]; release: () => void }> {
    const releases = await Promise.all(films.map(({ id }) => (this.tab.isOpen(id) ? null : claimFilm(id, 0))));
    return {
      mine: films.filter((_, index) => releases[index]),
      others: films.filter((_, index) => !releases[index]),
      release: () => releases.forEach((release) => release?.()),
    };
  }

  async #removeOld(): Promise<void> {
    for (const { key } of setsToRemove(await this.list(), Infinity)) await this.library.removeSet(key);
    void this.tab.tidy();
  }
}

function useSettings({ settings, writing }: SetRecord): Preferences {
  if (writing) bringBackWriting(writing);
  return changeSettings(readPreferences(JSON.parse(settings!)));
}
