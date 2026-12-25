import { describe, expect, test } from 'vitest';
import { makePdf } from '../../src/renderer/export/pdf';
import { readParagraphs, scriptFrom } from '../../src/shared/convert/read-lines';
import { type Imported, readText } from '../../src/shared/convert/text';
import { readWord } from '../../src/shared/convert/word';
import { compareScripts } from '../../src/shared/script/compare';
import { lineOf, newLine, schema, settingsOf } from '../../src/shared/script/schema';
import { makeSheets } from '../../src/shared/script/sheets';
import { markFromWords } from '../../src/shared/script/watermark';
import { emptyTitlePage } from '../../src/shared/script/title-page';
import { fonts } from '../helpers/fonts';
import { importPdf, linesRead, printFlow, printGrid, wordsRead } from '../helpers/import-pdf';
import { makeWord, paragraph as word, table } from '../helpers/make-word';
import { script, type TestLine } from '../helpers/script';

const details = { title: 'My Film', author: '', app: 'Test' };

describe('PDFs', () => {
  test('a script printed by Scripter comes back the same', async () => {
    const lines = Array.from({ length: 12 }, (_, i): TestLine[] => [
      ['scene', `INT. ROOM ${i} - NIGHT`],
      ['action', `Rain on the window. “Finally” — ${'the office is fine, off and on. '.repeat(3 + (i % 5))}`.trim()],
      ['voiceover', 'Narrator'],
      ['dialogue', `Take ${i}. ${'I kept waiting for the knock. '.repeat(1 + (i % 9))}`.trim()],
      ['character', i % 2 ? 'MAYA' : 'MAN #2 (O.S.)'],
      ['parenthetical', '(quietly, so that nobody else in the room hears it)'],
      ['dialogue', 'Well-known faces, all of them.'],
      ['shot', 'CLOSE ON: THE KEY'],
      ['quote', 'Somebody should have told her.'],
      ['audio', 'A door slams a long way off, and then the whole building seems to hold its breath.'],
      ['subheader', 'LATER'],
      ['transition', 'CUT TO:'],
    ]).flat();
    const doc = script(lines, { sceneNumbers: true, watermark: markFromWords('DRAFT'), titlePage: { ...emptyTitlePage, title: 'The Long Wait', contact: 'me@example.com' } });
    const { dual, dualSide } = schema.nodes;
    const both = dual.create(null, [
      dualSide.create(null, [newLine('character', 'MAYA'), newLine('dialogue', 'You first.')]),
      dualSide.create(null, [newLine('character', 'SAM'), newLine('parenthetical', '(at the same time)'), newLine('dialogue', 'No, you go, really, I insist on it.')]),
    ]);
    const whole = schema.nodes.doc.create(doc.attrs, [...doc.content.content, both]);
    const read = await importPdf(await makePdf(makeSheets(whole, { titlePage: true, sceneIds: null }), details, fonts));
    const back = scriptFrom(read);
    expect(compareScripts(whole, back).changes).toBe(0);
    expect(settingsOf(back)).toMatchObject({ paper: 'a4', sceneNumbers: true, titlePage: { title: 'THE LONG WAIT', contact: 'me@example.com' } });
    // Only the headings that could be something else are worth a look.
    expect(new Set(read.lines.filter(({ confidence }) => confidence !== 'sure').map(({ type }) => type))).toEqual(new Set(['subheader']));
  });

  test('scripts from other apps, with everything that only belongs to the page left out', async () => {
    const title = `







                                 THE KETTLE

                                 Written by

                                 Sam Okafor


                          Based on a true breakfast









               sam@example.com                            Draft 3
               07700 900123                         12 March 2025
`;
    const first = `



               FADE IN:

          1    INT. KITCHEN - MORNING                               1

               A narrow room. Steam climbs the window until the garden
               behind it disappears. A _very_ old kettle rattles on the
               hob.

                                     OTIS (O.S.)
                               (from upstairs, half
                                asleep)
                         Is that the smoke alarm?

                                                               CUT TO:

          2    EXT. GARDEN - CONTINUOUS                             2

               Otis's slippers are on the lawn. Otis isn't.              *

               *Something moves inside one.*                             *

                                     MAYA (V.O.)
                         I want it written down that I was the
                         one who said we should get a cat, and
                         that nobody at all listened to me at
                                     (MORE)
`;
    const second = `
     THE KETTLE - Draft 3                                         2.

          2    CONTINUED:                                           2

                                     MAYA (V.O.) (CONT'D)
                         the time.

                        MAYA                         OTIS
               After you.                 No, please, after you, I
                                          insist.
                  (beat)
               Fine.

               LATER

               Rain. It hasn't stopped since the kettle did, and it isn't
               going to stop now, because the sky has made up its mind and

                                                           (CONTINUED)
`;
    const last = `
     THE KETTLE - Draft 3                                         3.

          2    CONTINUED: (2)                                       2

               there is nobody left to argue with it.

                                     MAYA
                         I made you
                         tea.

                                  THE END
`;
    const read = await importPdf(await printGrid([title, first, second, last], { watermark: 'DRAFT' }));
    expect(linesRead(read)).toEqual([
      'fade: FADE IN:',
      'scene: INT. KITCHEN - MORNING',
      'action: A narrow room. Steam climbs the window until the garden behind it disappears. A _very_ old kettle rattles on the hob.',
      'character: OTIS (O.S.)',
      'parenthetical: (from upstairs, half asleep)',
      'dialogue: Is that the smoke alarm?',
      'transition: CUT TO:',
      'scene: EXT. GARDEN - CONTINUOUS',
      'action: Otis\'s slippers are on the lawn. Otis isn\'t.',
      'action: *Something moves inside one.*',
      'character: MAYA (V.O.)',
      'dialogue: I want it written down that I was the one who said we should get a cat, and that nobody at all listened to me at the time.',
      'left character: MAYA',
      'left dialogue: After you.',
      'left parenthetical: (beat)',
      'left dialogue: Fine.',
      'right character: OTIS',
      'right dialogue: No, please, after you, I insist.',
      'subheader?: LATER',
      'action: Rain. It hasn\'t stopped since the kettle did, and it isn\'t going to stop now, because the sky has made up its mind and there is nobody left to argue with it.',
      'character: MAYA',
      'dialogue: I made you\ntea.',
      'general: THE END',
    ]);
    expect(read).toMatchObject({ paper: 'letter', sceneNumbers: true });
    expect(read.titlePage).toMatchObject({
      title: 'THE KETTLE',
      credits: [{ role: 'written', names: ['Sam Okafor'] }],
      source: 'Based on a true breakfast',
      contact: 'sam@example.com\n07700 900123',
      date: 'Draft 3\n12 March 2025',
    });
    const doc = scriptFrom(read);
    expect(doc.content.content.map(({ type }) => type.name).filter((name) => name === 'dual')).toHaveLength(1);
    const maya = doc.content.content.find((line) => line.textContent === 'MAYA')!;
    expect(lineOf(maya)).toMatchObject({ type: 'character', vo: true });
  });

  test('a heading on the very first row keeps its number, or the page’s number is left out', async () => {
    const page = (heading: string) => `
${heading}

              Rain on a tin roof.`;
    const numbered = page('          4.  INT. SHED - NIGHT                                         4.');
    const beside = page('              INT. SHED - NIGHT                                      12.');
    for (const top of [numbered, beside]) {
      expect(linesRead(await importPdf(await printGrid([top])))).toEqual(['scene: INT. SHED - NIGHT', 'action: Rain on a tin roof.']);
    }
  });

  test('your answers change what a line is, or leave it out', async () => {
    const read = await importPdf(await printGrid(['\n\n\n\n               EXT. PIER - DAY\n\n               THE SEA\n\n               1983\n\n               Nobody.']));
    expect(linesRead(read)).toEqual(['scene: EXT. PIER - DAY', 'subheader?: THE SEA', 'action: 1983', 'action: Nobody.']);
    const [, sea, year] = read.lines;
    expect(sea!.options).toEqual(['subheader', 'shot', 'action']);
    const doc = scriptFrom(read, new Map([[sea!.id, 'shot'], [year!.id, null]]));
    expect(doc.content.content.map((line) => [lineOf(line).type, line.textContent])).toEqual([
      ['scene', 'EXT. PIER - DAY'], ['shot', 'THE SEA'], ['action', 'Nobody.'],
    ]);
  });

  test('scripts laid out in other ways', async () => {
    const numbered = await importPdf(
      await printGrid(
        [
          `



1.   THE BIG FIELD                                         1.

     Corn. More of it than anybody could ever need, all the way.

                           ANA
               I used to be able to see over it. Now
               look. I must have shrunk. Everybody said${'\n'.repeat(47)}                              - 1 -`,
          `



               that I would, and they were right.

                           McCOY
               You came back.

                           Voice on the Radio
               Clear skies all week.

          Dear Ana,
          I hope the boat was not too bad.

     ANGLE ON THE FLAG${'\n'.repeat(41)}                              - 2 -`,
        ],
        { size: [595, 842], shift: 36 },
      ),
    );
    expect(linesRead(numbered)).toEqual([
      'scene: THE BIG FIELD',
      'action: Corn. More of it than anybody could ever need, all the way.',
      'character: ANA',
      'dialogue: I used to be able to see over it. Now look. I must have shrunk. Everybody said that I would, and they were right.',
      'character: McCOY',
      'dialogue: You came back.',
      'character: Voice on the Radio',
      'dialogue: Clear skies all week.',
      'action?: Dear Ana,\nI hope the boat was not too bad.',
      'shot: ANGLE ON THE FLAG',
    ]);
    expect(numbered).toMatchObject({ paper: 'a4', sceneNumbers: true });
  });

  test('scripts typed in a word processor, with names in the middle, set in, or at the edge', async () => {
    const long = 'The bus is almost empty. A man sleeps against the glass with his mouth open, and every time the doors hiss he says somebody’s name without waking up.';
    const said = 'He does this every night. I used to think he was talking to me, and then I worked out that he gets off at the same stop as my brother did.';
    const lines = (isCentred: boolean, left: number) => {
      const speech = (name: string, ...rows: string[]) => [
        { text: name, isCentred, left },
        ...rows.map((text) => ({ text, isCentred, gap: 0, left: isCentred ? 60 : left / 2, width: 330 })),
      ];
      return [
        { text: 'INT. NIGHT BUS - LATE', isBold: true, gap: 2 },
        { text: long },
        ...speech('PRIYA', said),
        { text: 'The driver’s eyes, in the mirror.' },
        ...speech('SMALL BOY', '(waving)', 'Bye, bus.'),
        ...Array.from({ length: 16 }, () => ({ text: long })),
      ];
    };
    const expected = ['INT. NIGHT BUS - LATE', long, 'PRIYA', said, 'The driver’s eyes, in the mirror.', 'SMALL BOY', '(waving)', 'Bye, bus.', ...Array<string>(16).fill(long)];
    const types = ['scene', 'action', 'character', 'dialogue', 'action', 'character', 'parenthetical', 'dialogue', ...Array<string>(16).fill('action')];
    for (const pdf of [printFlow(lines(true, 0), 'TimesRoman', 12), printFlow(lines(false, 150), 'Helvetica', 11), printFlow(lines(false, 0), 'Helvetica', 11)]) {
      const read = await importPdf(await pdf);
      expect(wordsRead(read)).toEqual(expected);
      expect(read.lines.map(({ type }) => type)).toEqual(types);
    }
  });
});

