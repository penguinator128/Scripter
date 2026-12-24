import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from '@playwright/test';
import { layOut } from '../../src/shared/script/layout';
import { schema } from '../../src/shared/script/schema';
import { listTones, placeTones, toneRise } from '../../src/shared/script/tones';
import { clickMenu, linesOnPage, makeProject, newFolder, type OpenApp, placeOf, press, savedScript, saveTo, selectWords, test } from '../helpers/app';
import { readPdf } from '../helpers/read-pdf';
import { script, type TestLine } from '../helpers/script';

const scene = [
  ['scene', 'INT. LIGHTHOUSE - NIGHT'],
  ['action', 'The lamp turns.'],
  ['character', 'INES'],
  ['dialogue', 'We can still fix it. I counted every step.'],
  ['character', 'TOBY'],
  ['dialogue', 'Not tonight.'],
] satisfies TestLine[];
const words = scene.map(([, text]) => text);
const box = ({ page }: OpenApp) => page.getByRole('region', { name: 'Tone', exact: true });
const clickOn = async (opened: OpenApp, text: string) => {
  const { x, y } = await placeOf(opened, text);
  await opened.page.mouse.click(x, y);
};
/** The tone notes that are saved: what they're about, and how it's said. */
const saved = async (opened: OpenApp) => listTones(await savedScript(opened)).map(({ text, above, below }) => [text, above, below]);

test('gives a speech a tone from a small box beside it, above or below, without touching your words', async ({ openFile }) => {
  const opened = await openFile(makeProject('Lighthouse', script(scene)));
  const { page } = opened;
  const notes = page.locator('.tone-note');

  // Somewhere nobody's speaking, there's nothing to offer.
  await clickOn(opened, 'lamp');
  await expect(box(opened)).toBeHidden();

  // A name means everything they say.
  await clickOn(opened, 'TOBY');
  await expect(box(opened)).toContainText('The whole speech');
  await box(opened).getByLabel('Above').fill('worn out');
  await expect(notes).toHaveText(['(worn out)']);
  await box(opened).getByLabel('Below').fill('nearly laughing');
  await expect(notes).toHaveText(['(worn out)', '(nearly laughing)']);
  await page.keyboard.press('Enter');
  await expect(box(opened)).toBeHidden();
  await expect(page.locator('.ProseMirror')).toBeFocused();
  await expect.poll(() => saved(opened)).toEqual([['Not tonight.', 'worn out', 'nearly laughing']]);
  expect(await linesOnPage(opened)).toEqual(words);

  // Selected words can have one too, so it can change partway through.
  await selectWords(opened, 'every step');
  await expect(box(opened).getByRole('button', { name: '“every step”' })).toHaveAttribute('aria-pressed', 'true');
  await box(opened).getByLabel('Above').fill('quieter');
  await expect(notes).toHaveCount(3);
  // Writing puts the box away, and what's typed goes in the script.
  await clickOn(opened, 'still');
  await expect(box(opened)).toBeVisible();
  await page.keyboard.type('x');
  await expect(box(opened)).toBeHidden();
  await press(opened, 'Mod+Z');
  expect(await linesOnPage(opened)).toEqual(words);

  // Clicking a note opens it to change, or to take out. That's one step to undo.
  await page.getByText('(quieter)').click();
  await expect(box(opened).getByLabel('Above')).toBeFocused();
  await expect(box(opened).getByLabel('Above')).toHaveValue('quieter');
  await box(opened).getByRole('button', { name: 'Take this tone note out' }).click();
  await expect(notes).toHaveText(['(worn out)', '(nearly laughing)']);
  await page.keyboard.press('Escape');
  await expect(box(opened)).toBeHidden();
  await press(opened, 'Mod+Z');
  await expect(notes).toHaveCount(3);
  await expect.poll(() => saved(opened)).toHaveLength(2);
});

test('only offers a tone if you’d like it to, and it’s always in the menu', async ({ openFile }) => {
  const opened = await openFile(makeProject('Quiet', script(scene)), { preferences: { offerTones: false } });
  const { page } = opened;
  await clickOn(opened, 'still');
  await expect(page.locator('.status-bar')).toContainText('Scene 1');
  await expect(box(opened)).toBeHidden();
  await clickMenu(opened, 'Format > Tone…');
  await expect(box(opened).getByLabel('Above')).toBeFocused();
  await page.keyboard.type('hopeful');
  await expect(page.locator('.tone-note')).toHaveText(['(hopeful)']);
  await page.keyboard.press('Escape');

  // With the cursor somewhere else, it says where to go.
  await clickOn(opened, 'lamp');
  await clickMenu(opened, 'Format > Tone…');
  await expect(page.locator('.notice')).toContainText('Click in what somebody says first');
});

/** A long script where every speech changes tone somewhere, so some of them cross a page break. */
function longScript() {
  const lines: TestLine[] = [['scene', 'INT. LIGHTHOUSE - NIGHT']];
  for (let n = 1; n <= 26; n++) {
    lines.push(['character', n % 2 ? 'INES' : 'TOBY'], ['dialogue', `Step number ${n} creaks, and the one after it does not. I counted them on the way up and there were more on the way down, which is not how stairs usually work.`]);
  }
  const doc = script(lines);
  const tones: [from: number, to: number, above: string, below: string][] = [
    [0, 21, 'calm', ''], [24, 55, '', 'getting quieter'], [90, 120, 'trying to laugh it off and not quite managing', ''], [60, 75, 'sure', 'less sure'],
  ];
  let speech = 0;
  return doc.type.create(doc.attrs, doc.content.content.map((line) => {
    if (line.attrs.type !== 'dialogue') return line;
    const [from, to, above, below] = tones[speech++ % tones.length]!;
    const text = line.textContent;
    const mark = schema.marks.tone.create({ id: `tone-${speech}`, above, below });
    const parts = [schema.text(text.slice(from, to), [mark]), schema.text(text.slice(to))];
    return line.type.create(line.attrs, from ? [schema.text(text.slice(0, from)), ...parts] : parts);
  }));
}

