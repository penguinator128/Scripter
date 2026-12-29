import fontkit from '@pdf-lib/fontkit';
import { decodePDFRawStream, PDFDict, PDFDocument, PDFName, PDFRawStream } from 'pdf-lib';
import { expect, test } from 'vitest';
import { type FontStyle, makePdf } from '../../src/renderer/export/pdf';
import { blankSheet } from '../../src/shared/print/sheet';
import { layOut, papers } from '../../src/shared/script/layout';
import { schema } from '../../src/shared/script/schema';
import { emptyTitlePage } from '../../src/shared/script/title-page';
import { makeSheets, scenesWith } from '../../src/shared/script/sheets';
import { fonts } from '../helpers/fonts';
import { readPdf } from '../helpers/read-pdf';
import { pageText, script } from '../helpers/script';

const details = { title: 'My Film', author: 'Someone', app: 'Test' };
const wholeScript = { titlePage: false, sceneIds: null };
const inch = 72;
type Font = ReturnType<typeof fontkit.create>;

test('the PDF has the same words, in the same rows, on the same pages', async () => {
  const doc = script(
    Array.from({ length: 30 }, (_, i) => [
      ['scene', `INT. ROOM ${i} - NIGHT`] as const,
      ['action', `Rain on the window. “Finally” — ${'the office is fine, off and on. '.repeat(3 + (i % 5))}`] as const,
      ['voiceover', 'Narrator'] as const,
      ['dialogue', `Take ${i}. ${'I kept waiting for the knock. '.repeat(1 + (i % 9))}`] as const,
    ]).flat().map(([type, text]) => [type, text]),
  );
  const layout = layOut(doc);
  const pdf = await readPdf(await makePdf(makeSheets(doc, wholeScript), details, fonts));
  expect(pdf.title).toBe('My Film');
  expect(pdf.pages).toHaveLength(layout.pageCount);
  expect(layout.pageCount).toBeGreaterThan(5);

  const squash = (rows: string[]) => rows.map((row) => row.replace(/\s+/g, ' ').trim()).filter(Boolean);
  pdf.pages.forEach(({ rows, width, height }, index) => {
    expect([width, height]).toEqual([595.28, 841.89]);
    const numbered = index === 0 ? rows : rows.slice(1);
    // Scene numbers sit in both margins, so they're taken off before comparing.
    const printed = squash(numbered).map((row) => row.replace(/^(\d+) (INT\..*) \1$/, '$2'));
    expect(printed).toEqual(squash(pageText(layout, index + 1)));
  });
});

test('puts text in the standard places on the paper', async () => {
  const doc = script([
    ['scene', 'INT. ROOM'],
    ['action', 'ACTION'],
    ['character', 'NAME'],
    ['parenthetical', '(aside)'],
    ['dialogue', 'Speech.'],
    ['transition', 'CUT TO:'],
  ]);
  const { pages } = await readPdf(await makePdf(makeSheets(doc, wholeScript), details, fonts));
  const at = (text: string) => pages[0]!.texts.find((item) => item.text === text)!;
  expect(at('ACTION').x).toBeCloseTo(1.5 * inch, 1);
  expect(at('Speech.').x / inch).toBeCloseTo(2.5, 1);
  expect(at('(aside)').x / inch).toBeCloseTo(3, 1);
  expect(at('NAME').x / inch).toBeCloseTo(3.25, 2);
  expect(at('INT. ROOM').y / inch).toBeCloseTo(1.12, 1);
  expect(pages[0]!.width - at('CUT TO:').x - 7 * 7.2).toBeGreaterThanOrEqual(inch);
});

