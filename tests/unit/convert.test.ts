import { describe, expect, test } from 'vitest';
import { exportScript, importScript, type ScriptFormat } from '../../src/shared/convert';
import { creditLinesOf, emptyTitlePage } from '../../src/shared/script/title-page';
import { listScenes } from '../../src/shared/script/scenes';
import { lineOf, schema, settingsOf } from '../../src/shared/script/schema';
import { lineTexts, script, type TestLine } from '../helpers/script';

const film: TestLine[] = [
  ['fade', 'FADE IN:'],
  ['scene', 'INT. KITCHEN - NIGHT'],
  ['action', 'Rain on the window. SAM waits.'],
  ['voiceover', 'NARRATOR'],
  ['dialogue', 'I kept waiting for the knock.\nIt never came.'],
  ['character', 'SAM (O.S.)'],
  ['parenthetical', '(quietly)'],
  ['dialogue', 'You came back.'],
  ['quote', 'We do not remember days.'],
  ['subheader', 'LATER'],
  ['note', 'maybe rain here'],
  ['transition', 'CUT TO:'],
  ['scene', 'THE ROOFTOP'],
  ['intercut', 'INTERCUT - PHONE CALL'],
  ['action', 'BANG'],
  ['action', '5 * 3 is_not_a style & <that> is "fine"'],
  { left: [['character', 'ANA'], ['dialogue', 'Go!']], right: [['character', 'BEN'], ['dialogue', 'Wait!']] },
  ['action', 'The end.'],
];

function roundTrip(doc: ReturnType<typeof script>, format: ScriptFormat) {
  const again = importScript(exportScript(doc, format), format)!;
  expect(again).not.toBeNull();
  return again;
}

describe.each(['fdx', 'fountain'] as const)('%s', (format) => {
  test('a script comes back with every scene, name and word', () => {
    const doc = script(film);
    const again = roundTrip(doc, format);
    expect(lineTexts(again)).toEqual(lineTexts(doc));
    const describeScenes = (one: typeof doc) => listScenes(one).map(({ heading, characters }) => ({ heading, characters }));
    expect(describeScenes(again)).toEqual(describeScenes(doc));
    const voices = (one: typeof doc) => {
      const names: boolean[] = [];
      one.descendants((node) => void (node.attrs.type === 'character' && names.push(lineOf(node).vo)));
      return names;
    };
    expect(voices(again)).toEqual(voices(doc));
    // Doing it twice changes nothing more.
    expect(exportScript(again, format)).toBe(exportScript(doc, format));
  });

  test('keeps bold, italic, underline, synopses, scene numbers and the title page', () => {
    const { bold, italic, underline } = schema.marks;
    const line = schema.nodes.line.create({ type: 'action' }, [
      schema.text('A '),
      schema.text('bold', [bold.create()]),
      schema.text(' and '),
      schema.text('both ', [bold.create(), italic.create()]),
      schema.text('then under', [underline.create()]),
      schema.text('.'),
    ]);
    const scene = { synopsis: 'Sam waits.', notes: '', label: null, status: null };
    const heading = schema.nodes.line.create({ type: 'scene', scene }, schema.text('INT. HALL - DAY'));
    const credits = [
      { id: 'a', role: 'written' as const, label: '', names: ['Josh'] },
      { id: 'b', role: 'directed' as const, label: '', names: ['Josh'] },
      { id: 'c', role: 'cinematography' as const, label: '', names: ['Sam', 'Ana'] },
    ];
    const titlePage = { ...emptyTitlePage, title: 'THE KNOCK', credits, contact: 'me@example.com\n0400', date: '1 May 2026', copyright: '© 2026 Josh' };
    const doc = schema.nodes.doc.create({ titlePage }, [heading, line]);
    const again = roundTrip(doc, format);
    const styles = (node: typeof doc) => {
      const parts: string[] = [];
      node.child(1).forEach((part) => {
        const marks = part.marks.map(({ type }) => type.name).join();
        for (const letter of part.text!) if (letter.trim()) parts.push(`${letter} ${marks}`);
      });
      return parts;
    };
    // Fountain can't style a space at the end of a word, so only the letters are compared.
    expect(styles(again)).toEqual(styles(doc));
    expect(again.textContent).toBe(doc.textContent);
    expect(listScenes(again)[0]!.info.synopsis).toBe('Sam waits.');
    const settings = settingsOf(again);
    expect(settings.sceneNumbers).toBe(true);
    expect(settings.titlePage).toMatchObject({ title: 'THE KNOCK', contact: 'me@example.com\n0400', date: '1 May 2026', copyright: '© 2026 Josh' });
    expect(creditLinesOf(settings.titlePage).map(({ text }) => text)).toEqual(['Written and Directed by Josh', 'Cinematography by Sam and Ana']);
  });
});

test('reads Fountain written by hand', () => {
  const text = `Title: Big Fish
Credit: written by
Author: Kim

int. house - day

She waits.
Then runs.

@McAvoy
Hello.
  
Still talking.

STEEL ^
(softly)
At the same time.

.SNIPER SCOPE

> FADE OUT.

BOOM

= a loose synopsis

/* cut this */
~Singing

>THE END<
`;
  const doc = importScript(text, 'fountain')!;
  expect(lineTexts(doc)).toEqual([
    ['scene', 'int. house - day'],
    ['action', 'She waits.\nThen runs.'],
    ['character', 'McAvoy'],
    ['dialogue', 'Hello.\n\nStill talking.'],
    ['character', 'STEEL'],
    ['parenthetical', '(softly)'],
    ['dialogue', 'At the same time.'],
    ['scene', 'SNIPER SCOPE'],
    ['transition', 'FADE OUT.'],
    ['action', 'BOOM'],
    ['action', '~Singing'],
    ['action', 'THE END'],
  ]);
  expect(creditLinesOf(settingsOf(doc).titlePage)[0]!.text).toBe('Written by Kim');
});

test('refuses something that only calls itself Final Draft', () => {
  for (const text of ['', 'hello', '<FinalDraft><Content>', '<html></html>']) expect(importScript(text, 'fdx')).toBeNull();
});
