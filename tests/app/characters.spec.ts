import { expect } from '@playwright/test';
import type { Person, Place } from '../../src/shared/film/people';
import { clickMenu, linesOnPage, makeProject, type OpenApp, press, savedScript, smallPicture, test } from '../helpers/app';
import { script, type TestLine } from '../helpers/script';

const film = [
  ['scene', 'INT. BAKERY - NIGHT'],
  ['voiceover', 'NARRATOR'],
  ['dialogue', 'Bread remembers everything.'],
  ['character', 'ROSE'],
  ['dialogue', 'Forty one.'],
  ['scene', 'EXT. LANE - DAY'],
  ['character', 'ROSE'],
  ['dialogue', 'Hello?'],
  ['character', 'SAM'],
  ['dialogue', 'Over here.'],
] satisfies TestLine[];
const inspector = ({ page }: OpenApp) => page.getByRole('region', { name: 'Inspector', exact: true });
const part = (opened: OpenApp, name: string) => inspector(opened).getByRole('region', { name, exact: true });
const line = ({ page }: OpenApp, text: string) => page.locator('.ProseMirror .line', { hasText: text }).first();
const people = async (opened: OpenApp) => (await savedScript(opened)).attrs.people as Person[];
const openPage = async (opened: OpenApp, name: string) => {
  await opened.page.getByRole('button', { name: /^Characters in this scene/ }).click();
  await opened.page.getByRole('menuitem', { name }).click();
  await expect(part(opened, 'Character').getByLabel('Name')).toHaveValue(name);
};

test('a small button shows who’s in the scene, and opens a page with everything about them', async ({ openFile }) => {
  const opened = await openFile(makeProject('Bakery', script(film)));
  const { page } = opened;
  await line(opened, 'Forty one').click();
  await expect(page.getByRole('button', { name: 'Characters in this scene: 2' })).toBeVisible();
  await openPage(opened, 'ROSE');
  await expect(part(opened, 'Character')).toContainText('2 scenes');

  const written = {
    age: 'Early 40s', actor: 'Mei Tan', voiceActor: 'Jo Bell', description: 'Flour to the elbows.', personality: 'Counts when she’s nervous.',
    ideas: 'A sister?', notes: 'Left-handed.',
  };
  const labels = { age: 'Age', actor: 'Actor', voiceActor: 'Voice actor', description: 'Description', personality: 'Personality', ideas: 'Ideas', notes: 'Notes' };
  for (const [key, text] of Object.entries(written)) await part(opened, 'About Them').getByLabel(labels[key as keyof typeof labels], { exact: true }).fill(text);
  for (const [label, text] of [['Story arc', 'Learns to rest.'], ['Goal', 'Sleep.'], ['Fear', 'Quiet.']] as const) await part(opened, 'Story').getByLabel(label).fill(text);
  await expect.poll(async () => (await people(opened))[0]).toMatchObject({ name: 'ROSE', ...written, arc: 'Learns to rest.', goal: 'Sleep.', fear: 'Quiet.' });

  // Every line they have, to click and go to.
  await expect(part(opened, 'Everything They Say').getByRole('listitem')).toHaveText(['Forty one.', 'Hello?']);
  await part(opened, 'Everything They Say').getByRole('button', { name: 'Hello?' }).click();
  await expect(page.locator('.status-bar')).toContainText('Scene 2');

  // It's one set of information. The Elements list and the Characters panel show the same thing.
  await clickMenu(opened, 'View > Panels > Characters');
  await expect(page.locator('.card')).toHaveCount(3);
  await expect(page.locator('.card', { hasText: 'ROSE' })).toContainText('Mei Tan · Early 40s');
  await clickMenu(opened, 'View > Panels > Elements');
  await expect(page.getByLabel('Description, ROSE')).toHaveValue('Flour to the elbows.');
  await page.getByLabel('Description, ROSE').fill('Flour everywhere.');
  await expect(part(opened, 'About Them').getByLabel('Description')).toHaveValue('Flour everywhere.');
  expect(await linesOnPage(opened)).toEqual(film.map(([, text]) => text));
});

