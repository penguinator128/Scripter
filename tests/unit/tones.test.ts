import type { Mark, Node } from 'prosemirror-model';
import { expect, test } from 'vitest';
import { makePdf } from '../../src/renderer/export/pdf';
import { exportScript } from '../../src/shared/convert';
import { baseline, characterWidth, layOut, margins, papers, rowHeight } from '../../src/shared/script/layout';
import { newLine, schema, type ScriptSettings } from '../../src/shared/script/schema';
import type { PlacedText, Sheet } from '../../src/shared/print/sheet';
import { makeSheets } from '../../src/shared/script/sheets';
import { inBrackets, listTones, placeTones, toneSize, writeTonesOut } from '../../src/shared/script/tones';
import { columns } from '../../src/shared/script/wrap';
import { fonts } from '../helpers/fonts';
import { readPdf } from '../helpers/read-pdf';
import { lineTexts, script } from '../helpers/script';

const { tone, strong } = { tone: schema.marks.tone, strong: schema.marks.bold };
const whole = { titlePage: false, sceneIds: null };

/** Part of a speech, with any tone it has. */
type Part = string | [text: string, above: string, below?: string];
let last = 0;
const marked = (part: Part, ...more: Mark[]) =>
  typeof part === 'string' ? schema.text(part, more) : schema.text(part[0], [tone.create({ id: `tone-${++last}`, above: part[1], below: part[2] ?? '' }), ...more]);
const speech = (...parts: Part[]): Node => schema.nodes.line.create({ id: `speech-${++last}`, type: 'dialogue' }, parts.map((part) => marked(part)));
const cue = (name: string) => newLine('character', name);
const film = (lines: Node[], settings: Partial<ScriptSettings> = {}) =>
  schema.nodes.doc.create(settings, [newLine('scene', 'INT. LIGHTHOUSE - NIGHT'), newLine('action', 'The lamp turns.'), ...lines]);
const plain = (doc: Node): Node => {
  const lines = doc.content.content.map((line) => (line.type.name === 'line' ? line.type.create(line.attrs, line.textContent ? schema.text(line.textContent) : null) : line));
  return doc.type.create(doc.attrs, lines);
};

const areaOf = ({ x, y, spans, size = 12 }: PlacedText) => {
  const scale = size / 12;
  const width = spans.reduce((total, { text }) => total + columns(text), 0) * characterWidth * scale;
  return { left: x, right: x + width, top: y - baseline * scale, bottom: y + 2.4 * scale };
};
const isTone = ({ size }: PlacedText) => size === toneSize;
/** Every pair of words printed over each other, or off the edge of the paper. */
function overlaps({ texts }: Sheet, width: number): string[] {
  const words = (one: PlacedText) => one.spans.map(({ text }) => text).join('');
  return texts.filter(isTone).flatMap((note) => {
    const area = areaOf(note);
    const others = texts.filter((other) => {
      const its = areaOf(other);
      return other !== note && its.left < area.right && area.left < its.right && its.top < area.bottom && area.top < its.bottom;
    });
    const off = area.left < 18 || area.right > width - 18 ? ['the edge'] : [];
    return [...others.map(words), ...off].map((other) => `${words(note)} over ${other}`);
  });
}

test('prints a tone tiny and in brackets, above the words it starts with', () => {
  const doc = film([cue('MARLOW'), speech('I saw the boat. ', ['It came back.', 'barely a whisper'])]);
  const [note] = placeTones(doc, layOut(doc));
  expect(note).toMatchObject({ side: 'above', page: 1, rows: [{ text: '(barely a whisper)' }], tick: null });
  const said = 'I saw the boat. '.length;
  expect(note!.rows[0]!.x).toBeCloseTo(margins.left + (10 + said) * characterWidth, 5);
  // Its letters end above the row it's about.
  const row = layOut(doc).rowAt(note!.at.pos + 1 + said)!;
  expect(note!.rows[0]!.y).toBeLessThan(margins.top + row.y * rowHeight);
});

