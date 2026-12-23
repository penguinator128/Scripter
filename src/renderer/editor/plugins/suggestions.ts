import { closeHistory } from 'prosemirror-history';
import { type EditorState, Plugin, PluginKey } from 'prosemirror-state';
import type { EditorView } from 'prosemirror-view';
import { capitals, extensions } from '../../../shared/script/elements';
import { characterName, eachLine, headingPrefix, parseHeading } from '../../../shared/script/scenes';
import { lineOf, textOf } from '../../../shared/script/schema';

/** What's being offered, which decides what happens once it's used. */
type Kind = 'name' | 'extension' | 'place' | 'time';

export interface Suggestions {
  kind: Kind;
  /** The part of the line that would be replaced. */
  from: number;
  to: number;
  items: string[];
  /** The one that Enter or Tab would use. */
  picked: number;
}

const mostShown = 6;
const longestName = 60;

const key = new PluginKey<Suggestions | null>('suggestions');
const dismiss = 'dismiss';

export function suggestionsIn(state: EditorState): Suggestions | null {
  return key.getState(state) ?? null;
}

/**
 * Offers names, places and times that are already in this project, and nothing else. Enter or Tab
 * uses the one that's lit, and Escape keeps exactly what you typed.
 */
export function suggestions(isOn: () => boolean): Plugin<Suggestions | null> {
  return new Plugin<Suggestions | null>({
    key,
    state: {
      init: () => null,
      apply(tr, value, _before, state) {
        const change = tr.getMeta(key) as typeof dismiss | { picked: number } | undefined;
        if (change === dismiss) return null;
        if (change && value) return { ...value, picked: change.picked };
        // Pasting and undoing aren't typing, so they never open the list.
        const isTyping = tr.getMeta('uiEvent') !== 'paste' && !tr.getMeta('history$');
        if (tr.docChanged) return isTyping && isOn() ? suggest(state) : null;
        return tr.selectionSet ? null : value;
      },
    },
    props: {
      handleKeyDown(view, event) {
        const current = key.getState(view.state);
        if (!current || event.isComposing) return false;
        const pick = (step: number) => {
          const picked = (current.picked + step + current.items.length) % current.items.length;
          view.dispatch(view.state.tr.setMeta(key, { picked }));
          return true;
        };
        switch (event.key) {
          case 'ArrowDown':
            return pick(1);
          case 'ArrowUp':
            return pick(-1);
          case 'Tab':
            if (event.shiftKey) return false;
            accept(view, current.picked);
            return true;
          case 'Enter':
            if (event.shiftKey) return false;
            accept(view, current.picked);
            // A name or a time finishes its line, so Enter moves on too. A place still needs its time.
            return current.kind === 'place' || current.kind === 'extension';
          case 'Escape':
            view.dispatch(view.state.tr.setMeta(key, dismiss));
            return true;
          default:
            return false;
        }
      },
      handleDOMEvents: {
        blur(view) {
          if (key.getState(view.state)) view.dispatch(view.state.tr.setMeta(key, dismiss));
        },
      },
    },
  });
}

export function accept(view: EditorView, index: number): void {
  const current = key.getState(view.state);
  const item = current?.items[index];
  if (!current || item === undefined) return;
  // Its own step to undo, so one Undo gives back what you typed.
  const tr = closeHistory(view.state.tr);
  const line = view.state.doc.resolve(current.from);
  const pos = line.before();
  if (item === '(V.O.)' && lineOf(line.parent).type === 'character') {
    // The V.O. marker is part of the line, not something typed in it.
    const name = textOf(line.parent).slice(0, line.parentOffset).trimEnd().length;
    tr.delete(line.start() + name, current.to).setNodeAttribute(pos, 'vo', true);
  } else {
    tr.insertText(item, current.from, current.to);
    // A name typed on a new line is someone about to speak.
    if (current.kind === 'name') tr.setNodeAttribute(pos, 'type', 'character');
  }
  view.dispatch(tr.setMeta(key, dismiss).scrollIntoView());
}

function suggest(state: EditorState): Suggestions | null {
  const { $head, empty } = state.selection;
  const line = $head.parent;
  if (!empty || line.type.name !== 'line' || $head.parentOffset !== line.content.size) return null;
  const { type } = lineOf(line);
  const text = textOf(line);
  const start = $head.start();

  const offer = (kind: Kind, typed: string, known: Iterable<string>): Suggestions | null => {
    const wanted = capitals(typed.trimStart());
    if (!wanted) return null;
    const items = [...new Set(known)].filter((item) => item.startsWith(wanted));
    // Nothing to offer once you've typed the whole thing.
    if (items.length === 0 || items.includes(wanted)) return null;
    const from = start + text.length - typed.trimStart().length;
    return { kind, from, to: $head.pos, items: items.slice(0, mostShown), picked: 0 };
  };

  if (type === 'character' || type === 'action') {
    const extension = type === 'character' && /\S\s*(\([^)]*)$/.exec(text)?.[1];
    if (extension) return offer('extension', extension, extensions);
    // Most new lines start as Action, so a name on its own is offered there too.
    if (type === 'action' && (text.trim().length < 2 || text.length > longestName)) return null;
    const names: string[] = [];
    eachLine(state.doc, (other) => {
      if (other !== line && lineOf(other).type === 'character') names.push(characterName(textOf(other)));
    });
    return offer('name', text, names.filter(Boolean));
  }
  if (type !== 'scene' || !headingPrefix.test(text)) return null;

  const places: string[] = [];
  const times: string[] = [];
  eachLine(state.doc, (other) => {
    if (other === line || lineOf(other).type !== 'scene') return;
    const { location, time } = parseHeading(textOf(other));
    if (location) places.push(location);
    if (time) times.push(time);
  });
  const time = /\s[-–—]\s+([^-–—]*)$/.exec(text)?.[1];
  return (
    offer('place', text.replace(headingPrefix, ''), places) ??
    (time === undefined ? null : offer('time', time, times))
  );
}
