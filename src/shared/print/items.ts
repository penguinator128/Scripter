import { formatCount } from '../count';
import { castCategory, totalCost } from '../film/items';
import { formatEighths, type Layout } from '../script/layout';
import { parseHeading, type Scene } from '../script/scenes';
import type { ScriptSettings } from '../script/schema';
import { type GatheredItem, groupItems, isNeededIn, itemOrders, type ItemOrder } from '../script/tags';
import type { Block, Paperwork } from './paperwork';
import type { Cell, PrintColumn } from './table';

/** Everything about the script that these lists need. */
export interface ItemSource {
  /** The film's title. */
  film: string;
  items: GatheredItem[];
  scenes: Scene[];
  settings: ScriptSettings;
  layout: Layout;
}

/** The different ways to print the same elements. */
export type ItemDocument = 'list' | 'packing' | 'breakdown';

export interface ItemChoices {
  order: ItemOrder;
  /** Null for every scene, and whatever isn't in one. */
  sceneIds: string[] | null;
  /** Categories to leave out. */
  without: string[];
  hasPictures: boolean;
  /** On breakdown sheets, a box for every category, even with nothing in it yet. */
  hasEmptyBoxes: boolean;
}

/** People aren't packed, so a packing list starts without them. */
export const notPacked = [castCategory, 'extras'];

/** A name for some scenes: "Scene 3", "Scenes 1, 2 and 5" or "Every scene". */
export function scenesText(scenes: Scene[], all: Scene[]): string {
  if (scenes.length === all.length) return 'Every scene';
  const numbers = scenes.map(({ number }) => number);
  const last = numbers.pop();
  if (last === undefined) return 'No scenes';
  return numbers.length > 0 ? `Scenes ${numbers.join(', ')} and ${last}` : `Scene ${last}`;
}

/** The numbers of the chosen scenes that something's needed in. */
const numbersIn = (item: GatheredItem, chosen: Scene[]) =>
  chosen.filter((scene) => isNeededIn(item, scene)).map(({ number }) => number).join(', ');

/** The scenes that were chosen, and what's needed for them. */
function choose({ items, scenes }: ItemSource, { sceneIds, without }: ItemChoices) {
  const filmed = scenes.filter(({ omitted }) => !omitted);
  const chosen = sceneIds ? filmed.filter(({ id }) => sceneIds.includes(id)) : filmed;
  const wanted = items.filter(
    (item) => !without.includes(item.category) && (!sceneIds || chosen.some((scene) => isNeededIn(item, scene))),
  );
  return { chosen, wanted, detail: sceneIds ? scenesText(chosen, filmed) : '' };
}

interface Field {
  title: string;
  column: Omit<PrintColumn, 'title'>;
  words: (item: GatheredItem) => string;
  cell?: (item: GatheredItem) => Cell;
}

/** Only the columns with something in them, so a short list isn't mostly blank space. */
function makeTable(fields: Field[], groups: { title?: string; colour?: string; items: GatheredItem[] }[]): Block {
  const all = groups.flatMap(({ items }) => items);
  const used = fields.filter(({ words }) => all.some((item) => words(item).trim()));
  return {
    kind: 'table',
    columns: used.map(({ title, column }) => ({ title, ...column })),
    groups: groups.map(({ title, colour, items }) => ({
      title,
      colour,
      rows: items.map((item) => ({ cells: used.map(({ words, cell }) => cell?.(item) ?? words(item)) })),
    })),
  };
}

function fieldsFor({ settings }: ItemSource, chosen: Scene[]) {
  const categories = new Map(settings.itemCategories.map(({ id, name }) => [id, name]));
  return {
    picture: { title: '', column: { width: 63 }, words: ({ picture }) => picture, cell: ({ picture }) => ({ picture }) },
    name: {
      title: 'Element',
      column: { share: 3 },
      words: ({ name }) => name || 'Unnamed',
      cell: ({ name, description }) => ({ text: name || 'Unnamed', isBold: true, under: description }),
    },
    category: { title: 'Category', column: { share: 1.4 }, words: ({ category }) => categories.get(category) ?? '' },
    quantity: { title: 'Quantity', column: { width: 50 }, words: ({ quantity }) => quantity },
    status: { title: 'Status', column: { width: 50 }, words: ({ status }) => status },
    who: { title: 'Who’s bringing it', column: { share: 1.7 }, words: ({ who }) => who },
    source: { title: 'Where it’s from', column: { share: 1.7 }, words: ({ source }) => source },
    cost: { title: 'Cost', column: { width: 48 }, words: ({ cost }) => cost },
    scenes: {
      title: 'Scenes',
      column: { share: 1.1 },
      words: (item) => numbersIn(item, chosen),
    },
    notes: { title: 'Notes', column: { share: 2.4 }, words: ({ notes }) => notes },
  } satisfies Record<string, Field>;
}

/** Everything the film needs, in the order you've chosen. */
export function itemList(source: ItemSource, choices: ItemChoices): Paperwork {
  const { chosen, wanted, detail } = choose(source, choices);
  const { order, hasPictures } = choices;
  const { picture, name, category, quantity, status, who, source: from, cost, scenes, notes } = fieldsFor(source, chosen);
  const groups = groupItems(wanted, order, chosen, source.settings).map(({ name, colour, items }) => ({ title: name, colour, items }));
  const total = totalCost(wanted.map(({ cost }) => cost));
  return {
    title: 'Elements',
    detail: [source.film, detail, formatCount(wanted.length, 'element'), `By ${itemOrders[order].toLowerCase()}`].filter(Boolean).join(' · '),
    footer: `${source.film} · Elements`,
    blocks: [
      makeTable(
        [
          ...(hasPictures ? [picture] : []),
          name,
          ...(order === 'category' ? [] : [category]),
          quantity, status, who, from, cost,
          ...(order === 'scene' ? [] : [scenes]),
          notes,
        ],
        groups,
      ),
      ...(total ? [{ kind: 'heading', text: `Total cost: ${total}` } as const] : []),
    ],
  };
}

