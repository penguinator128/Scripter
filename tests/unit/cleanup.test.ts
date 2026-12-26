import { describe, expect, test } from 'vitest';
import { type Answers, readNotes, type Result, shape } from '../../src/shared/cleanup/cleanup';
import { readShot } from '../../src/shared/cleanup/shot-words';
import { textOfRuns } from '../../src/shared/convert/inline';
import { script, type TestLine } from '../helpers/script';

const clean = (lines: (string | TestLine)[], answers: Record<number, Answers[string]> = {}) => {
  const doc = script(lines.map((line) => (typeof line === 'string' ? ['action', line] : line)));
  const notes = readNotes(doc, 0, doc.content.size);
  const rough = notes.rows.filter(({ type }) => !type);
  return shape(notes, Object.fromEntries(Object.entries(answers).map(([index, answer]) => [rough[Number(index)]!.key, answer])));
};
const show = ({ lines, finding }: Result) => [
  finding.confidence,
  ...lines.map(({ type, vo, runs }) => `${type}${vo ? ' vo' : ''}: ${textOfRuns(runs)}`),
];
const one = (text: string, before: TestLine[] = []) => show(clean([...before, text]).at(-1)!);

describe('one line at a time', () => {
  test.each([
    ['INT. HOUSE - DAY', ['sure', 'scene: INT. HOUSE - DAY']],
    ['ext. park', ['sure', 'scene: ext. park']],
    ['int kitchen - night', ['likely', 'scene: int kitchen - night']],
    ['VO - I kept waiting.', ['sure', 'character vo: ', 'dialogue: I kept waiting.']],
    ['V.O.: I waited', ['sure', 'character vo: ', 'dialogue: I waited']],
    ['voiceover – I waited', ['sure', 'character vo: ', 'dialogue: I waited']],
    ['narrator: Once.', ['sure', 'character vo: narrator', 'dialogue: Once.']],
    ['SAM (V.O.): Once.', ['sure', 'character vo: SAM', 'dialogue: Once.']],
    ['Sam VO - Once.', ['sure', 'character vo: Sam', 'dialogue: Once.']],
    ['VO (Sam): Once.', ['sure', 'character vo: Sam', 'dialogue: Once.']],
    ['SAM: You came back.', ['sure', 'character: SAM', 'dialogue: You came back.']],
    ['Sam: You came back.', ['likely', 'character: Sam', 'dialogue: You came back.']],
    ['SAM (quietly): You came.', ['sure', 'character: SAM', 'parenthetical: (quietly)', 'dialogue: You came.']],
    ['shot: gold text on black', ['sure', 'shot: gold text on black']],
    ['1. Shot - the door', ['sure', 'shot: the door']],
    ['• close up on her hands', ['likely', 'shot: close up on her hands']],
    ['CU phone', ['likely', 'shot: CU phone']],
    ['pan across the room', ['likely', 'shot: pan across the room']],
    ['POV from the car', ['likely', 'shot: POV from the car']],
    ['text: Three days later', ['sure', 'text: Three days later']],
    ['SUPER: 1999', ['sure', 'text: 1999']],
    ['SFX door slams', ['sure', 'audio: door slams']],
    ['music: slow piano', ['sure', 'audio: slow piano']],
    ['note: maybe rain here', ['sure', 'note: maybe rain here']],
    ['[[ ask Kim ]]', ['sure', 'note: ask Kim']],
    ['idea: start at the end', ['sure', 'note: idea: start at the end']],
    ['maybe it rains', ['likely', 'note: maybe it rains']],
    ['“We remember moments.”', ['likely', 'quote: “We remember moments.”']],
    ['CUT TO:', ['sure', 'transition: CUT TO:']],
    ['Sam walks in.  He sits.', ['sure', 'action: Sam walks in. He sits.']],
    ['Rain falls on the roof.', ['sure', 'action: Rain falls on the roof.']],
    ['Meet at 10:30 by the gate.', ['sure', 'action: Meet at 10:30 by the gate.']],
    ['Internal light fills the room.', ['sure', 'action: Internal light fills the room.']],
    ['Notes cover the wall.', ['sure', 'action: Notes cover the wall.']],
  ])('%s', (text, expected) => expect(one(text)).toEqual(expected));

  test('asks when it could be two things', () => {
    const options = (text: string) => {
      const [{ finding }] = clean([text]) as [Result];
      return [finding.confidence, finding.options.slice(0, 2)];
    };
    expect(options('Wide eyes stare back.')).toEqual(['unsure', ['shot', 'action']]);
    expect(options('maybe close up on phone')).toEqual(['unsure', ['shot', 'note']]);
    expect(options('Maybe a close up on the phone')).toEqual(['unsure', ['shot', 'note']]);
    expect(options('rain on the window')).toEqual(['unsure', ['action', 'shot']]);
    expect(clean(['Wide eyes stare back.'])[0]!.isUsed).toBe(false);
  });
});

