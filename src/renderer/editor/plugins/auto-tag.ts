import { type EditorState, Plugin, PluginKey, type Transaction } from 'prosemirror-state';
import { listScenes } from '../../../shared/script/scenes';
import { lineOf, settingsOf } from '../../../shared/script/schema';
import { findThings, type Place } from '../../../shared/script/things';
import { dispatchAlone } from '../one-step';
import { tagThings } from '../tag-commands';
import { currentLine } from '../typing';
import { rewritten, unmarked } from './revisions';

interface Written {
  /** Lines you've written in since they were last looked at. */
  lines: ReadonlySet<string>;
  /** False just after a paste or a click that changed the script, so you can take that back first. */
  isReady: boolean;
}
type Message = 'later' | { looked: ReadonlySet<string> };

const key = new PluginKey<Written>('auto-tag');

/** Leaves tagging what a change brings in until you next do something in the script. */
export const tagLater = (tr: Transaction): Transaction => tr.setMeta(key, 'later' satisfies Message);

/**
 * Tags props, costumes and so on in what you write, once you've left the line. It's a step of its own
 * to undo, and nothing's ever tagged twice, so a tag you've taken off stays off.
 */
export function autoTag(isOn: () => boolean): Plugin<Written> {
  return new Plugin<Written>({
    key,
    state: {
      init: () => ({ lines: new Set(), isReady: true }),
      apply(tr, written, before, after) {
        const message = tr.getMeta(key) as Message | undefined;
        if (typeof message === 'object') return { ...written, lines: new Set([...written.lines].filter((id) => !message.looked.has(id))) };
        if (!tr.docChanged) return tr.selectionSet && !written.isReady ? { ...written, isReady: true } : written;
        if (!isOn() || tr.getMeta('history$') || tr.getMeta(unmarked)) return written;
        const lines = new Set([...written.lines, ...rewritten(before.doc, after.doc).map(({ node }) => lineOf(node).id)]);
        return { lines, isReady: message !== 'later' && !tr.getMeta('paste') };
      },
    },
    view: () => {
      const done = new Set<string>();
      return {
        update(view) {
          if (linesLeft(view.state).size === 0) return;
          // This change has to finish before another one starts.
          queueMicrotask(() => {
            if (view.isDestroyed) return;
            const looked = linesLeft(view.state);
            if (looked.size === 0) return;
            const change = tagIn(view.state, looked, done);
            if (change) dispatchAlone(view, change.setMeta(key, { looked } satisfies Message));
            else view.dispatch(view.state.tr.setMeta(key, { looked } satisfies Message));
          });
        },
      };
    },
  });
}

/** The lines you've written in and aren't in any more. */
function linesLeft(state: EditorState): ReadonlySet<string> {
  const { lines, isReady } = key.getState(state)!;
  if (!isReady || lines.size === 0) return new Set();
  const here = currentLine(state)?.node.attrs.id as string | undefined;
  return new Set([...lines].filter((id) => id !== here));
}

/** Tags what's in some lines, unless it's been done before. Null when there's nothing to tag. */
function tagIn(state: EditorState, lines: ReadonlySet<string>, done: Set<string>): Transaction | null {
  const { doc } = state;
  const name = ({ line, text }: Place) => `${line} ${text}`;
  const things = findThings(doc, listScenes(doc), settingsOf(doc)).flatMap((thing) => {
    const places = thing.places.filter((place) => lines.has(place.line) && !done.has(name(place)));
    return places.length > 0 ? [{ ...thing, places }] : [];
  });
  for (const { places } of things) for (const place of places) done.add(name(place));
  return tagThings(state, things);
}