test('a voice is a proper character, and keeps what’s hidden', async ({ openFile }) => {
  const opened = await openFile(makeProject('Voices', script(film)));
  const { page } = opened;
  await line(opened, 'Bread remembers').click();
  await openPage(opened, 'NARRATOR');
  const heard = (name: string) => part(opened, 'Character').getByRole('button', { name, exact: true });
  const description = part(opened, 'About Them').getByLabel('Description');

  // Nobody ever sees them, so the script already says so.
  await expect(heard('Voice Only')).toHaveAttribute('aria-pressed', 'true');
  await expect(description).toBeHidden();
  for (const [label, text] of [['Tone', 'Warm'], ['Accent', 'Welsh'], ['Pace', 'Slow'], ['Volume', 'Low'], ['Voice', 'Like old wood.'], ['Recording notes', 'Close to the microphone.']] as const) {
    await part(opened, 'Voice').getByLabel(label, { exact: true }).fill(text);
  }

  // Both means both.
  await heard('Both').click();
  await expect(part(opened, 'Voice').getByLabel('Accent')).toHaveValue('Welsh');
  await description.fill('A grey apron.');
  await heard('Voice Only').click();
  await expect(description).toBeHidden();
  await expect(part(opened, 'About Them')).toContainText('It’s kept in case you switch back.');
  await heard('On Screen').click();
  await expect(description).toHaveValue('A grey apron.');
  await expect(part(opened, 'Voice')).toBeHidden();
  await expect.poll(async () => (await people(opened))[0]).toMatchObject({ heard: 'screen', accent: 'Welsh', recording: 'Close to the microphone.', description: 'A grey apron.' });

  await part(opened, 'Character').getByRole('button', { name: 'Go by the Script' }).click();
  await expect(heard('Voice Only')).toHaveAttribute('aria-pressed', 'true');

  // The voice notes show at the line too.
  await line(opened, 'Bread remembers').click();
  await expect(part(opened, 'Character')).toContainText('Like old wood.');
  await expect(page.getByRole('button', { name: 'Characters in this scene: 2' })).toBeVisible();
});

test('renames somebody everywhere at once, and asks before making two people one', async ({ openFile }) => {
  const opened = await openFile(makeProject('Names', script(film)));
  const { page } = opened;
  await line(opened, 'Hello').click();
  await openPage(opened, 'ROSE');
  const name = part(opened, 'Character').getByLabel('Name');
  await part(opened, 'About Them').getByLabel('Actor', { exact: true }).fill('Mei Tan');
  await name.fill('Rosalind');
  await name.press('Enter');
  await expect(name).toHaveValue('ROSALIND');
  expect((await linesOnPage(opened)).filter((text) => text === 'ROSALIND')).toHaveLength(2);
  await expect(part(opened, 'About Them').getByLabel('Actor', { exact: true })).toHaveValue('Mei Tan');
  await page.locator('.notice').getByRole('button', { name: 'Undo' }).click();
  expect(await linesOnPage(opened)).toEqual(film.map(([, text]) => text));

  await openPage(opened, 'SAM');
  await name.fill('ROSE');
  await name.press('Enter');
  await expect(page.getByRole('dialog')).toContainText('“ROSE” is already in your film');
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();
  expect(await linesOnPage(opened)).toContain('SAM');
});

