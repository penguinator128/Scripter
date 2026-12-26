import type { Mark, Node } from 'prosemirror-model';
import { blankNode, type BoardFrame, type BoardLink, type BoardNode, emptyBoard, type NodeKind } from '../../src/shared/script/board';
import { newItem } from '../../src/shared/film/items';
import { blankPerson, blankPlace } from '../../src/shared/film/people';
import type { ElementType } from '../../src/shared/script/elements';
import type { Plan } from '../../src/shared/script/plan';
import { emptySceneInfo, labelColours, newLine, schema, type SceneInfo } from '../../src/shared/script/schema';
import { emptyShotList, type ShotRow } from '../../src/shared/script/shot-list';
import { newShot } from '../../src/shared/script/shots';
import { newSticky, type Sticky, stickyColours } from '../../src/shared/script/stickies';
import { emptyTitlePage } from '../../src/shared/script/title-page';

// Made-up films with some of everything in them. They're the same every time.

/** How many scenes, nodes and shots there are. */
type Size = { scenes: number; nodes: number; shots: number };

/** As big as they come: 120 pages, 300 shots and a board with 200 nodes. */
export const bigFilm = (): Node => filmOf({ scenes: 150, nodes: 200, shots: 300 });

const names = ['EDIE', 'MARLOW', 'PIA', 'OTTO', 'JUNE', 'BASIL', 'WREN', 'TEDDY', 'COOK', 'HARBOUR MASTER', 'NELL', 'FINN', 'ADA', 'ROWAN', 'GUS', 'IVY'];
const places = ['INT. SIGNAL HOUSE', 'EXT. JETTY', 'INT. BOAT SHED', 'EXT. SALT FLATS', 'INT. RADIO ROOM', 'EXT. CLIFF PATH', 'INT. BAKERY', 'EXT. MARKET SQUARE', 'INT. TRAIN CARRIAGE', 'EXT. OLD BRIDGE', 'INT. ATTIC', 'EXT. TIDE POOLS'];
const times = ['DAY', 'NIGHT', 'DAWN', 'DUSK'];
const things = ['brass key', 'yellow raincoat', 'storm lantern', 'torn map', 'tin whistle', 'red bicycle', 'glass jar', 'wooden oar', 'paper boat', 'old radio', 'wool blanket', 'pocket watch'];
const colours = ['yellow', 'orange', 'pink', 'purple', 'blue', 'green'] as const;
const pick = <T>(from: readonly T[], at: number): T => from[at % from.length]!;
const every = (count: number) => Array.from({ length: count }, (_, index) => index);

const actions = [
  (who: string, thing: string) => `${who} sets the ${thing} down where everybody can see it. Nobody says a word about it, and that says plenty.`,
  (who: string, thing: string) => `Wind rattles the shutters. ${who} counts to ten, picks up the ${thing} and goes to the door without looking back.`,
  (who: string, thing: string) => `A long quiet. The ${thing} is not where ${who} left it, and the chair beside it is still warm.`,
  (who: string, thing: string) => `${who} turns the ${thing} over twice. There is something written underneath, too small to read from here.`,
];
const speeches = [
  'You could have told me before the boat left, and I would have stayed for that.',
  'I counted them twice this morning. There were eleven, and now there are twelve, and I do not like it.',
  'No.',
  'Ask anybody in this town and they will tell you the same thing: the lamp went out by itself.',
  'It is only water. It only looks like it is going somewhere.',
  'When I was small I thought the sea stopped at night, and that somebody had the job of starting it again.',
  'Then we go without it, and we go tonight, before anybody thinks to ask us why.',
];
const shotsWritten = ['Wide on the water, the light a dot at the edge of it.', 'Close on a hand that will not stay still.', 'Tracking shot along the wall to the open window.', 'Low angle as the door swings shut by itself.'];