test('goes beside the name when it would run into it', () => {
  const doc = film([cue('CAPTAIN HOLLOWAY'), speech(['Turn it off.', 'calm, for now'])]);
  const [note] = placeTones(doc, layOut(doc));
  expect(note!.tick).toBeNull();
  const nameEnds = margins.left + (elementIndent + 'CAPTAIN HOLLOWAY'.length) * characterWidth;
  expect(note!.rows).toHaveLength(1);
  expect(note!.rows[0]!.x).toBeGreaterThan(nameEnds);
  expect(overlaps(makeSheets(doc, whole).sheets[0]!, papers.a4.width)).toEqual([]);
});
const elementIndent = 17.5;

test('can say how a line starts above it, and how it changes below it', () => {
  const doc = film([cue('INES'), speech(['We can still fix it.', 'worn out', 'finding some fight'])]);
  const [above, below] = placeTones(doc, layOut(doc));
  expect([above!.side, below!.side]).toEqual(['above', 'below']);
  expect(above!.rows[0]!.y).toBeLessThan(below!.rows[0]!.y);
  expect(overlaps(makeSheets(doc, whole).sheets[0]!, papers.a4.width)).toEqual([]);
});

test('tucks a note in the middle of a long speech beside the row, with a mark at the word', () => {
  const long = 'Every night I climb the stairs and every night I count them, as if one might have gone. ';
  const doc = film([cue('INES'), speech(long, ['Tonight there was one more.', 'suddenly sure'], ` ${long}`)]);
  const [note] = placeTones(doc, layOut(doc));
  expect(note!.tick).not.toBeNull();
  // The speech is 35 characters wide, and starts 10 in.
  expect(note!.rows[0]!.x).toBeGreaterThanOrEqual(margins.left + 45 * characterWidth);
  expect(overlaps(makeSheets(doc, whole).sheets[0]!, papers.a4.width)).toEqual([]);
});

test('finds the whole of a tone, even with part of it in bold or over two lines', () => {
  const one = tone.create({ id: 'long-one', above: 'teasing', below: '' });
  const inner = tone.create({ id: 'inside', above: '', below: 'serious again' });
  const line = schema.nodes.line.create({ id: 'a', type: 'dialogue' }, [
    schema.text('You ', [one]),
    schema.text('never', [one, strong.create()]),
    schema.text(' asked', [one, inner]),
    schema.text(' me.', [one]),
  ]);
  const next = schema.nodes.line.create({ id: 'b', type: 'dialogue' }, [schema.text('Not once.', [one])]);
  const doc = film([cue('TOBY'), line, newLine('parenthetical', '(sitting)'), next]);
  expect(listTones(doc).map(({ id, text, name }) => [id, text, name])).toEqual([
    ['long-one', 'You never asked me. Not once.', 'TOBY'],
    ['inside', 'asked', 'TOBY'].map((text) => (text === 'asked' ? ' asked' : text)),
  ]);
});

