import type { Node } from 'prosemirror-model';
import { type EditorState, TextSelection, type Transaction } from 'prosemirror-state';
import { type Board, putInLine, removeItems, takeOutOfLine } from '../../shared/script/board';
import {
  type Act, arrangePlan, type Beat, beatNow, beatsIn, blankBeat, type Move, moveStep, type Plan, type Step, storyOf, type Storyline,
} from '../../shared/script/plan';
import { findNode, listScenes } from '../../shared/script/scenes';
import { emptySceneInfo, labelColours, type LineAttributes, lineOf, newId, newLine, settingsOf } from '../../shared/script/schema';
import { changeSceneInfo, reorderScenes } from './scene-commands';

// Each of these is one change, so Undo reverses it in one step. The ones that take a transaction add
// to it, for when something else has to change at the same time.

const planOf = (state: EditorState): Plan => settingsOf(state.doc).plan;
const scenesOf = (state: EditorState) => new Map(listScenes(state.doc).map((scene) => [scene.id, scene]));
export const storyIn = ({ doc }: { doc: Node }): Step[] => storyOf(settingsOf(doc).plan, listScenes(doc).map(({ id }) => id));
const beatIn = (plan: Plan, id: string) => plan.find((item): item is Beat => item.kind === 'beat' && item.id === id);

/** Changes one beat or act. */
function changeItem<T extends Beat | Act>(tr: Transaction, id: string, part: Partial<T>): Transaction {
  const { plan } = settingsOf(tr.doc);
  return tr.setDocAttribute('plan', plan.map((item) => (item.id === id ? { ...item, ...part } : item)));
}

/** Puts something new in your plan, just before something else in the story or at the end. A beat for a scene goes with it. */
export function addToPlan(state: EditorState, item: Beat | Act, before: string | null = null, tr = state.tr): Transaction {
  const { plan } = settingsOf(tr.doc);
  const story = storyIn(tr);
  if (item.kind === 'beat' && story.some(({ id }) => id === item.scene)) return tr.setDocAttribute('plan', arrangePlan([...plan, item], story));
  const at = before === null ? story.length : Math.max(0, story.findIndex(({ id }) => id === before));
  return tr.setDocAttribute('plan', arrangePlan([...plan, item], story.toSpliced(at, 0, { kind: item.kind, id: item.id })));
}
export const newBeat = (part: Partial<Beat> = {}): Beat => ({ ...blankBeat(newId()), ...part });
export const newAct = (): Act => ({ kind: 'act', id: newId(), before: null, name: '', colour: null });

export const changeAct = (state: EditorState, id: string, part: Partial<Pick<Act, 'name' | 'colour'>>) => changeItem<Act>(state.tr, id, part);
export const removeAct = (state: EditorState, id: string) => state.tr.setDocAttribute('plan', planOf(state).filter((item) => item.id !== id));

/** Changes what a beat says. Once it's a scene, its description, colour and storylines are the scene's. */
export function changeBeat(
  state: EditorState,
  id: string,
  part: Partial<Pick<Beat, 'title' | 'text' | 'colour' | 'storylines' | 'picture' | 'goal'>>,
  tr = state.tr,
): Transaction | null {
  const beat = beatIn(settingsOf(tr.doc).plan, id);
  if (!beat) return null;
  const { scene } = beatNow(beat, scenesOf(state));
  if (!scene) return changeItem<Beat>(tr, id, part);
  const { text, colour, storylines, ...own } = part;
  const info = {
    ...(text === undefined ? {} : { notes: text }),
    ...(colour === undefined ? {} : { label: colour }),
    ...(storylines === undefined ? {} : { storylines }),
  };
  if (Object.keys(info).length > 0) changeSceneInfo(state, scene.id, info, tr);
  return Object.keys(own).length > 0 ? changeItem<Beat>(tr, id, own) : tr;
}

/** Takes beats out of your plan, and off every board. Any that are in the script stay there. */
export function removeBeats(state: EditorState, ids: string[], tr = state.tr): Transaction {
  const gone = new Set(ids);
  const { plan, boards } = settingsOf(tr.doc);
  tr.setDocAttribute('plan', plan.filter(({ id }) => !gone.has(id)));
  const next = boards.map((board) => {
    const nodes = board.nodes.filter(({ kind, link }) => kind === 'beat' && link && gone.has(link));
    return nodes.length > 0 ? removeItems(board, new Set(nodes.map(({ id }) => id))) : board;
  });
  return next.some((board, index) => board !== boards[index]) ? tr.setDocAttribute('boards', next) : tr;
}

