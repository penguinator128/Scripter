import { beatsByScene, type Plan, type Step } from './plan';

// Your acts, beats and storylines as lines down the side of the script. Everything here is counted
// in scenes, and the page itself says how far down each of those is.

/** Somewhere down the side of the script. */
export interface Place {
  /** The scene it's just before, counting from 0. One past the last is the end of the script. */
  at: number;
  /** How many beats that aren't written yet come before it there. They've got a small row each. */
  row: number;
}

export interface Stretch {
  id: string;
  from: Place;
  to: Place;
  /** Nothing in it's been written yet. */
  isWaiting: boolean;
}

export interface Structure {
  /** How many small rows there are above each scene, and after the last one. */
  rows: number[];
  acts: Stretch[];
  beats: Stretch[];
  /** Each storyline's stretches, by its ID. Scenes that follow on from each other share one. */
  lanes: Map<string, Stretch[]>;
}

export function structureOf(story: Step[], plan: Plan, storylines: { id: string }[], linesOf: (step: Step) => string[]): Structure {
  const written = beatsByScene(plan);
  const rows = [0];
  const acts: Stretch[] = [];
  const beats: Stretch[] = [];
  const lanes = new Map(storylines.map(({ id }): [string, Stretch[]] => [id, []]));
  const here = (): Place => ({ at: rows.length - 1, row: rows.at(-1)! });
  const addRow = () => {
    rows[rows.length - 1]!++;
  };
  const isSame = (a: Place, b: Place) => a.at === b.at && a.row === b.row;
  const closeAct = () => {
    const act = acts.at(-1);
    if (!act) return;
    // One with nothing in it yet still has to be somewhere.
    if (isSame(act.from, here())) addRow();
    act.to = here();
  };
  for (const step of story) {
    const { kind, id } = step;
    const from = here();
    if (kind === 'act') {
      closeAct();
      acts.push({ id, from: here(), to: here(), isWaiting: true });
      continue;
    }
    const isWaiting = kind === 'beat';
    if (isWaiting) addRow();
    else rows.push(0);
    const to = here();
    const beat = isWaiting ? id : written.get(id)?.id;
    if (beat) beats.push({ id: beat, from, to, isWaiting });
    if (!isWaiting && acts.length > 0) acts.at(-1)!.isWaiting = false;
    for (const line of linesOf(step)) {
      const lane = lanes.get(line);
      const last = lane?.at(-1);
      if (last && last.isWaiting === isWaiting && isSame(last.to, from)) last.to = to;
      else lane?.push({ id: line, from, to, isWaiting });
    }
  }
  closeAct();
  return { rows, acts, beats, lanes };
}
