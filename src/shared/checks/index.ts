import type { Node } from 'prosemirror-model';
import type { Scene } from '../script/scenes';
import { settingsOf } from '../script/schema';
import { alwaysKey, type CheckKind, checkOrder, onceKey, type Problem } from './kinds';
import { checkLayout } from './layout';
import { checkMissing } from './missing';
import { checkNames } from './names';
import { checkLengths, checkLinks, checkTimes } from './scenes';

export { alwaysKey, type CheckKind, checkKinds, checkOrder, type Fix, onceKey, type Problem } from './kinds';

const found = new WeakMap<Node, Problem[]>();

/** Looks the script over. It never changes anything, and never judges the writing. */
export function findProblems(doc: Node, scenes: Scene[]): Problem[] {
  let problems = found.get(doc);
  if (!problems) {
    const missing = checkMissing(doc);
    const waiting = new Set(missing.map(({ line }) => line));
    problems = [
      ...missing,
      // Something waiting for a detail isn't a slip as well.
      ...checkLayout(doc).filter(({ line }) => !waiting.has(line)),
      ...checkNames(doc),
      ...checkTimes(scenes, settingsOf(doc).boards),
      ...checkLinks(doc, scenes),
      ...checkLengths(doc),
    ];
    found.set(doc, problems);
  }
  return problems;
}

/** Leaves out anything you've ignored or turned off, and puts the most useful ones first. */
export function worthShowing(problems: Problem[], ignored: string[], off: string[]): Problem[] {
  const isIgnored = new Set(ignored);
  return problems
    .filter((problem) => !off.includes(problem.kind) && !isIgnored.has(alwaysKey(problem)) && !isIgnored.has(onceKey(problem)))
    .sort((a, b) => checkOrder.indexOf(a.kind) - checkOrder.indexOf(b.kind));
}

export const countByKind = (problems: Problem[]): [CheckKind, Problem[]][] =>
  checkOrder.flatMap((kind) => {
    const here = problems.filter((problem) => problem.kind === kind);
    return here.length > 0 ? [[kind, here] as [CheckKind, Problem[]]] : [];
  });
