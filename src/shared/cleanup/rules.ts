import { headingPrefix } from '../script/scenes';
import { cameraWords, unclearTitle } from './shot-words';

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
  /** What gave it away, as a sentence you can read. */
  why: string;
  /** True for a few words in brackets on their own, such as (pause). */
  isDirection?: boolean;
  /** Something that comes up more than once, such as "Ms Jones", so it's only asked about once. */
  about?: string;
}

/** What a few neighbouring lines with no label sound like, when it's somebody talking. */
export interface Heard {
  /** The rows that belong together. */
  keys: string[];
  type: 'voiceover' | 'dialogue';
  confidence: Confidence;
  options: CleanType[];
  why: string;
}

export interface Context {
  /** Characters who already speak in the script, in capitals. */
  known: Set<string>;
  /** Short lines in capitals that turn up more than once. */
  repeated: Set<string>;
  /** True when somebody's just been named, so what they say comes next. */
  isCued?: boolean;
  /** The next line that has words in it. */
  after: string;
  /** What's being said just above, if somebody is still talking. */
  speech?: 'voiceover' | 'dialogue' | null;
  /** True when whoever's talking above carries on after this line. */
  goesOn?: boolean;
  /** True when there's no gap between this line and the speech above, in notes that do have gaps. */
  isInBlock?: boolean;
  /** True when there's a gap above this line and none below, the way a name sits above a speech. */
  isLead?: boolean;
  heard?: Heard;
  /** Titles you've said aren't shots, such as "Ms Jones". */
  titles?: ReadonlySet<string>;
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
  /^(?:(?:tracking|drone|insert|static|aerial|crane|dolly|pov|over[\s-]the[\s-]shoulder|low angle|high angle)[\s-]shot|over[\s-]the[\s-]shoulder|low angle|high angle|bird['’]s[\s-]eye|point of view)\b/i;
/** Camera words that are ordinary words or names too, such as Dolly. */
const everydayWord = /^(?:static|aerial|overhead|crane|dolly|drone|tracking|hand[\s-]?held|steadicam)$/i;
const cameraMoves =
  /\bcamera\b(?:\s+\p{L}+){0,2}\s+(?:pans?|tilts?|zooms?|pushes|pulls|tracks?|follows|moves|drifts|glides|rises|cranes|dollies|holds|circles|lingers|stays|finds|reveals)\b/iu;
/** Only when they're in capitals, so "ms" or "cu" inside a word never counts. */
const shotLetters = /^(?:ECU|MCU|CU|MS|WS|LS|EWS|OTS|POV)\b/;
/** These are ordinary words too, so by themselves they only raise the question. */
const shotWordAlone = /^(?:wide|medium|pan(?:s|ning)?|drone|insert|tilt|zoom|tracking|dolly|aerial)$/i;
const shotWord = /^(?:wide|medium|pan(?:s|ning)?|drone|insert|tilt|zoom|tracking|dolly|aerial|pov)\b/i;
const shotWordInUse = /^(?:wide|pan(?:s|ning)?|drone|insert|tilt|zoom|tracking|dolly|aerial|pov)\s*(?::|[-–—]\s|(?:on|of|to|across|over|in|out|up|down|left|right|from|through|towards?)\b)/i;
const shotAnywhere = /\b(?:close[\s-]up|(?:wide|medium|mid|long|full|two|tracking|drone|POV|establishing)[\s-]shot|slow (?:pan|zoom|tilt))\b/i;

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
  const found = (type: CleanType, confidence: Confidence, why: string, more: Partial<Finding> = {}): Finding => ({
    type,
    confidence,
    options: [type],
    words: all,
    name: null,
    direction: null,
    why,
    ...more,
  });
  const unsure = (why: string, ...options: CleanType[]) => found(options[0]!, 'unsure', why, { options });
  const startsWith = (length: number) => `It starts with “${text.slice(0, length).trim()}”.`;
  const isKnown = (name: string) => context.known.has(nameKey(name));

  // Notes in double brackets, the way Fountain writes them.
  if (/^\[\[.*\]\]$/s.test(text)) {
    const inside = text.slice(2, -2);
    return found('note', 'sure', 'It’s in double square brackets.', {
      words: part(2 + inside.length - inside.trimStart().length, inside.trim().length),
    });
  }
  if (headingPrefix.test(text)) {
    const why = startsWith(headingPrefix.exec(text)![0].length);
    const isClear = /^(?:int|ext|est|i)[./]/i.test(text) || /^(?:INT|EXT|EST)\b/.test(text);
    if (isClear) return found('scene', 'sure', why);
    // Typed in a hurry, such as "int kitchen - night".
    if (/^(?:int|ext)\s+\S/i.test(text)) return found('scene', 'likely', why, { options: ['scene', 'action'] });
  }
  if (transition.test(text)) return found('transition', 'sure', 'It says how to move on to the next scene.');

  const voiceover = readVoiceover(text, part, isKnown);
  if (voiceover) return found('voiceover', 'sure', startsWith(voiceover.words!.from - start), voiceover);

  for (const [type, label] of labels) {
    const length = label.exec(text)?.[0].length;
    if (length === undefined) continue;
    const words = part(length);
    // A label with nothing after it is left alone.
    if (words.to > words.from) return found(type, 'sure', startsWith(length), { words });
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
    const why = `It starts with “${name}” and a colon.`;
    if (isKnown(name!) || isCapitals(name!)) return found('dialogue', 'sure', why, more);
    if (isTitleCase) return found('dialogue', 'likely', why, more);
    if (wordCount(name!) <= 2) return { ...found('dialogue', 'unsure', why, more), options: ['dialogue', 'note', 'action'] };
  }

  // What follows a name on its own line.
  const { isCued } = context;
  if (isDirection(text)) {
    const more = { isDirection: true };
    if (isCued) return found('parenthetical', 'sure', 'It’s in brackets, at the start of a speech.', more);
    if (context.speech && context.goesOn) return found('parenthetical', 'sure', 'It’s in brackets, partway through a speech.', more);
    return found('action', 'sure', 'It’s in brackets, on its own between lines.', more);
  }
  const isName = isNameAlone(text, context);
  if (isCued && !isName) return found(context.speech ?? 'dialogue', 'likely', 'It comes straight after a character’s name.');
  const heard = context.heard;
  if (context.isInBlock && !isName) return found(context.speech ?? 'dialogue', 'likely', 'It carries on from the speech above.');

  if (isName && context.after) {
    if (isKnown(cueName(text))) return found('character', 'sure', 'It’s the name of somebody in your script.');
    if (context.repeated.has(nameKey(text))) return found('character', 'likely', 'It’s in capitals, on its own, more than once.');
    if (context.isLead) return found('character', 'likely', 'It’s in capitals, with words straight under it.');
    const isLikely = speaking.test(context.after) || /^\(/.test(context.after);
    return isLikely
      ? found('character', 'likely', 'It’s in capitals, and the next line sounds like somebody talking.')
      : unsure('It’s in capitals on its own, which could be a name.', 'character', 'action', 'text');
  }

  const fits: CleanType[] = [];
  const reasons: string[] = [];
  let strength: Confidence = 'likely';
  let isWeak = false;
  const title = unclearTitle(text);
  const letters = title ? null : shotLetters.exec(text);
  const moves = cameraMoves.exec(text);
  const camera = cameraWords(text) || letters?.[0] || shotWord.exec(text)?.[0] || shotAnywhere.exec(text)?.[0] || moves?.[0] || '';
  const isAtStart = camera !== '' && text.toLowerCase().startsWith(camera.toLowerCase());
  if (shotPhrase.test(text) || letters || moves || shotWordInUse.test(text) || (isAtStart && !everydayWord.test(camera) && !shotWordAlone.test(camera))) {
    fits.push('shot');
  } else if (shotWord.test(text) || shotAnywhere.test(text)) {
    fits.push('shot');
    isWeak = true;
  }
  if (fits.length > 0) reasons.push(`It says “${camera || text.split(/\s/)[0]}”, which sounds like the camera.`);
  if (noteStart.test(text)) {
    if (strongNoteStart.test(text)) strength = 'sure';
    fits.push('note');
    reasons.push(`It starts with “${noteStart.exec(text)![0]}”.`);
  }
  if (wholeQuote.test(text)) {
    fits.push('quote');
    reasons.push('It’s all inside quote marks.');
  }
  if (heard && !fits.some((type) => type !== 'note')) {
    if (heard.confidence === 'unsure') return unsure(heard.why, ...heard.options);
    return found(heard.type, heard.confidence, heard.why, { options: heard.options });
  }
  if (fits.length > 1 || isWeak) return unsure(reasons.join(' '), ...fits, 'action');
  if (fits.length === 1) return found(fits[0]!, strength, reasons[0]!);

  const isWorthAsking = title && (title.startsWith('MS') || text.startsWith(title)) && !context.titles?.has(nameKey(title));
  if (isWorthAsking && !isKnown(title)) {
    return { ...unsure(`“${title.split(/\s/)[0]}” could be a medium shot, or somebody’s title.`, 'shot', 'action'), about: title };
  }

  // A few words with no capital or full stop could be anything.
  const isFragment = /^\p{Ll}/u.test(text) && !/[.!?…]$/.test(text) && wordCount(text) <= 6;
  if (isFragment) return unsure('It’s only a few words, so it could be a few things.', 'action', 'shot', 'audio', 'note');
  return found('action', 'sure', 'It sounds like something we’d see or hear.');
}

/** A few words in brackets with nothing else on the line, such as (pause). */
export const isDirection = (text: string) => /^\([^()]*\)$/.test(text.trim()) && !rule(`^\\(\\s*${voice}\\s*\\)$`).test(text.trim());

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
