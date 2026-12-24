import type { Node } from 'prosemirror-model';
import type { Transaction } from 'prosemirror-state';
import { heightsFor, type Known } from '../shared/board/faces';
import { type Board, boardsIn, fillBoard, type Heights } from '../shared/script/board';
import { type Character, gatherCast, shortDetails } from '../shared/script/cast';
import { type BeatNow, beatNow, beatsIn, type Step, storyOf } from '../shared/script/plan';
import { settingsOf } from '../shared/script/schema';
import { shotsIn } from '../shared/script/shots';
import type { ScriptEditor, ScriptSnapshot } from './editor/script-editor';

/** Everything the boards, the outline and the list of beats need from the script and your plan. */
export interface KnownNow extends Known {
  /** How tall each card is. */
  heights: Heights;
  story: Step[];
  /** Every beat's ID, in the order of the story. */
  beatOrder: string[];
  cast: Map<string, Character>;
}

const worked = new WeakMap<Node, KnownNow>();

/** It's only worked out once for each change. */
export function knownIn({ doc, scenes, settings, layout }: ScriptSnapshot): KnownNow {
  let known = worked.get(doc);
  if (known) return known;
  const sceneById = new Map(scenes.map((scene) => [scene.id, scene]));
  const cast = new Map(gatherCast(doc, scenes).map((one) => [one.name, one]));
  const story = storyOf(settings.plan, scenes.map(({ id }) => id));
  const about: Known = {
    scenes: sceneById,
    lengths: layout.scenes,
    shots: new Map(
      shotsIn(doc, scenes).map(({ id, line, number, cells, sceneId }) => [
        line ?? id,
        { number, text: cells.description || cells.size, picture: cells.frame || cells.image, scene: sceneId ? sceneById.get(sceneId) : undefined },
      ]),
    ),
    beats: new Map(settings.plan.flatMap((item): [string, BeatNow][] => (item.kind === 'beat' ? [[item.id, beatNow(item, sceneById)]] : []))),
    people: new Map([...cast].map(([name, one]) => [name, { details: shortDetails(one), picture: one.about.picture }])),
  };
  known = { ...about, heights: heightsFor(about), story, beatOrder: beatsIn(settings.plan, story), cast };
  worked.set(doc, known);
  return known;
}

/** A board just as it's drawn, with every scene and beat that turns up on it by itself. */
export function filledBoard(snapshot: ScriptSnapshot, board: Board): Board {
  const { beatOrder, heights } = knownIn(snapshot);
  return fillBoard(board, snapshot.scenes.map(({ id }) => id), beatOrder, heights);
}

/** Changes a node board. Cards that turned up on it by themselves are kept where they are from then on. */
export function changeBoard({ state, snapshot }: ScriptEditor, id: string, make: (board: Board) => Board, tr = state.tr): Transaction | null {
  const { boards } = settingsOf(tr.doc);
  const all = boardsIn(boards);
  const now = all.find((board) => board.id === id);
  const next = now && make(filledBoard(snapshot.value, now));
  if (!next || next === now) return tr.docChanged ? tr : null;
  return tr.setDocAttribute('boards', all.flatMap((board) => (board === now ? [next] : boards.includes(board) ? [board] : [])));
}
