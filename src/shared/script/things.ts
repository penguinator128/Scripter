import type { Node } from 'prosemirror-model';
import { castCategory, type Item, type ItemCategory, itemFinder, itemKey } from '../film/items';
import * as lists from '../film/thing-words';
import { characterName, eachLine, type Scene } from './scenes';
import { lineOf, type ScriptSettings } from './schema';
import { type Tag, tagsInLine } from './tags';

/** Something the script mentions that your film might need, everywhere it isn't tagged yet. */
export interface Thing {
  /** Always the same for the same thing, so one you've left out stays left out. */
  key: string;
  /** In your words. */
  name: string;
  /** The ID of the category it goes in. */
  category: string;
  /** The element it is, if that's already on your list. */
  item: string | null;
  places: Place[];
}
export type Place = Omit<Tag, 'item'>;

/** How "leave it out" is remembered, for all of them or for the ones in a line. */
const leftOut = 'thing:';
export const isLeftOut = (key: string): boolean => key.startsWith(leftOut);
export const leaveOut = ({ key }: Pick<Thing, 'key'>): string => leftOut + key;
export const leaveOutHere = (words: string, line: string): string => `${leftOut}${itemKey(words)}@${line}`;

// ------------------------------------------------------------------------------------- The word lists

/** One way of writing something. */
interface Form {
  /** What it's a way of writing, so an umbrella and two umbrellas are the same thing. */
  thing: string;
  category: string;
  words: string[];
  written: string;
  isSeveral: boolean;
  /** Why it might not be a thing at all. The top of thing-words.ts says what each one means. */
  doubt: '' | '!' | '?';
  /** The element with this name, when it's on your list, and whether it's a sound or some music. */
  item?: string;
  isHeard?: boolean;
}
/** Every way of writing everything, by its first word. */
type Forms = Map<string, Form[]>;

const set = (words: string): ReadonlySet<string> => new Set(lists.wordList(words));
const placeWords = set(lists.placeWords);
const describingWords = set(lists.describingWords);
const shades = set(lists.shades);
const pretend = set(lists.pretend);
const containers = set(lists.containers);
const contents = set(lists.contents);
const beforeAny = set(lists.beforeAny);
const beforeOne = set(lists.beforeOne);
const beforeSeveral = set(lists.beforeSeveral);
const owners = set(lists.owners);
const looks = set(lists.looks);
const objects = set(lists.objects);
const missing = set(lists.missing);
const comparing = set(lists.comparing);
const alsoNames = set(lists.alsoNames);

