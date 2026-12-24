import { newId } from '../id';

/**
 * Things a film needs, such as a red umbrella. On screen they're called elements. In here they're
 * items, because an element is already a kind of line in a script. They belong to the whole film,
 * and words tagged in any of its scripts point to them.
 */
export interface Item {
  /** Never changes, so the script can always find it. */
  id: string;
  name: string;
  /** The ID of its category, or nothing if it hasn't got one. */
  category: string;
  description: string;
  quantity: string;
  status: ItemStatus | '';
  /** Who's bringing it. */
  who: string;
  /** Where it's from. */
  source: string;
  cost: string;
  notes: string;
  /** The name of its picture. */
  picture: string;
  /** Scenes you've added it to yourself. The ones it's tagged in are always read from the script. */
  scenes: string[];
  /** Elements that turned out to be this one. Words tagged with their IDs still find it. */
  same: string[];
}

export const itemStatuses = ['Need', 'Have', 'Packed', 'Returned'] as const;
export type ItemStatus = (typeof itemStatuses)[number];

export const newItem = (name: string, category: string, rest: Partial<Item> = {}): Item => ({
  id: newId(), name, category, description: '', quantity: '', status: '', who: '', source: '', cost: '', notes: '', picture: '',
  scenes: [], same: [], ...rest,
});

/** What you've written about an element, apart from its name and category. */
export const itemDetails = ['description', 'quantity', 'status', 'who', 'source', 'cost', 'notes', 'picture'] as const;
export const hasItemDetails = (item: Item): boolean =>
  itemDetails.some((name) => item[name].trim() !== '') || item.scenes.length > 0;

export interface ItemCategory {
  id: string;
  name: string;
  /** Such as #8e6bd1. */
  colour: string;
}

const starting: [name: string, colour: string][] = [
  ['Props', '#8e6bd1'],
  ['Wardrobe', '#3f82d0'],
  ['Makeup', '#d264a5'],
  ['Set Dressing', '#4a9d5b'],
  ['Cast', '#d0524b'],
  ['Extras', '#c79320'],
  ['Vehicles', '#a8683a'],
  ['Animals', '#7f9a2e'],
  ['Weather', '#5aa9d6'],
  ['Sound', '#2a9c9c'],
  ['Music', '#5c6ddb'],
  ['Effects', '#e07a3a'],
  ['Equipment', '#6f7d8c'],
];

/** The categories every film starts with, until you change them. */
export const startingCategories: ItemCategory[] = starting.map(([name, colour]) => ({
  id: name.toLowerCase().replace(' ', '-'),
  name,
  colour,
}));

/** Everyone who speaks is listed here by themselves, for as long as this category's there. */
export const castCategory = 'cast';

/** A colour that isn't used yet, or failing that, the one used least. */
export function nextColour(categories: ItemCategory[]): string {
  const uses = (colour: string) => categories.filter((one) => one.colour === colour).length;
  return starting.map(([, colour]) => colour).reduce((best, colour) => (uses(colour) < uses(best) ? colour : best));
}

/** Two ways of writing the same name count as the same: "Red Umbrella" and "red  umbrella". */
export const itemKey = (name: string): string => name.trim().toLowerCase().replace(/\s+/g, ' ');

/** Finds the element some tagged words point to, even if it's since been joined with another. */
export function itemFinder(items: Item[]): (id: string) => Item | undefined {
  const byId = new Map(items.flatMap((item) => [item.id, ...item.same].map((id) => [id, item] as const)));
  return (id) => byId.get(id);
}

/**
 * Makes two elements into one. What you wrote about the first always stays, and the second only
 * fills in what was blank.
 */
export function joinItems(items: Item[], keptId: string, goneId: string): Item[] {
  const kept = items.find(({ id }) => id === keptId);
  const gone = items.find(({ id }) => id === goneId);
  if (!kept || !gone || kept === gone) return items;
  const filled = Object.fromEntries(itemDetails.map((name) => [name, kept[name].trim() ? kept[name] : gone[name]]));
  const joined: Item = {
    ...kept,
    ...filled,
    scenes: [...new Set([...kept.scenes, ...gone.scenes])],
    same: [...kept.same, gone.id, ...gone.same],
  };
  return items.filter((item) => item !== gone).map((item) => (item === kept ? joined : item));
}

const amount = /-?\d[\d,]*(?:\.\d+)?/;

/** Adds up the costs that are numbers. Null when there aren't any. */
export function totalCost(costs: string[]): string | null {
  const found = costs.flatMap((cost) => {
    const number = amount.exec(cost)?.[0];
    return number ? [{ value: Number(number.replaceAll(',', '')), sign: /[$€£¥]/.exec(cost)?.[0] ?? '' }] : [];
  });
  if (found.length === 0) return null;
  const total = found.reduce((sum, { value }) => sum + value, 0);
  const isWhole = Number.isInteger(Math.round(total * 100) / 100);
  const words = total.toLocaleString('en-AU', { minimumFractionDigits: isWhole ? 0 : 2, maximumFractionDigits: 2 });
  return (found.find(({ sign }) => sign)?.sign ?? '') + words;
}
