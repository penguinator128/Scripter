import type { Node } from 'prosemirror-model';
import { type EditorState, Plugin, PluginKey, type Transaction } from 'prosemirror-state';
import { Decoration, DecorationSet } from 'prosemirror-view';
import { listScenes } from '../../../shared/script/scenes';
import { lineOf } from '../../../shared/script/schema';
import { changedPart } from './line-decorations';

interface Following {
  /** The storyline's ID, or null when you aren't following one. */
  storyline: string | null;
  scenes: { from: number; isIn: boolean }[];
  /** Which scene the cursor's in. That one never fades, so you can always see what you're writing. */
  here: number;
  faded: DecorationSet;
}

const key = new PluginKey<Following>('follow');
const nothing: Following = { storyline: null, scenes: [], here: -1, faded: DecorationSet.empty };

/** Fades every scene that isn't part of the storyline you're following. */
export function followed(): Plugin<Following> {
  return new Plugin<Following>({
    key,
    state: {
      init: () => nothing,
      apply(tr, value) {
        const storyline = (tr.getMeta(key) as string | null | undefined) === undefined ? value.storyline : (tr.getMeta(key) as string | null);
        if (!storyline) return nothing;
        const isSame = storyline === value.storyline && !(tr.docChanged && changesScenes(tr.before, tr.doc));
        const scenes = isSame
          ? value.scenes.map(({ from, isIn }) => ({ from: tr.mapping.map(from), isIn }))
          : listScenes(tr.doc).map(({ from, info }) => ({ from, isIn: info.storylines.includes(storyline) }));
        const here = scenes.findLastIndex(({ from }) => from <= tr.selection.head);
        // Only what you're typing has moved, which keeps it quick in a long script.
        if (isSame && here === value.here) return { storyline, scenes, here, faded: value.faded.map(tr.mapping, tr.doc) };
        return { storyline, scenes, here, faded: fade(tr.doc, scenes, here) };
      },
    },
    props: { decorations: (state) => key.getState(state)?.faded },
  });
}

export const setFollowed = (state: EditorState, storyline: string | null): Transaction => state.tr.setMeta(key, storyline);

function fade(doc: Node, scenes: Following['scenes'], here: number): DecorationSet {
  const faded: Decoration[] = [];
  let scene = -1;
  doc.forEach((node, pos) => {
    if (scenes[scene + 1]?.from === pos) scene++;
    if (scene >= 0 && scene !== here && !scenes[scene]!.isIn) faded.push(Decoration.node(pos, pos + node.nodeSize, { class: 'other-storyline' }));
  });
  return DecorationSet.create(doc, faded);
}

/** Whether a change could have added, moved, changed or taken out a scene. */
function changesScenes(before: Node, after: Node): boolean {
  const { from, to } = changedPart(before, after);
  const startsScene = (doc: Node, end: number) => {
    let found = false;
    if (end > from) {
      doc.nodesBetween(from, end, (node) => {
        found ||= node.type.name === 'omitted' || (node.type.name === 'line' && lineOf(node).type === 'scene');
        return false;
      });
    }
    return found;
  };
  return startsScene(after, to) || startsScene(before, before.content.size - (after.content.size - to));
}
