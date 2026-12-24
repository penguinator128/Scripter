import { expect } from '@playwright/test';
import { clickMenu, goToRowEnd, linesOnPage, makeProject, newScript, type OpenApp, paste, press, savedScript, test } from '../helpers/app';
import { lineTexts, script, type TestLine } from '../helpers/script';

const bakery: TestLine[] = [
  ['scene', 'INT. BAKERY - NIGHT'], ['action', 'Flour hangs in the light.'],
  ['character', 'ROSE'], ['dialogue', 'Forty one.'], ['parenthetical', '(pause)'], ['dialogue', 'Forty two.'],
  ['shot', 'Mid shot, slow pan along the shelves'], ['action', 'Close on the bell above the door.'],
  ['scene', 'EXT. LANE - DAY'], ['action', 'Rain.'], ['character', 'ROSE'], ['dialogue', 'Hello?'],
];
const words = bakery.map((line) => (line as [string, string])[1]);
const inspector = ({ page }: OpenApp) => page.getByRole('region', { name: 'Inspector', exact: true });
const part = (opened: OpenApp, name: string) => inspector(opened).getByRole('region', { name, exact: true });

test('the Inspector shows all about whatever you click', async ({ openFile }) => {
  const opened = await openFile(makeProject('Bakery', script(bakery)));
  const { page } = opened;
  const line = (text: string) => page.locator('.ProseMirror .line', { hasText: text }).first();

  await line('Flour hangs').click();
  await expect(part(opened, 'Line')).toContainText('Looks right.');
  await expect(part(opened, 'Scene')).toContainText('1. INT. BAKERY - NIGHT');
  await expect(part(opened, 'Scene')).toContainText('About');

  // One click moves (pause) to the far left, and another puts it back.
  await line('(pause)').click();
  await part(opened, 'Line').getByRole('button', { name: 'Move to the Far Left' }).click();
  expect((await linesOnPage(opened)).slice(2, 7)).toEqual(['ROSE', 'Forty one.', '(pause)', 'ROSE', 'Forty two.']);
  await part(opened, 'Line').getByRole('button', { name: 'Move Into the Speech' }).click();
  expect(await linesOnPage(opened)).toEqual(words);

  // Its size is worked out from your words, and it's the same shot as in the shot list.
  await line('Mid shot').click();
  await expect(part(opened, 'Shot 1').getByLabel('Size')).toHaveValue('MS');
  await expect(part(opened, 'Shot 1').getByLabel('Movement')).toHaveValue('slow pan');
  await part(opened, 'Shot 1').getByLabel('Angle').selectOption('Low angle');
  await clickMenu(opened, 'View > Panels > Shot List');
  await expect(page.getByLabel('Angle, shot 1')).toHaveValue('Low angle');
  await page.getByRole('tab', { name: 'Script' }).click();

  // Somebody speaking, then everything they say.
  await line('Forty one').click();
  await expect(part(opened, 'Character')).toContainText('Lines in this scene');
  await part(opened, 'Character').getByRole('button', { name: 'Open Their Page' }).click();
  await part(opened, 'Everything They Say').getByRole('button', { name: 'Hello?' }).click();
  await expect(page.locator('.status-bar')).toContainText('Scene 2');
  await expect(part(opened, 'Scene')).toContainText('2. EXT. LANE - DAY');
  await part(opened, 'Scene').getByRole('button', { name: 'LANE' }).click();
  await expect(part(opened, 'Location')).toContainText('1 scene');

  // Beside the page is the whole script. Then back to the line you were on. On a small screen, the
  // page can be wider than the space it has, so this looks at its left edge first.
  const desk = page.locator('.desk');
  await desk.evaluate((element) => (element.scrollLeft = 0));
  await desk.click({ position: { x: 6, y: 200 } });
  await expect(part(opened, 'Script')).toContainText('Scenes2');
  await inspector(opened).getByRole('button', { name: 'Back to Your Line' }).click();
  await expect(part(opened, 'Line').getByRole('combobox')).toHaveValue('dialogue');
});

test('the Inspector works out what a line is, and a right-click makes it a shot', async ({ openFile }) => {
  const opened = await openFile(makeProject('Bakery', script(bakery)));
  const { page } = opened;
  await page.getByText('Close on the bell').click();
  await expect(part(opened, 'Line')).toContainText('Looks like Shot.');
  await part(opened, 'Line').getByRole('button', { name: 'Make It Shot' }).click();
  await expect(part(opened, 'Shot 2').getByLabel('Size')).toHaveValue('CU');

  // Your words don't change, whatever you choose.
  await page.getByText('Flour hangs').click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Shot Type' }).click();
  await page.getByRole('menuitemradio', { name: /^Wide shot/ }).click();
  await expect(part(opened, 'Shot 1').getByLabel('Size')).toHaveValue('WS');
  expect(await linesOnPage(opened)).toEqual(words);
  await press(opened, 'Mod+Z');
  await press(opened, 'Mod+Z');
  await expect.poll(async () => lineTexts(await savedScript(opened))).toEqual(bakery);
});

test('anything on a node board can be changed in the Inspector', async ({ openFile }) => {
  const opened = await openFile(makeProject('Bakery', script(bakery)));
  const { page } = opened;
  await clickMenu(opened, 'View > Panels > Node Board');
  await page.getByRole('group', { name: 'Scene: EXT. LANE - DAY' }).click();
  await expect(part(opened, 'Node')).toContainText('Scene');
  await part(opened, 'Scene').getByLabel('Synopsis').fill('Rose follows the sound.');
  await expect(page.getByRole('group', { name: 'Scene: EXT. LANE - DAY' })).toContainText('Rose follows the sound.');
});

