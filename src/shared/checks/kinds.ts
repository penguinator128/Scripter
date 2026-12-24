import type { ElementType } from '../script/elements';

/** Everything Scripter can keep an eye on. Each one can be turned off. They're listed in this order. */
export const checkKinds = {
  missing: { name: 'Missing Details', hint: 'A speech with nobody’s name on it, or a scene that doesn’t say where or when' },
  layout: { name: 'Formatting', hint: 'Layout slips, such as an empty line or a character with no dialogue' },
  spelling: { name: 'Spelling', hint: 'Words that aren’t in the dictionary' },
  names: { name: 'Names That Look Alike', hint: 'Two names that might be the same person or place, such as SAM and SAMM' },
  time: { name: 'Time of Day', hint: 'A jump in time between scenes you’ve connected on the node board' },
  links: { name: 'Not Linked to Anything', hint: 'Shots you haven’t placed in the script, and anything said that isn’t in a shot' },
  once: { name: 'Used Only Once', hint: 'A character or place that turns up once, in case it’s a typo' },
  long: { name: 'Long Speeches and Action', hint: 'Just a heads-up. Long ones can be great.' },
} as const satisfies Record<string, { name: string; hint: string }>;
export type CheckKind = keyof typeof checkKinds;
export const checkOrder = Object.keys(checkKinds) as CheckKind[];

/** Something one click can do about it. */
export type Fix = { name: string; hint?: string } & (
  | { do: 'remove' }
  | { do: 'element'; type: ElementType }
  /** Adds a line for you to fill in, above or below. */
  | { do: 'add'; type: 'character' | 'dialogue' }
  /** Puts something at the start or end of the line. */
  | { do: 'start'; text: string }
  | { do: 'end'; text: string }
  /** Uses one name everywhere the other one is. */
  | { do: 'rename'; what: 'character' | 'location'; from: string; to: string }
  | { do: 'spelling'; to: string }
  /** Leaves this alone from now on. */
  | { do: 'ignore' }
);

export interface Problem {
  kind: CheckKind;
  /** What it's about, in a way that stays the same wherever it turns up. */
  subject: string;
  /** The line to go to, if there is one, or the shot. */
  line: string | null;
  shot?: string;
  message: string;
  /** Your own words, to show which line it means. */
  words: string;
  /** What "always ignore" covers, in words. Null when there could only ever be one. */
  always: string | null;
  fixes: Fix[];
  /** True when it needs somebody's name typed in. */
  needsName?: boolean;
}

/** How "ignore always" is remembered. Adding the line makes it "ignore just this one". */
export const alwaysKey = ({ kind, subject }: Pick<Problem, 'kind' | 'subject'>) => `${kind}:${subject}`;
export const onceKey = (problem: Pick<Problem, 'kind' | 'subject' | 'line'>) => `${alwaysKey(problem)}@${problem.line ?? ''}`;
