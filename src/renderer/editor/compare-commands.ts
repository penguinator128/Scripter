import { Fragment, type Node } from 'prosemirror-model';
import type { EditorState, Transaction } from 'prosemirror-state';
import { itemFinder } from '../../shared/film/items';
import type { ComparedRow, ComparedScene, Comparison } from '../../shared/script/compare';
import { findNode, listScenes } from '../../shared/script/scenes';
import { newId, settingsOf } from '../../shared/script/schema';
import { shotsIn } from '../../shared/script/shots';
import { unattached } from '../../shared/script/stickies';
import { listTones } from '../../shared/script/tones';
import { moveScene, selectAt } from './scene-commands';

// Bringing back what an older draft had, while you're comparing it with this one. Each of these is one
// change to the script, so Undo reverses it in one step.

/**
 * Lines from another draft, ready to go in this one. They keep their own IDs if nothing else has
 * them, so what was linked to them is again. Links to things this film hasn't got are left behind.
 */
function comeBack(nodes: readonly Node[], { doc }: EditorState): Node[] {
  const settings = settingsOf(doc);
  const findItem = itemFinder(settings.items);
  const shots = new Set(shotsIn(doc).map(({ id }) => id));
  const revisions = new Set(settings.revisions.map(({ id }) => id));
  const tones = new Set(listTones(doc).map(({ id }) => id));
  const arrows = unattached(doc);
  const isLost = (type: string, id: string) =>
    (type === 'item' && !findItem(id)) || (type === 'shot' && !shots.has(id)) || (type === 'arrow' && !arrows.has(id));
  const renewed = new Map<string, string>();
  const again = (node: Node): Node => {
    const marks = node.marks
      .filter(({ type, attrs }) => !isLost(type.name, attrs.id as string))
      .map((mark) => {
        const id = mark.attrs.id as string;
        if (mark.type.name !== 'tone' || !tones.has(id)) return mark;
        if (!renewed.has(id)) renewed.set(id, newId());
        return mark.type.create({ ...mark.attrs, id: renewed.get(id) });
      });
    if (node.isText) return node.mark(marks);
    const { id, revision } = node.attrs as { id?: string; revision?: string | null };
    const attrs = {
      ...node.attrs,
      ...(id && findNode(doc, id) && { id: newId() }),
      ...(revision && !revisions.has(revision) && { revision: null }),
    };
    return node.type.create(attrs, Fragment.from(node.children.map(again)), marks);
  };
  return nodes.map(again);
}

/** Where the whole block with this position in it starts, such as the dual dialogue around a line. */
function blockAt(doc: Node, pos: number): { from: number; to: number } {
  const $pos = doc.resolve(pos);
  const from = $pos.depth === 0 ? pos : $pos.before(1);
  return { from, to: from + doc.nodeAt(from)!.nodeSize };
}

/** Where lines that were taken out would be now: straight after what came before them, or just before what came next. */
function placeFor(doc: Node, rows: ComparedRow[], unit: ComparedRow[], half: 'left' | 'right' | null): number | null {
  const isNow = ({ kind }: ComparedRow) => kind !== 'removed';
  const before = rows.slice(0, rows.indexOf(unit[0]!)).findLast(isNow);
  const after = rows.slice(rows.indexOf(unit.at(-1)!) + 1).find(isNow);
  const beside = (row: ComparedRow | undefined, side: 'from' | 'to'): number | null => {
    const found = row && findNode(doc, row.line.id);
    if (!found) return null;
    // One half of dual dialogue comes back to its own half. Anything else goes above or below the pair.
    const place = half && row.line.half === half ? { from: found.pos, to: found.pos + found.node.nodeSize } : blockAt(doc, found.pos);
    return place[side];
  };
  if (half && before?.line.half !== half && after?.line.half === half) return beside(after, 'from');
  return beside(before, 'to') ?? beside(after, 'from');
}

/** Puts back some lines that were taken out, or the old words of one that's been changed. */
export function bringBack(state: EditorState, older: Node, rows: ComparedRow[], unit: ComparedRow[]): Transaction | null {
  const [{ line, partner }] = unit as [ComparedRow];
  if (partner) {
    const now = findNode(state.doc, partner.id);
    const [old] = comeBack([older.nodeAt(line.pos)!], state);
    if (!now || old!.type !== now.node.type || !old!.isTextblock) return null;
    const { type, vo } = old!.attrs;
    const next = now.node.type.create({ ...now.node.attrs, type, vo }, old!.content);
    return selectAt(state.tr.replaceWith(now.pos, now.pos + now.node.nodeSize, next), now.pos);
  }
  const isBothHalves = line.half === 'left' && unit.some((row) => row.line.half === 'right');
  const pos = placeFor(state.doc, rows, unit, isBothHalves ? null : line.half);
  if (pos === null) return null;
  const nodes = isBothHalves ? [older.nodeAt(blockAt(older, line.pos).from)!] : unit.map((row) => older.nodeAt(row.line.pos)!);
  return selectAt(state.tr.insert(pos, comeBack(nodes, state)), pos);
}

/** The scene that comes just before this one in the script as it is now. Null means there isn't one. */
function sceneBefore({ scenes }: Comparison, scene: ComparedScene): string | null {
  const isHere = ({ kind, newer }: ComparedScene) => kind !== 'removed' && kind !== 'left' && newer?.id !== scene.newer?.id;
  return scenes.slice(0, scenes.indexOf(scene)).findLast(isHere)?.newer?.id ?? null;
}

/** Puts back a whole scene that was taken out, where it was. */
export function bringBackScene(state: EditorState, older: Node, comparison: Comparison, scene: ComparedScene): Transaction | null {
  if (scene.rows.length === 0) return null;
  const { from } = scene.older ?? blockAt(older, scene.rows[0]!.line.pos);
  const { to } = scene.older ?? blockAt(older, scene.rows.at(-1)!.line.pos);
  const now = listScenes(state.doc);
  const before = sceneBefore(comparison, scene);
  // Lines with no heading belong at the very start.
  const start = scene.older ? (now[0]?.from ?? state.doc.content.size) : 0;
  const pos = before ? now.find(({ id }) => id === before)?.to : start;
  if (pos === undefined) return null;
  return selectAt(state.tr.insert(pos, comeBack(older.slice(from, to).content.content, state)), pos);
}

/** Moves a scene back to where it was in the older draft. */
export function moveBack(state: EditorState, comparison: Comparison, scene: ComparedScene): Transaction | null {
  const now = listScenes(state.doc).filter(({ id }) => id !== scene.newer?.id);
  const before = sceneBefore(comparison, scene);
  const next = before ? now[now.findIndex(({ id }) => id === before) + 1] : now[0];
  return scene.newer && moveScene(state, scene.newer.id, next?.id ?? null);
}