describe('using the lines around it', () => {
  test('a name by itself, then what they say', () => {
    expect(clean(['SAM', '(quietly)', 'You came back.', 'Rain falls.']).map(show)).toEqual([
      ['likely', 'character: SAM'],
      ['sure', 'parenthetical: (quietly)'],
      ['likely', 'dialogue: You came back.'],
      ['sure', 'action: Rain falls.'],
    ]);
    expect(show(clean([['character', 'SAM'], ['dialogue', 'Hi.'], 'sam', 'The end.'])[0]!)).toEqual(['sure', 'character: sam']);
  });
  test('a loud word might not be a name, and your answer changes the next line', () => {
    const lines = ['BANG', 'The door opens.'];
    expect(clean(lines).map(({ finding }) => finding.confidence)).toEqual(['unsure', 'sure']);
    expect(clean(lines, { 0: { type: 'character' } }).map(show)[1]).toEqual(['likely', 'dialogue: The door opens.']);
  });
  test('VO on its own row leads into the next one', () => {
    expect(clean(['VO', 'I kept waiting.']).map(show)).toEqual([
      ['sure', 'character vo: '],
      ['likely', 'dialogue: I kept waiting.'],
    ]);
  });
  test('names learnt from one line are known in another, and different names stay apart', () => {
    const results = clean(['sam: hello', 'SAM: hi', 'Ana: hey', 'VO: one', 'NARRATOR: two', 'VO: three']);
    expect(results[0]!.finding.confidence).toBe('sure');
    expect(results.map(({ needsName }) => needsName)).toEqual([false, false, false, true, false, true]);
  });
  test('rows inside one line are read separately only when one has a label', () => {
    expect(clean(['shot: the door\nVO - Hello.'])).toHaveLength(2);
    expect(clean(['She waits.\nThen runs.'])).toHaveLength(0);
  });
});

const example = ['shot: quote, gold text on black', 'VO - I kept waiting for the knock.', 'note: maybe rain here', 'SAM: You came back.', 'VO - And then it came.'];

test('the example from the plan, with a narrator', () => {
  expect(clean(example, { 1: { name: 'Narrator' }, 4: { name: 'Narrator' } }).flatMap((result) => show(result).slice(1))).toEqual([
    'shot: quote, gold text on black',
    'character vo: Narrator',
    'dialogue: I kept waiting for the knock.',
    'note: maybe rain here',
    'character: SAM',
    'dialogue: You came back.',
    'character vo: Narrator',
    'dialogue: And then it came.',
  ]);
});

test('choosing another type puts a removed label back', () => {
  expect(show(clean(['SFX - door slams'], { 0: { type: 'action' } })[0]!)[1]).toBe('action: SFX - door slams');
  expect(show(clean(['Sam: a tall man'], { 0: { type: 'action' } })[0]!)[1]).toBe('action: Sam: a tall man');
});

test('never adds, changes or reorders a word, whatever the notes look like', () => {
  const starts = ['', '- ', '1. ', 'shot: ', 'VO - ', 'SAM: ', 'Sam (softly): ', 'note: ', 'SFX ', 'text - ', '“', 'maybe ', 'CU ', 'INT. ', 'narrator: ', 'VO (Kim) '];
  const ends = ['the door  opens', 'I waited, and waited!', 'BANG', 'wide open', 'gold text: on black”', 'close up on "it"', 'Zoë — naïve 日本'];
  const removable = /^(?:[-“]|\d+\.|shot|VO|-|SFX|text|note|\(?V\.O\.\)?|:)$/i;
  for (const start of starts) {
    for (const end of ends) {
      const text = start + end;
      for (const { lines } of clean([text, 'Next line here.'])) {
        const before = `${text} Next line here.`.split(/[\s:()]+/).filter(Boolean);
        const after = lines.map(({ runs }) => textOfRuns(runs)).join(' ').split(/[\s:()]+/).filter(Boolean);
        let place = 0;
        for (const word of after) {
          while (place < before.length && before[place] !== word) place++;
          expect(place, `“${word}” isn’t in “${text}”`).toBeLessThan(before.length);
          place++;
        }
      }
      const [{ lines, row }] = clean([text]) as [Result];
      const kept = lines.map(({ runs }) => textOfRuns(runs)).join(' ').split(/[\s:()]+/).filter(Boolean);
      const lost = row.text.split(/[\s:()]+/).filter((word) => word && !kept.includes(word));
      for (const word of lost) expect(word, text).toMatch(removable);
    }
  }
});

test('reads only the shot details you wrote', () => {
  expect(readShot('quote, gold text on black')).toEqual({ size: '', angle: '', movement: '' });
  expect(readShot('Low angle, medium close-up. Slow pan to the door.')).toEqual({ size: 'MCU', angle: 'Low angle', movement: 'Slow pan' });
  expect(readShot('Wide eyes, a frying pan, his close friend')).toEqual({ size: '', angle: '', movement: '' });
  expect(readShot('CU phone, handheld')).toEqual({ size: 'CU', angle: '', movement: 'handheld' });
  expect(readShot('POV from the car')).toEqual({ size: '', angle: 'POV', movement: '' });
});
