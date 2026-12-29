export interface ShotDetails {
  size: string;
  angle: string;
  movement: string;
}

/** The standard sizes, and every way of writing them. The longer names come first, so "medium close-up" isn't read as "close-up". */
export const shotSizes: { short: string; name: string; written: string }[] = [
  { short: 'ECU', name: 'Extreme close-up', written: String.raw`extreme[\s-]close[\s-]?ups?|big[\s-]close[\s-]?ups?` },
  { short: 'MCU', name: 'Medium close-up', written: String.raw`(?:medium|mid)[\s-]close[\s-]?ups?` },
  { short: 'CU', name: 'Close-up', written: String.raw`close[\s-]?ups?` },
  { short: 'MWS', name: 'Medium wide shot', written: String.raw`(?:medium|mid)[\s-](?:wide|long|full)(?:[\s-]shots?)?` },
  { short: 'MS', name: 'Medium shot', written: String.raw`(?:medium|mid)[\s-]?shots?` },
  { short: 'EWS', name: 'Extreme wide shot', written: String.raw`(?:extreme|very)[\s-](?:wide|long)(?:[\s-]shots?)?` },
  { short: 'WS', name: 'Wide shot', written: String.raw`wide[\s-]?shots?` },
  { short: 'LS', name: 'Long shot', written: String.raw`long[\s-]?shots?` },
  { short: 'FS', name: 'Full shot', written: String.raw`full[\s-]?shots?` },
  { short: '2S', name: 'Two-shot', written: String.raw`(?:two|2)[\s-]shots?` },
  { short: 'EST', name: 'Establishing shot', written: String.raw`establishing(?:[\s-]shots?)?` },
  { short: 'INS', name: 'Insert', written: String.raw`insert[\s-]shots?` },
];
/** The order they're listed in, from closest to furthest. */
export const sizeChoices = ['ECU', 'CU', 'MCU', 'MS', 'MWS', 'WS', 'EWS', 'LS', 'FS', '2S', 'EST', 'INS'].map(
  (short) => shotSizes.find((size) => size.short === short)!,
);
export const angleChoices = ['Eye level', 'Low angle', 'High angle', 'Dutch angle', 'Overhead', 'Aerial', 'OTS', 'POV'];
export const movementChoices = [
  'Static', 'Pan', 'Tilt', 'Push in', 'Pull out', 'Zoom', 'Tracking', 'Dolly', 'Crane', 'Drone', 'Handheld', 'Steadicam',
];

// Abbreviations only count in capitals. Ordinary words only count in a phrase about the camera.
const sizeWords = shotSizes.map(({ short, written }) => ({ short, pattern: new RegExp(String.raw`\b(?:${written})\b`, 'i') }));
/** "Wide on the street" is a size too, but only where a shot starts. */
const startingSizes = [
  { short: 'WS', pattern: /^wide\b(?=\s*(?:$|[:,.–—-]|on\b|of\b))/i },
  { short: 'CU', pattern: /^close\b(?=\s*(?:$|[:,.–—-]|on\b|of\b))/i },
  { short: 'INS', pattern: /^insert\b(?=\s*(?:$|[:,.–—-]|on\b|of\b))/i },
];
const letters: Record<string, string> = { XCU: 'ECU', BCU: 'ECU', MLS: 'MWS', VWS: 'EWS', ELS: 'EWS', XLS: 'EWS' };
const sizeLetters = new RegExp(String.raw`\b(?:${[...shotSizes.map(({ short }) => short), ...Object.keys(letters)].filter((one) => !/EST|INS/.test(one)).join('|')})\b`, 'g');
/** Some words are only about the camera when the right word comes next, so "overhead lights" and "Dolly waits" don't count. */
const then = (words: string) => String.raw`(?=\s*(?:$|[,.;:!–—-]|(?:${words})\b))`;
const ways = 'shot|in|out|up|down|back|forward|left|right|to|across|along|past|through|towards?|over|around|with|behind|into|from';
const angles = new RegExp(
  String.raw`\b(?:(?:low|high|dutch|wide|canted)[\s-]angles?|eye[\s-]level|top[\s-]down|bird['’]s[\s-]eye(?: view)?|worm['’]s[\s-]eye(?: view)?|over[\s-]the[\s-]shoulder|point of view)\b` +
    String.raw`|\b(?:overhead|aerial)${then('shot|view|angle|of|on|looking')}`,
  'i',
);
const angleLetters = /\b(?:OTS|POV)\b/;
const movements = new RegExp(
  String.raw`\b(?:(?:slow(?:ly)?|quick(?:ly)?|fast|whip|gentle|gently)\s+(?:pan|tilt|zoom|push(?:[\s-]in)?|pull(?:[\s-](?:out|back))?|dolly|track)(?:s|es|ning|ing)?|pan(?:s|ning)?\s+(?:to|across|over|left|right|up|down|from|along|around)|tilt(?:s|ing)?\s+(?:up|down)|push(?:es|ing)?[\s-]in|pull(?:s|ing)?[\s-](?:out|back)|zoom(?:s|ing)?\s+(?:in|out)|tracking shot|(?:dolly|crane|drone|static) shot|dolly (?:in|out)|crane (?:up|down)|steadicam|locked[\s-]off)\b` +
    String.raw`|\b(?:dolly|crane|drone|tracking)${then(ways)}|\bhand[\s-]?held${then(`camera|follow(?:s|ing)?|on|of|as|close|wide|${ways}`)}` +
    String.raw`|\bstatic${then('shot|wide|close|medium')}`,
  'i',
);

