import type { Node } from 'prosemirror-model';
import { gatherLocations, settingIn } from './cast';
import { type ElementType, isSpeech } from './elements';
import type { Layout } from './layout';
import { characterName, eachLine, lineWords, parseHeading, saysVoiceover, type Scene } from './scenes';
import { lineOf, textOf } from './schema';
import { track } from './tracker';

/** A scene and how long it is, in eighths of a page. */
export interface MeasuredScene {
  scene: Scene;
  eighths: number;
}

export interface SceneStats {
  count: number;
  average: number;
  longest: MeasuredScene | null;
  shortest: MeasuredScene | null;
  /** How many have nobody speaking in them. */
  quiet: number;
  /** How many are inside, outside or both, going by their headings. */
  settings: { inside: number; outside: number; both: number };
  /** The times of day in the headings, just as they're written, with the most common one first. */
  times: { name: string; count: number }[];
}

export interface DialogueStats {
  /** How many words are spoken, and how many describe what we see and hear. */
  spoken: number;
  described: number;
  speeches: number;
  /** How many words an average speech has. */
  average: number;
  longest: { name: string; words: number; line: string } | null;
  voiceover: number;
}

export interface CharacterStats {
  name: string;
  words: number;
  speeches: number;
  /** Scenes they speak in, and scenes where they're only named in the action. */
  scenes: Scene[];
  mentioned: Scene[];
}

export interface LocationStats {
  name: string;
  scenes: Scene[];
  eighths: number;
}

export interface ScriptStats {
  scenes: SceneStats;
  dialogue: DialogueStats;
  /** Whoever says the most comes first. */
  characters: CharacterStats[];
  /** The one with the most pages comes first. */
  locations: LocationStats[];
}

/** Lines that say what we see and hear. Headings, names and transitions only hold a script together. */
const describes = new Set<ElementType>(['action', 'shot', 'audio', 'text', 'quote', 'general']);

/** Everything there is to count in a script, going only by what's written. */
export function scriptStats(doc: Node, scenes: Scene[], layout: Layout): ScriptStats {
  const kept = scenes.filter(({ omitted }) => !omitted);
  const measured = kept.map((scene) => ({ scene, eighths: layout.scenes.get(scene.id)?.eighths ?? 0 }));
  const { dialogue, wordsBy } = countSpeech(doc);
  return {
    scenes: sceneStats(measured),
    dialogue,
    characters: track(doc, scenes)
      .characters.map(({ name, speeches, scenes, mentioned }) => ({ name, speeches, scenes, mentioned, words: wordsBy.get(name) ?? 0 }))
      .sort((a, b) => b.words - a.words || b.speeches - a.speeches || a.name.localeCompare(b.name)),
    locations: gatherLocations(doc, scenes)
      .filter((location) => location.scenes.length > 0)
      .map(({ name, scenes: here }) => {
        const ids = new Set(here.map(({ id }) => id));
        return { name, scenes: here, eighths: measured.reduce((total, { scene, eighths }) => total + (ids.has(scene.id) ? eighths : 0), 0) };
      })
      .sort((a, b) => b.eighths - a.eighths || a.name.localeCompare(b.name)),
  };
}

function sceneStats(measured: MeasuredScene[]): SceneStats {
  const settings = { inside: 0, outside: 0, both: 0 };
  const times = new Map<string, number>();
  let total = 0;
  let longest: MeasuredScene | null = null;
  let shortest: MeasuredScene | null = null;
  for (const one of measured) {
    const { scene, eighths } = one;
    total += eighths;
    if (!longest || eighths > longest.eighths) longest = one;
    if (!shortest || eighths < shortest.eighths) shortest = one;
    const setting = settingIn([scene]);
    if (setting) settings[({ interior: 'inside', exterior: 'outside', both: 'both' } as const)[setting]]++;
    const { time } = parseHeading(scene.heading);
    if (time) times.set(time, (times.get(time) ?? 0) + 1);
  }
  return {
    count: measured.length,
    average: measured.length > 0 ? total / measured.length : 0,
    longest,
    shortest,
    quiet: measured.filter(({ scene }) => scene.characters.length === 0).length,
    settings,
    times: [...times].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count),
  };
}

function countSpeech(doc: Node): { dialogue: DialogueStats; wordsBy: Map<string, number> } {
  const dialogue: DialogueStats = { spoken: 0, described: 0, speeches: 0, average: 0, longest: null, voiceover: 0 };
  const wordsBy = new Map<string, number>();
  let speech: { name: string; words: number; line: string } | null = null;
  eachLine(doc, (line) => {
    const { id, type } = lineOf(line);
    if (type === 'character') {
      speech = { name: characterName(textOf(line)), words: 0, line: id };
      dialogue.speeches++;
      if (saysVoiceover(line)) dialogue.voiceover++;
    } else if (type === 'dialogue') {
      const words = lineWords(line);
      dialogue.spoken += words;
      if (!speech) return;
      speech.words += words;
      wordsBy.set(speech.name, (wordsBy.get(speech.name) ?? 0) + words);
      if (speech.words > (dialogue.longest?.words ?? 0)) dialogue.longest = speech;
    } else if (!isSpeech(type)) {
      speech = null;
      if (describes.has(type)) dialogue.described += lineWords(line);
    }
  });
  if (dialogue.speeches > 0) dialogue.average = dialogue.spoken / dialogue.speeches;
  return { dialogue, wordsBy };
}
