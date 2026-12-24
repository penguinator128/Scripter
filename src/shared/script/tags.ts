import type { Node } from 'prosemirror-model';
import { castCategory, type Item, itemFinder, itemKey, newItem } from '../film/items';
import { aboutPerson, isCast, pageFinder } from '../film/people';
import { characterName, eachLine, type Scene } from './scenes';
import { lineOf, type ScriptSettings } from './schema';

/** Some words in the script that say what an element is. */
export interface Tag {
  /** The element they point to. */
  item: string;
  from: number;
  to: number;
  text: string;
  line: string;
  /** The scene they're in, unless they're before the first one. */
  scene: string | null;
}

type TagInLine = Pick<Tag, 'item' | 'from' | 'to' | 'text'>;
const known = new WeakMap<Node, TagInLine[]>();

/** The tags in one line. They're remembered until it changes, so typing in a long script stays quick. */
export function tagsInLine(line: Node): TagInLine[] {
  const before = known.get(line);
  if (before) return before;
  const tags: TagInLine[] = [];
  line.forEach((node, from) => {
    const item = node.marks.find(({ type }) => type.name === 'item')?.attrs.id as string | undefined;
    if (!item) return;
    const [to, text] = [from + node.nodeSize, node.text ?? '\n'];
    const last = tags.at(-1);
    // Part of it might be in bold, but it's still one thing.
    if (last?.item === item && last.to === from) Object.assign(last, { to, text: last.text + text });
    else tags.push({ item, from, to, text });
  });
  known.set(line, tags);
  return tags;
}

/** Every tag in the script, in order. Omitted scenes aren't being filmed, so theirs wait with them. */
export function tagsIn(doc: Node, scenes: Scene[] = []): Tag[] {
  const tags: Tag[] = [];
  let index = -1;
  eachLine(doc, (line, pos) => {
    while (scenes[index + 1] && scenes[index + 1]!.from <= pos) index++;
    const place = { line: lineOf(line).id, scene: scenes[index]?.id ?? null };
    for (const { from, to, ...tag } of tagsInLine(line)) tags.push({ ...tag, ...place, from: pos + 1 + from, to: pos + 1 + to });
  });
  return tags;
}

/** An element, with everywhere the script needs it. */
export interface GatheredItem extends Item {
  tags: Tag[];
  /** Every scene it's in, in order: the ones it's tagged in and the ones you've added. */
  inScenes: Scene[];
  /** Whether they speak, which the script says by itself. */
  isCharacter: boolean;
  /**
   * For somebody in the cast, the name their page is under. Their picture, description and notes are
   * the ones on that page.
   */
  person: string | null;
}

export const isNeededIn = ({ inScenes }: GatheredItem, { id }: Pick<Scene, 'id'>): boolean =>
  inScenes.some((scene) => scene.id === id);

/** Puts the film's elements together with this script, and everyone who speaks in it. */
export function gatherItems(doc: Node, scenes: Scene[], settings: ScriptSettings): GatheredItem[] {
  const { items, itemCategories, people } = settings;
  const find = itemFinder(items);
  const tags = new Map<string, Tag[]>(items.map(({ id }) => [id, []]));
  for (const tag of tagsIn(doc, scenes)) {
    const item = find(tag.item);
    if (item) tags.get(item.id)!.push(tag);
  }
  const isFilmed = (scene: Scene) => !scene.omitted;
  const speakers = new Set(itemCategories.some(({ id }) => id === castCategory) ? scenes.flatMap(({ characters }) => characters) : []);
  const pageOf = pageFinder(people, new Set(speakers));
  const fromPage = (name: string) => {
    const { name: person, picture, description, notes } = aboutPerson(settings, pageOf(name)?.name ?? name);
    return { person, picture, description, notes };
  };
  const gathered = items.map((item): GatheredItem => {
    const here = tags.get(item.id)!;
    const ids = new Set([...item.scenes, ...here.map(({ scene }) => scene)]);
    // Somebody tagged as Cast who also speaks is one person, not two.
    const name = isCast(item) ? characterName(item.name) : '';
    const speaks = speakers.delete(name);
    const isIn = (scene: Scene) => ids.has(scene.id) || (speaks && scene.characters.includes(name));
    return {
      ...item,
      tags: here,
      inScenes: scenes.filter((scene) => isFilmed(scene) && isIn(scene)),
      isCharacter: speaks,
      person: null,
      ...(name && fromPage(name)),
    };
  });
  const others = [...speakers].map((name): GatheredItem => ({
    ...newItem(name, castCategory, { id: `character ${name}` }),
    ...fromPage(name),
    tags: [],
    inScenes: scenes.filter(({ characters }) => characters.includes(name)),
    isCharacter: true,
  }));
  return [...gathered, ...others];
}

