import type { EditorState, Transaction } from 'prosemirror-state';
import { castCategory, type Item } from '../../shared/film/items';
import {
  aboutPerson, aboutPlace, blankPerson, isBetween, isCast, isPlaceWrittenAbout, isWrittenAbout, joinPeople, joinPlaces, newRelationship,
  type Person, type PersonField, type Place, type Point, type Relationship, renameInRelationships, renamePage,
} from '../../shared/film/people';
import { gatherCast, gatherLocations } from '../../shared/script/cast';
import { characterName, listScenes } from '../../shared/script/scenes';
import { settingsOf } from '../../shared/script/schema';
import type { GatheredItem } from '../../shared/script/tags';
import { quietly } from './plugins/revisions';
import { changeItem } from './tag-commands';

// What's written about characters and locations. None of these change a word of the script, and each
// is one step to undo. People and places are found by the name their page is under.

/** Puts a page in a list, or takes it out once there's nothing left on it. */
const put = <T extends { name: string }>(pages: T[], page: T, isKept: boolean): T[] => {
  if (!isKept) return pages.filter(({ name }) => name !== page.name);
  return pages.some(({ name }) => name === page.name) ? pages.map((one) => (one.name === page.name ? page : one)) : [...pages, page];
};
const putPerson = (people: Person[], person: Person) =>
  put(people, person, isWrittenAbout(person) || person.at !== null || person.same.length > 0);

/** Changes what's on somebody's page. */
export function changePerson(state: EditorState, name: string, part: Partial<Person>): Transaction {
  const settings = settingsOf(state.doc);
  const { people, items } = settings;
  const tr = quietly(state.tr);
  tr.setDocAttribute('people', putPerson(people, { ...aboutPerson(settings, name), ...part }));
  // Anything written about them as an element is on their page now, so it's only ever in one place.
  const hasMoved = (item: Item) =>
    isCast(item) && characterName(item.name) === name && Boolean(item.picture || item.description || item.notes);
  if (items.some(hasMoved)) {
    tr.setDocAttribute('items', items.map((item) => (hasMoved(item) ? { ...item, picture: '', description: '', notes: '' } : item)));
  }
  return tr;
}

/** Fills in one of the boxes you've added yourself. */
export const changeOwn = (state: EditorState, name: string, field: string, text: string): Transaction =>
  changePerson(state, name, { own: { ...aboutPerson(settingsOf(state.doc), name).own, [field]: text } });

/** Takes somebody out of the film: their page, how they're connected, and their place in the cast list. */
export function removePerson(state: EditorState, name: string): Transaction {
  const { people, relationships, items } = settingsOf(state.doc);
  const tr = quietly(state.tr)
    .setDocAttribute('people', people.filter((one) => one.name !== name))
    .setDocAttribute('relationships', relationships.filter(({ from, to }) => from !== name && to !== name));
  const isThem = (item: Item) => isCast(item) && characterName(item.name) === name;
  return items.some(isThem) ? tr.setDocAttribute('items', items.filter((item) => !isThem(item))) : tr;
}

/**
 * Puts an element in another category. If it turns out not to be a character after all, what was on
 * its page goes with it.
 */
export function changeCategory(state: EditorState, item: GatheredItem, category: string): Transaction | null {
  const { id, person, isCharacter, picture, description, notes } = item;
  const isLeaving = person !== null && !isCharacter && category !== castCategory;
  const change = changeItem(state, id, { category, ...(isLeaving && { picture, description, notes }) });
  if (!change || !isLeaving) return change;
  const { people } = settingsOf(change.doc);
  const page = people.find(({ name }) => name === person);
  return page ? change.setDocAttribute('people', putPerson(people, { ...page, picture: '', description: '', notes: '' })) : change;
}

