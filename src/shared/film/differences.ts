import type { Node } from 'prosemirror-model';
import { eachLine } from '../script/scenes';
import { emptySceneInfo, type FilmSettings, lineOf, type ScriptSettings, settingsOf } from '../script/schema';
import { type FilmIndex, readFilmSettings, readIndex } from './film';
import { type Parts, scriptPart } from './parts';

// What isn't the same in two versions of a film, apart from the words in its scripts. compare.ts looks at those.

export interface Difference {
  name: string;
  /** How many there are in each version, when that isn't the same. */
  counts: [number, number] | null;
}

/** The same thing, whatever order its parts were saved in. */
export function isSame(one: unknown, other: unknown): boolean {
  if (Object.is(one, other)) return true;
  if (typeof one !== 'object' || typeof other !== 'object' || !one || !other || Array.isArray(one) !== Array.isArray(other)) return false;
  const names = new Set([...Object.keys(one), ...Object.keys(other)]);
  return [...names].every((name) => isSame((one as Record<string, unknown>)[name], (other as Record<string, unknown>)[name]));
}

/** Settings that belong together, by the name of where you'd find them. */
type Groups<Settings> = [name: string, settings: (keyof Settings)[], count?: (settings: Settings) => number][];

const forScript: Groups<ScriptSettings> = [
  ['Title page', ['titlePage']],
  ['Shot list', ['shotList'], ({ shotList }) => shotList.rows.length],
  ['Node board', ['boards'], ({ boards }) => boards.reduce((total, { nodes }) => total + nodes.length, 0)],
  ['Beats and acts', ['plan'], ({ plan }) => plan.length],
  ['Storylines', ['storylines'], ({ storylines }) => storylines.length],
  ['Notes', ['stickies'], ({ stickies }) => stickies.length],
  ['Revisions', ['revisions', 'markChanges', 'colourPages', 'lockedPages'], ({ revisions }) => revisions.length],
  ['Page settings', ['paper', 'printNotes', 'sceneNumbers', 'boldHeadings', 'header', 'footer', 'watermark', 'copyNames']],
  ['Label names', ['labelNames']],
];

const forFilm: Groups<FilmSettings> = [
  ['About the film', ['details', 'frameShape']],
  ['Elements', ['items', 'itemCategories'], ({ items }) => items.length],
  ['Characters', ['people', 'personFields'], ({ people }) => people.length],
  ['Relationships', ['relationships'], ({ relationships }) => relationships.length],
  ['Locations', ['places'], ({ places }) => places.length],
  ['Suggestions you’ve ignored', ['ignored']],
];

function differencesIn<Settings>(groups: Groups<Settings>, here: Settings, there: Settings): Difference[] {
  return groups.flatMap(([name, settings, count]) => {
    if (settings.every((one) => isSame(here[one], there[one]))) return [];
    const counts = count ? ([count(here), count(there)] satisfies [number, number]) : null;
    return [{ name, counts: counts && counts[0] !== counts[1] ? counts : null }];
  });
}

/** What's been written about each scene, and what each line's words are linked to, by the ID of the line. */
function linesOf(doc: Node) {
  const scenes = new Map<string, unknown>();
  const links = new Map<string, { text: string; marks: unknown[] }>();
  eachLine(doc, (line) => {
    const { id, type, scene } = lineOf(line);
    if (type === 'scene') scenes.set(id, scene ?? emptySceneInfo);
    const marks: unknown[] = [];
    line.forEach((words, from) => {
      const linked = words.marks.filter(({ type: { name } }) => !['bold', 'italic', 'underline'].includes(name));
      if (linked.length > 0) marks.push([from, words.nodeSize, linked.map((mark) => mark.toJSON())]);
    });
    links.set(id, { text: line.textContent, marks });
  });
  return { scenes, links };
}

/** What isn't the same about two versions of a script, besides its words. */
export function scriptDifferences(here: Node, there: Node): Difference[] {
  const [one, other] = [linesOf(here), linesOf(there)];
  const isRewritten = [...one.scenes].some(([id, info]) => other.scenes.has(id) && !isSame(info, other.scenes.get(id)));
  // Where the words themselves aren't the same, that's shown on the page.
  const isMarked = [...one.links].some(([id, { text, marks }]) => {
    const line = other.links.get(id);
    return line?.text === text && !isSame(marks, line.marks);
  });
  return [
    ...(isRewritten ? [{ name: 'Scene details', counts: null }] : []),
    ...(isMarked ? [{ name: 'Tags and markings', counts: null }] : []),
    ...differencesIn(forScript, settingsOf(here), settingsOf(there)),
  ];
}

/** A script in either version. */
export interface EitherScript {
  id: string;
  name: string;
  isIn: 'both' | 'here' | 'there';
  isDifferent: boolean;
}

/** Every script in either version, in the order they're in here, and whether it's the same in both. */
export function scriptsInEither(here: Parts, there: Parts): EitherScript[] {
  const [one, other] = [readIndex(here).scripts, readIndex(there).scripts];
  const isIn = (scripts: FilmIndex['scripts'], id: string) => scripts.some((script) => script.id === id);
  const isEqual = (first?: Uint8Array, second?: Uint8Array) =>
    first !== undefined && second !== undefined && first.length === second.length && first.every((byte, index) => byte === second[index]);
  return [
    ...one.map(({ id, name }): EitherScript => {
      const isBoth = isIn(other, id);
      return { id, name, isIn: isBoth ? 'both' : 'here', isDifferent: !isBoth || !isEqual(here[scriptPart(id)], there[scriptPart(id)]) };
    }),
    ...other.filter(({ id }) => !isIn(one, id)).map(({ id, name }): EitherScript => ({ id, name, isIn: 'there', isDifferent: true })),
  ];
}

/** What isn't the same about the film as a whole. */
export function filmDifferences(here: Parts, there: Parts): Difference[] {
  const [one, other] = [readIndex(here), readIndex(there)];
  const namesIn = ({ scripts }: FilmIndex) => Object.fromEntries(scripts.map(({ id, name }) => [id, name]));
  const [before, after] = [namesIn(one), namesIn(other)];
  const isRenamed = Object.keys(before).some((id) => id in after && before[id] !== after[id]);
  const idsOf = (list: { id: string }[]) => list.map(({ id }) => id);
  const lists = (name: string, first: { id: string }[], second: { id: string }[]): Difference[] =>
    isSame(idsOf(first), idsOf(second)) ? [] : [{ name, counts: first.length === second.length ? null : [first.length, second.length] }];
  return [
    ...(one.title !== other.title ? [{ name: 'The film’s name', counts: null }] : []),
    ...(isRenamed ? [{ name: 'Names of scripts', counts: null }] : []),
    ...lists('Reference scripts', one.references, other.references),
    ...lists('Drafts you’ve kept', one.versions, other.versions),
    ...differencesIn(forFilm, readFilmSettings(here), readFilmSettings(there)),
  ];
}