/** Marks some words in a line, from the first letter of one word to the end of another. */
function lineWith(id: string, type: ElementType, text: string, marks: [words: string, mark: Mark][] = [], more: object = {}): Node {
  let line = newLine(type, text, { id, ...more });
  for (const [words, mark] of marks) {
    const from = text.indexOf(words);
    const parts: Node[] = [];
    line.forEach((child, offset) => {
      const [start, end] = [Math.max(0, from - offset), Math.min(child.nodeSize, from + words.length - offset)];
      if (start >= end) return void parts.push(child);
      if (start > 0) parts.push(child.cut(0, start));
      const inside = child.cut(start, end);
      parts.push(inside.mark(mark.addToSet(inside.marks)));
      if (end < child.nodeSize) parts.push(child.cut(end));
    });
    line = line.type.create(line.attrs, parts);
  }
  return line;
}

export function filmOf({ scenes: sceneCount, nodes: nodeCount, shots: shotCount }: Size): Node {
  const { marks } = schema;
  const lines: Node[] = [];
  const rows: ShotRow[] = [];
  const stickies: Sticky[] = [];
  const scenes: string[] = [];
  const written: string[] = [];
  const add = (...line: Parameters<typeof lineWith>) => (lines.push(lineWith(...line)), line[0]);

  every(sceneCount).forEach((at) => {
    const [who, other, third] = [pick(names, at), pick(names, at * 3 + 1), pick(names, at * 5 + 2)];
    const info: SceneInfo = {
      ...emptySceneInfo,
      synopsis: at % 2 ? `${who} finds out what ${other} has been keeping quiet.` : '',
      label: at % 3 ? null : pick(labelColours, at),
      status: pick(['Draft', 'Revised', null] as const, at),
      storylines: [`story${at % 5}`],
    };
    const scene = add(`s${at}`, 'scene', `${pick(places, at)} - ${pick(times, at)}`, [], { scene: info });
    scenes.push(scene);
    const thing = pick(things, at);
    const text = pick(actions, at)(who, thing);
    const arrow = `arrow${at}`;
    const opening = add(`s${at}a`, 'action', text, [
      [thing, marks.item!.create({ id: `item${at % things.length}` })],
      ...(at % 4 === 0 ? ([[text.split(' ').slice(0, 3).join(' '), marks.arrow!.create({ id: arrow })]] as [string, Mark][]) : []),
    ], { revision: at % 9 === 0 ? 'blue' : null });
    if (at % 2 === 0) {
      stickies.push(newSticky({
        id: `sticky${at}`, line: opening, colour: pick(stickyColours, at / 2), text: `Is the ${thing} still here from the last time we see it?`,
        side: at % 4 ? 'left' : 'right', arrows: at % 4 === 0 ? [{ id: arrow, kind: 'words', lost: null }] : [], isDone: at % 14 === 0,
      }));
    }
    every(7).forEach((turn) => {
      const speaker = pick([who, other, third], turn);
      if (turn === 2 || (turn === 5 && at % 2 === 0)) written.push(add(`s${at}shot${turn}`, 'shot', pick(shotsWritten, at + turn)));
      if (turn === 4) add(`s${at}b`, 'action', pick(actions, at + 2)(other, pick(things, at + 5)));
      add(`s${at}c${turn}`, 'character', speaker);
      if (turn === 3) add(`s${at}p`, 'parenthetical', '(not looking up)');
      const said = pick(speeches, at + turn);
      const some = said.split(' ').slice(0, 5).join(' ');
      add(`s${at}d${turn}`, 'dialogue', said, [
        ...(turn === 1 && at % 3 === 0 ? ([[some, marks.tone!.create({ id: `tone${at}`, above: 'quietly', below: '' })]] as [string, Mark][]) : []),
        ...(turn === 2 ? ([[some, marks.shot!.create({ id: `s${at}shot2` })]] as [string, Mark][]) : []),
        ...(turn === 6 && at % 5 === 0 ? ([[some, marks.highlight!.create({ colour: pick(colours, at) })]] as [string, Mark][]) : []),
      ]);
    });
    if (at % 12 === 11) add(`s${at}t`, 'transition', 'CUT TO:');
  });

  written.forEach((id, at) => {
    if (at % 3) return;
    rows.push({ ...newShot(id), isOwn: false, edits: { size: pick(['WS', 'CU', 'MS'], at), camera: pick(['A', 'B'], at), notes: 'Before the tide turns.', time: '20 min' }, seen: '', isDone: at % 6 === 0 });
  });
  every(shotCount - written.length).forEach((at) => {
    const scene = (at * 7) % sceneCount;
    rows.push({
      ...newShot(`own${at}`),
      edits: { description: `The ${pick(things, at)}, from ${pick(['above', 'the doorway', 'very close'], at)}`, size: pick(['CU', 'MCU', 'WS'], at), setup: '15 min' },
      ...(at % 3 ? { covers: [`s${scene}c${at % 5}`, `s${scene}d${(at % 5) + 1}`] } : {}),
    });
  });

  const nodes: BoardNode[] = every(nodeCount).map((at): BoardNode => {
    const place = { x: (at % 14) * 240, y: Math.floor(at / 14) * 160 };
    const [scene, extra] = [at < sceneCount ? scenes[at]! : null, at - sceneCount];
    if (scene) return { ...blankNode(`n${at}`, 'scene', place), link: scene };
    const kind = pick<NodeKind>(['idea', 'shot', 'character', 'note'], extra);
    return {
      ...blankNode(`n${at}`, kind, place),
      text: kind === 'character' ? pick(names, extra) : kind === 'shot' ? '' : `What if the ${pick(things, extra)} was never there?`,
      link: kind === 'shot' ? written[extra]! : null,
      colour: extra % 3 ? null : pick(labelColours, extra),
    };
  });
  const links: BoardLink[] = nodes.slice(1).map((node, at) => ({
    id: `l${at}`, from: at % 6 === 5 ? nodes[Math.max(0, at - 13)]!.id : nodes[at]!.id, to: node.id, label: at % 20 ? '' : 'because', colour: at % 8 ? null : pick(labelColours, at), direction: 'forward',
  }));
  const frames: BoardFrame[] = every(6).map((at) => ({
    id: `f${at}`, name: `Part ${at + 1}`, x: (at % 3) * 1200 - 40, y: Math.floor(at / 3) * 1120 - 60, width: 1120, height: 1060, colour: pick(labelColours, at), shape: at % 2 ? 'ellipse' : 'rectangle',
  }));

  const sceneAt = (part: number) => scenes[Math.floor(part * sceneCount)]!;
  const plan: Plan = every(3).flatMap((act): Plan => [
    { kind: 'act', id: `act${act}`, before: sceneAt(act * 0.32), name: '', colour: pick(labelColours, act + 3) },
    ...every(8).map((at): Plan[number] => ({
      kind: 'beat', id: `beat${act}-${at}`, before: sceneAt(act * 0.32 + at * 0.04), title: `Something turns, part ${act * 8 + at + 1}`, text: '', colour: null, storylines: [`story${at % 5}`], picture: '', goal: 8,
      scene: at % 2 ? null : sceneAt(act * 0.32 + at * 0.04),
    })),
  ]);

  return schema.nodes.doc!.create(
    {
      titlePage: { ...emptyTitlePage, title: 'The Signal House' },
      shotList: { ...emptyShotList, rows },
      boards: [{ ...emptyBoard('scenes', 'Scenes', true), nodes, links, frames }],
      plan,
      storylines: every(5).map((at) => ({ id: `story${at}`, name: `Thread ${at + 1}`, colour: pick(labelColours, at) })),
      stickies,
      revisions: [{ id: 'blue', name: 'Blue', colour: 'blue', date: '1 December 2026' }],
      items: things.map((name, at) => ({ ...newItem(name, pick(['props', 'wardrobe'], at)), id: `item${at}` })),
      people: names.map((name, at) => ({ ...blankPerson(name), description: `Always near the ${pick(things, at)}.`, at: { x: (at % 4) * 220, y: Math.floor(at / 4) * 180 } })),
      relationships: names.slice(1).map((to, at) => ({ id: `r${at}`, from: names[at]!, to, label: at % 3 ? '' : 'grew up together' })),
      places: places.slice(0, 6).map((heading) => ({ ...blankPlace(heading.slice(5)), notes: 'Loud after four, when the ferries come in.' })),
    },
    lines,
  );
}
