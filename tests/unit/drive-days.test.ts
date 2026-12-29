import { afterEach, expect, test } from 'vitest';
import { lookInside } from '../../src/shared/film/file';
import { Computer, wordsIn } from '../helpers/computer';
import { PretendGoogle } from '../helpers/google';

// Three computers, a slow Google, and people doing things in any order: writing, renaming, deleting,
// losing the internet, and choosing between versions. Whatever happens, no words can ever be lost, and
// once everyone's back online, every computer has the same films. DAYS=500 tries more of them.

const days = Number(process.env.DAYS ?? 24);
const first = Number(process.env.FIRST_DAY ?? 1);

/** The same numbers each time for the same day, so one that goes wrong can be looked at again. */
function chances(seed: number) {
  const next = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let mixed = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32;
  };
  return { next, is: (odds: number) => next() < odds, pick: <One>(list: readonly One[]): One => list[Math.floor(next() * list.length)]! };
}

const aMoment = () => new Promise((resolve) => setImmediate(resolve));

class Day {
  readonly google = new PretendGoogle();
  readonly computers = ['Mac', 'Windows PC', 'Website'].map((device) => new Computer(this.google, device));
  readonly diary: string[] = [];
  /** What each version was written on top of. */
  readonly #madeFrom = new Map<string, string | null>();
  readonly #chance: ReturnType<typeof chances>;
  #running: Promise<unknown>[] = [];
  #isRough = true;
  #count = 0;

