import type { Node } from 'prosemirror-model';
import type { Confidence } from '../cleanup/rules';
import { cameraWords } from '../cleanup/shot-words';
import { elementChoices, type ElementType } from '../script/elements';
import { characterName, headingPrefix } from '../script/scenes';
import { newId, type Paper, schema } from '../script/schema';
import type { TitlePage } from '../script/title-page';
import { addWords, cueFrom, lineFrom, plainRun, type Run, textOfRuns } from './inline';
import { readTitleRows, type TitleRow } from './title-rows';

// Works out what each paragraph of a script is, from where it sits on the page and how it's written.
// Nothing here changes a word. It only says what a line is, how sure it is, and why.

/** Some words that were laid out together, before it's known what they are. Distances are in letters, 10 to an inch. */
export interface Paragraph {
  runs: Run[];
  text: string;
  page: number;
  /** How far in it starts from where the action does. */
  indent: number;
  isCentred: boolean;
  /** Over on the right, the way transitions are. */
  isRight: boolean;
  isAfterGap: boolean;
  startsPage: boolean;
  /** Close enough to the bottom of its page to carry on over it. */
  endsPage: boolean;
  /** Whether its last row ran out of room, before the page ended. */
  isFull: boolean;
  /** Whether the page before said there's more to come. */
  isAfterMore?: boolean;
  /** The scene number printed beside it. */
  number: string;
  /** What the label Scripter prints beside it says. */
  label: ElementType | null;
  isBoxed: boolean;
  /** Much smaller than the rest. */
  isSmall: boolean;
  /** Which side it's on, when two people talk at once. */
  half: 'left' | 'right' | null;
  /** What it is, when that's already known. */
  kind: ElementType | null;
  /** What it's called in the Word document it came from. */
  style: string;
}

export interface ReadLine {
  id: string;
  type: ElementType;
  confidence: Confidence;
  /** What it could be, best guess first. */
  options: ElementType[];
  /** What gave it away, as a sentence. */
  why: string;
  runs: Run[];
  page: number;
  half: 'left' | 'right' | null;
}

export interface ReadScript {
  lines: ReadLine[];
  titlePage: TitlePage;
  paper: Paper;
  sceneNumbers: boolean;
}

const withoutBrackets = (text: string) => text.replace(/\([^)]*\)?/g, '').trim();

/** Whether it's in capitals, give or take a McDonald. */
export function isCapitals(text: string): boolean {
  const letters = text.replace(/\bMa?c(?=\p{Lu})/gu, '').match(/\p{L}/gu) ?? [];
  const small = letters.filter((one) => one !== one.toUpperCase()).length;
  return letters.length > 0 && small <= letters.length * 0.1;
}