test('never moves a page break, and never prints over anything', () => {
  const says = ['Fine.', 'Because the lamp has to be lit, and somebody has to be here to light it.', 'I counted the ships again and there were more than there should have been, and none of them had their lights on, and not one of them answered when I called. '];
  const tones = ['flat', 'getting quieter', 'trying to laugh it off, and not quite managing', 'cheerful, but watching the door', 'a slow, careful voice for a very bad telephone line'];
  const names = ['AL', 'MARGUERITE', 'THE HARBOUR MASTER’S ELDEST SON', 'KIT'];
  const pick = <T,>(list: T[], seed: number) => list[(seed * 7919 + (seed >> 3)) % list.length]!;
  let checked = 0;
  for (const paper of ['a4', 'letter'] as const) {
    for (const sceneNumbers of [true, false]) {
      const lines: Node[] = [];
      for (let index = 0; index < 90; index++) {
        const said = pick(says, index + 1);
        const middle = said.indexOf(' ', Math.floor(said.length / 2)) + 1 || said.length;
        const parts: Part[] = [
          index % 3 === 0 ? said.slice(0, middle) : [said.slice(0, middle), pick(tones, index), index % 4 === 0 ? pick(tones, index + 2) : ''],
          ...(middle < said.length ? [[said.slice(middle), index % 2 ? pick(tones, index + 1) : '', pick(tones, index + 3)] as Part] : []),
        ];
        if (index % 17 === 5) {
          const side = (name: string) => schema.nodes.dualSide.create(null, [cue(name), speech(...parts)]);
          lines.push(schema.nodes.dual.create(null, [side('AL'), side('KIT')]));
        } else lines.push(cue(pick(names, index)), speech(...parts));
        if (index % 5 === 0) lines.push(newLine('scene', `EXT. ROCKS ${index} - DAWN`));
      }
      const doc = film(lines, { paper, sceneNumbers });
      const layout = layOut(doc);
      expect(layout.breaks).toEqual(layOut(plain(doc)).breaks);
      const { sheets } = makeSheets(doc, whole);
      expect(sheets).toHaveLength(layout.pageCount);
      for (const sheet of sheets) {
        checked += sheet.texts.filter(isTone).length;
        expect(overlaps(sheet, papers[paper].width)).toEqual([]);
      }
    }
  }
  expect(checked).toBeGreaterThan(300);
});

test('the PDF has tiny grey notes, ordinary parentheticals, or none', async () => {
  const doc = film([cue('INES'), speech('The door was open. ', ['It’s never open.', 'slowing down'])]);
  const pdfFor = async (tones?: 'tiny' | 'lines' | 'none') =>
    (await readPdf(await makePdf(makeSheets(doc, { ...whole, tones }), { title: '', author: '', app: 'Test' }, fonts))).pages[0]!;
  const tiny = await pdfFor();
  expect(tiny.texts.some(({ text }) => text === '(slowing down)')).toBe(true);
  expect(tiny.rows.join('\n')).toContain('The door was open. It’s never open.');
  const lines = await pdfFor('lines');
  expect(lines.rows.join('\n')).toContain('The door was open.\n(slowing down)\nIt’s never open.');
  expect((await pdfFor('none')).rows.join('\n')).not.toContain('slowing');
});

test('Final Draft and Fountain get ordinary parentheticals', () => {
  const doc = film([
    cue('INES'),
    speech(['Come in. ', 'polite'], ['I said come in.', '', 'not polite at all']),
    newLine('action', 'He does.'),
  ]);
  const fountain = exportScript(doc, 'fountain');
  expect(fountain).toContain('INES\n(polite)\nCome in. I said come in.\n(not polite at all)\n');
  const fdx = exportScript(doc, 'fdx');
  expect(fdx).toMatch(/Type="Parenthetical"[^]*\(polite\)[^]*Come in\.[^]*\(not polite at all\)/);
  // The script itself stays as it was.
  expect(lineTexts(doc).filter(([type]) => type === 'parenthetical')).toEqual([]);
});

test('writing tones out splits the speech where the tone changes, and keeps the first line’s ID', () => {
  const said = speech('Nothing’s wrong. ', ['Go to bed.', 'softer']);
  const out = writeTonesOut(film([cue('TOBY'), said]));
  expect(lineTexts(out).slice(3)).toEqual([
    ['dialogue', 'Nothing’s wrong.'],
    ['parenthetical', '(softer)'],
    ['dialogue', 'Go to bed.'],
  ]);
  expect(out.child(3).attrs.id).toBe(said.attrs.id);
  expect(new Set(out.content.content.map((line) => line.attrs.id)).size).toBe(out.childCount);
});

test('puts brackets round a note once, however it was typed', () => {
  expect(inBrackets('half asleep')).toBe('(half asleep)');
  expect(inBrackets(' (half  asleep) ')).toBe('(half asleep)');
});

test('a script with no tone notes is exported just as it was', () => {
  const doc = script([['character', 'KIT'], ['dialogue', 'Right.']]);
  expect(writeTonesOut(doc)).toBe(doc);
  expect(placeTones(doc, layOut(doc))).toEqual([]);
});
