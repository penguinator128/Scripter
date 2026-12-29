import type { Scene } from './scenes';
import type { LabelColour } from './schema';

// What you're planning: beats, acts and storylines. Beats and acts sit in the same order as your
// scenes, so together they're the whole story, with what's written and what isn't yet.

/** One of the threads in your story, such as one character's. */
export interface Storyline {
  id: string;
  name: string;
  colour: LabelColour | null;
}

interface Placed {
  id: string;
  /** The scene it comes just before. Null is after everything that's in the script. */
  before: string | null;
}

/**
 * Something that happens in your story. Once it's a scene, the scene's notes, label and storylines
 * are the beat's too. What's here is from before that, or from when the scene was deleted.
 */
export interface Beat extends Placed {
  kind: 'beat';
  title: string;
  /** What happens, in your own words. */
  text: string;
  colour: LabelColour | null;
  storylines: string[];
  /** The name of its picture. */
  picture: string;
  /** How long you'd like it to be, in eighths of a page. */
  goal: number | null;
  /** The scene it's become. */
  scene: string | null;
}

/** Where an act starts. It goes on until the next one. */
export interface Act extends Placed {
  kind: 'act';
  name: string;
  colour: LabelColour | null;
}

/** In the order of the story. */
export type Plan = (Beat | Act)[];

export const blankBeat = (id: string): Beat => ({
  kind: 'beat', id, before: null, title: '', text: '', colour: null, storylines: [], picture: '', goal: null, scene: null,
});

/** Your name for an act, or its number. */
export const actName = ({ name }: Act, index: number) => name.trim() || `Act ${index + 1}`;
export const storylineName = ({ name }: Storyline, index: number) => name.trim() || `Storyline ${index + 1}`;

/** A beat as it is now: from the script if it's there, or your plan if it isn't yet. */
export interface BeatNow extends Omit<Beat, 'scene'> {
  scene: Scene | null;
}

export function beatNow(beat: Beat, scenes: Map<string, Scene>): BeatNow {
  const scene = (beat.scene && scenes.get(beat.scene)) || null;
  if (!scene) return { ...beat, scene };
  const { notes, label, storylines } = scene.info;
  return { ...beat, scene, text: notes, colour: label, storylines };
}

/** Something in the story. A beat that's in the script is its scene. */
export interface Step {
  kind: 'scene' | 'beat' | 'act';
  id: string;
}

/** The whole story in order: every scene, with the acts and the beats that aren't written yet around them. */
export function storyOf(plan: Plan, scenes: string[]): Step[] {
  const known = new Set(scenes);
  const waiting = new Map<string | null, Step[]>();
  for (const { kind, id, before, ...item } of plan) {
    if ('scene' in item && item.scene && known.has(item.scene)) continue;
    const place = before !== null && known.has(before) ? before : null;
    waiting.set(place, [...(waiting.get(place) ?? []), { kind, id }]);
  }
  return [
    ...scenes.flatMap((id): Step[] => [...(waiting.get(id) ?? []), { kind: 'scene', id }]),
    ...(waiting.get(null) ?? []),
  ];
}

/** The beat that's become a scene, by the scene's ID. */
export const beatsByScene = (plan: Plan): Map<string, Beat> =>
  new Map(plan.flatMap((item) => (item.kind === 'beat' && item.scene ? [[item.scene, item] as const] : [])));

/** Every beat in the order of the story, including the ones that are scenes now. */
export function beatsIn(plan: Plan, story: Step[]): string[] {
  const written = beatsByScene(plan);
  return story.flatMap(({ kind, id }) => (kind === 'beat' ? [id] : kind === 'scene' ? (written.get(id)?.id ?? []) : []));
}

/** The plan with its beats and acts in the places a story has them. */
export function arrangePlan(plan: Plan, story: Step[]): Plan {
  const items = new Map(plan.map((item) => [item.id, item]));
  const written = beatsByScene(plan);
  const placed: Plan = [];
  let before: string | null = null;
  for (const { kind, id } of story.toReversed()) {
    const item = kind === 'scene' ? written.get(id) : items.get(id);
    if (kind === 'scene') before = id;
    if (!item) continue;
    placed.push(kind === 'scene' || item.before === before ? item : { ...item, before });
    items.delete(item.id);
  }
  return [...placed.reverse(), ...items.values()];
}

/** The most of one list that's in the same order in another. */
export function sameOrder(was: string[], now: string[]): Set<string> {
  const places = new Map(now.map((id, index) => [id, index]));
  const ends: { place: number; id: string; before: number }[][] = [];
  for (const id of was) {
    const place = places.get(id);
    if (place === undefined) continue;
    let length = ends.findIndex((all) => all.at(-1)!.place > place);
    if (length < 0) length = ends.length;
    (ends[length] ??= []).push({ place, id, before: (ends[length - 1]?.length ?? 0) - 1 });
  }
  const stayed = new Set<string>();
  let at = (ends.at(-1)?.length ?? 0) - 1;
  for (const all of ends.toReversed()) {
    const { id, before } = all[at]!;
    stayed.add(id);
    at = before;
  }
  return stayed;
}

/**
 * Keeps acts and beats where they were when scenes have been moved, added or deleted. The scenes that
 * stayed where they were are the ones to go by, so a scene that's moved into another act is in that one.
 */
