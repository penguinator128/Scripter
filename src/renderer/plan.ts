import {
  type Act, actName, type Beat, beatsByScene, type Move, moveStep, type Step, type Storyline, storylineName,
} from '../shared/script/plan';
import { sceneName } from '../shared/script/scenes';
import { type LabelColour, labelColours, settingsOf } from '../shared/script/schema';
import type { App } from './app';
import type { MenuChoice } from './components/PopupMenu';
import {
  addStoryline, addToPlan, changeAct, changeBeat, changeStoryline, linkBeat, moveSteps, newAct, newBeat, newStoryline, removeAct, removeBeats,
  removeStoryline, sendBeats, toggled, unlinkBeat,
} from './editor/plan-commands';
import { changeSceneInfo } from './editor/scene-commands';
import { knownIn } from './known';
import type { Session } from './session';

// What you can do with beats and storylines, wherever you are: on a board, in the list, in the
// outline or in the Inspector.

const knownNow = ({ editor }: Session) => knownIn(editor.snapshot.value);
const beatTitle = (session: Session, id: string) => knownNow(session).beats.get(id)?.title.trim() || 'Untitled beat';

/** What comes straight after a beat in the story, or null at the end. */
export function stepAfterBeat(session: Session, id: string): string | null {
  return stepAfterScene(session, knownNow(session).beats.get(id)?.scene?.id ?? id);
}

/** What comes straight after a scene in the story, or null at the end. */
export function stepAfterScene(session: Session, id: string): string | null {
  const { story } = knownNow(session);
  return story[story.findIndex((one) => one.id === id) + 1]?.id ?? null;
}

/** Adds a beat to your plan, and gives back its ID. */
export function addBeat({ editor }: Session, before: string | null = null, part: Partial<Beat> = {}): string {
  const beat = newBeat(part);
  editor.apply(addToPlan(editor.state, beat, before));
  return beat.id;
}

/** Writes beats into the script as new scenes, and says what they are now. */
export function sendToScript(app: App, session: Session, ids: string[]): void {
  const { editor } = session;
  const waiting = ids.filter((id) => knownNow(session).beats.get(id)?.scene === null);
  if (!editor.apply(sendBeats(editor.state, waiting))) return;
  editor.showCursor();
  const scene = knownNow(session).beats.get(waiting[0]!)?.scene;
  const isOne = waiting.length === 1;
  app.sayWithUndo(
    isOne ? `“${beatTitle(session, waiting[0]!)}” is scene ${scene?.number} now, with your notes.` : `${waiting.length} beats are scenes now, with your notes.`,
    session,
  );
}

/** Takes beats out of your plan. Their scenes, if they've got any, stay in the script. */
export function deleteBeats(app: App, session: Session, ids: string[]): void {
  const { editor } = session;
  if (ids.length === 0) return;
  const written = ids.filter((id) => knownNow(session).beats.get(id)?.scene).length;
  const name = ids.length === 1 ? `“${beatTitle(session, ids[0]!)}” is` : `${ids.length} beats are`;
  const stays = written === 0 ? '' : ids.length === 1 ? ' Its scene’s still in the script.' : ' Any scenes they’ve become are still in the script.';
  editor.apply(removeBeats(editor.state, ids));
  app.sayWithUndo(`${name} deleted.${stays}`, session);
}

/** Where a beat is in the script, or how to get it there. */
export function beatInScript(app: App, session: Session, id: string): MenuChoice[] {
  const { editor } = session;
  const { scenes, settings } = editor.snapshot.value;
  const scene = knownNow(session).beats.get(id)?.scene;
  if (scene) {
    return [
      { name: 'Go to It in the Script', run: () => goToStep(app, session, { kind: 'scene', id: scene.id }) },
      { name: `Untie from Scene ${scene.number}`, run: () => void editor.apply(unlinkBeat(editor.state, id)) },
    ];
  }
  const taken = beatsByScene(settings.plan);
  const free = scenes.filter((one) => !taken.has(one.id));
  const choices = free.map((one) => ({ name: sceneName(one), run: () => void editor.apply(linkBeat(editor.state, id, one.id)) }));
  return [
    { name: 'Send to Script', run: () => sendToScript(app, session, [id]) },
    ...(free.length > 0 ? [{ name: 'It’s This Scene Already', choices }] : []),
  ];
}

