import { describe, expect, test } from 'vitest';
import { type Answers, readAround, readNotes, type Result, shape, titleKey } from '../../src/shared/cleanup/cleanup';
import { cameraWords, readShot, unclearTitle } from '../../src/shared/cleanup/shot-words';
import { listen, maybeSpoken } from '../../src/shared/cleanup/speech';
import { textOfRuns } from '../../src/shared/convert/inline';
import { script, type TestLine } from '../helpers/script';

type Lines = (string | TestLine)[];
const read = (lines: Lines, settings = {}) => {
  const doc = script(lines.map((line): TestLine => (typeof line === 'string' ? ['action', line] : line)), settings);
  return readNotes(doc, 0, doc.content.size);
};
const clean = (lines: Lines, answers: (keys: string[]) => Answers = () => ({}), settings = {}): Result[] => {
  const notes = read(lines, settings);
  return shape(notes, answers(notes.rows.filter(({ type }) => !type).map(({ key }) => key)));
};
const linesOf = (results: Result[]) =>
  results.flatMap(({ lines }) => lines.map(({ type, vo, runs }) => `${type}${vo ? ' vo' : ''}: ${textOfRuns(runs)}`));

describe('speech with nothing to label it', () => {
  test.each([
    'I kept a jar of buttons from every coat we ever sold.',
    'We never talked about the flood after that winter.',
    'My brother told me the tide would wait for us.',
  ])('sounds like a voiceover: %s', (line) => {
    const [{ finding, needsName }] = clean([line]) as [Result];
    expect(finding.type).toBe('voiceover');
    // Nobody's named, so it always asks who.
    expect(needsName).toBe(true);
  });
  test.each(['Are you coming or not?', 'Hey, give me your keys!', 'Please don’t tell her I was here.'])('sounds like talking to somebody: %s', (line) => {
    expect(clean([line])[0]!.finding.type).toBe('dialogue');
  });
  test.each([
    'The kettle boils over.',
    'Theo locks the door and pockets the key.',
    'A dog barks somewhere behind the fence.',
    'We see a boat drift past the window.',
    'We’re close on the clock.',
    'He was here a minute ago.',
    'The sign reads “I love you”.',
    'A US flag hangs over the bar.',
  ])('is left as action: %s', (line) => expect(clean([line])[0]!.finding.type).toBe('action'));

  test('says why, in words you can check', () => {
    expect(clean(['I counted my steps all the way home.'])[0]!.finding.why).toBe('It says “I” and “my” and it’s in the past tense.');
  });
  test('asks when it isn’t sure if it’s a voiceover, dialogue or action', () => {
    const [{ finding, isUsed }] = clean(['I think we made it.']) as [Result];
    expect(finding.confidence).toBe('unsure');
    expect([...finding.options].sort()).toEqual(['action', 'dialogue', 'voiceover']);
    expect(isUsed).toBe(false);
  });

  const story = ['I was nine when the ferry stopped running.', 'We used to wave at it from the wall.', 'Then nobody came at all.'];
  test('neighbouring lines go together, so it only asks once', () => {
    const results = clean([...story, 'The harbour is empty.']);
    expect(new Set(results.slice(0, 3).map(({ group }) => group.join()))).toHaveLength(1);
    expect(results.map(({ needsName }) => needsName)).toEqual([true, false, false, false]);
    const named = clean(story, ([first]) => ({ [first!]: { name: 'Edie' } }));
    expect(linesOf(named)).toEqual(['character vo: Edie', ...story.map((line) => `dialogue: ${line}`)]);
  });
  test('choosing for the first one takes the rest with it', () => {
    const results = clean(story, ([first]) => ({ [first!]: { type: 'dialogue', name: 'Edie' } }));
    expect(linesOf(results)[0]).toBe('character: Edie');
    expect(results.map(({ type }) => type)).toEqual(['dialogue', 'dialogue', 'dialogue']);
  });
  test('a voiceover nearby makes the next line more likely to be one too', () => {
    const results = clean(['VO - I sold the boat that spring.', 'The harbour seemed smaller after that.']);
    expect(results[1]!.finding.type).toBe('voiceover');
    expect(clean(['The harbour seemed smaller after that.'])[0]!.finding.type).toBe('action');
  });
  test('a plain past tense isn’t enough by itself', () => expect(listen('He sat by the door.').score).toBeLessThan(maybeSpoken));
});

