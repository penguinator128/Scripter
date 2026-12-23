import type { Node } from 'prosemirror-model';
import { characterName, eachLine, locationIn, nameIn, parseHeading } from '../script/scenes';
import { lineOf, textOf } from '../script/schema';
import type { Problem } from './kinds';

interface Name {
  name: string;
  /** The way you've typed it most recently, because capitals are only how it's shown. */
  typed: string;
  /** Where it turns up. */
  lines: string[];
}

/** Every character who speaks and every place in a heading, with where they are. */
function gather(doc: Node): { characters: Name[]; locations: Name[] } {
  const characters = new Map<string, Name>();
  const locations = new Map<string, Name>();
  const add = (map: Map<string, Name>, name: string, typed: string, line: string) => {
    if (!name) return;
    const found = map.get(name) ?? { name, typed, lines: [] };
    found.typed = typed;
    found.lines.push(line);
    map.set(name, found);
  };
  eachLine(doc, (line) => {
    const { id, type } = lineOf(line);
    const text = textOf(line);
    const part = ({ from, to }: { from: number; to: number }) => text.slice(from, to);
    if (type === 'character') add(characters, characterName(text), part(nameIn(text)), id);
    if (type === 'scene') add(locations, parseHeading(text).location, part(locationIn(text)), id);
  });
  return { characters: [...characters.values()], locations: [...locations.values()] };
}

const titles = /^(?:MR|MRS|MS|MISS|MX|DR|SIR|LADY|LORD|OFFICER|DETECTIVE|NURSE|YOUNG|OLD|OLDER|YOUNGER)\.?\s+/;
const single = (name: string) => name.replace(/(\p{L})\1+/gu, '$1');
const bare = (name: string) => name.replace(/[^\p{L}\p{N}]/gu, '');

/** How many letters you'd have to change to get from one name to the other. Swapping two counts as one. */
export function distance(a: string, b: string): number {
  const rows = [Array.from({ length: b.length + 1 }, (_, index) => index)];
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      const isSame = a[i - 1] === b[j - 1];
      let best = Math.min(rows[i - 1]![j]! + 1, row[j - 1]! + 1, rows[i - 1]![j - 1]! + (isSame ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) best = Math.min(best, rows[i - 2]![j - 2]! + 1);
      row.push(best);
    }
    rows.push(row);
  }
  return rows[a.length]![b.length]!;
}

/** Whether two names are close enough to ask about. `uses` is how often the rarer one turns up. */
export function looksAlike(a: string, b: string, uses: number, isPerson: boolean): boolean {
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  if (bare(a) === bare(b) && bare(a) !== '') return true;
  if (short.length < 3) return false;
  // GUARD 1 and GUARD 2, or MR JONES and MRS JONES, are different on purpose.
  const withoutNumbers = (name: string) => name.replace(/[\s#]*(?:\d+|ONE|TWO|THREE|FOUR|FIVE|[A-D]|I{1,3})$/, '');
  if (withoutNumbers(a) === withoutNumbers(b)) return false;
  if (titles.test(a) && titles.test(b) && a.replace(titles, '') === b.replace(titles, '')) return false;
  if (single(a) === single(b)) return true;
  if (isPerson && long.startsWith(`${short} `) && !titles.test(`${short} `)) return true;
  if (long === `${short}S`) return uses === 1;
  if (a[0] !== b[0] && !(uses === 1 && short.length >= 4)) return false;
  const away = distance(a, b);
  // Short names used a lot, such as TOM and TIM, are clearly two people.
  if (away === 1) return uses < 3 || short.length > 5;
  return away === 2 && short.length >= 7 && uses <= 2;
}

/** Names that might be the same, and names that only turn up once. Nothing is ever joined by itself. */
export function checkNames(doc: Node): Problem[] {
  const { characters, locations } = gather(doc);
  return [...checkList(characters, 'character'), ...checkList(locations, 'location')];
}

function checkList(names: Name[], what: 'character' | 'location'): Problem[] {
  const problems: Problem[] = [];
  const isPerson = what === 'character';
  const asked = new Set<Name>();
  names.forEach((one, index) => {
    for (const other of names.slice(index + 1)) {
      if (!looksAlike(one.name, other.name, Math.min(one.lines.length, other.lines.length), isPerson)) continue;
      const [more, less] = one.lines.length >= other.lines.length ? [one, other] : [other, one];
      asked.add(less);
      const pair = [more.name, less.name];
      problems.push({
        kind: 'names',
        subject: [...pair].sort().join(' / '),
        line: less.lines[0]!,
        message: `Are ${pair.join(' and ')} the same ${isPerson ? 'person' : 'place'}?`,
        words: '',
        always: null,
        fixes: [
          { name: `Yes, Use ${more.name}`, do: 'rename', what, from: less.name, to: more.typed },
          { name: `Yes, Use ${less.name}`, do: 'rename', what, from: more.name, to: less.typed },
          { name: 'No, They’re Different', hint: 'It won’t ask about these two again', do: 'ignore' },
        ],
      });
    }
  });
  // Only when others turn up more often, because in a short film everything might be used once.
  if (names.some(({ lines }) => lines.length > 1)) {
    for (const one of names) {
      if (one.lines.length !== 1 || asked.has(one)) continue;
      problems.push({
        kind: 'once',
        subject: `${what} ${one.name}`,
        line: one.lines[0]!,
        message: `${one.name} ${isPerson ? 'speaks only once' : 'is used only once'}`,
        words: '',
        always: null,
        fixes: [],
      });
    }
  }
  return problems;
}