/** What to pack for some scenes, with a box to tick beside each thing. */
export function packingList(source: ItemSource, choices: ItemChoices): Paperwork {
  const { chosen, wanted, detail } = choose(source, choices);
  const { name, quantity, who, source: from, scenes, notes } = fieldsFor(source, chosen);
  const tick: Field = { title: '', column: { width: 20 }, words: () => 'x', cell: ({ status }) => ({ isTicked: status === 'Packed' }) };
  const groups = groupItems(wanted, 'category', chosen, source.settings).map(({ name, colour, items }) => ({ title: name, colour, items }));
  return {
    title: 'Packing Checklist',
    detail: [source.film, detail || 'Every scene', formatCount(wanted.length, 'thing')].join(' · '),
    footer: `${source.film} · Packing Checklist`,
    blocks: [makeTable([tick, name, quantity, who, from, scenes, notes], groups)],
  };
}

const lineFor = ({ name, quantity, description }: GatheredItem) => {
  const many = quantity.trim();
  const words = !many ? name : /^\d/.test(many) ? `${many} × ${name}` : `${name} (${many})`;
  return description.trim() ? `${words}: ${description.trim().replace(/\s+/g, ' ')}` : words;
};

/** A page for each scene, with everything it needs sorted into boxes. */
export function breakdown(source: ItemSource, choices: ItemChoices): Paperwork {
  const { chosen, wanted } = choose(source, choices);
  const { settings, layout } = source;
  const blocks = chosen.flatMap((scene, index): Block[] => {
    const { prefix, location, time } = parseHeading(scene.heading);
    const length = layout.scenes.get(scene.id);
    const here = wanted.filter((item) => isNeededIn(item, scene));
    const groups = groupItems(here, 'category', chosen, settings);
    const shown = choices.hasEmptyBoxes
      ? [
          ...settings.itemCategories
            .filter(({ id }) => !choices.without.includes(id))
            .map(({ id, name, colour }) => groups.find((group) => group.id === id) ?? { id, name, colour, items: [] }),
          ...groups.filter(({ id }) => id === ''),
        ]
      : groups;
    return [
      ...(index > 0 ? [{ kind: 'new-page' } as const] : []),
      { kind: 'heading', text: `${scene.number}. ${scene.heading || 'Untitled scene'}` },
      {
        kind: 'facts',
        facts: [
          ['Inside or outside', prefix],
          ['Location', location],
          ['Time of day', time],
          ['Script page', length ? String(length.page) : ''],
          ['Length', length ? `${formatEighths(length.eighths)} of a page` : ''],
          ['Status', scene.info.status ?? ''],
          ['Tags', [...new Set([...scene.info.tags, ...scene.noticed])].join(', ')],
        ],
      },
      ...(scene.info.synopsis.trim() ? [{ kind: 'text', text: scene.info.synopsis.trim() } as const] : []),
      shown.length > 0
        ? { kind: 'boxes', boxes: shown.map(({ name, colour, items }) => ({ title: name, colour, lines: items.map(lineFor) })) }
        : { kind: 'text', text: 'Nothing’s tagged in this scene yet.' },
      ...(scene.info.notes.trim() ? [{ kind: 'text', text: `Notes: ${scene.info.notes.trim()}` } as const] : []),
    ];
  });
  return { title: 'Breakdown Sheets', detail: source.film, footer: `${source.film} · Breakdown Sheets`, blocks };
}

/** The same lists for a spreadsheet, with every column every time, so they can be sorted and added up. */
export function itemRows(kind: ItemDocument, source: ItemSource, choices: ItemChoices): string[][] {
  const { chosen, wanted } = choose(source, choices);
  const names = new Map(source.settings.itemCategories.map(({ id, name }) => [id, name]));
  const order = kind === 'list' ? choices.order : 'category';
  const sorted = [...new Set(groupItems(wanted, order, chosen, source.settings).flatMap(({ items }) => items))];
  const titles = ['Element', 'Category', 'Description', 'Quantity', 'Status', 'Who’s bringing it', 'Where it’s from', 'Cost', 'Scenes', 'Notes'];
  const rowFor = (item: GatheredItem) => [
    item.name, names.get(item.category) ?? '', item.description, item.quantity, item.status, item.who, item.source, item.cost,
    numbersIn(item, chosen), item.notes,
  ];
  if (kind === 'list') return [titles, ...sorted.map(rowFor)];
  if (kind === 'packing') return [['Packed', ...titles], ...sorted.map((item) => [item.status === 'Packed' ? 'Yes' : '', ...rowFor(item)])];
  return [
    ['Scene', 'Heading', ...titles.filter((title) => title !== 'Scenes')],
    ...chosen.flatMap((scene) =>
      sorted
        .filter((item) => isNeededIn(item, scene))
        .map((item) => [scene.number, scene.heading, ...rowFor(item).filter((_cell, index) => titles[index] !== 'Scenes')]),
    ),
  ];
}
