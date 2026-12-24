import type { EditorState, Transaction } from 'prosemirror-state';
import { hasItemDetails, type Item, type ItemCategory, itemFinder, itemKey, joinItems, newItem, nextColour } from '../../shared/film/items';
import { lineOf, schema, settingsOf } from '../../shared/script/schema';
import { mentionsOf, type Tag, tagsIn } from '../../shared/script/tags';
import { isFound, keyOf, leaveOut, leaveOutHere, type Thing } from '../../shared/script/things';
import { unmarked } from './plugins/revisions';

/** Some words in one line of the script. */
export interface Words {
  from: number;
  to: number;
  text: string;
}

const edges = /^[^\p{L}\p{N}#$]+|[^\p{L}\p{N}%]+$/gu;
const word = /[\p{L}\p{N}]+(?:['’.-][\p{L}\p{N}]+)*/gu;

/** The words to tag: the ones you've selected in one line, or the tag or word the cursor's in. */
export function wordsToTag(state: EditorState): Words | null {
  const { doc, selection } = state;
  const { $from, $to, empty } = selection;
  const line = $from.parent;
  if (line.type.name !== 'line' || !$from.sameParent($to)) return null;
  const start = $from.start();
  const text = line.textContent;
  if (empty) {
    const tagged = tagAt(state)?.tag;
    if (tagged) return { from: tagged.from, to: tagged.to, text: tagged.text };
    const at = $from.parentOffset;
    for (const { index, 0: found } of text.matchAll(word)) {
      if (index <= at && at <= index + found.length) return { from: start + index, to: start + index + found.length, text: found };
    }
    return null;
  }
  const chosen = doc.textBetween($from.pos, $to.pos, undefined, '\n');
  const before = chosen.length - chosen.replace(edges, (part, at: number) => (at === 0 ? '' : part)).length;
  const trimmed = chosen.replace(edges, '');
  const from = $from.pos + before;
  return trimmed ? { from, to: from + trimmed.length, text: trimmed.replace(/\s+/g, ' ') } : null;
}

/** The tag the cursor's in, or on the edge of, and what it points to. */
export function tagAt({ doc, selection }: EditorState): { tag: Tag; item: Item } | null {
  const { $from, $to } = selection;
  if ($from.parent.type.name !== 'line' || !$from.sameParent($to)) return null;
  const here = tagsIn(doc).filter(({ line }) => line === lineOf($from.parent).id);
  const tag = here.find(({ from, to }) => from <= $from.pos && $to.pos <= to);
  const item = tag && itemFinder(settingsOf(doc).items)(tag.item);
  return tag && item ? { tag, item } : null;
}

/** Tagging doesn't change what's written, so it's never marked as a revision. */
const quietly = (tr: Transaction) => tr.setMeta(unmarked, true);

const mark = (id: string) => schema.marks.item.create({ id });
const setItems = (tr: Transaction, items: Item[]) => tr.setDocAttribute('items', items);

/** Takes out elements that were only ever a tag, now that nothing points to them. */
function dropUnused(tr: Transaction, ids: string[]): void {
  if (ids.length === 0) return;
  const { items } = settingsOf(tr.doc);
  const find = itemFinder(items);
  const used = new Set(tagsIn(tr.doc).map(({ item }) => find(item)));
  const gone = new Set(ids.map(find).filter((item) => item && !used.has(item) && !hasItemDetails(item)));
  if (gone.size > 0) setItems(tr, items.filter((item) => !gone.has(item)));
}

export type TagChoice = { category: string } | { item: string };

/**
 * Tags some words. If there's already an element with that name in the category you chose, they
 * point to it, so one umbrella is only ever on the list once. Choosing another category for words
 * that are already tagged moves their element there, along with everything you've written about it.
 */
export function tagWords(
  state: EditorState,
  { from, to, text }: Words,
  choice: TagChoice,
  /** Whether the film has other scripts, which might be using an element this one isn't. */
  hasOtherScripts: boolean,
): { change: Transaction; item: Item } {
  const { items } = settingsOf(state.doc);
  const before = tagsIn(state.doc).filter((tag) => tag.from < to && tag.to > from);
  const tr = quietly(state.tr);
  const [same] = before;
  const now = same?.from === from && same.to === to ? itemFinder(items)(same.item) : undefined;
  if (now && 'category' in choice) {
    const { category } = choice;
    const other = items.find((one) => one !== now && one.category === category && itemKey(one.name) === itemKey(now.name));
    const moved = items.map((one) => (one === now ? { ...one, category } : one));
    if (now.category !== category) setItems(tr, other ? joinItems(moved, other.id, now.id) : moved);
    return { change: tr, item: settingsOf(tr.doc).items.find(({ id }) => id === (other ?? now).id)! };
  }
  const known =
    'item' in choice
      ? items.find(({ id }) => id === choice.item)
      : items.find(({ name, category }) => category === choice.category && itemKey(name) === itemKey(text));
  const item = known ?? newItem(text, 'category' in choice ? choice.category : '');
  if (!known) setItems(tr, [...items, item]);
  tr.addMark(from, to, mark(item.id));
  if (!hasOtherScripts) dropUnused(tr, before.map((tag) => tag.item));
  return { change: tr, item };
}

/** Remembers that Auto Tag shouldn't bring something back. */
const leaveAlone = (tr: Transaction, key: string) => tr.setDocAttribute('ignored', [...new Set([...settingsOf(tr.doc).ignored, key])]);

/** Takes a tag off some words. The element stays on the list if there's anything else to it. */
export function untag(state: EditorState, { from, to, item, line, text }: Tag, hasOtherScripts: boolean): Transaction {
  const tr = quietly(state.tr).removeMark(from, to, schema.marks.item);
  if (!hasOtherScripts) dropUnused(tr, [item]);
  const $from = state.doc.resolve(from);
  const start = $from.parentOffset;
  if (isFound($from.parent, start, start + to - from, settingsOf(state.doc))) leaveAlone(tr, leaveOutHere(text, line));
  return tr;
}

/** Tags everywhere else an element's name turns up. Null when there's nowhere, or it's been deleted. */
export function tagMentions(state: EditorState, { id, name }: Item): Transaction | null {
  if (!itemFinder(settingsOf(state.doc).items)(id)) return null;
  const tr = quietly(state.tr);
  for (const { from, to } of mentionsOf(state.doc, name)) tr.addMark(from, to, mark(id));
  return tr.docChanged ? tr : null;
}

/** Tags what Scripter's found, everywhere it is. Anything that isn't on the list yet is put there. */
export function tagThings(state: EditorState, things: Thing[]): Transaction | null {
  const { items } = settingsOf(state.doc);
  const tr = quietly(state.tr);
  const added: Item[] = [];
  for (const { item, name, category, places } of things) {
    const id = item ?? added[added.push(newItem(name, category)) - 1]!.id;
    for (const { from, to } of places) tr.addMark(from, to, mark(id));
  }
  if (added.length > 0) setItems(tr, [...items, ...added]);
  return things.length > 0 ? tr : null;
}

/** Changes the list of elements, and nothing in the script. */
export function changeItems(state: EditorState, make: (items: Item[]) => Item[]): Transaction | null {
  const { items } = settingsOf(state.doc);
  const next = make(items);
  return next === items ? null : quietly(setItems(state.tr, next));
}

export const changeItem = (state: EditorState, id: string, part: Partial<Item>): Transaction | null =>
  changeItems(state, (items) => items.map((item) => (item.id === id ? { ...item, ...part } : item)));

/** Puts something on the list yourself. If it's there already, it's only added to the scene. */
export function addItem(state: EditorState, name: string, category: string, scene?: string): { change: Transaction | null; item: Item } {
  const { items } = settingsOf(state.doc);
  const scenes = scene ? [scene] : [];
  const known = items.find((one) => one.category === category && itemKey(one.name) === itemKey(name));
  if (!known) {
    const item = newItem(name.trim(), category, { scenes });
    return { change: changeItems(state, () => [...items, item]), item };
  }
  const isThere = !scene || known.scenes.includes(scene);
  return { change: isThere ? null : changeItem(state, known.id, { scenes: [...known.scenes, scene] }), item: known };
}

/** Adds a category as part of a bigger change, if it isn't there yet. */
export function newCategory(tr: Transaction, category: ItemCategory): Transaction {
  const { itemCategories } = settingsOf(tr.doc);
  if (itemCategories.some(({ id }) => id === category.id)) return tr;
  const colour = category.colour || nextColour(itemCategories);
  return tr.setDocAttribute('itemCategories', [...itemCategories, { ...category, colour }]);
}

export const changeCategories = (state: EditorState, categories: ItemCategory[]): Transaction =>
  quietly(state.tr.setDocAttribute('itemCategories', categories));

/** Takes an element off the list, and its tags out of the script. */
export function removeItem(state: EditorState, id: string): Transaction {
  const settings = settingsOf(state.doc);
  const { items } = settings;
  const find = itemFinder(items);
  const tr = quietly(state.tr);
  for (const { from, to, item } of tagsIn(state.doc)) if (find(item)?.id === id) tr.removeMark(from, to, schema.marks.item);
  const gone = find(id);
  const key = gone && keyOf(gone, settings);
  if (key) leaveAlone(tr, leaveOut({ key }));
  return setItems(tr, items.filter((item) => item.id !== id));
}