test('adds boxes of your own, and people who haven’t spoken yet', async ({ openFile }) => {
  const opened = await openFile(makeProject('Boxes', script(film)), { staysOnFilmPage: true });
  const { page } = opened;
  // There's a way in from the film's own page.
  await page.locator('.film-start').getByRole('button', { name: 'Characters' }).click();
  await page.locator('.card', { hasText: 'SAM' }).click();
  await part(opened, 'Your Own Boxes').getByRole('button', { name: '+ Add a Box…' }).click();
  await page.getByRole('dialog').getByLabel('Name').fill('Favourite song');
  await page.keyboard.press('Enter');
  await part(opened, 'Your Own Boxes').getByLabel('Favourite song', { exact: true }).fill('Anything slow');
  await page.locator('.card', { hasText: 'ROSE' }).click();
  await expect(part(opened, 'Your Own Boxes').getByLabel('Favourite song', { exact: true })).toHaveValue('');

  await page.getByLabel('Add a character').fill('Uncle Bo (V.O.)');
  await page.keyboard.press('Enter');
  await expect(part(opened, 'Character').getByLabel('Name')).toHaveValue('UNCLE BO');
  await expect(part(opened, 'Character').getByRole('button', { name: 'Voice Only' })).toHaveAttribute('aria-pressed', 'true');
  await expect(part(opened, 'Character')).toContainText('They aren’t in this script yet.');
  await expect(page.locator('.cast h4')).toHaveText('Not in This Script');
  await part(opened, 'Relationships').getByLabel('Connect them to').selectOption('ROSE');
  await part(opened, 'Relationships').getByLabel('How they’re connected to ROSE').fill('Taught her to bake');
  await part(opened, 'Relationships').getByRole('button', { name: 'ROSE', exact: true }).click();
  await expect(part(opened, 'Relationships').getByLabel('How they’re connected to UNCLE BO')).toHaveValue('Taught her to bake');
  await expect.poll(async () => (await savedScript(opened)).attrs.relationships[0]?.label).toBe('Taught her to bake');

  await page.locator('.card', { hasText: 'UNCLE BO' }).click();
  await part(opened, 'Character').getByRole('button', { name: 'Delete Character' }).click();
  await expect(page.locator('.card')).toHaveCount(3);
  await press(opened, 'Mod+Z');
  await expect(page.locator('.card', { hasText: 'UNCLE BO' })).toBeVisible();
});

test('a page for every location, with what it’s really like', async ({ openFile }) => {
  const opened = await openFile(makeProject('Places', script(film)));
  const { page } = opened;
  await clickMenu(opened, 'View > Panels > Characters');
  await page.locator('.cast').getByRole('button', { name: 'Locations', exact: true }).click();
  await expect(page.locator('.card')).toHaveCount(2);
  await page.locator('.card', { hasText: 'LANE' }).click();
  const location = part(opened, 'Location');
  await expect(location.getByRole('button', { name: 'Exterior' })).toHaveAttribute('aria-pressed', 'true');
  await location.getByLabel('Address').fill('12 Mill Lane');
  await location.getByLabel('Notes').fill('Noisy on bin day.');
  for (const [label, text] of [['Power', 'None'], ['Sound', 'Birds'], ['Light', 'Best before ten'], ['Permission', 'Ask next door']] as const) await part(opened, 'Filming There').getByLabel(label).fill(text);
  await expect(location).toContainText('1 scene');

  // Photos, in the order you add them.
  await location.locator('input[type=file]').setInputFiles(await smallPicture(opened, 'lane.png'));
  await expect(location.getByRole('button', { name: 'Photo 1, LANE' })).toBeVisible();
  await location.getByRole('button', { name: 'Photo 1, LANE' }).click();
  await expect(page.getByRole('dialog')).toContainText('LANE');
  await page.keyboard.press('Escape');
  const places = async () => (await savedScript(opened)).attrs.places as Place[];
  await expect.poll(async () => (await places())[0]).toMatchObject({ name: 'LANE', address: '12 Mill Lane', sound: 'Birds', light: 'Best before ten', permission: 'Ask next door' });
  await expect.poll(async () => (await places())[0]!.pictures).toHaveLength(1);

  // A file that isn't really a picture says so, and changes nothing.
  await location.locator('input[type=file]').setInputFiles({ name: 'broken.png', mimeType: 'image/png', buffer: Buffer.from('nope') });
  await expect(page.locator('.notice')).toContainText('That picture couldn’t be read.');
  await expect(location.locator('.photos img')).toHaveCount(1);

  // Who's there, and back to them.
  await location.getByRole('button', { name: 'SAM' }).click();
  await expect(part(opened, 'Character').getByLabel('Name')).toHaveValue('SAM');

  // A place you're only thinking about.
  await page.getByLabel('Add a location').fill('The old mill');
  await page.keyboard.press('Enter');
  await expect(part(opened, 'Location').getByLabel('Name')).toHaveValue('THE OLD MILL');
  await expect(page.locator('.card')).toHaveCount(3);
});