test('a shot is offered while you type, and “Ms” is asked about once', async ({ openApp }) => {
  const opened = await openApp();
  const { page } = opened;
  await newScript(opened);
  await page.keyboard.type('INT. HALL - DAY');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Slow pan to the door');
  const offer = page.locator('.offer');
  await expect(offer).toContainText('Make this a Shot?');
  await expect(offer).toContainText('Movement: Slow pan');
  await page.keyboard.press('Tab');
  await expect(page.locator('.line').last()).toHaveAttribute('data-type', 'shot');
  await expect(part(opened, 'Shot 1').getByLabel('Movement')).toHaveValue('Slow pan');

  await page.keyboard.press('Enter');
  await page.keyboard.type('Ms Finch waits');
  await expect(offer).toContainText('Is “Ms” a shot type here?');
  await offer.getByRole('button', { name: 'No, It’s a Name' }).click();
  await page.keyboard.type(' by the gate.');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Ms Finch leaves.');
  await expect(offer).toHaveCount(0);
  await expect(page.locator('.line').last()).toHaveAttribute('data-type', 'action');
});

test('checks can be fixed, ignored once or always, and turned off', async ({ openFile }) => {
  const opened = await openFile(
    makeProject('Bakery', script([
      ...bakery, ['character', 'ROS'], ['dialogue', 'Anyone?'], ['action', ''], ['action', 'Sun.'], ['action', ''], ['action', 'The bicycel falls.'],
      ['voiceover', ''], ['dialogue', 'Nobody came.'],
    ])),
  );
  const { page } = opened;
  await clickMenu(opened, 'View > Panels > Checks');
  const checks = page.getByRole('region', { name: 'Checks', exact: true });
  const kind = (name: string) => checks.getByRole('region', { name });

  await kind('Names That Look Alike').getByRole('button', { name: 'Yes, Use ROSE' }).click();
  await expect(kind('Names That Look Alike')).toHaveCount(0);
  expect(await linesOnPage(opened)).not.toContain('ROS');
  await kind('Spelling').getByRole('button', { name: 'bicycle' }).click();
  await expect(page.getByText('The bicycle falls.')).toBeVisible();
  await kind('Missing Details').getByLabel('Who’s speaking').fill('Rose');
  await page.keyboard.press('Enter');
  await expect(kind('Missing Details')).toHaveCount(0);

  const slips = kind('Formatting').locator('.check');
  await expect(slips).toHaveCount(2);
  const ignore = async (choice: string) => {
    await slips.first().getByRole('button', { name: 'Ignore' }).click();
    await page.getByRole('menuitem', { name: choice }).click();
  };
  await ignore('Ignore Just This One');
  await expect(slips).toHaveCount(1);
  await checks.getByRole('button', { name: 'Bring It Back' }).click();
  await expect(slips).toHaveCount(2);
  await ignore('Always Ignore Empty Lines');
  await expect(slips).toHaveCount(0);
  await checks.getByRole('button', { name: 'Bring It Back' }).click();
  await ignore('Turn Off “Formatting”');
  await expect(slips).toHaveCount(0);
  await checks.getByRole('button', { name: 'Turn It On' }).click();
  await expect(slips).toHaveCount(2);
});

const flat = [
  'INT. HARBOUR - DAWN', 'Gulls circle the empty pier.', 'I was nine when the ferry stopped running.', 'We used to wave at it from the wall.',
  '(pause)', 'Mid shot of the ticket window', 'Ms Finch waits.',
];

test('pasted text is worked out for you, and one Undo makes it plain again', async ({ openApp }) => {
  const opened = await openApp();
  const { page } = opened;
  await newScript(opened);
  await paste(opened, flat.join('\n'));

  // The two spoken lines go together, so it only asks once.
  const who = page.getByRole('dialog', { name: 'Who’s speaking?' });
  await expect(who).toContainText(flat[2]!);
  await expect(who).toContainText(flat[3]!);
  await who.getByLabel('Name').fill('Edie');
  await who.getByRole('button', { name: 'Apply' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'No, It’s a Name' }).click();

  const preview = page.getByRole('dialog', { name: 'Format what you pasted' });
  await expect(preview).toBeVisible();
  // Nothing has changed yet, and any line can be put right with a click.
  expect(await linesOnPage(opened)).toEqual(flat);
  await preview.getByLabel('Type of “Mid shot of the ticket window”').selectOption('Action');
  await preview.getByRole('button', { name: 'Apply' }).click();
  await expect.poll(async () => lineTexts(await savedScript(opened, 'Untitled'))).toEqual([
    ['scene', flat[0]], ['action', flat[1]], ['character', 'Edie'], ['dialogue', flat[2]], ['dialogue', flat[3]],
    ['action', '(pause)'], ['action', flat[5]], ['action', flat[6]],
  ]);
  await press(opened, 'Mod+Z');
  expect(await linesOnPage(opened)).toEqual(flat);
  await press(opened, 'Mod+Z');
  expect((await linesOnPage(opened)).join('')).toBe('');
});

test('pasted text can stay plain', async ({ openApp }) => {
  const opened = await openApp();
  const { page } = opened;
  await newScript(opened);
  await paste(opened, 'VO - I sold the boat.\nThe harbour is empty.');
  await page.getByRole('dialog', { name: 'Who’s speaking?' }).getByRole('button', { name: 'Skip all' }).click();
  await page.getByRole('button', { name: 'Leave as Plain Text' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(await linesOnPage(opened)).toEqual(['VO - I sold the boat.', 'The harbour is empty.']);
  // An ordinary sentence just goes in.
  await goToRowEnd(opened);
  await paste(opened, ' Gulls circle.');
  await expect(page.getByText('The harbour is empty. Gulls circle.')).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});
