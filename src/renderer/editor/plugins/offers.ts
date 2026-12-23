import { type EditorState, Plugin, PluginKey } from 'prosemirror-state';
import type { EditorView } from 'prosemirror-view';
import { elementChoices, type ElementType } from '../../../shared/script/elements';
import { lineOf } from '../../../shared/script/schema';
import { changeElement, currentLine, likelyElement } from '../typing';

/** What a line might be, when you've asked Scripter to check with you first. */
export interface Offer {
  /** The line it's about. */
  id: string;
  pos: number;
  type: ElementType;
  name: string;
}

interface OffersState {
  offer: Offer | null;
  /** Lines you've said no to, so you're only ever asked once. */
  ignored: ReadonlySet<string>;
}

const key = new PluginKey<OffersState>('offers');
const ignore = 'ignore';

export const offerIn = (state: EditorState): Offer | null => key.getState(state)?.offer ?? null;

/** In "Ask me", offers to change a line instead of changing it. Tab says yes, and Escape says no. */
export function offers(isAsking: () => boolean): Plugin<OffersState> {
  return new Plugin<OffersState>({
    key,
    state: {
      init: () => ({ offer: null, ignored: new Set() }),
      apply(tr, value, _before, state) {
        if (tr.getMeta(key) === ignore && value.offer) {
          return { offer: null, ignored: new Set(value.ignored).add(value.offer.id) };
        }
        if (!tr.docChanged && !tr.selectionSet) return value;
        const line = isAsking() && state.selection.empty ? currentLine(state) : null;
        const id = line && lineOf(line.node).id;
        // It's only offered while you're typing the line, and stays until you leave it.
        const isTyping = tr.docChanged && !tr.getMeta('history$');
        if (!line || !id || value.ignored.has(id) || !(isTyping || value.offer?.id === id)) return { ...value, offer: null };
        const type = likelyElement(line.node);
        const name = elementChoices.find(({ choice }) => choice === type)?.name;
        return { ...value, offer: type && name ? { id, pos: line.pos, type, name } : null };
      },
    },
    props: {
      handleKeyDown(view, event) {
        if (!offerIn(view.state) || event.isComposing || event.shiftKey) return false;
        if (event.key === 'Tab') return acceptOffer(view);
        if (event.key !== 'Escape') return false;
        view.dispatch(view.state.tr.setMeta(key, ignore));
        return true;
      },
    },
  });
}

export function acceptOffer(view: EditorView): boolean {
  const offer = offerIn(view.state);
  if (!offer) return false;
  const tr = view.state.tr;
  changeElement(tr, offer.pos, offer.type);
  view.dispatch(tr.scrollIntoView());
  return true;
}