describe('(pause)', () => {
  test('goes under the name in the middle of a speech', () => {
    const results = clean([['character', 'EDIE'], ['dialogue', 'Forty one.'], '(pause)', ['dialogue', 'Forty two.']]);
    expect(results[0]!.type).toBe('parenthetical');
  });
  test('sits at the far left between sections', () => {
    const results = clean(['Edie waits.', '(pause)', 'She leaves.']);
    expect(linesOf(results)[1]).toBe('action: (pause)');
    expect(results[1]!.finding).toMatchObject({ isDirection: true, confidence: 'sure' });
    expect(clean([['character', 'EDIE'], ['dialogue', 'Forty one.'], '(pause)', 'She leaves.'])[0]!.type).toBe('action');
  });
  test('moving one into the speech leaves the next line as it was', () => {
    const lines: Lines = [['character', 'EDIE'], ['dialogue', 'Forty one.'], '(pause)', 'Mid shot of the gate'];
    const results = clean(lines, ([pause]) => ({ [pause!]: { type: 'parenthetical' } }));
    expect(results.map(({ type }) => type)).toEqual(['parenthetical', 'shot']);
  });
  test('stays inside a speech that’s only just been noticed', () => {
    const results = clean(['I was nine when the ferry stopped running.', '(pause)', 'We used to wave at it from the wall.']);
    expect(results.map(({ type }) => type)).toEqual(['voiceover', 'parenthetical', 'voiceover']);
  });
});

describe('shots', () => {
  test.each([
    ['Mid shot of the gate', 'MS'], ['mid-shot, the gate', 'MS'], ['A medium shot of the gate', 'MS'], ['MS on the gate', 'MS'],
    ['Extreme close-up on the key', 'ECU'], ['medium close up of Edie', 'MCU'], ['close up: the key', 'CU'], ['Close on the key', 'CU'],
    ['Wide shot of the harbour', 'WS'], ['Wide on the harbour', 'WS'], ['Extreme wide shot of the bay', 'EWS'], ['two-shot, Edie and Theo', '2S'],
    ['Establishing shot of the bay', 'EST'], ['full shot of Edie', 'FS'], ['Long shot down the pier', 'LS'],
  ])('%s is %s', (text, size) => expect(readShot(text).size).toBe(size));
  test.each([
    ['Slow pan to the door', 'Slow pan'], ['We push in on the bell', 'push in'], ['Tilt up to the clock', 'Tilt up'], ['Edie, handheld', 'handheld'],
  ])('%s moves', (text, movement) => expect(readShot(text).movement).toBe(movement));
  test.each(['Wide eyes stare back.', 'A frying pan clatters.', 'Dolly walks in.', 'He is close to tears.'])('%s has nothing to fill in', (text) => {
    expect(readShot(text)).toEqual({ size: '', angle: '', movement: '' });
  });
  test('finds the first words about the camera', () => {
    expect(cameraWords('Slow pan, then a wide shot')).toBe('Slow pan');
    expect(cameraWords('Edie waits by the door.')).toBe('');
  });
});

describe('“Ms” could be a title', () => {
  test.each([
    ['Ms Finch waits.', 'Ms Finch'], ['MS FINCH WAITS', 'MS FINCH'], ['MS of the gate', null], ['MS on Edie', null], ['MS: the gate', null], ['Edie waits.', null],
  ])('%s', (text, title) => expect(unclearTitle(text)).toBe(title));

  test('so it asks, and never fills in the size until you say', () => {
    const [{ finding, isUsed }] = clean(['Ms Finch waits.']) as [Result];
    expect(finding).toMatchObject({ confidence: 'unsure', about: 'Ms Finch', options: ['shot', 'action'] });
    expect(isUsed).toBe(false);
    expect(readShot('Ms Finch waits.').size).toBe('');
  });
  test('and doesn’t ask again once you’ve said it’s a name', () => {
    const [{ finding }] = clean(['Ms Finch waits.'], undefined, { ignored: [titleKey('MS FINCH')] }) as [Result];
    expect(finding).toMatchObject({ type: 'action', confidence: 'sure' });
  });
  test('or when she already speaks in the script', () => {
    const lines: Lines = [['character', 'MS FINCH'], ['dialogue', 'Closed.'], ['action', 'She turns the sign.'], 'Ms Finch waits.'];
    expect(clean(lines).at(-1)!.finding.about).toBeUndefined();
  });
});

test('one line can be looked at by itself, whatever it already is', () => {
  const doc = script([['character', 'EDIE'], ['action', 'Forty one.'], ['shot', 'Edie waits.']]);
  const look = (index: number) => readAround(doc, doc.child(index).attrs.id)?.result.finding.type;
  expect([look(0), look(1), look(2)]).toEqual(['character', 'dialogue', 'action']);
  expect(readAround(doc, 'gone')).toBeNull();
});