/** Everything you can do with a beat, wherever it is. Where they're in order, it can be moved along too. */
export function beatMenu(app: App, session: Session, id: string, moves: MenuChoice[] = []): MenuChoice[] {
  const { editor } = session;
  const beat = knownNow(session).beats.get(id);
  if (!beat) return [];
  return [
    ...beatInScript(app, session, id),
    { name: 'Start an Act Here', run: () => startAct(session, beat.scene?.id ?? id) },
    {
      name: 'Storylines',
      separate: true,
      choices: storylineChoices(app, session, [beat.storylines], (storyline) => {
        const { storylines } = settingsOf(editor.doc);
        const now = knownNow(session).beats.get(id)!.storylines;
        editor.apply(changeBeat(editor.state, id, { storylines: toggled(storylines, now, storyline) }));
      }),
    },
    { name: 'Colour', choices: colourChoices(session, beat.colour, (colour) => void editor.apply(changeBeat(editor.state, id, { colour }))) },
    ...moves,
    { name: 'Delete Beat', separate: true, run: () => deleteBeats(app, session, [id]) },
  ];
}

/** Your label colours, by the names you've given them. */
export function colourChoices({ editor }: Session, now: LabelColour | null, onChange: (colour: LabelColour | null) => void): MenuChoice[] {
  const { labelNames } = settingsOf(editor.doc);
  return [null, ...labelColours].map((colour) => ({
    name: colour ? labelNames[colour] || colour[0]!.toUpperCase() + colour.slice(1) : 'None',
    label: colour,
    isTicked: colour === now,
    run: () => onChange(colour),
  }));
}

// Acts

export const actsIn = ({ editor }: Session): Act[] => settingsOf(editor.doc).plan.filter((item) => item.kind === 'act');

/** Starts an act at something in the story, or at the end. If it's your first, everything before it is an act too. */
export function startAct(session: Session, before: string | null): void {
  const { editor } = session;
  const { story } = knownNow(session);
  const act = newAct();
  const tr = addToPlan(editor.state, act, before);
  const isFirst = actsIn(session).length === 0 && story.length > 0 && story[0]!.id !== before;
  editor.apply(isFirst ? addToPlan(editor.state, newAct(), story[0]!.id, tr) : tr);
  nameIt(session, { kind: 'act', id: act.id });
}

/** Shows something you've just added in the Inspector, ready for you to name it. */
export function nameIt(session: Session, { kind, id }: { kind: 'beat' | 'act'; id: string }): void {
  session.toName.set(id);
  session.inspect({ kind, id });
}

export function actChoices(app: App, session: Session, act: Act, moves: MenuChoice[] = []): MenuChoice[] {
  const { editor } = session;
  const name = actName(act, actsIn(session).findIndex(({ id }) => id === act.id));
  return [
    {
      name: 'Rename…',
      run: async () => {
        const text = await app.askFor({ title: `Rename ${name}`, label: 'Name', value: act.name, button: 'Rename' });
        if (text) editor.apply(changeAct(editor.state, act.id, { name: text }));
      },
    },
    { name: 'Colour', choices: colourChoices(session, act.colour, (colour) => void editor.apply(changeAct(editor.state, act.id, { colour }))) },
    ...moves,
    {
      name: 'Remove Act',
      separate: true,
      run: () => {
        editor.apply(removeAct(editor.state, act.id));
        app.sayWithUndo(`${name} is gone. Everything that was in it is still here.`, session);
      },
    },
  ];
}