/** What can come straight after MS when it's a shot, as in "MS of the door". */
const afterSize = /^(?:of|on|the|an?|from|through|over|with|as|to|in|at|into|across|his|her|their|my|our|its|both|two|three|shot)$/i;

/**
 * "Ms Jones" or "MS JONES", where the letters could be somebody's title and not a medium shot. Gives
 * back those words, or null when it's clear.
 */
export function unclearTitle(text: string): string | null {
  for (const { 0: found, 1: next } of text.matchAll(/\b(?:MS|Ms|ms)\.?\s+(\p{L}[\p{L}'’-]*)/gu)) {
    if (/^\p{Lu}/u.test(next!) && !afterSize.test(next!)) return found;
  }
  return null;
}

const first = (text: string, ...patterns: RegExp[]) => {
  for (const pattern of patterns) {
    const found = pattern.exec(text)?.[0];
    if (found) return found;
  }
  return '';
};

/** The standard short name for the size a shot is written with, such as MS for "mid shot". */
function sizeIn(text: string): string {
  const start = text.trimStart();
  const found = [...sizeWords, ...startingSizes].filter(({ pattern }) => pattern.test(start));
  if (found.length > 0) {
    const places = found.map((one, index) => ({ ...one, at: one.pattern.exec(start)!.index, index }));
    return places.sort((a, b) => a.at - b.at || a.index - b.index)[0]!.short;
  }
  const unclear = unclearTitle(text);
  for (const { 0: short, index } of text.matchAll(sizeLetters)) {
    if (short === 'MS' && unclear && text.startsWith(unclear, index)) continue;
    return letters[short] ?? short;
  }
  return '';
}

/** Finds a size, angle or movement you've already written. Anything you haven't stays blank. */
export const readShot = (text: string): ShotDetails => ({
  size: sizeIn(text),
  angle: first(text, angles, angleLetters),
  movement: first(text, movements),
});

/** The first part of a line that sounds like a camera direction, in your own words. */
export function cameraWords(text: string): string {
  const line = text.trimStart();
  const patterns = [...sizeWords, ...startingSizes].map(({ pattern }) => pattern);
  patterns.push(angles, angleLetters, movements);
  if (sizeIn(text)) patterns.push(new RegExp(sizeLetters.source));
  let best = { at: Infinity, words: '' };
  for (const pattern of patterns) {
    const found = pattern.exec(line);
    if (!found || found.index > best.at) continue;
    if (found.index < best.at || found[0].length > best.words.length) best = { at: found.index, words: found[0] };
  }
  return best.words;
}
