import type { Node } from 'prosemirror-model';
import { Plugin } from 'prosemirror-state';
import { arrangePlan, beatsByScene, keepPlaces, type Plan, storyOf } from '../../../shared/script/plan';
import { listScenes } from '../../../shared/script/scenes';
import { lineOf, settingsOf } from '../../../shared/script/schema';

/**
 * Keeps your plan in step with the script, as part of the same change to undo. Acts and beats stay
 * where they were when scenes move, and a beat whose scene is deleted has its notes back.
 */
export function keepPlan(): Plugin {
  return new Plugin({
    appendTransaction(transactions, { doc: before }, { doc, tr }) {
      const { plan } = settingsOf(doc);
      const isPlanned = plan.length > 0 && plan === settingsOf(before).plan;
      if (!isPlanned || !transactions.some(({ docChanged }) => docChanged) || transactions.some((one) => one.getMeta('history$'))) return null;
      const [was, now] = [sceneIds(before), sceneIds(doc)];
      // Nearly every change is to the words in a scene, and stops here.
      if (was.length === now.length && was.every((id, index) => id === now[index])) return null;
      const next = follow(plan, before, was, now);
      return next === plan ? null : tr.setDocAttribute('plan', next);
    },
  });
}

function sceneIds(doc: Node): string[] {
  const ids: string[] = [];
  doc.forEach((node) => {
    if (node.type.name === 'omitted' || (node.type.name === 'line' && lineOf(node).type === 'scene')) ids.push(node.attrs.id);
  });
  return ids;
}

function follow(plan: Plan, before: Node, was: string[], now: string[]): Plan {
  const left = new Set(now);
  const gone = was.filter((id) => !left.has(id));
  if (gone.length === 0) return keepPlaces(plan, was, now);
  const infos = new Map(listScenes(before).map(({ id, info }) => [id, info]));
  const written = beatsByScene(plan);
  const story = storyOf(plan, was).flatMap((step) => {
    if (step.kind !== 'scene' || left.has(step.id)) return [step];
    const beat = written.get(step.id);
    return beat ? [{ kind: 'beat' as const, id: beat.id }] : [];
  });
  // It still remembers which scene it was, so it's the same one again if the scene's pasted back.
  const copied = plan.map((item) => {
    const info = item.kind === 'beat' && item.scene && !left.has(item.scene) && infos.get(item.scene);
    return info ? { ...item, text: info.notes, colour: info.label, storylines: info.storylines } : item;
  });
  return keepPlaces(arrangePlan(copied, story), was.filter((id) => left.has(id)), now);
}
