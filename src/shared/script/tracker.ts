import type { Node } from 'prosemirror-model';
import { characterName, eachLine, type Scene } from './scenes';
import { lineOf, textOf } from './schema';

export interface Appearance {
  name: string;
  /** Scenes they speak in, or for a location, scenes set there. */
  scenes: Scene[];
  /** Scenes where the name is only written in the action. */
  mentioned: Scene[];
  speeches: number;
}

export interface Tracker {
  characters: Appearance[];
  locations: Appearance[];
}

const escapeForSearch = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const byScenes = (a: Appearance, b: Appearance) =>
  b.scenes.length - a.scenes.length || b.speeches - a.speeches || a.name.localeCompare(b.name);

/** Where every character and location turns up, going only by what's written. */
export function track(doc: Node, scenes: Scene[]): Tracker {
  const characters = new Map<string, Appearance>();
  const locations = new Map<string, Appearance>();
  const find = (map: Map<string, Appearance>, name: string) => {
    const found = map.get(name) ?? { name, scenes: [], mentioned: [], speeches: 0 };
    map.set(name, found);
    return found;
  };

  const described = new Map<Scene, string[]>();
  let index = -1;
  eachLine(doc, (line, pos) => {
    while (scenes[index + 1] && scenes[index + 1]!.from <= pos) index++;
    const scene = scenes[index];
    const { type } = lineOf(line);
    const text = textOf(line);
    if (type === 'character') {
      const name = characterName(text);
      if (name) find(characters, name).speeches++;
    } else if (scene && (type === 'action' || type === 'shot')) {
      described.set(scene, [...(described.get(scene) ?? []), text]);
    }
  });
  for (const scene of scenes) {
    if (scene.omitted) continue;
    for (const name of scene.characters) find(characters, name).scenes.push(scene);
    if (scene.location) find(locations, scene.location).scenes.push(scene);
  }

  const names = [...characters.keys()].sort((a, b) => b.length - a.length);
  if (names.length > 0) {
    // Capital first letter or all capitals, so a character called Will isn't found in "it will rain".
    const pattern = new RegExp(`(?<![\\p{L}\\p{N}])(${names.map(escapeForSearch).join('|')})(?![\\p{L}\\p{N}])`, 'giu');
    for (const [scene, texts] of described) {
      for (const [found] of texts.join('\n').matchAll(pattern)) {
        if (found[0] === found[0]!.toLowerCase()) continue;
        const appearance = characters.get(found.toUpperCase());
        if (!appearance || appearance.scenes.includes(scene) || appearance.mentioned.includes(scene)) continue;
        appearance.mentioned.push(scene);
      }
    }
  }
  return {
    characters: [...characters.values()].sort(byScenes),
    locations: [...locations.values()].sort(byScenes),
  };
}
