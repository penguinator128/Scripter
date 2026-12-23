// Clues that a line is somebody talking, when nothing labels it. They only ever read your words.

export type Clue = 'past' | 'thought' | 'starts' | 'asks';

export interface Voice {
  /** How much it sounds like somebody talking. Below 1, it's more likely to be action. */
  score: number;
  /** Above 0 it sounds more like a voiceover, and below 0 more like talking to somebody. */
  lean: number;
  /** The words that gave it away, such as "I" and "my". */
  says: string[];
  clues: Clue[];
}

/** From here up it's almost certainly somebody talking. */
export const surelySpoken = 2.5;
/** From here up it's worth asking. */
export const maybeSpoken = 2;

const inQuotes = /["“«][^"”»]*["”»]/g;
const me = /(?<![\p{L}'’])(?:i|i['’](?:m|d|ll|ve)|me|my|mine|myself|we|we['’](?:re|d|ll|ve)|us|our|ours|ourselves)(?![\p{L}'’])/giu;
const you = /(?<![\p{L}'’])(?:you|you['’](?:re|d|ll|ve)|your|yours|yourself|yourselves)(?![\p{L}'’])/giu;
/** "We see" and "we're close on" are the camera talking, not a person. */
const camera =
  /\bwe(?:['’](?:re|ll))?\s+(?:(?:now|then|slowly|just|can|only|also|are|do not|don['’]t|never|finally)\s+)*(?:see|hear|follow|pan|tilt|push|pull|track|zoom|cut|drift|glide|reveal|fade|linger|hold on|stay (?:on|with)|move|pass|discover|glimpse|in|on|at|inside|outside|close|behind|above|below|underwater|looking|learn|find out)\b/gi;

const certainlyPast =
  /\b(?:was|were|wasn['’]t|weren['’]t|had|hadn['’]t|did|didn['’]t|went|took|thought|knew|came|told|gave|met|ran|stood|understood|woke|wrote|began|became|brought|bought|chose|drew|drove|fell|forgot|grew|led|meant|rode|rang|rose|shook|sang|sank|slept|spoke|spent|stole|swam|swore|taught|tore|threw|wore|won|said|asked|would|wouldn['’]t|couldn['’]t|used to)\b/gi;
/** These are ordinary words too, so they need somebody in front of them. */
const pastAfterSomebody =
  /\b(?:i|we|you|he|she|they|it|and|then|never|always|just|who|that|nobody|everybody|everyone|\p{Lu}\p{Ll}+)\s+(?:\p{Ll}+ly\s+)?(?:sat|felt|saw|left|kept|made|found|got|heard|held|lost|broke|built|caught|hid|lay|laid|paid|sent|stuck|struck|put|read|(?!(?:n|f|sp|bl|br|s|w|h|exc|proc|succ|ind)eed\b)\p{Ll}{2,}ed)\b/giu;
const thinking =
  /\b(?:remember(?:ed|ing|s)?|forg(?:et|ets|etting|ot|otten)|wonder(?:ed|ing)?|wish(?:ed)?|reali[sz](?:e|ed)|believ(?:e|ed)|suppose|convinced?|hop(?:e|ed)|miss(?:ed)?|regret(?:ted)?|imagin(?:e|ed)|maybe|perhaps|never|always|sometimes|somehow|used to|if only|back then|one day|looking back|no matter|after all|in the end|the truth|for years|all those years|every time|the (?:first|last) time|guess|think|thought|knew|knowing)\b/gi;
const startsLikeTalk =
  /^(?:so|well|look|listen|okay|ok|yeah|yes|no|hey|oh|because|and|but|wait|please|sorry|thanks|thank you|hello|hi|goodbye|bye|come on|let['’]s|don['’]t|how come)\b(?!\s+one\b)/i;
/** Said to somebody, there and then. */
const saidToSomebody =
  /^(?:look|listen|okay|ok|yeah|yes|no|hey|wait|please|sorry|thanks|thank you|hello|hi|bye|come on|let['’]s|don['’]t|how come)\b(?!\s+one\b)/i;
const shortened = /\b\p{L}+n['’]t\b|\b(?:it|that|there|what|who|he|she)['’]s\b/iu;

/** "Sam walks", "the door is" and so on: something we'd see on the screen. */
const weSee =
  /^(?:(?:[Tt]he|[Aa]n?|[Hh]is|[Hh]er|[Tt]heir|[Mm]y|[Oo]ur|[Yy]our)\s+[\p{L}'’-]+|(?!(?:I|We|You|Where|What|Who|Why|How|When|Which|This|That|These|Those|The|An?|His|Her|Their|My|Our|Your|Nothing|Everything)\b)\p{Lu}[\p{L}'’-]*(?:\s+\p{Lu}[\p{L}'’-]*)?)\s+(?:(?:slowly|still|just|then|now|\p{Ll}+ly)\s+)?(?!(?:was|us|this|as|always|perhaps|sometimes)\b)(?:is|are|has|\p{Ll}+[^\Ws'’]s)\b/u;

const wordCount = (text: string) => text.match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu)?.length ?? 0;
const tidyWord = (word: string) => word.toLowerCase().replace(/^i(?=$|['’])/, 'I');

/** Listens to one line, without knowing what's around it. */
export function listen(line: string): Voice {
  const text = line.replace(inQuotes, ' ').trim();
  const clues: Clue[] = [];
  let score = 0;
  let lean = 0;

  const said = text.replace(camera, ' ');
  const mine = said.match(me) ?? [];
  // "US" and "ME" in capitals are more often a country or initials.
  const own = mine.filter((word) => !/^(?:US|ME)$/.test(word) || text === text.toUpperCase());
  const yours = said.match(you) ?? [];
  if (own.length > 0) score += Math.min(3, 1.5 + own.length / 2);
  if (yours.length > 0) score += Math.min(2, 1 + yours.length / 2);
  const says = [...new Set([...own, ...yours].map(tidyWord))];

  const past = (text.match(certainlyPast)?.length ?? 0) + (text.match(pastAfterSomebody)?.length ?? 0);
  if (past > 0) {
    score += past > 1 ? 1.5 : 1;
    lean += 1.5;
    clues.push('past');
  }
  const thoughts = new Set((text.match(thinking) ?? []).map((word) => word.toLowerCase())).size;
  const length = wordCount(text);
  if (thoughts > 0) {
    score += thoughts > 1 ? 1.5 : 1;
    // "I think we made it" is just as likely to be said out loud.
    if (length >= 8) lean += thoughts > 1 ? 1.5 : 1;
    clues.push('thought');
  }
  if (startsLikeTalk.test(text)) {
    score += 1;
    clues.push('starts');
  }
  if (saidToSomebody.test(text)) lean -= 2.5;
  if (text.endsWith('?')) {
    score += 1;
    lean -= 1.5;
    clues.push('asks');
  } else if (/!["”’]?$/.test(text)) {
    score += 0.5;
    lean -= 1;
  }
  if (shortened.test(text)) {
    score += 0.5;
    lean -= 0.5;
  }
  const sentences = text.split(/(?<=[.!?…])\s+/).filter(Boolean);
  const seen = sentences.filter((sentence) => weSee.test(sentence)).length;
  if (seen > 0) score -= ((/^(?:my|our|your)\b/i.test(text) ? 1 : 2) * seen) / sentences.length;

  lean += length >= 25 ? 1.5 : length >= 12 ? 1 : length <= 6 ? -1 : 0;
  if (own.length > 0 && yours.length === 0) lean += 0.5;
  if (past === 0 && yours.length > 0) lean -= 1;
  return { score, lean, says, clues };
}