/**
 * Writes beats into the script as new scenes, where they come in the story. Your notes go with them.
 * The words are all yours: the title's the heading, and the description's the scene's notes.
 */
export function sendBeats(state: EditorState, ids: string[]): Transaction | null {
  const plan = planOf(state);
  const scenes = scenesOf(state);
  const sending = new Set(ids.filter((id) => beatIn(plan, id) && !beatNow(beatIn(plan, id)!, scenes).scene));
  if (sending.size === 0) return null;
  const { doc } = state;
  // A script that's still blank starts with an empty heading, so the first one goes there.
  const only = doc.childCount === 1 ? doc.firstChild! : null;
  let blank = only && only.type.name === 'line' && lineOf(only).type === 'scene' && !only.textContent.trim() ? only : null;
  const given = new Map<string, string>();
  const waiting = new Map<number, ReturnType<typeof newLine>[]>();
  const tr = state.tr;
  const story = storyIn(state);
  story.forEach((step, index) => {
    if (step.kind !== 'beat' || !sending.has(step.id)) return;
    const { title, text, colour, storylines } = beatIn(plan, step.id)!;
    const info = { scene: { ...emptySceneInfo, notes: text, label: colour, storylines } } satisfies Partial<LineAttributes>;
    const line = newLine('scene', title.trim(), blank ? { ...lineOf(blank), ...info } : info);
    given.set(step.id, lineOf(line).id);
    if (blank) tr.replaceWith(0, doc.content.size, line);
    else {
      const next = story.slice(index).find(({ kind }) => kind === 'scene');
      const at = next && scenes.get(next.id)!.id !== only?.attrs.id ? scenes.get(next.id)!.from : doc.content.size;
      waiting.set(at, [...(waiting.get(at) ?? []), line]);
    }
    blank = null;
  });
  // From the end back, so none of them moves the places of the others.
  for (const [at, lines] of [...waiting].sort(([a], [b]) => b - a)) tr.insert(at === doc.content.size ? tr.doc.content.size : at, lines);
  const isBlankScene = ({ kind, id }: Step) => kind === 'scene' && [...given.values()].includes(id);
  const nextStory = story.filter((step) => !isBlankScene(step)).map((step) => (given.has(step.id) ? { kind: 'scene' as const, id: given.get(step.id)! } : step));
  const sent = plan.map((item) => (given.has(item.id) ? { ...item, scene: given.get(item.id)! } : item));
  tr.setDocAttribute('plan', arrangePlan(sent, nextStory));
  const { pos, node } = findNode(tr.doc, given.values().next().value!)!;
  return tr.setSelection(TextSelection.create(tr.doc, pos + node.nodeSize - 1));
}

/** Ties a beat to a scene you've already written. Both sets of notes are kept, together. */
export function linkBeat(state: EditorState, id: string, sceneId: string): Transaction | null {
  const beat = beatIn(planOf(state), id);
  const scene = scenesOf(state).get(sceneId);
  if (!beat || !scene) return null;
  const { notes, label, storylines } = scene.info;
  const both = [notes, beat.text].map((text) => text.trim()).filter((text, index, all) => text && all.indexOf(text) === index);
  const info = { notes: both.join('\n\n'), label: label ?? beat.colour, storylines: [...new Set([...storylines, ...beat.storylines])] };
  return changeItem<Beat>(changeSceneInfo(state, sceneId, info)!, id, { scene: sceneId });
}

/** Lets go of a beat's scene. The scene stays as it is, and the beat goes just after it, with a copy of the notes. */
export function unlinkBeat(state: EditorState, id: string): Transaction | null {
  const plan = planOf(state);
  const beat = beatIn(plan, id);
  if (!beat) return null;
  const { text, colour, storylines, scene } = beatNow(beat, scenesOf(state));
  if (!scene) return null;
  const story = storyIn(state);
  const at = story.findIndex((step) => step.id === scene.id);
  const loose = plan.map((item) => (item.id === id ? { ...beat, text, colour, storylines, scene: null } : item));
  return state.tr.setDocAttribute('plan', arrangePlan(loose, story.toSpliced(at + 1, 0, { kind: 'beat', id })));
}

