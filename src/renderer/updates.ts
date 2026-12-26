import { productName } from '../../package.json';
import { formatCount } from '../shared/count';
import { isWebsite } from '../shared/platform';
import { joinWithAnd } from '../shared/script/credits';
import { type BackupSet, noUpdate, type UpdateBridge, type Updated, type UpdateState, type Wanted } from '../shared/updates/state';
import type { App } from './app';
import { Store } from './store';

const quoted = (names: string[]) => joinWithAnd(names.map((name) => `“${name}”`));

/** What's being brought back, such as "2 films and your settings". */
export const wantedText = (films: number, settings: boolean): string =>
  [films > 0 && formatCount(films, 'film'), settings && 'your settings'].filter(Boolean).join(' and ');

/** New versions, and the backups made before each one, as the window shows them. */
export class UpdateView {
  readonly state = new Store<UpdateState>(noUpdate);

  constructor(
    private readonly app: App,
    readonly bridge: UpdateBridge,
  ) {
    bridge.onState((state) => {
      this.state.set(state);
      this.#changeOverUnseen();
    });
    document.addEventListener('visibilitychange', () => this.#changeOverUnseen());
  }

  /** Shows the Updates section of Settings. */
  show(): void {
    const { dialog, session } = this.app;
    if (dialog.value && dialog.value.kind !== 'settings') return;
    session.value?.finishTyping();
    dialog.set({ kind: 'settings', section: 'updates' });
  }

  /** Shows it, and asks if there's anything newer. */
  check(): void {
    this.show();
    const { step, isLooking } = this.state.value;
    if (!isLooking && (step === 'idle' || step === 'ready')) void this.bridge.look();
  }

  /** Saves everything, backs it up, and lets the new version in. If it can't, it says why and nothing's changed. */
  async install(): Promise<void> {
    const { app } = this;
    app.sendPreferences();
    if (!(await app.canLeave())) return;
    const missed = await this.#install(false);
    if (missed.length === 0) return;
    const isOne = missed.length === 1;
    const choice = await app.ask({
      title: 'Not everything could be backed up',
      text: `${quoted(missed)} couldn’t be copied, so ${isOne ? 'it isn’t' : 'they aren’t'} in the backup. If ${isOne ? 'it’s' : 'they’re'} kept online, such as in iCloud Drive, opening ${isOne ? 'it' : 'them'} first usually helps.`,
      choices: [['later', 'Not Now'], ['now', `Update Without ${isOne ? 'It' : 'Them'}`]],
      onCancel: 'later',
    });
    if (choice === 'now') await this.#install(true);
  }

  /** Gives back the names of any films that couldn't be copied, and then it hasn't started. */
  async #install(withoutMissed: boolean): Promise<string[]> {
    const { body } = document;
    // Nothing you type or click can go astray from here on.
    body.inert = true;
    this.app.diary.keep();
    const answer = await this.bridge.install(this.app.view.value, withoutMissed).catch(() => null);
    if (answer?.kind === 'leaving') return [];
    body.inert = false;
    if (answer?.kind === 'missed') return answer.films;
    this.show();
    return [];
  }

  /**
   * The website changes over by itself when nobody's looking and nothing's open. It's never while a film
   * is, and "Not Now" leaves it until the next time you open the website.
   */
  #changeOverUnseen(): void {
    if (!isWebsite || document.visibilityState !== 'hidden' || !this.app.isIdle) return;
    const { newer, step } = this.state.value;
    if (step === 'ready' && newer!.id !== this.app.preferences.value.updateSeen) void this.bridge.install('film', true);
  }

  /** Says which version you have now, once a new one's gone in. */
  tell({ from, isDone, problem }: Updated): void {
    const { version } = this.app.info;
    const more = { name: 'What’s New', run: () => this.show() };
    if (!isDone) return this.app.say(`The update didn’t finish, so you still have version ${version}. Nothing’s been lost.`, { ...more, name: 'Updates' });
    const text = from === version ? `${productName} has been updated.` : `You have ${productName} ${version} now.`;
    this.app.say(problem ? `${text} Your films couldn’t be backed up first. ${problem}` : text, more);
  }

  /** Puts back what you've chosen from a backup, and offers to undo it. Whatever's open is saved and closed first. */
  async bringBack({ key }: BackupSet, wanted: Wanted): Promise<void> {
    const { app } = this;
    app.dialog.set(null);
    app.sendPreferences();
    await app.goHome();
    if (app.session.value) return;
    const answer = await this.#putBack(() => this.bridge.bringBack(key, wanted));
    if (answer?.kind !== 'done') return;
    const { films, settings, missed, undo } = answer;
    const back = wantedText(films.length, settings !== null);
    const text = [back && `Brought back ${back}.`, missed.length > 0 && `${quoted(missed)} couldn’t be brought back.`].filter(Boolean).join(' ');
    app.say(text, undo ? { name: 'Undo', run: () => void this.#undo(undo) } : undefined);
  }

  async #undo(undo: string): Promise<void> {
    const { app } = this;
    app.sendPreferences();
    await app.goHome();
    if (app.session.value) return;
    const answer = await this.#putBack(() => this.bridge.undoBringBack(undo));
    if (answer?.kind !== 'done') return;
    const { missed } = answer;
    app.say(missed.length === 0 ? 'Everything’s back how it was.' : `${quoted(missed)} couldn’t be put back. The backup’s still in Settings › Updates.`);
  }

  /** Nothing can be opened while films are being put back. */
  async #putBack(work: () => ReturnType<UpdateBridge['bringBack']>) {
    const { app } = this;
    document.body.inert = true;
    const answer = await work().catch(() => null).finally(() => (document.body.inert = false));
    if (answer?.kind === 'done' && answer.settings) {
      app.takePreferences(answer.settings);
      void app.diary.look();
    }
    await app.refreshHome();
    if (answer?.kind !== 'done') {
      app.dialog.set({ kind: 'message', title: 'That didn’t work', text: `${answer?.message ?? 'Something went wrong.'} Your films are still how they were.` });
    }
    return answer;
  }
}