/** Changes the boxes you've added to every character's page. What's in one goes with it. */
export function changeFields(state: EditorState, personFields: PersonField[]): Transaction {
  const { people } = settingsOf(state.doc);
  const kept = new Set(personFields.map(({ id }) => id));
  const tr = quietly(state.tr).setDocAttribute('personFields', personFields);
  if (!people.some(({ own }) => Object.keys(own).some((id) => !kept.has(id)))) return tr;
  const tidied = people.map((person) => ({ ...person, own: Object.fromEntries(Object.entries(person.own).filter(([id]) => kept.has(id))) }));
  return tr.setDocAttribute('people', tidied.reduce(putPerson, tidied));
}

/**
 * Connects two characters. Two people only ever have one connection, so it's found if it's there.
 * On the map, everyone's place is kept at the same time, so nobody jumps about.
 */
export function connectPeople(
  state: EditorState,
  from: string,
  to: string,
  places: ReadonlyMap<string, Point> = new Map(),
): { change: Transaction | null; relationship: Relationship } {
  const { relationships } = settingsOf(state.doc);
  const known = relationships.find((one) => isBetween(one, from, to));
  if (known || from === to) return { change: null, relationship: known ?? newRelationship(from, to) };
  const relationship = newRelationship(from, to);
  const tr = places.size > 0 ? placePeople(state, places) : quietly(state.tr);
  return { change: tr.setDocAttribute('relationships', [...relationships, relationship]), relationship };
}

export const labelRelationship = (state: EditorState, id: string, label: string): Transaction =>
  quietly(state.tr).setDocAttribute(
    'relationships',
    settingsOf(state.doc).relationships.map((one) => (one.id === id ? { ...one, label } : one)),
  );

export const removeRelationships = (state: EditorState, ids: ReadonlySet<string>): Transaction =>
  quietly(state.tr).setDocAttribute(
    'relationships',
    settingsOf(state.doc).relationships.filter(({ id }) => !ids.has(id)),
  );

/** Puts people somewhere on the character map. Null lets the map choose. */
export function placePeople(state: EditorState, places: ReadonlyMap<string, Point | null>): Transaction {
  const settings = settingsOf(state.doc);
  let { people } = settings;
  for (const [name, at] of places) {
    const page = people.find((one) => one.name === name) ?? blankPerson(name);
    people = putPerson(people, { ...page, at });
  }
  return quietly(state.tr).setDocAttribute('people', people);
}

/** Changes what's on a location's page. */
export function changePlace(state: EditorState, name: string, part: Partial<Place>): Transaction {
  const settings = settingsOf(state.doc);
  const place = { ...aboutPlace(settings, name), ...part };
  return quietly(state.tr).setDocAttribute('places', put(settings.places, place, isPlaceWrittenAbout(place) || place.same.length > 0));
}

export const removePlace = (state: EditorState, name: string): Transaction =>
  quietly(state.tr).setDocAttribute('places', settingsOf(state.doc).places.filter((one) => one.name !== name));

/** Moves somebody's page, or a location's, to another name as part of renaming them. */
export function renamePages(tr: Transaction, what: 'character' | 'location', from: string, to: string): void {
  const { doc } = tr;
  const settings = settingsOf(doc);
  const scenes = listScenes(doc);
  if (what === 'location') {
    const places = gatherLocations(doc, scenes);
    const pageOf = (name: string) => places.find((one) => one.name === name)?.about.name ?? name;
    const renamed = renamePage(settings.places, pageOf(from), pageOf(to), joinPlaces);
    if (renamed !== settings.places) tr.setDocAttribute('places', renamed);
    return;
  }
  const cast = gatherCast(doc, scenes);
  const pageOf = (name: string) => cast.find((one) => one.name === name)?.about.name ?? name;
  const [before, after] = [pageOf(from), pageOf(to)];
  const { people, relationships } = settings;
  const isConnected = relationships.some((one) => one.from === before || one.to === before);
  // They need a page to remember their old name on, even if there's nothing else on it.
  const pages = isConnected && !people.some(({ name }) => name === before) ? [...people, blankPerson(before)] : people;
  const renamed = renamePage(pages, before, after, joinPeople);
  if (renamed !== people) tr.setDocAttribute('people', renamed);
  if (isConnected) tr.setDocAttribute('relationships', renameInRelationships(relationships, before, after));
}