const plain = (text: string) => text.toLowerCase().replaceAll('’', "'");
const split = (text: string): string[] => plain(text).split(/'s(?![a-z])|[\s-]+/).filter(Boolean);

const endings: [RegExp, string][] = [
  [/(fish|sheep|deer)$/i, '$1'],
  [/([^aeiou])y$/i, '$1ies'],
  [/(s|x|z|ch|sh)$/i, '$1es'],
  [/(kni|shel|wol|scar|loa)fe?$/i, '$1ves'],
  [/(police(?:wo)?)man$/i, '$1men'],
  [/mouse$/i, 'mice'],
  [/goose$/i, 'geese'],
  [/child$/i, 'children'],
  [/$/, 's'],
];
/** Two or more of something: glasses, puppies, shelves. */
export const several = (name: string): string => name.replace(...endings.find(([ending]) => ending.test(name))!);

const doubts = ['', '!', '?'];
/** Longer phrases come first, so a wedding ring isn't just a ring. Then the ones that leave no doubt. */
function add(forms: Forms, form: Omit<Form, 'words'>): void {
  const words = split(form.written);
  if (!words[0]) return;
  const all = [...(forms.get(words[0]) ?? []), { ...form, words }];
  forms.set(words[0], all.sort((a, b) => b.words.length - a.words.length || doubts.indexOf(a.doubt) - doubts.indexOf(b.doubt)));
}

/** For phrases that only sound like things. */
const nothing = 'nothing';
let everyday: Forms | undefined;

/** Everything on the word lists. They're read the first time something's looked for. */
function everydayForms(): Forms {
  if (everyday) return everyday;
  const forms: Forms = new Map();
  for (const phrase of lists.wordList(lists.notThings)) {
    for (const written of [phrase, several(phrase)]) add(forms, { thing: '', category: nothing, written, isSeveral: false, doubt: '' });
  }
  for (const [category, words] of Object.entries(lists.thingWords)) {
    for (const entry of lists.wordList(words)) {
      const [first, ...others] = entry.split(/ = | \/ /) as [string, ...string[]];
      const name = first.replace(/[?!]$/, '');
      const added = new Set<string>();
      const addBoth = (one: string, doubt: Form['doubt']) => {
        for (const [written, isSeveral] of [[one, false], [several(one), true]] as const) {
          // "Boots" is there already, so "boot" doesn't bring it in again without its doubt.
          if (!added.has(written)) add(forms, { thing: plain(name), category, written, isSeveral, doubt });
          added.add(written);
        }
      };
      addBoth(name, first.slice(name.length) as Form['doubt']);
      for (const other of others) addBoth(other, '');
    }
  }
  return (everyday = forms);
}

// ------------------------------------------------------------------------------------------- One line

interface Word {
  text: string;
  from: number;
  to: number;
  /** What's between it and the word before. Anything more than a comma starts something new. */
  after: 'space' | 'comma' | 'break';
  capitals: '' | 'first' | 'all';
  /** Whether it says whose something is, such as "Edie's". */
  isOwner: boolean;
}

function wordsIn(text: string): Word[] {
  // Words in quotes are what a sign or a letter says.
  const quotes = [...text.matchAll(/"[^"]*"|“[^”]*”/g)].map(({ index, 0: words }) => [index, index + words.length] as const);
  const words: Word[] = [];
  let end = 0;
  for (const { index: from, 0: found } of text.matchAll(/[\p{L}\p{N}]+(?:['’]\p{L}+)*/gu)) {
    if (quotes.some(([start, stop]) => start < from && from < stop)) continue;
    const gap = text.slice(end, from);
    end = from + found.length;
    const isCapital = found[0] !== found[0]!.toLowerCase();
    // "The umbrella's broken" still says umbrella.
    const word = found.replace(/['’]s$/i, '');
    words.push({
      text: plain(word),
      from,
      to: from + word.length,
      after: words.length > 0 && /^['’]?[ \u00a0\u2011-]+$/.test(gap) ? 'space' : words.length > 0 && /^,\s*$/.test(gap) ? 'comma' : 'break',
      capitals: !isCapital ? '' : word.length > 1 && word === word.toUpperCase() ? 'all' : 'first',
      isOwner: word !== found || (/s$/i.test(found) && /^['’]\s/.test(text.slice(end))),
    });
  }
  return words;
}

/** Something in a line that's written like a thing. */
interface Found {
  /** What it is, whatever it looks like, and what sets it apart. */
  thing: string;
  looks: string[];
  category: string;
  name: string;
  item?: string;
  doubt: Form['doubt'];
  isSeveral: boolean;
  /** Whether it's written as a new one, such as "a coat" and not "her coat". */
  isNew: boolean;
  /** Which of the line's words it is, and where they are in it. */
  start: number;
  end: number;
  from: number;
  to: number;
  /** The words of it that have capitals, in case they're somebody's name. */
  capitals: string[];
}

const matches = ({ words: wanted }: Form, words: Word[], at: number) =>
  wanted.every((text, index) => words[at + index]?.text === text && (index === 0 || words[at + index]!.after === 'space'));
const looksPlural = (text: string) => /[^s]s$|^(?:people|men|women|children|kids|police)$/.test(text);
const looksLikeAdjective = (text: string) => looks.has(text) || /(?:[^e]ed|less|ful|ous|ish)$/.test(text);

/**
 * Whether some words are really a thing, going by the words around them. "Her watch" is, and "they
 * watch" isn't. When it's hard to say, it's left alone.
 */
function isThing(form: Form, words: Word[], start: number, end: number, last: Found | undefined): boolean {
  const { doubt, isSeveral } = form;
  /** The word some places before this, if nothing comes between them. */
  const back = (places: number): Word | undefined => {
    for (let index = start; index > start - places; index--) if (words[index]?.after !== 'space') return undefined;
    return words[start - places];
  };
  const [before, further] = [back(1), back(2)];
  const next = words[end]?.after === 'space' ? words[end].text : undefined;

  if (next && !isSeveral) {
    if (placeWords.has(next)) return false;
    // "A paper crane" only says what it's made of.
    const isMaterial = describingWords.has(form.words.at(-1)!) && !beforeAny.has(next) && !/^(?:and|or|to|at|then|while)$|s$/.test(next);
    if (isMaterial) return false;
  }
  // "No umbrella", "without her coat" and "like a dog".
  for (let places = 1; places <= 3; places++) {
    const word = back(places)?.text;
    if (!word) break;
    if (missing.has(word) || comparing.has(word)) return false;
    if (!beforeOne.has(word) && !objects.has(word) && word !== 'any') break;
  }
  // The Red Lion and Mr Fox are names.
  const isOwned = before !== undefined && (owners.has(before.text) || before.isOwner);
  if (!form.item && !/\p{Lu}/u.test(form.written)) {
    const isName = words.slice(start, end).some(({ capitals, after }, index) => capitals === 'first' && (index > 0 || after === 'space'));
    if (isName && !isOwned) return false;
    if (words[start]!.capitals === 'first' && alsoNames.has(words[start]!.text)) return false;
  }
  if (doubt === '!') return isOwned;

  const isNamed =
    before !== undefined && (beforeAny.has(before.text) || before.isOwner || (isSeveral ? beforeSeveral : beforeOne).has(before.text));
  // "Books a flight" is something somebody does, and so are "sees her watch the sea" and "the dog leads him out".
  const isUnlikely = !isNamed || before.text === 'her' || form.words.length > 1;
  if (next && objects.has(next) && (doubt || isSeveral) && isUnlikely) return false;
  if (!doubt || isNamed || end - start > form.words.length) return true;

  const canStart = !isSeveral || next !== undefined;
  const isNext = last?.end === start;
  const { after } = words[start]!;
  if (after === 'break') return canStart;
  // The next thing in a list, or straight after another, as in "car radio". But in "the phone rings", it's a verb.
  if (after === 'comma') return isNext && canStart;
  if (isNext) return !isSeveral && !last.isSeveral;
  if (/^(?:and|or)$/.test(before!.text)) return last?.end === start - 1 && canStart;
  if (/^(?:is|are|was|were)$/.test(before!.text)) return further?.text === 'there';
  if ([looks, shades, describingWords].some((words) => words.has(before!.text))) return true;
  // "A crumpled map" and "the crumpled maps", but not "the girl watches".
  if (!further) return false;
  if (/^(?:an?|another)$/.test(further.text)) return !isSeveral && !looksPlural(before!.text);
  return (beforeAny.has(further.text) || further.isOwner) && looksLikeAdjective(before!.text);
}

/** These are the same whatever they look like: grey clouds are just clouds. */
const plainCategories = new Set(['weather', 'sound', 'music', 'extras']);
const newOnes = /^(?:an?|another|some|more|any|several|many|few|two|three|four|five|six|seven|eight|nine|ten)$/;

const heard = new Set(['sound', 'music']);
/**
 * Rain you see and rain you hear are two things to find. So a sound on your list is what an audio line
 * means, and anything else on it isn't.
 */
const isMeant = ({ item, isHeard, words }: Form, all: Form[], isAudio: boolean) =>
  !item || (isAudio ? isHeard : !isHeard || !all.some((one) => !one.item && one.words.length === words.length && !heard.has(one.category)));

/** Everything in a line that might be a thing, in order. */
function readLine(text: string, known: Forms, isAudio = false): Found[] {
  const words = wordsIn(text);
  const found: Found[] = [];
  let free = 0;
  for (let at = 0; at < words.length; at++) {
    const { text: first } = words[at]!;
    const last = found.at(-1);
    const isInside = last?.end === at - 1 && words[at - 1]!.text === 'of' && containers.has(last.thing) && words[at]!.after === 'space';
    const forms = [known, everydayForms()]
      .flatMap((all) => all.get(first) ?? [])
      .filter((form) => matches(form, words, at))
      .filter((form, _index, all) => isMeant(form, all, isAudio))
      .sort((a, b) => b.words.length - a.words.length);

    if (forms[0]?.category === nothing) {
      at += forms[0].words.length - 1;
      free = at + 1;
      continue;
    }
    for (const form of forms) {
      const end = at + form.words.length;
      let start = at;
      if (!form.item && !plainCategories.has(form.category)) {
        const describes = (index: number) =>
          describingWords.has(words[index]!.text) || (shades.has(words[index]!.text) && describingWords.has(words[index + 1]!.text) && index + 1 < at);
        while (start > free && words[start]!.after !== 'break' && (words[start]!.after === 'space' || start < at) && describes(start - 1)) start--;
      }
      if (form.category === nothing || !isThing(form, words, start, end, last)) continue;
      const before = words[start]!.after === 'space' ? words[start - 1] : undefined;
      const described = words.slice(start, at).map(({ text }) => text);
      const one: Found = {
        thing: form.thing,
        looks: described,
        category: described.some((word) => pretend.has(word)) && ['vehicles', 'animals'].includes(form.category) ? 'props' : form.category,
        name: [...described, form.category === 'weather' ? form.thing : form.written].join(' '),
        item: form.item,
        doubt: form.doubt,
        isSeveral: form.isSeveral,
        isNew: before ? newOnes.test(before.text) : form.isSeveral,
        start,
        end,
        from: words[start]!.from,
        to: words[end - 1]!.to,
        capitals: words.slice(start, end).flatMap(({ text, capitals }) => (capitals ? [text] : [])),
      };
      const inner = last && words[start]!.after === 'space' ? last : undefined;
      if (inner && containers.has(inner.thing) && inner.end === start - 1 && before?.text === 'of') {
        // A cup of tea.
        Object.assign(inner, { looks: [...inner.looks, `of ${one.thing}`], name: `${inner.name} of ${one.name}`, end, to: one.to });
      } else if (inner && inner.end === start && !inner.isSeveral && canJoin(inner, one)) {
        // A bike helmet.
        const { start, from, isNew } = inner;
        found[found.length - 1] = { ...one, looks: [...inner.looks, inner.thing], name: `${inner.name} ${one.name}`, start, from, isNew };
      } else {
        found.push(one);
      }
      at = end - 1;
      free = end;
      break;
    }
    if (isInside && free <= at && contents.has(first)) {
      Object.assign(last, { looks: [...last.looks, `of ${first}`], name: `${last.name} of ${first}`, end: at + 1, to: words[at]!.to });
      free = at + 1;
    }
  }
  return found;
}

const joining = new Set(['props', 'wardrobe', 'makeup', 'set-dressing', 'vehicles', 'animals']);
const canJoin = (first: Found, second: Found) =>
  first.category !== 'extras' && joining.has(second.category) && second.looks.length === 0 && !first.looks.some((one) => one.startsWith('of '));

// ------------------------------------------------------------------------------- Elements on your list

type List = Pick<ScriptSettings, 'items' | 'itemCategories'>;

const soundOf = (weather: string) => `sound of ${weather}`;
/** Whether a category is for things you hear, whatever you've called it. */
function isForSounds(category: string, categories: ItemCategory[]): boolean {
  const categoryOf = categoryFinder(categories);
  return [...heard].some((usual) => categoryOf(usual) === category);
}

const namesRead = new Map<string, Found | undefined>();
/** Reads an element's name the same way, so a red umbrella on your list is known to be an umbrella. */
function readName({ name, category }: Pick<Item, 'name' | 'category'>, { itemCategories }: Pick<List, 'itemCategories'>): Found | undefined {
  if (category === castCategory) return undefined;
  if (!namesRead.has(name)) {
    const [only, ...others] = readLine(`her ${name}`, new Map());
    namesRead.set(name, only && others.length === 0 && only.start === 1 && only.end === split(name).length + 1 ? only : undefined);
  }
  const read = namesRead.get(name);
  return read?.category === 'weather' && isForSounds(category, itemCategories) ? { ...read, thing: soundOf(read.thing) } : read;
}

const formsByList = new WeakMap<Item[], { forms: Forms; itemCategories: ItemCategory[] }>();
/** Every way of writing the elements on your list. */
function formsOf({ items, itemCategories }: List): Forms {
  const known = formsByList.get(items);
  if (known?.itemCategories === itemCategories) return known.forms;
  const forms: Forms = new Map();
  for (const { id, name, category } of items) {
    const read = readName({ name, category }, { itemCategories });
    const doubt = read && read.looks.length === 0 ? read.doubt : '';
    const form = { thing: read?.thing ?? itemKey(name), category, doubt, item: id, isHeard: isForSounds(category, itemCategories) } as const;
    // "Paper cups" could turn up as "a paper cup", and "a paper cup" as "paper cups".
    add(forms, { ...form, written: read?.isSeveral ? [...read.looks, read.thing].join(' ') : name, isSeveral: false });
    if (category !== castCategory) add(forms, { ...form, written: read?.isSeveral ? name : several(name), isSeveral: true });
  }
  formsByList.set(items, { forms, itemCategories });
  return forms;
}

// ----------------------------------------------------------------------------------- The whole script

/** Lines that say what's there to see. Talking about something doesn't mean you need it. */
const lookIn = new Set(['action', 'shot', 'parenthetical', 'general', 'audio']);

const foundBefore = new WeakMap<Forms, WeakMap<Node, Found[]>>();
/** What's in one line. It's remembered until the line or your list changes, so typing stays quick. */
function thingsInLine(line: Node, forms: Forms): Found[] {
  const { type } = lineOf(line);
  if (!lookIn.has(type)) return [];
  const lines = foundBefore.get(forms) ?? new WeakMap<Node, Found[]>();
  foundBefore.set(forms, lines);
  const known = lines.get(line);
  if (known) return known;
  let found = readLine(line.textContent, forms, type === 'audio');
  if (type === 'audio') {
    // These are only heard, so rain here is a sound to find and a dog isn't needed at all.
    found = found
      .filter(({ category, item }) => item || heard.has(category) || category === 'weather')
      .map((one) => (one.category === 'weather' && !one.item ? { ...one, category: 'sound', thing: soundOf(one.thing) } : one));
  }
  lines.set(line, found);
  return found;
}

/** What else people call the usual categories, for when you've made your own. */
const alsoCalled: Record<string, RegExp> = {
  props: /^props?$/i,
  wardrobe: /^(?:wardrobe|costumes?|clothes|clothing)$/i,
  makeup: /make[\s-]?up/i,
  'set-dressing': /^(?:set|set (?:dressing|design|decoration)|decor)$/i,
  extras: /^(?:extras?|background)$/i,
  vehicles: /^(?:vehicles?|cars)$/i,
  animals: /^animals?$/i,
  weather: /^weather$/i,
  sound: /^(?:sounds?|sound effects|sfx|audio)$/i,
  music: /^music$/i,
  effects: /^(?:effects|special effects|fx|vfx)$/i,
};

function categoryFinder(categories: ItemCategory[]): (usual: string) => string | undefined {
  const found = new Map(
    Object.entries(alsoCalled).map(([usual, called]) => [
      usual,
      (categories.find(({ id }) => id === usual) ?? categories.find(({ name }) => called.test(name.trim())))?.id,
    ]),
  );
  return (usual) => found.get(usual);
}

/** One kind of umbrella, such as the red one. */
interface Kind {
  looks: string[];
  item: string | null;
  name: string;
  category: string;
  isSeveral: Set<boolean>;
  /** Where it's first mentioned, in the script and in each scene it's in. */
  first: number;
  scenes: Map<string | null, number>;
}

const isPartOf = (some: string[], all: string[]) => some.every((one) => all.includes(one));
const keyFor = ({ looks, thing }: Pick<Found, 'looks' | 'thing'>) => [...looks].sort().concat(thing).join(' ');

/**
 * Everything the script mentions that isn't tagged yet, by category. If there's only one red umbrella,
 * then "the umbrella" is that one. Only categories your film has are looked for.
 */
export function findThings(doc: Node, scenes: Scene[], settings: ScriptSettings): Thing[] {
  const { items, itemCategories, ignored } = settings;
  const forms = formsOf(settings);
  const isIgnored = new Set(ignored);
  const categoryOf = categoryFinder(itemCategories);
  const names = new Set(items.flatMap(({ name, category }) => (category === castCategory ? split(name) : [])));
  eachLine(doc, (line) => {
    if (lineOf(line).type === 'character') for (const name of split(characterName(line.textContent))) names.add(name);
  });
  const kinds = new Map<string, Kind[]>();
  const kindsOf = (thing: string) => kinds.get(thing) ?? kinds.set(thing, []).get(thing)!;
  const onList = new Map<string, Kind>();
  for (const item of items) {
    const read = readName(item, settings);
    if (!read) continue;
    const { looks, thing, isSeveral } = read;
    const kind: Kind = { looks, item: item.id, name: item.name, category: item.category, isSeveral: new Set([isSeveral]), first: -1, scenes: new Map() };
    kindsOf(thing).push(kind);
    onList.set(item.id, kind);
  }
  const itemFor = itemFinder(items);

  const mentions: { found: Found; kind: Kind | null; place: Place }[] = [];
  let index = -1;
  eachLine(doc, (line, pos) => {
    while (scenes[index + 1] && scenes[index + 1]!.from <= pos) index++;
    const scene = scenes[index]?.id ?? null;
    const tagged = tagsInLine(line);
    const note = (kind: Kind | undefined, from: number) => {
      if (kind && !kind.scenes.has(scene)) kind.scenes.set(scene, pos + 1 + from);
    };
    for (const { item, from } of tagged) note(onList.get(itemFor(item)?.id ?? ''), from);
    for (const found of thingsInLine(line, forms)) {
      const { from, to, item, thing, looks, capitals, isSeveral, name } = found;
      if (tagged.some((tag) => tag.from < to && tag.to > from)) continue;
      const place = { from: pos + 1 + from, to: pos + 1 + to, text: line.textContent.slice(from, to), line: lineOf(line).id, scene };
      const isWanted = !isIgnored.has(leaveOutHere(place.text, place.line));
      if (item) {
        const kind = onList.get(item);
        note(kind, from);
        kind?.isSeveral.add(isSeveral);
        if (isWanted) mentions.push({ found, kind: null, place });
        continue;
      }
      const category = categoryOf(found.category);
      if (!category) continue;
      // Rose might be somebody in the script, and a waiter who speaks is one of the cast.
      if (capitals.some((word) => names.has(word))) continue;
      if (['extras', 'animals'].includes(found.category) && split(thing).every((word) => names.has(word))) continue;
      const all = kindsOf(thing);
      let kind = all.find((one) => one.looks.length === looks.length && isPartOf(looks, one.looks));
      if (!kind) all.push((kind = { looks, item: null, name, category, isSeveral: new Set(), first: place.from, scenes: new Map() }));
      kind.isSeveral.add(isSeveral);
      note(kind, from);
      if (isWanted) mentions.push({ found, kind, place });
    }
  });

  const things = new Map<string, Thing>();
  for (const { found, kind, place } of mentions) {
    const home = kind && homeOf(kind, kinds.get(found.thing)!, found, place);
    const item = itemFor(home ? (home.item ?? '') : found.item!);
    const key = item ? `#${item.id}` : keyFor({ looks: home!.looks, thing: found.thing });
    if (isIgnored.has(leaveOut({ key }))) continue;
    const thing = things.get(key);
    if (thing) thing.places.push(place);
    else {
      const { name, category } = item ?? home!;
      things.set(key, { key, name, category, item: item?.id ?? null, places: [place] });
    }
  }
  const order = new Map(itemCategories.map(({ id }, at) => [id, at]));
  return [...things.values()].sort((a, b) => (order.get(a.category) ?? order.size) - (order.get(b.category) ?? order.size));
}

/**
 * Which one it means. Once there's been a red umbrella, "the umbrella" is that one, unless there's a
 * blue one too. What's in the scene comes first, then what's been in the script, then what's to come.
 */
function homeOf(kind: Kind, all: Kind[], { isSeveral, isNew }: Found, { from, scene }: Place): Kind {
  if (kind.item !== null) return kind;
  const alike = all.filter((one) => one.looks.length > kind.looks.length && isPartOf(kind.looks, one.looks) && one.isSeveral.has(isSeveral));
  const at = (one: Kind) => one.scenes.get(scene) ?? Infinity;
  const before = isNew ? [] : [alike.filter((one) => at(one) < from), alike.filter((one) => one.first < from)];
  const likely = [...before, alike.filter((one) => from < at(one) && at(one) < Infinity)].find((some) => some.length > 0) ?? [];
  const [only, ...others] = likely.filter((one) => !likely.some((other) => other !== one && isPartOf(one.looks, other.looks)));
  return only && others.length === 0 ? only : kind;
}

/** How an element you've deleted would be found again, or null if it wouldn't be. */
export function keyOf(item: Pick<Item, 'name' | 'category'>, settings: List): string | null {
  const read = readName(item, settings);
  return read ? keyFor(read) : null;
}

/** Whether these words would be found again if they weren't tagged. */
export const isFound = (line: Node, from: number, to: number, settings: List): boolean =>
  thingsInLine(line, formsOf(settings)).some((one) => one.from < to && one.to > from);
