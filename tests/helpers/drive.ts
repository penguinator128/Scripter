import type { OpenApp } from './app';
import { Computer, wordsIn } from './computer';
import type { PretendGoogle } from './google';

/** How it's going, in the top bar or on the first screen. */
export const badge = ({ page }: OpenApp, says = '') => page.locator('.title-row, .home-page > header').getByRole('button', { name: `Google Drive: ${says}` });
/** Picks something from its menu. */
export async function choose(opened: OpenApp, choice: string): Promise<void> {
  await badge(opened).click();
  await opened.page.getByRole('menu', { name: 'Google Drive' }).getByRole('menuitem', { name: choice }).or(opened.page.getByRole('menuitemradio', { name: choice })).click();
}
export const syncNow = (opened: OpenApp) => choose(opened, 'Sync Now');
/** What's in Google Drive, by the name of each file. */
export const inDrive = (google: PretendGoogle) => Object.fromEntries(google.films.map((file) => [file.name, wordsIn(google.latest(file))]));

/** Another computer that's signed in already, with some films. */
export async function otherComputer(google: PretendGoogle, films: Record<string, string>): Promise<Computer> {
  const computer = new Computer(google, 'Windows PC');
  for (const [name, words] of Object.entries(films)) computer.write(name, words, { id: name.toLowerCase().replaceAll(' ', ''), editedAt: Date.now() - 60_000 });
  return computer.signIn();
}
/** Writes in a film there, and sends it to Google Drive. */
export async function writeThere(computer: Computer, name: string, before: string, after: string): Promise<void> {
  computer.rewrite(name, before, after);
  await computer.sync.sync();
}