const readFile = (body: string[]) => {
  const found = readWord(makeWord(body))!;
  return { ...found, read: readParagraphs(found.paragraphs, found.title, found.paper ?? 'a4') };
};

describe('Word documents', () => {
  test('a screenplay template says what each line is', () => {
    const { hasLayout, read, paper } = readFile([
      word('The Lighthouse Keeper', { align: 'center' }), word('Written by', { align: 'center' }), word('Ana Ferreira', { align: 'center', pageBreak: true }),
      word('int. lamp room - night', { style: 'Scene Heading' }),
      word('The lamp ~never ~turns. It has turned *every night* for a _hundred_ years.', { style: 'Action' }),
      word('Rosa', { style: 'Character' }), word('(to the lamp)', { style: 'Parenthetical' }), word('You’re slowing down.', { style: 'Dialogue' }),
      word('CUT TO:', { style: 'Transition' }),
    ]);
    expect(hasLayout).toBe(true);
    expect(paper).toBe('a4');
    expect(read.titlePage).toMatchObject({ title: 'The Lighthouse Keeper', credits: [{ role: 'written', names: ['Ana Ferreira'] }] });
    expect(linesRead(read)).toEqual([
      'scene: *INT. LAMP ROOM - NIGHT*',
      'action: The lamp turns. It has turned *every night* for a _hundred_ years.',
      'character: ROSA', 'parenthetical: (to the lamp)', 'dialogue: You’re slowing down.',
      'transition: CUT TO:',
    ]);
    // A heading's already bold, so it isn't made bold again.
    expect(scriptFrom(read).firstChild!.firstChild!.marks).toEqual([]);
  });

  test('tabs, names in the middle, and speeches in one paragraph all say enough', () => {
    const tab = '\t\t\t';
    const expected = [
      'scene: EXT. ROCKS - DAWN', 'action: Gulls.', 'character: ROSA', 'dialogue: Go home.',
      'character: BOAT MAN', 'parenthetical: (shouting)', 'dialogue: Which way is that?', 'action: She points.',
    ];
    const start = [word('EXT. ROCKS - DAWN'), word(''), word('Gulls.'), word('')];
    const end = [word(''), word('She points.')];
    const tabbed = readFile([...start, word(`${tab}\tROSA`), word('\t\tGo home.'), word(''), word(`${tab}\tBOAT MAN`), word(`${tab}(shouting)`), word('\t\tWhich way is that?'), ...end]);
    const middle = { align: 'center' } as const;
    const centred = readFile([
      ...start, word('ROSA', middle), word('Go home.', middle), word('BOAT MAN', { ...middle, before: 240 }), word('(shouting)', middle), word('Which way is that?', middle), ...end,
    ]);
    const joined = readFile([...start, word('ROSA\nGo home.', { left: 20 }), word(''), word('BOAT MAN\n(shouting)\nWhich way is that?', { left: 20 }), ...end]);
    for (const { hasLayout, read } of [tabbed, centred, joined]) {
      expect(hasLayout).toBe(true);
      expect(linesRead(read)).toEqual(expected);
    }
  });

  test('two speeches in a table are dual dialogue', () => {
    const { read } = readFile([
      word('EXT. ROCKS - DAWN', { style: 'Scene Heading' }), word('They shout over each other.', { style: 'Action' }),
      table([word('ROSA'), word('Go home!')], [word('BOAT MAN'), word('(cupping his ear)'), word('What?')]),
      word('Gulls.', { style: 'Action' }),
    ]);
    expect(linesRead(read).slice(2)).toEqual([
      'left character: ROSA', 'left dialogue: Go home!',
      'right character: BOAT MAN', 'right parenthetical: (cupping his ear)', 'right dialogue: What?',
      'action: Gulls.',
    ]);
  });

  test('notes have nothing to go by, and other files aren’t Word documents', () => {
    const { hasLayout, paragraphs } = readFile([word('lighthouse film'), word(''), word('Rosa talks to the lamp.'), word('ROSA: You’re slowing down.')]);
    expect(hasLayout).toBe(false);
    expect(paragraphs.map(({ text, isAfterGap }) => [text, isAfterGap])).toEqual([
      ['lighthouse film', true], ['Rosa talks to the lamp.', true], ['ROSA: You’re slowing down.', false],
    ]);
    expect(readWord(new TextEncoder().encode('Hello'))).toBeNull();
  });
});