export function keepPlaces(plan: Plan, was: string[], now: string[]): Plan {
  const isSame = was.length === now.length && was.every((id, index) => id === now[index]);
  if (isSame || !plan.some(({ before }) => before !== null)) return plan;
  const stayed = sameOrder(was, now);
  const next = plan.map((item) => {
    const at = item.before === null ? -1 : was.indexOf(item.before);
    if (at < 0) return item;
    const before = was.slice(at).find((id) => stayed.has(id)) ?? null;
    return before === item.before ? item : { ...item, before };
  });
  return next.some((item, index) => item !== plan[index]) ? next : plan;
}

/** Something you've moved to just before something else in the story, or to the end. */
export interface Move {
  id: string;
  before: string | null;
}

export function moveStep(story: Step[], { id, before }: Move): Step[] {
  const step = story.find((one) => one.id === id);
  if (!step || id === before) return story;
  const rest = story.filter((one) => one !== step);
  const at = before === null ? rest.length : rest.findIndex((one) => one.id === before);
  return at < 0 ? story : rest.toSpliced(at, 0, step);
}

/** How much room something with no page goal takes on the outline. */
const usualLength = 8;

export interface Span {
  id: string;
  /** In eighths of a page, from the start of the story. */
  from: number;
  to: number;
}
export interface BeatSpan extends Span {
  /** Its page goal's still blank, so this isn't really how long it is. */
  isGuess: boolean;
}

/**
 * Where everything goes on the outline. Scenes are as long as they are in the script, and beats that
 * aren't written yet are as long as you'd like them to be.
 */
export function lengthsOf(story: Step[], plan: Plan, sceneLengths: Map<string, number>): { scenes: Span[]; beats: BeatSpan[]; acts: Span[]; end: number } {
  const items = new Map(plan.map((item) => [item.id, item]));
  const scenes: Span[] = [];
  const beats: BeatSpan[] = [];
  const acts: Span[] = [];
  let at = 0;
  const closeAct = () => {
    const act = acts.at(-1);
    if (!act) return;
    // An act with nothing in it yet still needs somewhere to put things.
    if (at === act.from) at += usualLength;
    act.to = at;
  };
  for (const { kind, id } of story) {
    const from = at;
    if (kind === 'act') {
      closeAct();
      acts.push({ id, from: at, to: at });
    } else if (kind === 'scene') {
      at += sceneLengths.get(id) ?? 0;
      scenes.push({ id, from, to: at });
    } else {
      const { goal } = items.get(id) as Beat;
      at += goal ?? usualLength;
      beats.push({ id, from, to: at, isGuess: goal === null });
    }
  }
  closeAct();
  return { scenes, beats, acts, end: at };
}

/** How long part of the story would be: what's written, and the page goals of beats that aren't yet. */
export function plannedLength(steps: Step[], plan: Plan, sceneLengths: Map<string, number>): number {
  const goals = new Map(plan.map((item) => [item.id, item.kind === 'beat' ? (item.goal ?? 0) : 0]));
  return steps.reduce((total, { kind, id }) => total + ((kind === 'scene' ? sceneLengths : goals).get(id) ?? 0), 0);
}

/** Somewhere in the story that something could go: just before a step, or at the end. */
export interface Gap {
  before: string | null;
  at: number;
}

/**
 * The nearest place in the story to a point on the outline. An act and the first thing in it start
 * together, so just left of there is the end of the act before, and just right is inside this one.
 * A whole act only goes between other acts, so it can't take what's in one of those with it.
 */
export function gapNear(story: Step[], { scenes, beats, acts, end }: ReturnType<typeof lengthsOf>, at: number, isWholeAct = false): Gap {
  const starts = new Map([...(isWholeAct ? [] : [...scenes, ...beats]), ...acts].map(({ id, from }) => [id, from]));
  const gaps: Gap[] = [...story.flatMap(({ id }) => (starts.has(id) ? [{ before: id, at: starts.get(id)! }] : [])), { before: null, at: end }];
  const nearest = gaps.reduce((best, gap) => (Math.abs(gap.at - at) < Math.abs(best.at - at) ? gap : best));
  return (at < nearest.at ? nearest : gaps.findLast((gap) => gap.at === nearest.at))!;
}

/** An act and everything in it. */
export function stepsOfAct(story: Step[], act: string): Step[] {
  const start = story.findIndex(({ id }) => id === act);
  const next = story.findIndex(({ kind }, index) => kind === 'act' && index > start);
  return start < 0 ? [] : story.slice(start, next < 0 ? undefined : next);
}

/** Reads a number of pages, such as 2, 1.5, 3/8 or 1 1/2, in eighths. Null when it's blank or doesn't make sense. */
export function readPages(text: string): number | null {
  const found = /^(?:(\d*[.,]?\d+)\s+)?(\d+)\/(\d+)$|^(\d*[.,]?\d+)$/.exec(text.trim());
  if (!found) return null;
  const [, whole = '0', top = '0', bottom = '1', alone = '0'] = found;
  const pages = Number(whole.replace(',', '.')) + Number(top) / Number(bottom) + Number(alone.replace(',', '.'));
  if (!Number.isFinite(pages) || pages <= 0) return null;
  return Math.min(8 * 999, Math.max(1, Math.round(pages * 8)));
}
