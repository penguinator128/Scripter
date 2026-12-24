import { newId } from '../id';
import { characterName } from '../script/scenes';
import { castCategory, type Item } from './items';

/** Whether we see somebody, only hear them, or both. */
export const heardChoices = { screen: 'On Screen', voice: 'Voice Only', both: 'Both' } as const;
export type Heard = keyof typeof heardChoices;

/** The boxes on a character's page. Long ones have room for a paragraph. */
export const personDetails = {
  actor: { name: 'Actor' },
  voiceActor: { name: 'Voice actor' },
  age: { name: 'Age' },
  description: { name: 'Description', isLong: true, hint: 'What they look like' },
  personality: { name: 'Personality', isLong: true },
  voice: { name: 'Voice', isLong: true, hint: 'What they sound like' },
  tone: { name: 'Tone' },
  accent: { name: 'Accent' },
  pace: { name: 'Pace' },
  volume: { name: 'Volume' },
  recording: { name: 'Recording notes', isLong: true },
  arc: { name: 'Story arc', isLong: true, hint: 'How they change' },
  goal: { name: 'Goal', isLong: true, hint: 'What they want' },
  fear: { name: 'Fear', isLong: true, hint: 'What they’re afraid of' },
  ideas: { name: 'Ideas', isLong: true },
  notes: { name: 'Notes', isLong: true },
} as const satisfies Record<string, { name: string; isLong?: boolean; hint?: string }>;
export type PersonDetail = keyof typeof personDetails;
const personDetailNames = Object.keys(personDetails) as PersonDetail[];

export interface Point {
  x: number;
  y: number;
}

/**
 * What you've written about somebody. The script knows them by their name, so that's what joins the
 * two up. Their scenes and lines are always read from the script, and never kept here.
 */
export interface Person extends Record<PersonDetail, string> {
  /** In capitals, the way the script says it. */
  name: string;
  /** Blank means going by the script. */
  heard: Heard | '';
  /** The name of their picture. */
  picture: string;
  /** What's in the boxes you've added yourself, by the ID of the box. */
  own: Record<string, string>;
  /** Where you've put them on the character map. */
  at: Point | null;
  /** True when you added them yourself, so they're listed before they've said anything. */
  isAdded: boolean;
  /** Names they had before, because another script in the film might still use one. */
  same: string[];
}

/** A box you've added to every character's page. */
export interface PersonField {
  id: string;
  name: string;
}

/** How two characters are connected, by name. */
export interface Relationship {
  id: string;
  from: string;
  to: string;
  /** In your own words. */
  label: string;
}

const blank = <T extends string>(names: T[]) => Object.fromEntries(names.map((name) => [name, ''])) as Record<T, string>;

export const blankPerson = (name: string): Person => ({
  ...blank(personDetailNames),
  name,
  heard: '',
  picture: '',
  own: {},
  at: null,
  isAdded: false,
  same: [],
});

/** Whether there's anything about them worth keeping, apart from where they are on the map. */
export const isWrittenAbout = (person: Person): boolean =>
  person.isAdded || person.heard !== '' || person.picture !== '' ||
  personDetailNames.some((name) => person[name].trim()) || Object.values(person.own).some((text) => text.trim());

/** Whether an element is really one of the characters, who have pages of their own. */
export const isCast = ({ category }: Pick<Item, 'category'>): boolean => category === castCategory;

/** What's on somebody's page, or a blank one. */
export function aboutPerson({ people, items }: { people: Person[]; items: Item[] }, name: string): Person {
  const person = { ...blankPerson(name), ...people.find((one) => one.name === name) };
  // They might have been written about as an element, before they were cast.
  for (const item of items) {
    if (!isCast(item) || characterName(item.name) !== name) continue;
    for (const key of ['picture', 'description', 'notes'] as const) person[key] ||= item[key];
  }
  return person;
}

/** Keeps what both of them say. Only a second picture can't be kept, because there's room for one. */
const both = (one: string, other: string, isLong?: boolean): string =>
  !one.trim() || one.trim() === other.trim() ? other : !other.trim() ? one : one + (isLong ? '\n\n' : ' / ') + other;

/** Makes two pages into one, for when two names turn out to be the same person. */
export function joinPeople(kept: Person, gone: Person): Person {
  const details = personDetailNames.map((name) => [name, both(kept[name], gone[name], 'isLong' in personDetails[name])]);
  const own = [...new Set([...Object.keys(kept.own), ...Object.keys(gone.own)])];
  return {
    ...kept,
    ...Object.fromEntries(details),
    heard: kept.heard || gone.heard,
    picture: kept.picture || gone.picture,
    own: Object.fromEntries(own.map((id) => [id, both(kept.own[id] ?? '', gone.own[id] ?? '', true)])),
    at: kept.at ?? gone.at,
    isAdded: kept.isAdded || gone.isAdded,
  };
}