// The order of the story

const scenesOf = (story: Step[]) => story.flatMap(({ kind, id }) => (kind === 'scene' ? [id] : [])).join();

/** The story as it's drawn, with anything you've moved but not agreed to yet in its new place. */
export const storyNow = (session: Session, moves: Move[]): Step[] => moves.reduce(moveStep, knownNow(session).story);

/** Moves things in the story. If that would change the script, it's only shown until you say so. */
export function moveInStory({ editor, proposed }: Session, ...more: Move[]): void {
  const moves = [...proposed.value, ...more];
  const { story } = knownIn(editor.snapshot.value);
  if (scenesOf(moves.reduce(moveStep, story)) !== scenesOf(story)) return proposed.set(moves);
  proposed.set([]);
  editor.apply(moveSteps(editor.state, moves));
}

/** Moves something past the next thing in the story, or back before the last one. */
export function stepInStory(session: Session, id: string, by: number): void {
  const story = storyNow(session, session.proposed.value);
  const at = story.findIndex((step) => step.id === id);
  if (at < 0 || !story[at + by]) return;
  moveInStory(session, { id, before: story[by < 0 ? at + by : at + by + 1]?.id ?? null });
}

/** The same, from a menu. Lists go up and down, and the outline goes along. */
export function stepChoices(session: Session, id: string, [back, on]: [string, string]): MenuChoice[] {
  const story = storyNow(session, session.proposed.value);
  const at = story.findIndex((step) => step.id === id);
  if (at < 0) return [];
  return [
    { name: `Move ${back}`, separate: true, isOff: at === 0, run: () => stepInStory(session, id, -1) },
    { name: `Move ${on}`, isOff: at === story.length - 1, run: () => stepInStory(session, id, 1) },
  ];
}

/** Puts the script in the order you've been trying out. */
export function changeOrder(app: App, session: Session): void {
  const { editor, proposed } = session;
  const moves = proposed.value;
  proposed.set([]);
  if (editor.apply(moveSteps(editor.state, moves))) app.sayWithUndo('Your scenes are in their new order.', session);
}

/** Goes to something in the story: a scene in the script, or a beat or an act in your plan. */
export function goToStep(app: App, session: Session, { kind, id }: Step): void {
  if (kind !== 'scene') session.inspect({ kind, id });
  else if (app.filling.value === null) app.goToScene(id);
  else {
    // Something has the whole window, so it stays in front.
    session.editor.showScene(id);
    session.inspect({ kind: 'cursor' });
  }
  session.stepToShow.set({ id });
}

// Storylines

/** Everything in a storyline that's a scene, or a beat that isn't one yet, in the order of the story. */
export function stepsIn(session: Session, storyline: string): Step[] {
  const { story, scenes, beats } = knownNow(session);
  return story.filter(({ kind, id }) => {
    const lines = kind === 'scene' ? scenes.get(id)?.info.storylines : beats.get(id)?.storylines;
    return lines?.includes(storyline);
  });
}

/** Where you are in the story, by its ID: a beat you've clicked, or else the scene the cursor's in. */
export function hereInStory(session: Session): string | undefined {
  const { inspected, editor } = session;
  const beat = inspected.value.kind === 'beat' ? knownNow(session).beats.get(inspected.value.id) : undefined;
  return beat ? (beat.scene?.id ?? beat.id) : editor.snapshot.value.scene?.id;
}

/** What comes next in a storyline from where you are, or what's before it. */
export function nextStep(session: Session, storyline: string, by: 1 | -1): Step | undefined {
  const { story } = knownNow(session);
  const here = hereInStory(session);
  const place = story.findIndex(({ id }) => id === here);
  const steps = new Set(stepsIn(session, storyline));
  const isLater = (step: Step) => (story.indexOf(step) - place) * by > 0 && steps.has(step);
  return by > 0 ? story.find(isLater) : story.findLast(isLater);
}

