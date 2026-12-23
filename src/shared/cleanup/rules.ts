import { headingPrefix } from '../script/scenes';

// Every clue Cleanup looks for is in this file. A rule only ever points at parts of what you wrote.
// It can't hold any words of its own, so nothing can be added to your script by mistake.

export const cleanTypes = [
  'action', 'scene', 'character', 'dialogue', 'parenthetical', 'voiceover', 'shot', 'text', 'audio', 'note', 'quote', 'transition',
] as const;
export type CleanType = (typeof cleanTypes)[number];

/** Sure: a clear label. Likely: a strong clue. Unsure: it could be more than one thing, so it asks. */
export type Confidence = 'sure' | 'likely' | 'unsure';

/** Part of a line, counted in characters from its start. */
export interface Part {
  from: number;
  to: number;
}

export interface Finding {
  type: CleanType;
  confidence: Confidence;
  /** What it could be, best guess first, when it's unsure. */
  options: CleanType[];
  /** Your words, without a label such as "VO -" that's becoming formatting. */
  words: Part;
  /** Who's speaking, if the line says. */
  name: Part | null;
  /** How they say it, such as (quietly). */
  direction: Part | null;
}

export interface Context {
  /** Characters who already speak in the script, in capitals. */
  known: Set<string>;
  /** Short lines in capitals that turn up more than once. */
  repeated: Set<string>;
  /** What the line before this one is. */
  before: CleanType | null;
  /** The next line that has words in it. */
  after: string;
}

const bullet = /^\s*(?:[-–—•*·▪◦‣]\s+|\d{1,3}[.)]\s+|[-•*]\s*\[[ x]?\]\s*)/i;
/** What can come between a label and your words. */
const gap = String.raw`\s*(?::|[-–—]+(?=\s|$))\s*`;
const voice = String.raw`(?:v\.?\s?o\.?|voice[\s-]?over)`;
const nameText = String.raw`[\p{L}][\p{L}\p{N}.'’&#-]*(?:\s+[\p{L}\p{N}.'’&#-]+){0,3}`;
const directionText = String.raw`\((?!\s*${voice}\s*\))[^)]*\)`;

const rule = (source: string, flags = 'iu') => new RegExp(source, flags);

/** Labels that say exactly what a line is. */
const labels: [CleanType, RegExp][] = [
  ['shot', rule(`^shot(?:\\s+\\d+[a-z]?)?${gap}`)],
  ['text', rule(`^(?:on[\\s-]?screen text|text on screen|text|title card|title|super)${gap}`)],
  ['audio', rule(`^(?:sfx|sound effects?|sound|audio|music|fx)${gap}`)],
  ['audio', /^SFX\s+(?=\S)/],
  ['note', rule(`^note(?: to self)?${gap}`)],
  ['quote', rule(`^quote${gap}`)],
  ['action', rule(`^action${gap}`)],
];

/** Words that are kept, because they say more than the type does. */
const noteStart = /^(?:idea|todo|to do|maybe|question|remember)\b/i;
const strongNoteStart = /^(?:idea|todo|to do)\s*[:–—-]/i;

