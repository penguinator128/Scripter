import { isWebsite } from '../shared/platform';
import type { Typed } from '../shared/script/typed';
import { addWriting, dayOf, nothing, type WritingDays } from '../shared/writing/days';
import { progressOf } from '../shared/writing/goals';
import { reachedText } from '../shared/writing/words';
import type { App } from './app';
import { Store } from './store';

/** A longer pause than this isn't counted as time spent writing. */
const longestPause = 2 * 60_000;
/** How soon what you've written shows, and how soon it's kept. */
const showAfter = 300;
const keepAfter = 3000;

/** What you've written each day, for your goals and your stats. Only this computer keeps it. */
export class Diary {
  readonly days = new Store<WritingDays>({});
  /** Written since the numbers on screen last changed. */
  #new: WritingDays = {};
  /** Shown already, but not kept yet. */
  #unkept: WritingDays = {};
  /** Counts up each time something's kept. */
  #kept = 0;
  #lastEdit = 0;
  #showTimer: ReturnType<typeof setTimeout> | undefined;
  #keepTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(private readonly app: App) {
    // Another tab might have been written in since.
    if (isWebsite) window.addEventListener('focus', () => void this.look());
  }

  /** Reads everything that's been kept. */
  async look(): Promise<void> {
    this.keep();
    const kept = this.#kept;
    const days = await window.bridge.getWriting();
    // Anything kept in the meantime might not be in there.
    if (this.#kept !== kept) return this.look();
    this.days.set(addWriting(days, this.#unkept));
  }

  /** Counts a change to a film, and anything that's just been typed in its script. */
  add(film: string, typed: Typed | null): void {
    const now = Date.now();
    const pause = now - this.#lastEdit;
    this.#lastEdit = now;
    if (!this.app.preferences.value.keepWriting) return;
    const minutes = pause > 0 && pause <= longestPause ? pause / 60_000 : 0;
    if (!typed && minutes === 0) return;
    this.#new = addWriting(this.#new, { [dayOf(now)]: { [film]: { ...nothing, ...typed, minutes } } });
    this.#showTimer ??= setTimeout(() => this.#show(), showAfter);
  }

  #show(): void {
    clearTimeout(this.#showTimer);
    this.#showTimer = undefined;
    if (Object.keys(this.#new).length === 0) return;
    const { goals, showGoals } = this.app.preferences.value;
    const today = dayOf(Date.now());
    const before = progressOf(goals, this.days.value, today);
    this.days.set(addWriting(this.days.value, this.#new));
    this.#unkept = addWriting(this.#unkept, this.#new);
    this.#new = {};
    this.#keepTimer ??= setTimeout(() => this.keep(), keepAfter);
    // Each one's only ever passed once, because what you've written never goes down.
    const reached = progressOf(goals, this.days.value, today).find(({ isReached }, index) => isReached && !before[index]!.isReached);
    if (reached && showGoals) this.app.say(reachedText(reached));
  }

  /** Keeps anything that's waiting. */
  keep(): void {
    this.#show();
    clearTimeout(this.#keepTimer);
    this.#keepTimer = undefined;
    if (Object.keys(this.#unkept).length === 0) return;
    this.#kept++;
    void window.bridge.addWriting(this.#unkept);
    this.#unkept = {};
  }

  async forget(): Promise<void> {
    this.keep();
    await window.bridge.forgetWriting();
    this.days.set({});
  }
}
