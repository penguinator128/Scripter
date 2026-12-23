import { describe, expect, test } from 'vitest';
import { formatEighths, layOut, papers } from '../../src/shared/script/layout';
import { wrap } from '../../src/shared/script/wrap';
import { pageText, script, type TestLine } from '../helpers/script';

const rows = (text: string, width: number) => {
  const starts = wrap(text, width);
  return starts.map((start, index) => text.slice(start, starts[index + 1]).trimEnd());
};
/** Action that takes up exactly this many rows. */
const action = (count: number): TestLine => [
  'action',
  Array.from({ length: count }, (_, i) => `Row ${i + 1}`).join('\n'),
];

describe('wrapping', () => {
  test('breaks at spaces, and lets spaces hang over the edge', () => {
    expect(rows('one two three', 7)).toEqual(['one two', 'three']);
    expect(rows('one two     three', 7)).toEqual(['one two', 'three']);
  });
  test('breaks a word only when it is longer than a whole line', () => {
    expect(rows('a abcdefghij', 5)).toEqual(['a', 'abcde', 'fghij']);
  });
  test('breaks after a hyphen, but keeps dashes and quotes with the word before', () => {
    expect(rows('a well-known', 8)).toEqual(['a well-', 'known']);
    expect(rows('I was-"', 6)).toEqual(['I', 'was-"']);
    expect(rows('go--now', 3)).toEqual(['go-', '-', 'now']);
    expect(rows('wait go--now', 9)).toEqual(['wait go--', 'now']);
    expect(rows('wait go--now', 8)).toEqual(['wait', 'go--now']);
    expect(rows('stay—please', 6)).toEqual(['stay—', 'please']);
  });
  test('keeps your own line breaks', () => {
    expect(rows('one\n\ntwo', 20)).toEqual(['one', '', 'two']);
  });
});

test('fits A4 and US Letter between the margins', () => {
  const inch = 72;
  const characterWidth = inch / 10;
  for (const paper of Object.values(papers)) {
    const textWidth = paper.width - 2.5 * inch;
    expect(paper.columns).toBe(Math.floor(textWidth / characterWidth));
    expect(paper.rows).toBe(Math.floor((paper.height - 2 * inch) / 12));
  }
});

test('puts every element in its standard place', () => {
  const layout = layOut(
    script([
      ['scene', 'int. room - night'],
      ['action', 'Rain.'],
      ['voiceover', 'Narrator'],
      ['parenthetical', '(quietly)'],
      ['dialogue', 'I kept waiting for the knock, and it never came.'],
      ['shot', 'quote, gold text on black'],
      ['transition', 'cut to:'],
    ]),
  );
  expect(pageText(layout, 1)).toEqual([
    'INT. ROOM - NIGHT',
    '',
    'Rain.',
    '',
    '                 NARRATOR (V.O.)',
    '               (quietly)',
    '          I kept waiting for the knock, and',
    '          it never came.',
    '',
    'QUOTE, GOLD TEXT ON BLACK',
    '',
    `${' '.repeat(50)}CUT TO:`,
  ]);
});

describe('page breaks', () => {
  test('splits action, leaving at least two rows on each side', () => {
    const layout = layOut(script([action(56), action(4)]));
    expect(layout.breaks).toMatchObject([{ inside: false, emptyRows: 2 }]);
    const split = layOut(script([action(55), action(4)]));
    expect(split.breaks).toMatchObject([{ inside: true, emptyRows: 0 }]);
    expect(pageText(split, 2)).toEqual(['Row 3', 'Row 4']);
  });

  test('never strands a scene heading at the bottom', () => {
    const layout = layOut(script([action(55), ['scene', 'INT. CAR'], ['action', 'Quiet.']]));
    expect(pageText(layout, 2)).toEqual(['INT. CAR', '', 'Quiet.']);
  });

  test('never strands a character name, and never starts a page with a transition', () => {
    const name = layOut(script([action(56), ['character', 'SAM'], ['dialogue', 'Hi.']]));
    expect(pageText(name, 2)).toEqual([`${' '.repeat(17)}SAM`, `${' '.repeat(10)}Hi.`]);
    const transition = layOut(script([action(54), action(3), ['transition', 'CUT TO:']]));
    expect(pageText(transition, 2)[0]).toBe('Row 1');
  });

  test('adds (MORE) and (CONT\'D) when a speech carries over', () => {
    const speech = Array.from({ length: 10 }, (_, i) => `Line ${i + 1}`).join('\n');
    const layout = layOut(script([action(50), ['voiceover', 'Sam'], ['dialogue', speech]]));
    expect(pageText(layout, 1).slice(-3)).toEqual([
      `${' '.repeat(10)}Line 4`,
      `${' '.repeat(10)}Line 5`,
      `${' '.repeat(17)}(MORE)`,
    ]);
    expect(pageText(layout, 2).slice(0, 2)).toEqual([
      `${' '.repeat(17)}SAM (V.O.) (CONT'D)`,
      `${' '.repeat(10)}Line 6`,
    ]);
  });

  test('never loses a row or overfills a page, whatever the lengths', { timeout: 20_000 }, () => {
    for (let seed = 1; seed <= 300; seed++) {
      let state = seed;
      const random = (limit: number) => (state = (state * 48271) % 2147483647) % limit;
      const kinds = ['scene', 'action', 'character', 'parenthetical', 'dialogue', 'transition', 'note', 'shot'] as const;
      let words = 0;
      const lines = Array.from({ length: 80 }, (): TestLine => {
        const text = Array.from({ length: random(random(12) === 0 ? 900 : 40) }, () => `w${words++}`);
        return [kinds[random(kinds.length)]!, text.join(' ')];
      });
      const layout = layOut(script(lines, { printNotes: true, paper: seed % 2 ? 'a4' : 'letter' }));
      const printed: number[] = [];
      for (let page = 1; page <= layout.pageCount; page++) {
        const text = pageText(layout, page);
        expect(text.length).toBeLessThanOrEqual(layout.paper.rows);
        for (const row of text) {
          expect(row.length).toBeLessThanOrEqual(layout.paper.columns);
          if (!row.includes("(CONT'D)")) {
            printed.push(...Array.from(row.matchAll(/w(\d+)/gi), (match) => Number(match[1])));
          }
        }
      }
      expect(printed).toEqual(Array.from({ length: words }, (_, i) => i));
    }
  });
});