const shotPhrase =
  /^(?:extreme close[\s-]?up|medium close[\s-]?up|close[\s-]?up|(?:wide|medium|long|full|two|tracking|drone|establishing|insert|static|aerial|crane|dolly|pov|over[\s-]the[\s-]shoulder|low angle|high angle)[\s-]shot|over[\s-]the[\s-]shoulder|low angle|high angle|bird['’]s[\s-]eye|point of view)\b/i;
/** Only when they're in capitals, so "ms" or "cu" inside a word never counts. */
const shotLetters = /^(?:ECU|MCU|CU|MS|WS|LS|EWS|OTS|POV)\b/;
/** These are ordinary words too, so by themselves they only raise the question. */
const shotWord = /^(?:wide|medium|pan(?:s|ning)?|drone|insert|tilt|zoom|tracking|dolly|aerial|pov)\b/i;
const shotWordInUse = /^(?:wide|pan(?:s|ning)?|drone|insert|tilt|zoom|tracking|dolly|aerial|pov)\s*(?::|[-–—]\s|(?:on|of|to|across|over|in|out|up|down|left|right|from|through|towards?)\b)/i;
const shotAnywhere = /\b(?:close[\s-]up|wide shot|medium shot|long shot|tracking shot|drone shot|POV shot)\b/i;

const transition = /^(?:[A-Z][A-Z ]* TO:|FADE (?:OUT|TO BLACK)[.:]?|(?:smash |match |jump )?cut to:?|fade to black\.?)$/;
const wholeQuote = /^(["“«])[^"“”«»]+(["”»])[.,!?]?$/;
const speaking = /\b(?:I|I['’]\w+|me|my|you|you['’]\w+|your|we|we['’]\w+)\b|[?!"“”]/i;
/** Words before a colon that are never somebody's name. */
const notNames =
  /^(?:int|ext|est|scene|act|part|chapter|day|night|location|time|note|idea|todo|shot|text|title|super|audio|music|sound|sfx|vo|cut|fade|props?|cast|crew|draft|version|costumes?|camera|lighting|setting|theme|genre|logline|synopsis|ending|beginning|middle|opening|question|reminder|example|warning)\b/i;

const isCapitals = (text: string) => text === text.toUpperCase() && text !== text.toLowerCase();
const wordCount = (text: string) => text.split(/\s+/).filter(Boolean).length;
export const nameKey = (text: string) => text.trim().replace(/\s+/g, ' ').toUpperCase();

/** Works out what one line is, from the words in it and the lines around it. */
export function readLine(line: string, context: Context): Finding {
  const start = bullet.exec(line)?.[0].length ?? line.length - line.trimStart().length;
  const text = line.slice(start).trimEnd();
  const end = start + text.length;
  const all = { from: start, to: end };
  const part = (from: number, length = text.length - from): Part => ({ from: start + from, to: start + from + length });
  const found = (type: CleanType, confidence: Confidence, more: Partial<Finding> = {}): Finding => ({
    type,
    confidence,
    options: [type],
    words: all,
    name: null,
    direction: null,
    ...more,
  });
  const unsure = (...options: CleanType[]) => found(options[0]!, 'unsure', { options });
  const isKnown = (name: string) => context.known.has(nameKey(name));

  // Notes in double brackets, the way Fountain writes them.
  if (/^\[\[.*\]\]$/s.test(text)) {
    const inside = text.slice(2, -2);
    return found('note', 'sure', { words: part(2 + inside.length - inside.trimStart().length, inside.trim().length) });
  }
  if (headingPrefix.test(text)) {
    // "Int" and "Ext" can start a sentence, so they need a full stop, a slash or capitals.
    const isClear = /^(?:int|ext|est|i)[./]/i.test(text) || /^(?:INT|EXT|EST)\b/.test(text);
    if (isClear) return found('scene', 'sure');
  }
  if (transition.test(text)) return found('transition', 'sure');

  const voiceover = readVoiceover(text, part, isKnown);
  if (voiceover) return found('voiceover', 'sure', voiceover);

  for (const [type, label] of labels) {
    const length = label.exec(text)?.[0].length;
    if (length === undefined) continue;
    const words = part(length);
    // A label with nothing after it is left alone.
    if (words.to > words.from) return found(type, 'sure', { words });
  }

  const speech = rule(`^(${nameText})\\s*(${directionText})?\\s*:\\s+(?=\\S)`).exec(text);
  if (speech && !notNames.test(speech[1]!)) {
    const [whole, name, direction] = speech;
    const more = {
      words: part(whole.length),
      name: part(0, name!.length),
      direction: direction ? part(text.indexOf(direction), direction.length) : null,
    };
    const isTitleCase = /^\p{Lu}[^\s]*(?:\s+\p{Lu}[^\s]*)?$/u.test(name!);
    if (isKnown(name!) || isCapitals(name!)) return found('dialogue', 'sure', more);
    if (isTitleCase) return found('dialogue', 'likely', more);
    if (wordCount(name!) <= 2) return { ...found('dialogue', 'unsure', more), options: ['dialogue', 'note', 'action'] };
  }

  // What follows a name on its own line.
  const isAfterCue = context.before === 'character' || context.before === 'parenthetical';
  if (isAfterCue && /^\([^)]*\)$/.test(text)) return found('parenthetical', 'sure');
  if (isAfterCue && !isNameAlone(text, context)) return found('dialogue', 'likely');

  if (isNameAlone(text, context) && context.after) {
    if (isKnown(cueName(text))) return found('character', 'sure');
    const isLikely = context.repeated.has(nameKey(text)) || speaking.test(context.after) || /^\(/.test(context.after);
    return isLikely ? found('character', 'likely') : unsure('character', 'action', 'text');
  }

  const fits: CleanType[] = [];
  let strength: Confidence = 'likely';
  let isWeak = false;
  if (shotPhrase.test(text) || shotLetters.test(text) || shotWordInUse.test(text)) fits.push('shot');
  else if (shotWord.test(text) || shotAnywhere.test(text)) {
    fits.push('shot');
    isWeak = true;
  }
  if (noteStart.test(text)) {
    if (strongNoteStart.test(text)) strength = 'sure';
    fits.push('note');
  }
  if (wholeQuote.test(text)) fits.push('quote');
  if (fits.length > 1 || isWeak) return unsure(...fits, 'action');
  if (fits.length === 1) return found(fits[0]!, strength);

  // A few words with no capital or full stop could be anything.
  const isFragment = /^\p{Ll}/u.test(text) && !/[.!?…]$/.test(text) && wordCount(text) <= 6;
  if (isFragment) return unsure('action', 'shot', 'audio', 'note');
  return found('action', 'sure');
}

const cueName = (text: string) => text.replace(/(\s*\([^)]*\))+$/, '');

/** SAM, or SAM (O.S.), with nothing else on the line. */
function isNameAlone(text: string, { known }: Context): boolean {
  const name = cueName(text);
  if (!rule(`^${nameText}$`, 'u').test(name) || notNames.test(name) || name.length > 30) return false;
  return isCapitals(name) ? !/[.!?:]$/.test(name) : known.has(nameKey(name));
}

/** VO - words, NARRATOR: words, SAM (V.O.): words, VO (SAM): words, and so on. */
function readVoiceover(
  text: string,
  part: (from: number, length?: number) => Part,
  isKnown: (name: string) => boolean,
): Partial<Finding> | null {
  const labelled =
    rule(`^${voice}\\s*[([]\\s*(?<name>${nameText})\\s*[)\\]](?:${gap}|\\s+|$)`).exec(text) ??
    rule(`^${voice}\\s+(?<name>${nameText})\\s*:\\s*`).exec(text) ??
    rule(`^(?<name>${nameText}?)\\s*[([]\\s*${voice}\\s*[)\\]](?:${gap}|\\s*$)`).exec(text) ??
    rule(`^(?<name>${nameText}?)\\s+${voice}${gap}`).exec(text) ??
    rule(`^(?<name>narrator|narration)${gap}`).exec(text) ??
    rule(`^${voice}(?:${gap}|\\s*$)`).exec(text) ??
    /^(?:VO|V\.O\.)\s+(?=\S)/.exec(text);
  if (!labelled) return null;
  const name = labelled.groups?.name;
  // "Maybe a VO - rain" isn't somebody called Maybe A.
  if (name && !isKnown(name) && !/^(?:narrator|narration)$/i.test(name)) {
    if (notNames.test(name) || noteStart.test(name) || !/^\p{Lu}/u.test(name)) return null;
  }
  const isNamed = name && !/^narration$/i.test(name);
  return {
    words: part(labelled[0].length),
    name: isNamed ? part(text.indexOf(name), name.length) : null,
  };
}