/** Lines where a word is a name or an instruction, not a thing. */
const notMentions = new Set(['character', 'note', 'transition', 'fade']);
const special = /[.*+?^${}()|[\]\\]/g;

/** Everywhere else some words turn up that isn't tagged yet, whatever their capitals are like. */
export function mentionsOf(doc: Node, name: string): { from: number; to: number; line: string }[] {
  const words = itemKey(name).replace(special, '\\$&').replaceAll(' ', '\\s+');
  if (!words) return [];
  const pattern = new RegExp(`(?<![\\p{L}\\p{N}])${words}(?![\\p{L}\\p{N}])`, 'giu');
  const found: { from: number; to: number; line: string }[] = [];
  eachLine(doc, (line, pos) => {
    const { id, type } = lineOf(line);
    if (notMentions.has(type)) return;
    const tagged = tagsInLine(line);
    for (const { index, 0: text } of line.textContent.matchAll(pattern)) {
      const end = index + text.length;
      if (tagged.some(({ from, to }) => from < end && to > index)) continue;
      found.push({ from: pos + 1 + index, to: pos + 1 + end, line: id });
    }
  });
  return found;
}

export const itemOrders = { category: 'Category', scene: 'Scene', status: 'Status', who: 'Who’s Bringing It' } as const;
export type ItemOrder = keyof typeof itemOrders;

export interface ItemGroup {
  id: string;
  name: string;
  colour?: string;
  items: GatheredItem[];
}

/** Which elements to list. Anything that's blank lets them all through. */
export interface ItemFilter {
  words: string;
  /** A category's ID, or "none" for elements that haven't got one. */
  category: string;
  /** A status, or "none". */
  status: string;
  /** A scene's ID, "script" for any scene in this script, or "none" for elements that aren't in one. */
  scene: string;
}

export function filterItems(items: GatheredItem[], filter: ItemFilter, { itemCategories }: ScriptSettings): GatheredItem[] {
  const { category, status, scene } = filter;
  const names = new Map(itemCategories.map(({ id, name }) => [id, name]));
  const words = itemKey(filter.words).split(' ');
  return items.filter((item) => {
    if (category && (category === 'none' ? names.has(item.category) : item.category !== category)) return false;
    if (status && item.status !== (status === 'none' ? '' : status)) return false;
    if (scene === 'none' || scene === 'script') {
      if (item.inScenes.length > 0 !== (scene === 'script')) return false;
    } else if (scene && !isNeededIn(item, { id: scene })) return false;
    const { name, description, quantity, who, source, notes } = item;
    const about = itemKey([name, description, quantity, who, source, notes, names.get(item.category) ?? ''].join(' '));
    return words.every((word) => about.includes(word));
  });
}

const byName = new Intl.Collator('en-AU', { numeric: true, sensitivity: 'base' });

/** Sorts elements into groups. Something that's in three scenes is listed under all three. */
export function groupItems(items: GatheredItem[], order: ItemOrder, scenes: Scene[], { itemCategories }: ScriptSettings): ItemGroup[] {
  const sorted = items.toSorted((a, b) => byName.compare(a.name, b.name));
  const groups: ItemGroup[] = [];
  const add = (id: string, name: string, belongs: (item: GatheredItem) => boolean, colour?: string) => {
    const here = sorted.filter(belongs);
    if (here.length > 0) groups.push({ id, name, colour, items: here });
  };
  if (order === 'category') {
    for (const { id, name, colour } of itemCategories) add(id, name || 'Unnamed Category', ({ category }) => category === id, colour);
    add('', 'No Category', ({ category }) => !itemCategories.some(({ id }) => id === category));
  } else if (order === 'scene') {
    for (const scene of scenes) add(scene.id, `${scene.number}. ${scene.heading || 'Untitled scene'}`, (item) => isNeededIn(item, scene));
    add('', 'Not in a Scene', ({ inScenes }) => inScenes.length === 0);
  } else if (order === 'status') {
    for (const status of ['Need', 'Have', 'Packed', 'Returned']) add(status, status, (item) => item.status === status);
    add('', 'No Status', ({ status }) => !status);
  } else {
    const names = [...new Set(sorted.map(({ who }) => who.trim()).filter(Boolean))].sort(byName.compare);
    for (const name of names) add(name, name, ({ who }) => who.trim() === name);
    add('', 'Nobody Yet', ({ who }) => !who.trim());
  }
  return groups;
}