export const transitionWords =
  /^(?:[A-Z][A-Z' -]* TO:|FADE (?:OUT|TO BLACK|TO WHITE|TO)[.:]?|CUT TO BLACK[.:]?|(?:SMASH |MATCH |JUMP |HARD |QUICK )?CUT TO:?|DISSOLVE(?: TO)?[.:]?)$/;
const fadeIn = /^(?:FADE IN|FADE UP|OVER BLACK|BLACK SCREEN)[:.]?$/;
const intercut = /^INTERCUT\b/;
const theEnd = /^(?:THE )?END\.?$/;
const saysContinued = /\(\s*CONT(?:['’]?D|INUED|\.)?\s*\)/i;
const endsSentence = /[.!?…:]["'”’)]*$/;

/** SAM, or MAN #2 (O.S.), with nothing else. */
export function isName(text: string): boolean {
  const name = withoutBrackets(text);
  if (!isCapitals(name) || name.length > 40 || name.split(/\s+/).length > 6) return false;
  if (headingPrefix.test(text) || transitionWords.test(text) || fadeIn.test(text) || /^["“(]/.test(text)) return false;
  return !/[!?:,;…]$/.test(name) && (!/\.$/.test(name) || /(?:^|[\s.])\p{L}{1,3}\.$/u.test(name));
}

export function readParagraphs(paragraphs: Paragraph[], title: TitleRow[], paper: Paper): ReadScript {
  const lines: ReadLine[] = [];
  let numbered = 0;
  let speaker = '';
  /** Where what's being said starts across the page, while somebody's talking. */
  let speech: number | null = null;
  let isCarried = false;
  let before: Paragraph | undefined;
  const cues = paragraphs.filter(isCueAbove).map(({ indent }) => indent).sort((one, other) => one - other);
  const cueIndent = cues[Math.floor(cues.length / 2)] ?? null;
  /** With nothing set in at all, names are only known by what's under them. */
  const isFlat = cueIndent !== null && cueIndent < 8;

  function isCueAbove(paragraph: Paragraph, index: number): boolean {
    const next = paragraphs[index + 1];
    if (!isName(paragraph.text) || !paragraph.isAfterGap || paragraph.half || paragraph.kind) return false;
    if (!next || next.isAfterGap || next.startsPage || next.half) return false;
    if (paragraph.indent < 3) return next.indent < 3 && !isCapitals(next.text);
    return next.indent > 2.5 && (next.indent < paragraph.indent + 1 || next.isCentred);
  }

  paragraphs.forEach((paragraph, index) => {
    const { runs, text, page, indent, half, startsPage, isAfterGap } = paragraph;
    const last = lines.at(-1);
    const add = (type: ElementType, confidence: Confidence, why: string, options: ElementType[] = [type]) => {
      lines.push({ id: newId(), type, confidence, options, why, runs, page, half });
      if (type === 'character') [speaker, speech] = [nameKey(text), indent - 3];
      else if (type === 'dialogue') speech = indent;
      else if (type !== 'parenthetical') speech = null;
    };
    const wasCarried = isCarried;
    isCarried = false;
    const previous = before;
    before = paragraph;

    if (paragraph.kind) {
      const { kind, style } = paragraph;
      if (kind === 'scene' && paragraph.number) numbered++;
      return add(kind, 'sure', style ? `It’s styled as “${style}” in Word.` : 'Two people are talking at once, side by side.');
    }
    if (paragraph.label) return add(paragraph.label, 'sure', 'It has a label from Scripter beside it.');
    if (paragraph.isBoxed && runs.every(({ italic, text }) => italic || !text.trim())) return add('quote', 'sure', 'It’s in a box, in italics.');
    if (paragraph.isSmall) {
      const isTone = speech !== null || /^\(.*\)$/.test(text);
      if (isTone) return add('parenthetical', 'likely', 'It’s tiny, the way a tone note is printed.', ['parenthetical', 'note', 'action']);
      return add('note', 'unsure', 'It’s much smaller than the rest.', ['note', 'action']);
    }

    // The same person, still talking on the next page.
    const isTalking = speech !== null;
    if (startsPage && isTalking && isName(text) && nameKey(text) === speaker && (paragraph.isAfterMore || saysContinued.test(text))) {
      isCarried = true;
      return;
    }

    const isHeading = headingPrefix.test(text) && indent < 6 && (isCapitals(text) || /^\s*(?:int|ext|est|i)[./]/i.test(text));
    if (paragraph.number) {
      numbered++;
      return add('scene', 'sure', `It has a scene number beside it, ${paragraph.number}.`);
    }
    if (isHeading) return add('scene', 'sure', `It starts with “${headingPrefix.exec(text)![0].trim()}”.`);
    if (fadeIn.test(text)) return add('fade', 'sure', 'It says how the film starts.');
    if (transitionWords.test(text)) return add('transition', 'sure', 'It says how to move on from here.');
    if (intercut.test(text) && isCapitals(text)) return add('intercut', 'sure', 'It says “INTERCUT”.');
    if (theEnd.test(text)) return add('general', 'sure', 'It says the script is over.');

    if (isCueAbove(paragraph, index)) {
      if (isFlat) return add('character', 'likely', 'It’s in capitals, with words straight under it.', ['character', 'subheader', 'action']);
      return add('character', 'sure', 'It’s in capitals, with a speech straight under it.');
    }
    if (paragraph.isRight && indent > 25 && isCapitals(text)) {
      return add('transition', 'likely', 'It’s in capitals, over on the right.', ['transition', 'action']);
    }

    // What somebody says, straight under their name.
    const isUnder = isTalking && (wasCarried || !isAfterGap || (startsPage && Math.abs(indent - speech!) < 1.5)) && !paragraph.isRight;
    if (isUnder && (isFlat || indent > 2.5)) {
      if (/^\(/.test(text)) return add('parenthetical', 'sure', 'It’s in brackets, inside a speech.');
      if (startsPage || wasCarried) {
        if (last?.type === 'dialogue') {
          last.runs = addWords(last.runs, runs);
          speech = indent;
          return;
        }
      }
      return add('dialogue', isFlat ? 'likely' : 'sure', 'It’s straight under a character’s name.');
    }
    const next = paragraphs[index + 1];
    const isWhereNamesAre = !isFlat && cueIndent !== null && Math.abs(indent - cueIndent) < 2 && indent > 8;
    if (isWhereNamesAre && next && !next.isAfterGap && !next.startsPage && next.indent > 2.5 && next.indent < indent && text.length < 40) {
      return add('character', 'likely', 'It’s just above a speech, where the names go.', ['character', 'action']);
    }
    if (isWhereNamesAre && isName(text)) return add('character', 'likely', 'It’s in capitals, where the names go.', ['character', 'action', 'transition']);
    if (isTalking && speech! > 3 && Math.abs(indent - speech!) < 1.5) {
      return add('dialogue', 'likely', 'It’s lined up with the speech above it.', ['dialogue', 'action']);
    }

    if (indent < 3) {
      if (startsPage && last?.type === 'action' && previous && !isCapitals(text)) {
        const isUnfinished = !endsSentence.test(previous.text) && (previous.isFull || /^\p{Ll}/u.test(text));
        if (isUnfinished || (previous.isFull && previous.endsPage)) {
          last.runs = addWords(last.runs, runs);
          if (!isUnfinished) Object.assign(last, { confidence: 'likely', why: 'It looks like it carries on over the page.' });
          return;
        }
      }
      const isShort = isCapitals(text) && text.length <= 60 && !text.includes('\n');
      const camera = isShort ? cameraWords(text) || /^(?:ANGLE|BACK|ON|CLOSER|WIDER|CLOSE|WIDE|REVERSE|INSERT|SERIES OF SHOTS|MONTAGE)\b/.exec(text)?.[0] : '';
      if (camera && text.startsWith(camera)) return add('shot', 'sure', `It’s in capitals, and says “${camera}”.`, ['shot', 'subheader', 'action']);
      if (isShort && runs.every(({ bold, text }) => bold || !text.trim())) {
        return add('subheader', 'likely', 'It’s in bold capitals at the left edge.', ['subheader', 'scene', 'action']);
      }
      if (isShort && !/[.!?…]["”’)]*$/.test(text)) {
        return add('subheader', 'unsure', 'It’s in capitals at the left edge, so it could be a few things.', ['subheader', 'shot', 'action']);
      }
      return add('action', 'sure', 'It’s at the left edge of the page, where action goes.');
    }
    if (paragraph.isCentred) return add('general', 'likely', 'It’s on its own, in the middle of the page.', ['general', 'action', 'quote']);
    add('action', 'unsure', 'It’s set in from the left, with nobody’s name above it.', ['action', 'dialogue', 'quote', 'general']);
  });

  const headings = lines.filter(({ type }) => type === 'scene').length;
  return { lines, titlePage: readTitleRows(title), paper, sceneNumbers: numbered > 0 && numbered >= headings / 2 };
}

const nameKey = (text: string) => characterName(text).toUpperCase();

/** The script it makes. Your answers say what a line is instead, or null to leave it out. */
export function scriptFrom(read: ReadScript, answers: ReadonlyMap<string, ElementType | null> = new Map()): Node {
  const { dual, dualSide } = schema.nodes;
  const nodes: Node[] = [];
  let sides: { left: Node[]; right: Node[] } = { left: [], right: [] };
  const finish = () => {
    const { left, right } = sides;
    if (left.length > 0 && right.length > 0) nodes.push(dual.create(null, [dualSide.create(null, left), dualSide.create(null, right)]));
    else nodes.push(...left, ...right);
    sides = { left: [], right: [] };
  };
  for (const { id, type: found, runs, half } of read.lines) {
    const type = answers.has(id) ? answers.get(id)! : found;
    if (type === null) continue;
    if (half !== 'right' && sides.right.length > 0) finish();
    if (!half) finish();
    (half ? sides[half] : nodes).push(lineOf(type, runs));
  }
  finish();
  const { titlePage, paper, sceneNumbers } = read;
  return schema.nodes.doc.create({ titlePage, paper, sceneNumbers }, nodes.length > 0 ? nodes : [lineFrom('scene', [])]);
}

/** A line of its type. The look that comes with the type isn't kept as well, so a heading isn't bold twice. */
function lineOf(type: ElementType, runs: Run[]): Node {
  if (type === 'character') return cueFrom(runs);
  if (type === 'scene' || type === 'subheader') return lineFrom(type, runs.map((run) => ({ ...run, bold: false })));
  if (type === 'quote') return lineFrom(type, runs.map((run) => ({ ...run, italic: false })));
  if (type === 'parenthetical' && !/^\s*\(/.test(textOfRuns(runs))) return lineFrom(type, [plainRun('('), ...runs, plainRun(')')]);
  return lineFrom(type, runs);
}

export const nameOfType = (type: ElementType): string => elementChoices.find(({ choice }) => choice === type)!.name;
