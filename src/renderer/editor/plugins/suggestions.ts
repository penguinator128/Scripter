import { type EditorState, Plugin, PluginKey, type Transaction } from 'prosemirror-state';
import type { EditorView } from 'prosemirror-view';
import { capitals, extensions } from '../../../shared/script/elements';
import { characterName, eachLine, headingPrefix, parseHeading } from '../../../shared/script/scenes';
import { lineOf, textOf } from '../../../shared/script/schema';

export interface Suggestions {
  /** The part of the line that would be replaced. */
  from: number;
  to: number;
  items: string[];
  /** The one picked with the arrow keys, or -1 while you're still just typing. */
  picked: number;
}

const standardPrefixes = ['INT.', 'EXT.', 'INT./EXT.'];
const standardTimes = ['DAY', 'NIGHT', 'MORNING', 'AFTERNOON', 'EVENING', 'LATER', 'CONTINUOUS'];
const mostShown = 6;

const key = new PluginKey<Suggestions | null>('suggestions');
const dismiss = 'dismiss';

export function suggestionsIn(state: EditorState): Suggestions | null {
  return key.getState(state) ?? null;
}

/**
 * Offers names, places and times that are already in this project, plus the standard terms above.
 * Nothing is filled in unless you choose it: Enter always keeps exactly what you typed.
 */
export function suggestions(): Plugin<Suggestions | null> {
  return new Plugin<Suggestions | null>({
    key,
    state: {
      init: () => null,
      apply(tr, value, _before, state) {
        const change = tr.getMeta(key) as typeof dismiss | { picked: number } | undefined;
        if (change === dismiss) return null;
        if (change && value) return { ...value, picked: change.picked };
        if (tr.docChanged) return tr.getMeta('uiEvent') === 'paste' ? null : suggest(state);
        return tr.selectionSet ? null : value;
      },
    },
    props: {
      handleKeyDown(view, event) {
        const current = key.getState(view.state);
        if (!current || event.isComposing) return false;
        const pick = (picked: number) => view.dispatch(view.state.tr.setMeta(key, { picked }));
        switch (event.key) {
          case 'ArrowDown':
            pick((current.picked + 1) % current.items.length);
            return true;
          case 'ArrowUp':
            pick(current.picked <= 0 ? current.items.length - 1 : current.picked - 1);
            return true;
          case 'Tab':
            if (event.shiftKey) return false;
            accept(view, Math.max(0, current.picked));
            return true;
          case 'Enter':
            // Carries on to the usual Enter afterwards, so one press finishes the line.
            if (current.picked >= 0) accept(view, current.picked);
            else view.dispatch(view.state.tr.setMeta(key, dismiss));
            return false;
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
  const tr: Transaction = view.state.tr;
  const line = view.state.doc.resolve(current.from);
  if (item === '(V.O.)' && lineOf(line.parent).type === 'character') {
    // The V.O. marker is part of the line, not something typed in it.
    const name = textOf(line.parent).slice(0, line.parentOffset).trimEnd().length;
    tr.delete(line.start() + name, current.to).setNodeAttribute(line.before(), 'vo', true);
  } else tr.insertText(item, current.from, current.to);
  view.dispatch(tr.setMeta(key, dismiss).scrollIntoView());
}

function suggest(state: EditorState): Suggestions | null {
  const { $head, empty } = state.selection;
  const line = $head.parent;
  if (!empty || line.type.name !== 'line' || $head.parentOffset !== line.content.size) return null;
  const { type } = lineOf(line);
  const text = textOf(line);
  const start = $head.start();

  const offer = (typed: string, known: Iterable<string>): Suggestions | null => {
    const wanted = capitals(typed.trimStart());
    if (!wanted) return null;
    const items = [...new Set(known)].filter((item) => item.startsWith(wanted));
    // Nothing to offer once you've typed the whole thing.
    if (items.length === 0 || items.includes(wanted)) return null;
    const from = start + text.length - typed.trimStart().length;
    return { from, to: $head.pos, items: items.slice(0, mostShown), picked: -1 };
  };

  if (type === 'character') {
    const extension = /\S\s*(\([^)]*)$/.exec(text)?.[1];
    if (extension) return offer(extension, extensions);
    const names: string[] = [];
    eachLine(state.doc, (other) => {
      if (other !== line && lineOf(other).type === 'character') names.push(characterName(textOf(other)));
    });
    return offer(text, names.filter(Boolean));
  }
  if (type !== 'scene') return null;

  if (!headingPrefix.test(text)) return offer(text, standardPrefixes);
  const locations: string[] = [];
  const times: string[] = [];
  eachLine(state.doc, (other) => {
    if (other === line || lineOf(other).type !== 'scene') return;
    const heading = parseHeading(textOf(other));
    if (heading.location) locations.push(heading.location);
    if (heading.time) times.push(heading.time);
  });
  const time = /\s[-–—]\s+([^-–—]*)$/.exec(text)?.[1];
  const rest = text.replace(headingPrefix, '');
  return (
    offer(rest, locations) ??
    (time === undefined ? null : offer(time, [...times, ...standardTimes]))
  );
}
