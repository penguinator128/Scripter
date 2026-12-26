import type { Node } from 'prosemirror-model';
import { capitals, voiceoverMark } from './elements';
import { emptySceneInfo, lineOf, type SceneInfo, textOf } from './schema';

export interface Scene {
  id: string;
  /** Where the scene starts and ends in the script. */
  from: number;
  to: number;
  number: string;
  heading: string;
  location: string;
  info: SceneInfo;
  characters: string[];
  /** Tags the script already shows: VO when there's a voiceover, Flashback when the heading says so. */
  noticed: string[];
  omitted: boolean;
}

/** Calls back for every line you can see, including the ones inside dual dialogue. */
export function eachLine(doc: Node, callback: (line: Node, pos: number) => void): void {
  doc.descendants((node, pos) => {
    if (node.type.name === 'line') callback(node, pos);
    return node.type.name === 'dual' || node.type.name === 'dualSide';
  });
}

/** Finds a line, or an omitted scene, by its ID. */
export function findNode(doc: Node, id: string): { node: Node; pos: number } | null {
  let found: { node: Node; pos: number } | null = null;
  doc.descendants((node, pos) => {
    if (!found && node.attrs.id === id) found = { node, pos };
    return !found && node.type.name !== 'line';
  });
  return found;
}

const headingTags = ['Flashback', 'Dream', 'Montage'];
/** Whether a name says (V.O.) after it. */
export const hasVoiceoverMark = (name: string) => /\(\s*v\.?\s?o\.?\s*\)/i.test(name);
/** Whether a character's name has a V.O. marker, or says so in brackets. */
export const saysVoiceover = (line: Node) => lineOf(line).vo || hasVoiceoverMark(textOf(line));

export function listScenes(doc: Node): Scene[] {
  const scenes: Scene[] = [];
  const add = (id: string, from: number, heading: string, info: SceneInfo, omitted: boolean) =>
    scenes.push({
      id,
      from,
      to: from,
      number: String(scenes.length + 1),
      heading: capitals(heading.trim()),
      location: parseHeading(heading).location,
      info,
      characters: [],
      noticed: headingTags.filter((tag) => new RegExp(`\\b${tag}\\b`, 'i').test(heading)),
      omitted,
    });

  let isOpen = false;
  const addCharacter = (line: Node) => {
    if (lineOf(line).type !== 'character') return;
    const name = characterName(textOf(line));
    const scene = scenes.at(-1);
    if (isOpen && scene && saysVoiceover(line) && !scene.noticed.includes('VO')) scene.noticed.push('VO');
    if (isOpen && scene && name && !scene.characters.includes(name)) scene.characters.push(name);
  };

  doc.forEach((node, pos) => {
    if (node.type.name === 'omitted') {
      const heading = omittedHeading(node);
      add(node.attrs.id, pos, heading.text, heading.info, true);
      isOpen = false;
    } else if (node.type.name === 'line' && lineOf(node).type === 'scene') {
      add(lineOf(node).id, pos, textOf(node), { ...emptySceneInfo, ...lineOf(node).scene }, false);
      isOpen = true;
    } else if (node.type.name === 'dual') {
      eachLine(node, addCharacter);
    } else {
      addCharacter(node);
    }
    const scene = scenes.at(-1);
    if (scene) scene.to = pos + node.nodeSize;
  });
  return scenes;
}

function omittedHeading(node: Node): { text: string; info: SceneInfo } {
  const line = node.type.schema.nodeFromJSON(node.attrs.lines[0]);
  return { text: textOf(line), info: { ...emptySceneInfo, ...lineOf(line).scene } };
}

export interface Heading {
  /** INT., EXT. and so on, exactly as typed. */
  prefix: string;
  location: string;
  time: string;
}

export const headingPrefix = /^\s*(INT\.?\s?\/\s?EXT|EXT\.?\s?\/\s?INT|I\/E|INT|EXT|EST)(\.|\s|$)\s*/i;

export function parseHeading(text: string): Heading {
  const prefix = headingPrefix.exec(text)?.[0] ?? '';
  const rest = capitals(text.slice(prefix.length));
  const dash = rest.search(/\s[-–—]\s*[^-–—]*$/);
  return {
    prefix: prefix.trim(),
    location: (dash < 0 ? rest : rest.slice(0, dash)).trim(),
    time: dash < 0 ? '' : rest.slice(dash).replace(/^\s[-–—]\s*/, '').trim(),
  };
}

/** Where the place is in a heading, between INT. and the time of day. */
export function locationIn(heading: string): { from: number; to: number } {
  const prefix = headingPrefix.exec(heading)?.[0].length ?? 0;
  const rest = heading.slice(prefix);
  const from = prefix + rest.length - rest.trimStart().length;
  return { from, to: from + parseHeading(heading).location.length };
}

/** Where somebody's name is in a character cue, without (O.S.) and so on. */
export function nameIn(cue: string): { from: number; to: number } {
  const name = cue.replace(/(\s*\([^)]*\)?)+\s*$/, '').trimEnd();
  return { from: name.length - name.trimStart().length, to: name.length };
}

/** A scene's number and heading, for lists. */
export const sceneName = ({ number, heading }: Pick<Scene, 'number' | 'heading'>) => `${number}. ${heading || 'Untitled scene'}`;

/** SAM from "Sam (O.S.)", so every way of cueing someone counts as the same person. */
export function characterName(cue: string): string {
  const { from, to } = nameIn(cue);
  return capitals(cue.slice(from, to));
}

/** A character cue as it's printed, such as NARRATOR (V.O.). */
export function cueText(line: Node): string {
  const { type, vo } = lineOf(line);
  return capitals(textOf(line)) + (type === 'character' && vo ? voiceoverMark : '');
}

export interface Counts {
  words: number;
  scenes: number;
}

export function count(doc: Node): Counts {
  const counts = { words: 0, scenes: 0 };
  eachLine(doc, (line) => {
    const { type } = lineOf(line);
    if (type === 'scene') counts.scenes++;
    if (type !== 'note') counts.words += lineWords(line);
  });
  return counts;
}

const wordCounts = new WeakMap<Node, number>();

/** How many words are in a line. They're only counted once. */
export function lineWords(line: Node): number {
  let words = wordCounts.get(line);
  if (words === undefined) {
    words = textOf(line).match(/[\p{L}\p{N}][\p{L}\p{N}\p{M}'’.-]*/gu)?.length ?? 0;
    wordCounts.set(line, words);
  }
  return words;
}