test('keeps bold, italic and underline', async () => {
  const { bold, italic, underline } = schema.marks;
  const doc = schema.nodes.doc.create(null, [
    schema.nodes.line.create({ id: 'a' }, [
      schema.text('plain '),
      schema.text('strong', [bold.create()]),
      schema.text(' '),
      schema.text('both', [bold.create(), italic.create(), underline.create()]),
    ]),
  ]);
  const { sheets } = makeSheets(doc, wholeScript);
  expect(sheets[0]!.texts[0]!.spans).toMatchObject([
    { text: 'plain ' },
    { text: 'strong', bold: true, italic: false },
    { text: ' ', bold: false },
    { text: 'both', bold: true, italic: true, underline: true },
  ]);
  const { pages } = await readPdf(await makePdf(makeSheets(doc, wholeScript), details, fonts));
  expect(pages[0]!.rows.join()).toMatch(/plain\s+strong\s+both/);
});

test('prints the title page, header and footer, and only when asked', async () => {
  const titlePage = { ...emptyTitlePage, title: 'My Film', credits: [{ id: 'a', role: 'written' as const, label: '', names: ['Someone'] }], contact: 'one@example.com\n0400 000 000' };
  const doc = script([['action', 'Rain.']], { titlePage, header: 'Second draft', footer: 'Please return' });
  const { pages } = await readPdf(
    await makePdf(makeSheets(doc, { titlePage: true, sceneIds: null }), details, fonts),
  );
  expect(pages.map(({ rows }) => rows)).toEqual([
    ['MY FILM', 'Written by Someone', 'one@example.com', '0400 000 000'],
    ['Second draft', 'Rain.', 'Please return'],
  ]);
  expect(makeSheets(doc, wholeScript).sheets).toHaveLength(1);
});

test("prints chosen scenes, or one character's scenes, with their original numbers", async () => {
  const doc = script([
    ['scene', 'INT. ONE'], ['character', 'SAM'], ['dialogue', 'Hi.'],
    ['scene', 'INT. TWO'], ['action', 'Nobody.'],
    ['scene', 'INT. THREE'], ['voiceover', 'Sam'], ['dialogue', 'Bye.'],
  ]);
  const sceneIds = scenesWith(doc, 'SAM').map(({ id }) => id);
  const { pages } = await readPdf(
    await makePdf(makeSheets(doc, { titlePage: false, sceneIds }), details, fonts),
  );
  expect(pages[0]!.rows).toEqual(['1 INT. ONE 1', 'SAM', 'Hi.', '3 INT. THREE 3', 'SAM (V.O.)', 'Bye.']);
});

test('every letter in the file has the same shape as in its font', async () => {
  const styles = Object.keys(fonts) as FontStyle[];
  for (const style of styles) {
    const font = fontkit.create(fonts[style]) as Font;
    // A soft hyphen isn't one, because it's never seen.
    const letters = String.fromCodePoint(...font.characterSet.filter((code) => code > 32 && code < 0x250 && code !== 0xad));
    const isSans = style.startsWith('sans');
    const span = { text: letters, bold: /bold/i.test(style), italic: /italic/i.test(style), underline: false };
    const text = { x: 0, y: 100, spans: [span], ...(isSans && { font: 'sans' as const }) };
    const bytes = await makePdf({ paper: papers.a4, sheets: [{ ...blankSheet(), texts: [text] }] }, details, fonts);

    const pdf = await PDFDocument.load(bytes);
    const file = pdf.context.enumerateIndirectObjects().flatMap(([, object]) => {
      const inside = object instanceof PDFDict ? object.lookup(PDFName.of('FontFile2')) : undefined;
      return inside instanceof PDFRawStream ? [decodePDFRawStream(inside).decode()] : [];
    });
    expect(file).toHaveLength(1);
    const printed = fontkit.create(file[0]!) as Font;
    // They're in the order they're first used, after the empty box for anything that's missing.
    const used = [...new Set([0, ...[...letters].map((letter) => font.glyphForCodePoint(letter.codePointAt(0)!).id)])];
    expect(used.length).toBeGreaterThan(180);
    const wrong = used.filter((id, index) => printed.getGlyph(index).path.toSVG() !== font.getGlyph(id).path.toSVG());
    expect({ style, wrong }).toEqual({ style, wrong: [] });
  }
});
