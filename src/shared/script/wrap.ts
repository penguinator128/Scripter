/**
 * Decides where a line of text wraps. The PDF follows this directly, and the editor is drawn by
 * Chromium, so these are Chromium's own rules plus the tidier dashes in keepTogether below.
 * A test types awkward text into the real app and checks that both wrap in the same places.
 */

/** After these characters a new line can start, but only before the characters listed. */
const breaksAfter: Record<string, string> = {
  '-': 'a#%&*+<=>@_~|([{½£€•',
  '?': 'a1#$%&(*+-<=>@[_{|~½£€•',
  '—': 'a1#$%&(*+<=>@[_{~½£€•',
  '–': 'a1#$%&(*+<=>@[_{~½£€•',
  '…': 'a1#$%&(*+<=>@[_{~½£€•',
};
const closing = '!"#%&)*+,./:;=>]|}~';
const opening = '(<[{';

/**
 * Dashes stay with the word before them, and with any punctuation straight after them. The slash and
 * exclamation mark are for Firefox, which would split "A/B". The others never do.
 */
export const keepTogether = /\S?—+|[/!][A-Za-z]—*|-[-"'”’)\]},.;:!?…>]+/gu;

const isSpace = (character: string) => character === ' ' || character === '\t';
const isLetter = (character: string) => /\p{L}/u.test(character);
const isDigit = (character: string) => character >= '0' && character <= '9';

function canBreakBetween(text: string, index: number): boolean {
  const before = text[index - 1]!;
  const after = text[index]!;
  if (isSpace(before)) return !isSpace(after);
  if (isSpace(after)) return false;

  if (before === '-' && isDigit(after)) {
    // Splits "2019-2020", but never separates a minus sign from its number.
    const beforeDash = text[index - 2];
    return beforeDash !== undefined && /[a-z0-9]/i.test(beforeDash);
  }
  const list = breaksAfter[before];
  if (list) return list.includes(isLetter(after) ? 'a' : isDigit(after) ? '1' : after);
  if ((before === '/' || before === '!') && isLetter(after)) return after > '\u007f';
  return closing.includes(before) && opening.includes(after);
}

/** Where each wrapped line starts. The first is always 0. */
export function wrap(text: string, width: number): number[] {
  const starts = [0];
  let column = 0;
  let lastBreak = 0;

  const together = new Set<number>();
  if (text.includes('-') || text.includes('—')) {
    for (const match of text.matchAll(keepTogether)) {
      for (let i = 1; i < match[0].length; i++) together.add(match.index + i);
    }
  }

  for (let index = 0; index < text.length; index++) {
    const character = text[index]!;
    if (character === '\n') {
      starts.push(index + 1);
      lastBreak = index + 1;
      column = 0;
      continue;
    }
    if (isLowSurrogate(character) || isCombining(character)) continue;

    const start = starts.at(-1)!;
    if (index > start && !together.has(index) && canBreakBetween(text, index)) lastBreak = index;

    // Spaces at the end of a line hang over the edge, so only visible characters can overflow.
    if (column >= width && !isSpace(character)) {
      const next = lastBreak > start ? lastBreak : index;
      starts.push(next);
      lastBreak = next;
      column = columns(text.slice(next, index));
    }
    column++;
  }
  return starts;
}

const isLowSurrogate = (character: string) => character >= '\udc00' && character <= '\udfff';
const isCombining = (character: string) => character >= '\u0300' && /\p{M}/u.test(character);

/** How many characters wide some text is on the page. */
export function columns(text: string): number {
  let count = 0;
  for (const character of text) if (!isCombining(character)) count++;
  return count;
}
