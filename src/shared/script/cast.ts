import type { Node } from 'prosemirror-model';
import { itemFinder } from '../film/items';
import {
  aboutPerson, aboutPlace, type Heard, heardChoices, isCast, isPlaceWrittenAbout, isWrittenAbout, pageFinder, type Person, type Place, type Relationship,
  type Setting,
} from '../film/people';
import { characterName, parseHeading, type Scene } from './scenes';
import { settingsOf } from './schema';
import { listSpeeches, type Speech } from './speeches';
import { tagsIn } from './tags';

/** Somebody in the film: everyone who speaks, anyone tagged as Cast, and anyone you've written about. */
export interface Character {
  /** In capitals, the way this script's cues say it. */
  name: string;
  /** What you've written about them. Another script in the film might know them by another name, so use this one's to change it. */
  about: Person;
  /** Everything they say in this script. */
  speeches: Speech[];
  /** The scenes they're in, leaving out any that are omitted. */
  scenes: Scene[];
  /** Whether we see them, only hear them, or both. It goes by the script until you choose. */
  heard: Heard;
  /** False when you've written about them or connected them to somebody, but they aren't in this script. */
  isHere: boolean;
}

/** The few words that go under somebody's name. */
export const shortDetails = ({ about, heard }: Character): string =>
  [about.actor || about.voiceActor, about.age, heard === 'voice' ? heardChoices.voice : ''].map((one) => one.trim()).filter(Boolean).join(' · ');

const casts = new WeakMap<Node, Character[]>();

/** Everybody in the film, starting with whoever's in the most scenes. They're only worked out once. */
export function gatherCast(doc: Node, scenes: Scene[]): Character[] {
  const known = casts.get(doc);
  if (known) return known;
  const settings = settingsOf(doc);
  const speeches = listSpeeches(doc, scenes).filter(({ name }) => name);
  const pageOf = pageFinder(settings.people, new Set(speeches.map(({ name }) => name)));
  const cast = new Map<string, Character>();
  const find = (name: string) => {
    let found = cast.get(name);
    if (!found) {
      const about = aboutPerson(settings, pageOf(name)?.name ?? name);
      cast.set(name, (found = { name, about, speeches: [], scenes: [], heard: 'screen', isHere: false }));
    }
    return found;
  };

  for (const speech of speeches) {
    const character = find(speech.name);
    character.speeches.push(speech);
    character.isHere = true;
  }
  const inScenes = new Map<string, Set<string>>();
  const put = (name: string, scene: string) => inScenes.set(name, (inScenes.get(name) ?? new Set()).add(scene));
  for (const scene of scenes) for (const name of scene.characters) put(name, scene.id);
  const seen = new Set<string>();
  const people = settings.items.filter((item) => isCast(item) && characterName(item.name));
  if (people.length > 0) {
    const finder = itemFinder(people);
    for (const { item, scene } of tagsIn(doc, scenes)) {
      const person = finder(item);
      if (!person) continue;
      const name = characterName(person.name);
      seen.add(name);
      if (scene) put(name, scene);
    }
    for (const item of people) {
      const name = characterName(item.name);
      find(name).isHere ||= seen.has(name) || item.scenes.length > 0;
      for (const scene of item.scenes) put(name, scene);
    }
  }
  const pages = new Set([...cast.values()].map(({ about }) => about.name));
  for (const person of settings.people) if (!pages.has(person.name) && isWrittenAbout(person)) find(person.name);
  // How two people are connected is worth keeping too, even if one of them has left the script.
  for (const { from, to } of settings.relationships) for (const name of [from, to]) if (!pages.has(name)) find(name);

  for (const character of cast.values()) {
    const { name, about, speeches } = character;
    const ids = inScenes.get(name);
    character.scenes = ids ? scenes.filter(({ id, omitted }) => !omitted && ids.has(id)) : [];
    const spoken = speeches.filter(({ isVoiceover }) => !isVoiceover).length;
    const isSeen = spoken > 0 || seen.has(name);
    character.heard = about.heard || (spoken === speeches.length ? 'screen' : isSeen ? 'both' : 'voice');
  }
  const sorted = [...cast.values()].sort(
    (a, b) =>
      Number(b.isHere) - Number(a.isHere) || b.scenes.length - a.scenes.length ||
      b.speeches.length - a.speeches.length || a.name.localeCompare(b.name),
  );
  casts.set(doc, sorted);
  return sorted;
}

/** Who's in a scene: everyone who speaks, in order, then anyone tagged there. */
export function castOf(cast: Character[], scene: Scene): Character[] {
  const order = ({ name }: Character) => (scene.characters.includes(name) ? scene.characters.indexOf(name) : Infinity);
  const here = cast.filter(({ scenes }) => scenes.some(({ id }) => id === scene.id));
  // Sorting keeps anyone who doesn't speak in the order they were in.
  return here.sort((a, b) => (order(a) === order(b) ? 0 : order(a) - order(b)));
}

/** Everyone somebody's connected to. */
export const relationshipsOf = (relationships: Relationship[], name: string): Relationship[] =>
  relationships.filter(({ from, to }) => from === name || to === name);

/** A place in the headings, or one you've written about. */
export interface Location {
  name: string;
  about: Place;
  scenes: Scene[];
  /** Goes by the headings until you choose. Blank when they don't say. */
  setting: Setting | '';
}

const locations = new WeakMap<Node, Location[]>();

/** Every location in the film, starting with the one that's used most. */
export function gatherLocations(doc: Node, scenes: Scene[]): Location[] {
  const known = locations.get(doc);
  if (known) return known;
  const settings = settingsOf(doc);
  const used = scenes.filter(({ location, omitted }) => location && !omitted);
  const pageOf = pageFinder(settings.places, new Set(used.map(({ location }) => location)));
  const found = new Map<string, Location>();
  const find = (name: string) => {
    let location = found.get(name);
    if (!location) found.set(name, (location = { name, about: aboutPlace(settings, pageOf(name)?.name ?? name), scenes: [], setting: '' }));
    return location;
  };
  for (const scene of used) find(scene.location).scenes.push(scene);
  const pages = new Set([...found.values()].map(({ about }) => about.name));
  for (const place of settings.places) if (!pages.has(place.name) && isPlaceWrittenAbout(place)) find(place.name);
  for (const location of found.values()) location.setting = location.about.setting || settingIn(location.scenes);
  const sorted = [...found.values()].sort((a, b) => b.scenes.length - a.scenes.length || a.name.localeCompare(b.name));
  locations.set(doc, sorted);
  return sorted;
}

/** Whether some scenes are inside, outside or both, going by their headings. Blank when they don’t say. */
export function settingIn(scenes: Scene[]): Setting | '' {
  const prefixes = scenes.map(({ heading }) => parseHeading(heading).prefix.toUpperCase());
  const isInside = prefixes.some((prefix) => prefix.startsWith('I') || prefix.includes('INT'));
  const isOutside = prefixes.some((prefix) => prefix.startsWith('EXT') || prefix.includes('EXT') || prefix === 'I/E');
  return isInside && isOutside ? 'both' : isInside ? 'interior' : isOutside ? 'exterior' : '';
}
