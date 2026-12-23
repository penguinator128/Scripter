/** Turns who did what into the wording on the title page, such as "Written and Directed by Josh". */

interface Role {
  key: string;
  /** In the list you choose from. */
  name: string;
  /** Used when it's joined to another, as in "Written, Directed and Filmed by". */
  verb?: string;
  /** Used by itself, as in "Cinematography by". */
  noun: string;
}

/** In the order they're printed. */
export const roles = [
  { key: 'written', name: 'Written', verb: 'Written', noun: 'Written' },
  { key: 'directed', name: 'Directed', verb: 'Directed', noun: 'Directed' },
  { key: 'produced', name: 'Produced', verb: 'Produced', noun: 'Produced' },
  { key: 'cinematography', name: 'Cinematography / DOP', verb: 'Filmed', noun: 'Cinematography' },
  { key: 'edited', name: 'Edited', verb: 'Edited', noun: 'Edited' },
  { key: 'music', name: 'Music', noun: 'Music' },
  { key: 'sound', name: 'Sound', noun: 'Sound' },
  { key: 'design', name: 'Production Design', noun: 'Production Design' },
  { key: 'story', name: 'Story', noun: 'Story' },
  { key: 'custom', name: 'Custom role', noun: '' },
  { key: 'based', name: 'Based on', noun: 'Based on' },
] as const satisfies Role[];

export type RoleKey = (typeof roles)[number]['key'];

export interface Credit {
  id: string;
  role: RoleKey;
  /** The name of a custom role, such as Costumes. */
  label: string;
  names: string[];
}

/** Your own wording for a line. It's used only while the automatic wording is still the same. */
export interface CreditOverride {
  automatic: string;
  text: string;
}

export interface CreditLine {
  /** What the app would print, on one row. */
  automatic: string;
  /** What's printed, which can be more than one row. */
  text: string;
  isOwn: boolean;
}

const roleOf = (key: RoleKey): Role => roles.find((role) => role.key === key)!;
const orderOf = ({ role }: Credit) => roles.findIndex(({ key }) => key === role);

/** "A", "A and B", or "A, B and C". */
export function joinWithAnd(items: string[]): string {
  return items.length < 2 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;
}

const cleanNames = ({ names }: Credit) => names.map((name) => name.trim()).filter(Boolean);

/** The same people, whatever order or capitals they were typed in. */
const samePeople = (names: string[]) => [...new Set(names.map((name) => name.toLowerCase()))].sort().join('\n');

export function creditLines(
  credits: Credit[],
  overrides: CreditOverride[] = [],
  isStacked = false,
): CreditLine[] {
  const filled = credits
    .map((credit) => ({ credit, names: cleanNames(credit) }))
    .filter(({ names }) => names.length > 0)
    .sort((a, b) => orderOf(a.credit) - orderOf(b.credit));

  // Roles held by the same people share a line, in the place of the first one.
  const lines = new Map<string, { credits: Credit[]; names: string[] }>();
  for (const { credit, names } of filled) {
    const { verb } = roleOf(credit.role);
    // "Written" and "Directed" go before "by" together. "Music" and "Sound" do too, but not mixed.
    const isAlone = credit.role === 'based' || (credit.role === 'custom' && !credit.label.trim());
    const people = samePeople(names);
    const hasOtherVerbs = filled.some(
      (other) =>
        roleOf(other.credit.role).verb &&
        other.credit.role !== 'cinematography' &&
        samePeople(other.names) === people,
    );
    const isVerb = verb !== undefined && (credit.role !== 'cinematography' || hasOtherVerbs);
    const key = isAlone ? credit.id : `${isVerb ? 'verb' : 'noun'}\n${people}`;
    const line = lines.get(key);
    if (line) line.credits.push(credit);
    else lines.set(key, { credits: [credit], names });
  }

  return [...lines.values()].map(({ credits, names }) => {
    const isJoined = credits.some(({ role }) => role !== 'cinematography' && roleOf(role).verb);
    const labels = credits.map(({ role, label }) => {
      if (role === 'custom') return label.trim().replace(/\s+by$/i, '');
      const { verb, noun } = roleOf(role);
      return isJoined && verb ? verb : noun;
    });
    const what = joinWithAnd([...new Set(labels)].filter(Boolean));
    const who = joinWithAnd([...new Set(names)]);
    const [first] = credits;
    const before = first!.role === 'based' ? what : what && `${what} by`;
    const automatic = [before, who].filter(Boolean).join(' ');
    const own = overrides.find((override) => override.automatic === automatic);
    const plain = isStacked && before && first!.role !== 'based' ? `${before}\n${who}` : automatic;
    return { automatic, text: own?.text ?? plain, isOwn: own !== undefined };
  });
}

/** Works out the roles from a credit written as words, such as "Written and Directed by". */
export function readCredit(words: string, people: string, makeId: () => string): Credit[] {
  const names = people
    .split(/\n|,|&|\band\b/i)
    .map((name) => name.trim())
    .filter(Boolean);
  if (names.length === 0) return [];
  const label = words.trim().replace(/\s*\bby:?$/i, '');
  const parts = label.split(/,|&|\band\b/i).map((part) => part.trim().toLowerCase()).filter(Boolean);
  const known = parts.map((part) =>
    roles.find(({ key, noun, ...rest }) => {
      if (key === 'custom' || key === 'based') return false;
      return noun.toLowerCase() === part || ('verb' in rest && rest.verb.toLowerCase() === part);
    }),
  );
  if (parts.length > 0 && known.every((role) => role !== undefined)) {
    return known.map((role) => ({ id: makeId(), role: role.key, label: '', names }));
  }
  return [{ id: makeId(), role: 'custom', label, names }];
}