/** Puts the whole story in a new order: the scenes in the script, and everything that's planned around them. */
export function applyStory(state: EditorState, story: Step[], tr = state.tr): Transaction | null {
  const plan = planOf(state);
  reorderScenes(state, story.flatMap(({ kind, id }) => (kind === 'scene' ? [id] : [])), tr);
  const next = arrangePlan(plan, story);
  if (next.some((item, index) => item !== plan[index])) tr.setDocAttribute('plan', next);
  return tr.docChanged ? tr : null;
}

/** Moves things in the story, one after another. A beat that's on a line on the board moves along it too. */
export function moveSteps(state: EditorState, moves: Move[]): Transaction | null {
  const { plan, boards } = settingsOf(state.doc);
  let story = storyIn(state);
  let lines = boards;
  for (const move of moves) {
    story = moveStep(story, move);
    const beats = beatsIn(plan, story);
    const id = beats.find((one) => one === move.id || beatIn(plan, one)?.scene === move.id);
    if (id) lines = lines.map((board) => (board.hasAllBeats ? moveInLine(board, beats, id) : board));
  }
  const tr = applyStory(state, story);
  return tr && lines.some((board, index) => board !== boards[index]) ? tr.setDocAttribute('boards', lines) : tr;
}

function moveInLine(board: Board, beats: string[], id: string): Board {
  const nodeOf = (beat: string | undefined) => board.nodes.find(({ kind, link }) => kind === 'beat' && link === beat)?.id;
  const node = nodeOf(id);
  if (!node) return board;
  const at = beats.indexOf(id);
  return putInLine(takeOutOfLine(board, node), node, nodeOf(beats[at - 1]), nodeOf(beats[at + 1]));
}

// Storylines

/** Starts a storyline, in a colour none of the others have if there's one left. */
export function newStoryline(state: EditorState, name = ''): Storyline {
  const { storylines } = settingsOf(state.doc);
  const used = storylines.map(({ colour }) => colour);
  const free = labelColours.find((colour) => !used.includes(colour)) ?? labelColours[storylines.length % labelColours.length]!;
  return { id: newId(), name, colour: free };
}
export const addStoryline = (state: EditorState, storyline: Storyline, tr = state.tr) =>
  tr.setDocAttribute('storylines', [...settingsOf(tr.doc).storylines, storyline]);

export function changeStoryline(state: EditorState, id: string, part: Partial<Omit<Storyline, 'id'>>): Transaction {
  const { storylines } = settingsOf(state.doc);
  return state.tr.setDocAttribute('storylines', storylines.map((one) => (one.id === id ? { ...one, ...part } : one)));
}

/** Takes a storyline away. Everything that was in it stays. */
export function removeStoryline(state: EditorState, id: string): Transaction {
  const { storylines, plan, boards } = settingsOf(state.doc);
  const tr = state.tr.setDocAttribute('storylines', storylines.filter((one) => one.id !== id));
  const without = <T extends { storylines?: string[] }>(item: T): T =>
    item.storylines?.includes(id) ? { ...item, storylines: item.storylines.filter((one) => one !== id) } : item;
  for (const scene of listScenes(state.doc)) {
    const info = without(scene.info);
    if (info !== scene.info) changeSceneInfo(state, scene.id, info, tr);
  }
  const items = plan.map((item) => (item.kind === 'beat' ? without(item) : item));
  if (items.some((item, index) => item !== plan[index])) tr.setDocAttribute('plan', items);
  const next = boards.map((board) => ({ ...board, nodes: board.nodes.map(without) }));
  if (next.some(({ nodes }, index) => nodes.some((node, at) => node !== boards[index]!.nodes[at]))) tr.setDocAttribute('boards', next);
  return tr;
}

/** The storylines something's in, after putting it in one or taking it out. They stay in your order. */
export function toggled(storylines: Storyline[], now: string[], id: string): string[] {
  const next = now.includes(id) ? now.filter((one) => one !== id) : [...now, id];
  return storylines.flatMap((one) => (next.includes(one.id) ? [one.id] : []));
}