for (const { zoom, pageView } of [{ zoom: 1, pageView: true }, { zoom: 1.25, pageView: true }, { zoom: 1, pageView: false }]) {
  test(`draws every tone note where the PDF prints it (zoom ${zoom}${pageView ? '' : ', one long page'})`, async ({ openFile }) => {
    const doc = longScript();
    const layout = layOut(doc);
    const expected = placeTones(doc, layout).flatMap(({ page, rows, at }) => rows.map(({ text, x, y }) => ({ page, text, x, y: y - toneRise, row: at.pos })));
    expect(new Set(expected.map(({ page }) => page)).size).toBeGreaterThan(2);
    const { page } = await openFile(makeProject('Stairs', doc), { preferences: { zoom, pageView } });
    await expect(page.locator('.tone-note').first()).toBeVisible({ visible: false });
    await page.evaluate(() => document.fonts.ready);
    const drawn = await page.locator('.tone-note > span').evaluateAll((rows, zoom) => {
      const point = (4 / 3) * zoom;
      const paper = document.querySelector('.page')!;
      const tops = [paper, ...document.querySelectorAll('.page-break-top')].map((one) => one.getBoundingClientRect().top);
      return rows.map((row) => {
        const { left, top } = row.getBoundingClientRect();
        const page = tops.findLastIndex((one) => one <= top);
        return { page: page + 1, text: row.textContent, x: (left - paper.getBoundingClientRect().left) / point, y: (top - tops[page]!) / point };
      });
    }, zoom);
    expect(drawn.map(({ text }) => text).sort()).toEqual(expected.map(({ text }) => text).sort());
    if (pageView) {
      const places = (all: typeof drawn) => all.map(({ page, text, x, y }) => `${page} ${text} ${Math.round(x)} ${Math.round(y)}`).sort();
      expect(places(drawn)).toEqual(places(expected as typeof drawn));
    }
    // Wherever it's drawn, it never covers a word of the script.
    const covered = await page.locator('.tone-note > span').evaluateAll((notes) => {
      const texts = document.createTreeWalker(document.querySelector('.ProseMirror')!, NodeFilter.SHOW_TEXT);
      const words: DOMRect[] = [];
      while (texts.nextNode()) {
        if (texts.currentNode.parentElement!.closest('.tone-note, .page-break')) continue;
        const range = document.createRange();
        range.selectNodeContents(texts.currentNode);
        words.push(...range.getClientRects());
      }
      return notes.filter((note) => {
        const area = note.getBoundingClientRect();
        const middle = (area.top + area.bottom) / 2;
        return words.some(({ left, right, top, bottom }) => left < area.right - 1 && area.left + 1 < right && top + 3 < middle && middle < bottom - 3);
      }).length;
    });
    expect(covered).toBe(0);
  });
}

test('the preview has every space the script does', async ({ openFile }) => {
  const opened = await openFile(makeProject('Spaces', script([['scene', 'INT. HALL - DAY'], ['voiceover', 'NARRATOR'], ['dialogue', 'It rained.']])));
  await clickMenu(opened, 'File > Export PDF…');
  const cue = opened.page.locator('.preview .sheet text', { hasText: '(V.O.)' });
  await expect(cue).toBeVisible();
  // Every letter is the same width, and so are the spaces.
  const { letters, width } = await cue.evaluate((text: SVGTextElement) => ({ letters: text.textContent!.length, width: text.getComputedTextLength() }));
  expect(width / letters).toBeCloseTo(7.2, 1);
});

test('prints tone notes tiny, as parentheticals, or not at all', async ({ openFile }) => {
  const doc = script(scene);
  const said = doc.child(3);
  const marked = said.type.create(said.attrs, [schema.text(said.textContent, [schema.marks.tone.create({ id: 'one', above: 'worn out', below: '' })])]);
  const opened = await openFile(makeProject('Printed', doc.type.create(doc.attrs, doc.content.replaceChild(3, marked))));
  const { page } = opened;
  /** The rows of the script, and how far down each one is. */
  const print = async (choice: string) => {
    await clickMenu(opened, 'File > Export PDF…');
    await page.getByLabel('Tone notes').selectOption(choice);
    const path = join(newFolder(), `${choice}.pdf`);
    await saveTo(opened, path, () => page.getByRole('button', { name: 'Save PDF…' }).click());
    await expect(page.locator('.notice')).toContainText(opened.isWebsite ? 'Printed.pdf' : `${choice}.pdf`);
    const [{ texts } = { texts: [] }] = (await readPdf(readFileSync(path))).pages;
    const last = texts.find(({ text }) => text === 'Not tonight.')!;
    return { note: texts.find(({ text }) => text === '(worn out)'), last: last.y };
  };
  const tiny = await print('Tiny and grey');
  const parentheticals = await print('As parentheticals');
  const none = await print('Left out');
  expect(none.note).toBeUndefined();
  expect(tiny.note).toBeDefined();
  // Tiny ones never move your words. Parentheticals are a row like any other.
  expect(tiny.last).toBe(none.last);
  expect(parentheticals.last).toBeCloseTo(none.last + 12, 1);
});