test('leaves notes out of the page count unless they are printed', () => {
  const lines: TestLine[] = [action(57), ['note', 'maybe rain here'], ['action', 'Rain.']];
  expect(pageText(layOut(script(lines)), 2)).toEqual(['Rain.']);
  expect(pageText(layOut(script(lines, { printNotes: true })), 2)[0]).toBe('[NOTE]   maybe rain here');
});

test('prints dual dialogue side by side', () => {
  const layout = layOut(
    script([
      {
        left: [['character', 'Sam'], ['dialogue', 'You came back.']],
        right: [['character', 'Alex'], ['parenthetical', '(smiling)'], ['dialogue', 'I did.']],
      },
    ]),
  );
  expect(pageText(layout, 1)).toEqual([
    '       SAM                           ALEX',
    'You came back.                   (smiling)',
    '                              I did.',
  ]);
});

test('prints dual dialogue one after the other when it is taller than a page', () => {
  const long = Array.from({ length: 70 }, (_, i) => `Line ${i}`).join('\n');
  const layout = layOut(
    script([{ left: [['character', 'A'], ['dialogue', long]], right: [['character', 'B'], ['dialogue', 'Yes.']] }]),
  );
  expect(layout.stacked).toEqual([0]);
  expect(pageText(layout, 2)).toContain(`${' '.repeat(10)}Yes.`);
});

test('measures scenes in eighths and knows their pages', () => {
  const doc = script([['scene', 'INT. A'], action(26), ['scene', 'INT. B'], action(40)]);
  const layout = layOut(doc);
  const lengths = [...layout.scenes.values()];
  expect(lengths).toEqual([{ page: 1, eighths: 4 }, { page: 1, eighths: 6 }]);
  expect([1, 8, 11, 16].map(formatEighths)).toEqual(['1/8', '1', '1 3/8', '2']);
});

test('locked pages keep their numbers, and extra ones become 2A', () => {
  const lines: TestLine[] = [action(57), ['action', 'Page two.'], action(55), ['action', 'Page three.']];
  const doc = script(lines);
  const before = layOut(doc);
  expect(before.labels).toEqual(['1', '2', '3']);
  const lockedPages = before.starts;
  const longer = doc.type.create({ ...doc.attrs, lockedPages }, [
    doc.child(0),
    doc.child(1),
    ...script([action(20)]).children,
    ...doc.children.slice(2),
  ]);
  const after = layOut(longer);
  expect(after.labels).toEqual(['1', '2', '2A', '3']);
  expect(pageText(after, 4)).toEqual(['Page three.']);
  const shorter = doc.type.create({ ...doc.attrs, lockedPages }, [action(3), ['action', 'x'] as TestLine].map((line) => script([line]).child(0)).slice(0, 1).concat(doc.children.slice(1)));
  expect(layOut(shorter).labels).toEqual(['1', '2', '3']);
});

test('prints headings in bold, unless you turn that off', () => {
  const headings = (boldHeadings?: boolean) => {
    const page = layOut(script([['scene', 'INT. CAR'], ['subheader', 'LATER'], ['action', 'Rain.']], { boldHeadings })).rowsOn(1);
    return page.flatMap(({ spans }) => spans).filter(({ bold }) => bold).map(({ text }) => text);
  };
  expect(headings()).toEqual(headings(true));
  expect(headings(true)).toEqual(expect.arrayContaining(['INT. CAR', 'LATER']));
  expect(headings(false)).toEqual([]);
});

test('draws a quote in italics inside a box that never splits', () => {
  const layout = layOut(script([action(55), ['quote', 'Be here now.']]));
  const rows = layout.rowsOn(2);
  expect(rows[0]).toMatchObject({ y: 0, column: 0, box: 3 });
  expect(rows[1]).toMatchObject({ y: 1, column: 2, spans: [{ text: 'Be here now.', italic: true }] });
});
