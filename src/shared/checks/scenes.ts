import type { Node } from 'prosemirror-model';
import type { Board } from '../script/board';
import { elementLayouts, isSpeech } from '../script/elements';
import { papers } from '../script/layout';
import { characterName, eachLine, parseHeading, type Scene } from '../script/scenes';
import { lineOf, settingsOf, textOf } from '../script/schema';
import { linkedWords } from '../script/shot-links';
import { linesIn, shotsIn } from '../script/shots';
import { listSpeeches, type Speech } from '../script/speeches';
import { wrap } from '../script/wrap';
import type { Problem } from './kinds';

/** Where each time falls in a day, so a jump can be told from time passing. */
const partsOfDay: [RegExp, number][] = [
  [/\b(?:DAWN|SUNRISE)\b/, 0],
  [/\bMORNING\b/, 1],
  [/\b(?:DAY|NOON|MIDDAY|LUNCHTIME)\b/, 2],
  [/\bAFTERNOON\b/, 3],
  [/\b(?:DUSK|SUNSET|EVENING|MAGIC HOUR|GOLDEN HOUR)\b/, 4],
  [/\b(?:NIGHT|MIDNIGHT)\b/, 5],
];
const carriesOn = /\b(?:CONTINUOUS|SAME|MOMENTS LATER|LATER)\b/;
const partOfDay = (time: string) => partsOfDay.find(([pattern]) => pattern.test(time))?.[1] ?? null;

/** Scenes you've connected on a board, where the time of day jumps from one to the next. */
export function checkTimes(scenes: Scene[], boards: Board[]): Problem[] {
  const times = new Map<string, { scene: Scene; time: string; part: number | null }>();
  let before: { time: string; part: number | null } = { time: '', part: null };
  for (const scene of scenes) {
    if (scene.omitted) continue;
    const { time } = parseHeading(scene.heading);
    // CONTINUOUS and SAME mean whatever time it already was.
    const now = carriesOn.test(time) && partOfDay(time) === null ? before : { time, part: partOfDay(time) };
    times.set(scene.id, { scene, ...now });
    before = now;
  }
  const problems: Problem[] = [];
  const seen = new Set<string>();
  for (const { nodes, links } of boards) {
    const sceneOf = new Map(nodes.flatMap(({ id, kind, link }) => (kind === 'scene' && link ? [[id, link] as const] : [])));
    for (const { from, to, direction } of links) {
      const first = times.get(sceneOf.get(from) ?? '');
      const second = times.get(sceneOf.get(to) ?? '');
      if (direction !== 'forward' || !first || !second || first.part === null || second.part === null) continue;
      const step = second.part - first.part;
      const subject = `${first.scene.id} ${second.scene.id}`;
      if ((step >= 0 && step <= 1) || seen.has(subject)) continue;
      seen.add(subject);
      problems.push({
        kind: 'time',
        subject,
        line: second.scene.id,
        message: `Scene ${first.scene.number} is ${first.time}, and it leads to scene ${second.scene.number}, which is ${second.time}`,
        words: second.scene.heading,
        always: null,
        fixes: [],
      });
    }
  }
  return problems;
}

const longSpeech = 12;
const longAction = 7;

/** Speeches and action that take up a lot of the page. */
export function checkLengths(doc: Node): Problem[] {
  const { columns } = papers[settingsOf(doc).paper];
  const rowsIn = (line: Node) => {
    const { indent, width } = elementLayouts[lineOf(line).type];
    return wrap(textOf(line), width ?? columns - Math.ceil(indent)).length;
  };
  const problems: Problem[] = [];
  let speech: { cue: Node; rows: number } | null = null;
  const finish = () => {
    if (speech && speech.rows >= longSpeech) {
      const name = characterName(textOf(speech.cue));
      const { id } = lineOf(speech.cue);
      problems.push({
        kind: 'long',
        subject: 'speech',
        line: id,
        message: `${name ? `${name} talks` : 'Somebody talks'} for ${speech.rows} lines here`,
        words: '',
        always: 'Long Speeches',
        fixes: [],
      });
    }
    speech = null;
  };
  eachLine(doc, (line) => {
    const { id, type } = lineOf(line);
    if (speech && isSpeech(type)) speech.rows += rowsIn(line);
    else {
      finish();
      if (type === 'character') speech = { cue: line, rows: 0 };
    }
    if (type !== 'action') return;
    const rows = rowsIn(line);
    if (rows < longAction) return;
    problems.push({
      kind: 'long',
      subject: 'action',
      line: id,
      message: `This action is ${rows} lines long`,
      words: textOf(line).trim(),
      always: 'Long Action',
      fixes: [],
    });
  });
  finish();
  return problems;
}

/**
 * Shots that aren't anywhere in the script, and speeches that aren't in any shot. Those only count
 * in scenes where you've started matching them up, or a new script would be full of them.
 */
export function checkLinks(doc: Node, scenes: Scene[]): Problem[] {
  const shots = shotsIn(doc, scenes);
  const waiting = shots
    .filter(({ place, isOmitted }) => !place && !isOmitted)
    .map(({ id, number, cells, isGone }): Problem => ({
      kind: 'links',
      subject: `shot ${id}`,
      line: null,
      shot: id,
      message: isGone ? `Shot ${number}’s line is no longer in the script` : `Shot ${number} isn’t placed in the script yet`,
      words: cells.description,
      always: null,
      fixes: [],
    }));

  const taken = new Set([...linkedWords(doc).values()].flatMap((words) => words.map(({ line }) => line)));
  const lines = linesIn(doc);
  const at = new Map(lines.map(({ id }, index) => [id, index]));
  for (const { place } of shots) {
    if (place) for (const { id } of lines.slice(at.get(place.first), at.get(place.last)! + 1)) taken.add(id);
  }
  const speeches = listSpeeches(doc, scenes).filter(({ lines }) => lines.length > 0);
  const isTaken = ({ lines }: Speech) => lines.some(({ id }) => taken.has(id));
  const started = new Set(speeches.filter(isTaken).map(({ scene }) => scene?.id));
  const missed = speeches
    .filter((speech) => started.has(speech.scene?.id) && !isTaken(speech))
    .map(({ name, lines, cue }): Problem => ({
      kind: 'links',
      subject: `speech ${cue}`,
      line: lines[0]!.id,
      message: `What ${name || 'somebody'} says here isn’t in a shot yet`,
      words: lines.map(({ text }) => text).join(' '),
      always: null,
      fixes: [],
    }));
  return [...waiting, ...missed];
}