describe('text files', () => {
  const typesIn = (read: Imported) => ('doc' in read ? read.doc.content.content.map((line) => [lineOf(line).type, line.textContent]) : linesRead(read.read));

  test('spaces that push each line across say what it is', () => {
    const read = readText(`
               INT. LAMP ROOM - NIGHT

               The lamp turns, and turns, and it
               has never once stopped.

                                   ROSA
                         You’re slowing down, and I
                         don’t like it.
                                                                 12.

                                   ROSA (CONT’D)
                             (beat)
                         Not one bit.

                                                       CUT TO:
`);
    expect(read.kind).toBe('check');
    expect(typesIn(read)).toEqual([
      'scene: INT. LAMP ROOM - NIGHT',
      'action: The lamp turns, and turns, and it has never once stopped.',
      'character: ROSA', 'dialogue: You’re slowing down, and I don’t like it.', 'parenthetical: (beat)', 'dialogue: Not one bit.',
      'transition: CUT TO:',
    ]);
  });

  test('Fountain already says what everything is', () => {
    const read = readText('INT. LAMP ROOM - NIGHT\n\nThe lamp turns.\n\nROSA\nHello.\n');
    expect(read.kind).toBe('script');
    expect(typesIn(read)).toEqual([['scene', 'INT. LAMP ROOM - NIGHT'], ['action', 'The lamp turns.'], ['character', 'ROSA'], ['dialogue', 'Hello.']]);
  });

  test('rough notes keep every word, ready for Cleanup', () => {
    const read = readText('Shot: the lamp\r\nVO - It turns.\r\n\r\n\tROSA: hello\r\n');
    expect(read.kind).toBe('notes');
    expect(typesIn(read)).toEqual([['action', 'Shot: the lamp'], ['action', 'VO - It turns.'], ['action', '        ROSA: hello']]);
    if (read.kind !== 'notes') return;
    expect([...read.spaced]).toEqual([lineOf(read.doc.lastChild!).id]);
  });
});