/** Says which storylines a scene or a beat is in. */
export function setStorylines({ editor }: Session, { kind, id }: Step, now: string[]): void {
  // They always stay in your order.
  const storylines = settingsOf(editor.doc).storylines.flatMap((one) => (now.includes(one.id) ? [one.id] : []));
  editor.apply(kind === 'scene' ? changeSceneInfo(editor.state, id, { storylines }) : changeBeat(editor.state, id, { storylines }));
}

/** What you can do with a storyline, wherever its name is. */
export function storylineMenu(app: App, session: Session, storyline: Storyline): MenuChoice[] {
  const { editor, following } = session;
  const { storylines } = settingsOf(editor.doc);
  const index = storylines.findIndex(({ id }) => id === storyline.id);
  const isFollowed = following.value === storyline.id;
  const change = (part: Partial<Storyline>) => void editor.apply(changeStoryline(editor.state, storyline.id, part));
  const moveTo = (place: number) => editor.changeSettings({ storylines: storylines.toSpliced(index, 1).toSpliced(place, 0, storyline) });
  return [
    { name: isFollowed ? 'Stop Following' : 'Follow', run: () => follow(session, isFollowed ? null : storyline) },
    {
      name: 'Rename…',
      separate: true,
      run: async () => {
        const name = await app.askFor({ title: 'Rename Storyline', label: 'Name', value: storyline.name, button: 'Rename' });
        if (name) change({ name });
      },
    },
    { name: 'Colour', choices: colourChoices(session, storyline.colour, (colour) => change({ colour })) },
    { name: 'Move Up', isOff: index === 0, run: () => moveTo(index - 1) },
    { name: 'Move Down', isOff: index === storylines.length - 1, run: () => moveTo(index + 1) },
    { name: 'Remove Storyline', separate: true, run: () => dropStoryline(app, session, storyline) },
  ];
}

export function dropStoryline(app: App, session: Session, storyline: Storyline): void {
  const { editor, following } = session;
  const name = storylineName(storyline, settingsOf(editor.doc).storylines.findIndex(({ id }) => id === storyline.id));
  if (following.value === storyline.id) following.set(null);
  editor.apply(removeStoryline(editor.state, storyline.id));
  app.sayWithUndo(`“${name}” is gone. Everything that was in it is still here.`, session);
}

/** Your storylines to tick, for whatever's picked. `now` is which ones each of those is in already. */
export function storylineChoices(app: App, session: Session, now: string[][], onChange: (id: string, isIn: boolean) => void): MenuChoice[] {
  const { storylines } = session.editor.snapshot.value.settings;
  return [
    ...storylines.map((storyline, index): MenuChoice => {
      const isIn = now.length > 0 && now.every((ids) => ids.includes(storyline.id));
      return {
        name: storylineName(storyline, index), label: storyline.colour, isTicked: isIn, run: () => onChange(storyline.id, !isIn),
      };
    }),
    {
      name: 'New Storyline…',
      separate: storylines.length > 0,
      run: async () => {
        const id = await makeStoryline(app, session);
        if (id) onChange(id, true);
      },
    },
  ];
}

/** Asks for a storyline's name and adds it. Gives back its ID, or nothing if you changed your mind. */
export async function makeStoryline(app: App, session: Session): Promise<string | null> {
  const name = await app.askFor({ title: 'New Storyline', label: 'Name', value: '', button: 'Add' });
  if (!name) return null;
  const { editor } = session;
  const storyline = newStoryline(editor.state, name);
  editor.apply(addStoryline(editor.state, storyline));
  return storyline.id;
}

/** Fades everything that isn't in a storyline, and shows what is in the Inspector. */
export function follow(session: Session, storyline: Storyline | null): void {
  session.following.set(storyline?.id ?? null);
  if (storyline) session.inspect({ kind: 'storyline', id: storyline.id });
}