export const isBetween = ({ from, to }: Relationship, one: string, other: string): boolean =>
  (from === one && to === other) || (from === other && to === one);

/** Uses another name in every relationship. Two people have one between them, so any others join it. */
export function renameInRelationships(relationships: Relationship[], from: string, to: string): Relationship[] {
  const renamed: Relationship[] = [];
  const now = (name: string) => (name === from ? to : name);
  for (const relationship of relationships) {
    const next = { ...relationship, from: now(relationship.from), to: now(relationship.to) };
    if (next.from === next.to) continue;
    const index = renamed.findIndex((one) => isBetween(one, next.from, next.to));
    if (index < 0) renamed.push(next);
    else renamed[index] = { ...renamed[index]!, label: both(renamed[index]!.label, next.label) };
  }
  return renamed;
}

export const newRelationship = (from: string, to: string, label = ''): Relationship => ({ id: newId(), from, to, label });

export const settingChoices = { interior: 'Interior', exterior: 'Exterior', both: 'Both' } as const;
export type Setting = keyof typeof settingChoices;

/** The boxes on a location's page. */
export const placeDetails = {
  address: { name: 'Address', isLong: true },
  notes: { name: 'Notes', isLong: true },
  power: { name: 'Power', isLong: true, hint: 'Where you can plug in' },
  sound: { name: 'Sound', isLong: true, hint: 'What you can hear there' },
  light: { name: 'Light', isLong: true, hint: 'When and where it’s good' },
  permission: { name: 'Permission', isLong: true, hint: 'Who to ask, and what they said' },
} as const satisfies Record<string, { name: string; isLong?: boolean; hint?: string }>;
export type PlaceDetail = keyof typeof placeDetails;
const placeDetailNames = Object.keys(placeDetails) as PlaceDetail[];

/** What you've written about a place in your headings. */
export interface Place extends Record<PlaceDetail, string> {
  /** In capitals, the way a heading says it. */
  name: string;
  /** Blank means going by the headings. */
  setting: Setting | '';
  /** The names of its pictures. */
  pictures: string[];
  isAdded: boolean;
  same: string[];
}

export const blankPlace = (name: string): Place => ({ ...blank(placeDetailNames), name, setting: '', pictures: [], isAdded: false, same: [] });

export const isPlaceWrittenAbout = (place: Place): boolean =>
  place.isAdded || place.setting !== '' || place.pictures.length > 0 || placeDetailNames.some((name) => place[name].trim());

export const aboutPlace = ({ places }: { places: Place[] }, name: string): Place => ({
  ...blankPlace(name),
  ...places.find((one) => one.name === name),
});

export function joinPlaces(kept: Place, gone: Place): Place {
  return {
    ...kept,
    ...Object.fromEntries(placeDetailNames.map((name) => [name, both(kept[name], gone[name], true)])),
    setting: kept.setting || gone.setting,
    pictures: [...new Set([...kept.pictures, ...gone.pictures])],
    isAdded: kept.isAdded || gone.isAdded,
  };
}

interface Named {
  name: string;
  same: string[];
}

/**
 * Finds what's written about each name a script uses. A name that's been changed still finds its
 * page from any script that uses the old one, unless that script uses the new one for somebody else.
 */
export function pageFinder<T extends Named>(pages: T[], used: ReadonlySet<string>): (name: string) => T | undefined {
  const found = new Map<string, T>();
  for (const page of pages) if (!used.has(page.name)) for (const name of page.same) found.set(name, page);
  for (const page of pages) found.set(page.name, page);
  return (name) => found.get(name);
}

/** Gives a page another name. If there's already one with that name, `join` makes them into one. */
export function renamePage<T extends Named>(pages: T[], from: string, to: string, join: (kept: T, gone: T) => T): T[] {
  const page = pages.find(({ name }) => name === from);
  if (!page || from === to) return pages;
  const other = pages.find(({ name }) => name === to);
  const next = {
    ...(other ? join(other, page) : page),
    name: to,
    same: [...new Set([...(other?.same ?? []), ...page.same, from])].filter((name) => name !== to),
  };
  // A name only ever leads to one page.
  return pages
    .filter((one) => one !== other)
    .map((one) => (one === page ? next : one.same.includes(from) ? { ...one, same: one.same.filter((name) => name !== from) } : one));
}