  constructor(seed: number) {
    this.#chance = chances(seed);
    const { next, is } = this.#chance;
    const answer = this.google.answer.bind(this.google);
    const lists: (typeof this.google.oldList)[] = [];
    this.google.answer = async (asked) => {
      for (let waits = Math.floor(next() * 4); waits > 0; waits--) await aMoment();
      if (this.#isRough && is(0.03)) return null;
      if (this.#isRough && asked.method === 'GET' && asked.url.includes('/files?')) {
        // Its list can be a little behind.
        lists.push(structuredClone([...this.google.files.values()]));
        this.google.oldList = is(0.25) ? lists.at(-1 - Math.floor(next() * 3)) ?? null : null;
      }
      const result = answer(asked);
      this.google.oldList = null;
      return result;
    };
  }

  async live(): Promise<void> {
    for (const computer of this.computers) while (!computer.sync.state.account) await computer.signIn().catch(() => {});
    for (let hour = 0; hour < 50; hour++) {
      this.#doSomething(this.#chance.pick(this.computers));
      if (this.#chance.is(0.4)) await this.#settleDown();
      else if (this.#chance.is(0.5)) await aMoment();
    }
    await this.#settleDown();
    await this.#end();
  }

  #doSomething(computer: Computer): void {
    const { is, next, pick } = this.#chance;
    const files = [...computer.files];
    const what = next();
    const write = (name: string, from: string | null, isInFolder = true) => {
      const words = `words ${++this.#count}`;
      this.#madeFrom.set(words, from);
      this.diary.push(`${computer.device} writes ${words} in ${name}, on top of ${from}`);
      return computer.write(name, words, { isInFolder });
    };
    if (files.length === 0 || (what < 0.12 && files.length < 4)) return void write(`Film ${this.#count}`, null, is(0.85));
    const [key, { name, bytes }] = pick(files);
    const isOpen = computer.open === key;
    const say = (words: string) => this.diary.push(`${computer.device} ${words} ${name}`);
    if (what < 0.45) {
      write(name, wordsIn(bytes));
      const { id, revision } = lookInside(computer.files.get(key)!.bytes);
      if (isOpen) computer.sync.saved({ id, key, revision, size: 100 }, true);
    } else if (what < 0.5 && !isOpen) {
      say('renames');
      computer.rename(name, `${name}!`);
    } else if (what < 0.54 && !isOpen) {
      say('deletes');
      computer.delete(name, is(0.4));
    } else if (what < 0.6) {
      computer.isOnline = !computer.isOnline;
    } else if (what < 0.66) {
      if (computer.open) computer.close();
      else computer.open = key;
    } else if (what < 0.72) {
      if (computer.sync.state.films.some((film) => film.key === computer.open && film.status === 'newer')) this.#running.push(computer.takeNewer());
    } else if (what < 0.8) {
      this.#running.push(this.#answer(computer));
    } else {
      this.#running.push(computer.sync.sync());
    }
  }

  /** Answers one of a computer's questions, any way at all. */
  async #answer(computer: Computer, isGentle = false): Promise<void> {
    const { pick } = this.#chance;
    const film = computer.sync.state.films.find(({ trouble }) => trouble?.kind === 'conflict' || trouble?.kind === 'deleted');
    if (!film || computer.open === film.key) return;
    const { trouble } = film;
    const answer = trouble?.kind === 'conflict'
      ? isGentle ? 'there' : pick(['here', 'there', 'both'] as const)
      : isGentle ? 'put-back' : pick(['put-back', 'keep-here', 'remove-here'] as const);
    this.diary.push(`${computer.device} chooses ${answer} for ${film.name}`);
    await computer.sync.settle(film.id, answer, trouble?.kind === 'conflict' ? trouble.version : undefined);
  }

  async #settleDown(): Promise<void> {
    await Promise.all(this.#running);
    this.#running = [];
    for (const { sync } of this.computers) await sync.sync();
    this.#checkNothingIsLost();
  }

  /** Every version ever written is still somewhere, or something was written on top of it that is. */
  #checkNothingIsLost(): void {
    const somewhere = this.computers.flatMap(({ files, backups, bin }) => [
      ...[...files.values()].map(({ bytes }) => wordsIn(bytes)), ...[...backups, ...bin].map(({ words }) => words),
    ]);
    const inDrive = [...this.google.files.values()].filter(({ versions }) => versions.length > 0).map((file) => wordsIn(this.google.latest(file)));
    const safe = new Set<string>();
    for (const words of [...somewhere, ...inDrive]) {
      for (let now: string | null | undefined = words; now && !safe.has(now); now = this.#madeFrom.get(now)) safe.add(now);
    }
    expect([...this.#madeFrom.keys()].filter((words) => !safe.has(words))).toEqual([]);
  }

  /** Everyone comes back online, closes their films and answers every question. */
  async #end(): Promise<void> {
    this.#isRough = false;
    for (const computer of this.computers) {
      computer.isOnline = true;
      if (computer.open) computer.close();
    }
    for (let round = 0; round < 12; round++) {
      for (const computer of this.computers) {
        await computer.sync.sync();
        for (let films = computer.files.size; films > 0; films--) await this.#answer(computer, round > 5);
        await computer.sync.sync();
      }
      // The last one to look could have changed something for the others.
      for (const { sync } of this.computers) await sync.sync();
      if (this.computers.every(({ sync }) => sync.state.status === 'synced')) break;
    }
    this.#checkNothingIsLost();

    const inDrive = this.google.films.map((file) => [lookInside(this.google.latest(file)).id, wordsIn(this.google.latest(file))]);
    const films = Object.fromEntries(inDrive) as Record<string, string>;
    expect(inDrive).toHaveLength(Object.keys(films).length);
    for (const { files, sync } of this.computers) {
      const { status, films: here, elsewhere } = sync.state;
      expect(status).toBe('synced');
      const synced = here.filter((film) => film.status === 'synced');
      expect(synced.map(({ id, key }) => [id, wordsIn(files.get(key)!.bytes)])).toEqual(synced.map(({ id }) => [id, films[id]]));
      const known = [...here, ...elsewhere].map(({ id }) => id);
      expect(known).toHaveLength(new Set(known).size);
      expect(Object.keys(films).filter((id) => !known.includes(id))).toEqual([]);
    }
  }
}

let day: Day | null = null;
afterEach(({ task }) => {
  for (const { sync } of day?.computers ?? []) sync.signOut();
  if (task.result?.state === 'fail') console.error(day!.diary.join('\n'));
});

test.each(Array.from({ length: days }, (_, index) => first + index))('day %i', async (seed) => {
  day = new Day(seed);
  await day.live();
});
