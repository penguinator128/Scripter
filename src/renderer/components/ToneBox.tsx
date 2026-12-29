import { useEffect, useLayoutEffect, useRef } from 'react';
import { shorten } from '../../shared/shorten';
import type { App } from '../app';
import { setTone, type ToneReach, type ToneSpot, toneSpot } from '../editor/tone-commands';
import type { Session } from '../session';
import { useStore } from '../store';
import { keepFocus } from './controls';
import { Icon } from './Icon';
import { TextBox } from './TextBox';

const quoted = (words: string) => `“${shorten(words, 24)}”`;
const isSame = (one: ToneSpot, other: ToneSpot) => one.from === other.from && one.to === other.to;

/** Everything a note could be about from here, smallest first: a word, some words, or the whole speech. */
function spotsAt({ state }: Session['editor'], reach: ToneReach): { reach: ToneReach; spot: ToneSpot }[] {
  const spots: { reach: ToneReach; spot: ToneSpot }[] = [];
  for (const one of [reach, 'here', 'word', 'speech'] as const) {
    const spot = toneSpot(state, one);
    if (spot && !spots.some((other) => isSame(other.spot, spot))) spots.push({ reach: one, spot });
  }
  return spots.sort((a, b) => a.spot.to - a.spot.from - (b.spot.to - b.spot.from));
}

/**
 * A small box beside a speech, for saying how some of it is said. Clicking in the script opens it
 * without taking the keyboard, so it's never in the way of writing, and typing closes it.
 */
export function ToneBox({ app, session }: { app: App; session: Session }) {
  const open = useStore(session.toneBox);
  const { editor } = session;
  useStore(editor.snapshot);
  const spot = open && toneSpot(editor.state, open.reach);
  const box = useRef<HTMLElement>(null);
  const isOpen = spot !== null;
  const writeIn = open?.writeIn;

  useLayoutEffect(() => {
    if (!spot) return;
    const place = () => placeBeside(box.current!, editor, spot);
    place();
    // Scrolling doesn't bubble, so this listens on the way down to whatever scrolls.
    document.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    const stopLighting = light(editor, spot);
    return () => {
      document.removeEventListener('scroll', place, true);
      window.removeEventListener('resize', place);
      stopLighting();
    };
  });
  useEffect(() => {
    if (!isOpen) return;
    // A click in the script moves it, and a click anywhere else puts it away.
    const closeOutside = ({ target }: Event) => {
      if (!box.current?.contains(target as Node) && !(target as Element).closest('.desk:not(.reading) .page')) session.toneBox.set(null);
    };
    document.addEventListener('pointerdown', closeOutside);
    return () => document.removeEventListener('pointerdown', closeOutside);
  }, [isOpen, session]);
  useEffect(() => {
    if (writeIn) box.current?.querySelector<HTMLInputElement>(`[data-side=${writeIn}] input`)?.select();
  }, [open, writeIn]);

  if (!open || !spot) return null;
  const spots = spotsAt(editor, open.reach);
  const close = () => {
    session.toneBox.set(null);
    editor.focus();
  };
  const field = (side: 'above' | 'below', label: string, hint: string) => (
    <div className="tone-field" data-side={side} key={`${side} ${spot.from} ${spot.to}`}>
      <TextBox
        label={label}
        isShort
        placeholder={hint}
        value={spot.tone?.[side] ?? ''}
        session={session}
        onChange={(text) => void editor.apply(setTone(editor.state, spot, { [side]: text }))}
      />
    </div>
  );
  return (
    <section
      ref={box}
      className="tone-box"
      aria-label="Tone"
      onKeyDown={(event) => {
        if (event.key !== 'Escape' && (event.key !== 'Enter' || !(event.target instanceof HTMLInputElement))) return;
        event.preventDefault();
        event.stopPropagation();
        close();
      }}
    >
      <header>
        <h4>Tone</h4>
        <span className="quiet">{spot.name}</span>
        {spot.tone && (
          <button
            className="tiny"
            aria-label="Take this tone note out"
            data-tip="Take this note out"
            onMouseDown={keepFocus}
            onClick={() => editor.apply(setTone(editor.state, spot, { above: '', below: '' }))}
          >
            <Icon name="bin" />
          </button>
        )}
        <button className="tiny" aria-label="Close" data-tip="Close" data-tip-keys="Esc" onClick={close}>
          <Icon name="close" />
        </button>
      </header>
      {spots.length > 1 ? (
        <div className="chips" role="group" aria-label="What it’s about">
          {spots.map((one) => (
            <button
              key={`${one.spot.from} ${one.spot.to}`}
              className="chip"
              aria-pressed={isSame(one.spot, spot)}
              onMouseDown={keepFocus}
              onClick={() => session.toneBox.set({ reach: one.reach })}
            >
              {one.spot.words ? quoted(one.spot.words) : 'Whole Speech'}
            </button>
          ))}
        </div>
      ) : (
        <p className="quiet">{spot.words ? quoted(spot.words) : 'The whole speech'}</p>
      )}
      {field('above', 'Above', 'How it starts')}
      {field('below', 'Below', 'How it changes')}
    </section>
  );
}

/** As far right as it can go without leaving the script, so it's never over what you've clicked. */
function placeBeside(box: HTMLElement, { view, state }: Session['editor'], { from }: ToneSpot): void {
  const area = box.parentElement!;
  const desk = area.querySelector<HTMLElement>('.desk')!;
  const { left, top, bottom } = desk.getBoundingClientRect();
  const right = left + desk.clientWidth;
  const row = view.coordsAtPos(state.selection.head);
  const { node } = view.domAtPos(from);
  const speech = (node instanceof Element ? node : node.parentElement!).closest('.line') ?? view.dom;
  const { offsetWidth: width, offsetHeight: height, style } = box;
  const gap = 8;
  const furthest = right - width - gap;
  const beside = Math.min(furthest, view.dom.parentElement!.getBoundingClientRect().right + gap);
  const fits = beside >= speech.getBoundingClientRect().right;
  const under = row.bottom + gap;
  const wanted = fits ? (row.top + row.bottom - height) / 2 : under + height <= bottom - gap ? under : row.top - gap - height;
  style.left = `${Math.max(left + gap, fits ? beside : Math.min(furthest, row.left))}px`;
  style.top = `${Math.max(top + gap, Math.min(wanted, bottom - gap - height))}px`;
  // Once its words have been scrolled away, there's nothing for it to be beside.
  style.visibility = row.bottom < top || row.top > bottom ? 'hidden' : '';
}

/** Shows which words it's about, without changing anything in the script. */
function light({ view }: Session['editor'], { from, to }: ToneSpot): () => void {
  // Older versions of Safari can't, and the box says which words anyway.
  if (!CSS.highlights) return () => {};
  const [start, end] = [view.domAtPos(from), view.domAtPos(to)];
  const range = document.createRange();
  range.setStart(start.node, start.offset);
  range.setEnd(end.node, end.offset);
  CSS.highlights.set('tone', new Highlight(range));
  return () => void CSS.highlights.delete('tone');
}
