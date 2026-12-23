import { type EditorState, Plugin, PluginKey, type Transaction } from 'prosemirror-state';
import type { EditorView } from 'prosemirror-view';
import { readAround, titleKey } from '../../../shared/cleanup/cleanup';
import { cameraWords, readShot, type ShotDetails, unclearTitle } from '../../../shared/cleanup/shot-words';
import type { Preferences } from '../../../shared/preferences';
import { elementChoices, type ElementType } from '../../../shared/script/elements';
import { lineOf, textOf } from '../../../shared/script/schema';
import { ignore, markShot } from '../line-commands';
import { dispatchAlone } from '../one-step';
import { changeElement, currentLine, likelyElement } from '../typing';

/** Something Scripter has noticed about the line you're typing, and would like to check with you. */
export type Offer = {
  /** The line it's about. */
  id: string;
  pos: number;
} & (
  | { kind: 'element'; type: ElementType; name: string }
  /** It sounds like the camera. These are the details it says, in your words. */
  | { kind: 'shot'; details: ShotDetails }
  /** "Ms Jones", which could be a medium shot or a person. */
  | { kind: 'title'; title: string }
);

interface OffersState {
  offer: Offer | null;
  /** Lines you've said no to, so you're only ever asked once. */
  ignored: ReadonlySet<string>;
}

const key = new PluginKey<OffersState>('offers');
const no = 'no';

export const offerIn = (state: EditorState): Offer | null => key.getState(state)?.offer ?? null;

/**
 * Offers to change a line, and never does it alone. Tab says yes, and Escape says no. Shots are always
 * offered. Other elements only are in "Ask me", because usually they just happen.
 */
export function offers(detection: () => Preferences['detection']): Plugin<OffersState> {
  return new Plugin<OffersState>({
    key,
    state: {
      init: () => ({ offer: null, ignored: new Set() }),
      apply(tr, value, _before, state) {
        if (tr.getMeta(key) === no && value.offer) {
          return { offer: null, ignored: new Set(value.ignored).add(value.offer.id) };
        }
        if (!tr.docChanged && !tr.selectionSet) return value;
        const line = detection() !== 'off' && state.selection.empty ? currentLine(state) : null;
        const id = line && lineOf(line.node).id;
        // It's only offered while you're typing the line, and stays until you leave it.
        const isTyping = tr.docChanged && !tr.getMeta('history$') && !tr.getMeta('paste');
        if (!line || !id || value.ignored.has(id) || !(isTyping || value.offer?.id === id)) return { ...value, offer: null };
        return { ...value, offer: lookAt(state, line, detection() === 'ask') };
      },
    },
    props: {
      handleKeyDown(view, event) {
        if (!offerIn(view.state) || event.isComposing || event.shiftKey) return false;
        if (event.key === 'Tab') return acceptOffer(view);
        return event.key === 'Escape' && refuseOffer(view);
      },
    },
  });
}

function lookAt(state: EditorState, line: NonNullable<ReturnType<typeof currentLine>>, isAsking: boolean): Offer | null {
  const { id, type } = lineOf(line.node);
  const place = { id, pos: line.pos };
  if (isAsking) {
    const likely = likelyElement(state, line);
    const name = elementChoices.find(({ choice }) => choice === likely)?.name;
    if (likely && name) return { ...place, kind: 'element', type: likely, name };
  }
  if (type !== 'action' && type !== 'shot') return null;

  const text = textOf(line.node);
  const title = unclearTitle(text);
  if (!title && (type === 'shot' || !cameraWords(text))) return null;
  // The name isn't finished until you've typed something after it.
  if (title && text.slice(0, state.selection.$head.parentOffset).endsWith(title)) return null;
  const finding = readAround(state.doc, id)?.result.finding;
  if (finding?.about) return { ...place, kind: 'title', title: finding.about };
  const isShot = type === 'action' && finding?.type === 'shot' && finding.confidence !== 'unsure';
  return isShot ? { ...place, kind: 'shot', details: readShot(text) } : null;
}

export function acceptOffer(view: EditorView): boolean {
  const { state } = view;
  const offer = offerIn(state);
  if (!offer) return false;
  let change: Transaction | null = state.tr;
  if (offer.kind === 'element') changeElement(change, offer.pos, offer.type);
  // The details in your own words fill themselves in, the same as they do for any other shot.
  else change = markShot(state, offer.id, offer.kind === 'title' ? { size: 'MS' } : {});
  if (change) dispatchAlone(view, change.scrollIntoView());
  return change !== null;
}

export function refuseOffer(view: EditorView): boolean {
  const offer = offerIn(view.state);
  if (!offer) return false;
  // A name is remembered for the whole film. It isn't a change to your words, so Undo passes over it.
  const change = offer.kind === 'title' ? ignore(view.state, titleKey(offer.title))?.setMeta('addToHistory', false) : null;
  view.dispatch((change ?? view.state.tr).setMeta(key, no));
  return true;
}
