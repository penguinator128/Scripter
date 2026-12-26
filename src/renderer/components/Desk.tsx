import { type CSSProperties, type RefObject, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { dualColumns, type PaperSize, papers } from '../../shared/script/layout';
import { titleSheet } from '../../shared/script/sheets';
import { stickyVariables } from '../../shared/script/sticky-colours';
import { hasTitlePage } from '../../shared/script/title-page';
import type { App } from '../app';
import { useCloseWithBack } from '../back';
import { device } from '../device';
import { replaceCurrent, replaceEvery } from '../editor/plugins/find';
import { hereInStory, stepsIn } from '../plan';
import { keepPlace, useScrollTogether } from '../scroll-together';
import type { Session } from '../session';
import { usePart, useStore } from '../store';
import { keepFocus } from './controls';
import { formatCount } from './format';
import { Icon } from './Icon';
import { SheetView } from './SheetView';
import { ShotMarks } from './ShotMarks';
import { FollowStoryline, useFollowed } from './storyline-parts';
import { bringInPage } from './page-parts';
import { usePageSize, usePinchToZoom } from './page-size';
import { isBesidePage, roomForNotes, StickyNotes, useStickies } from './StickyNotes';
import { StructureLines, useStructure } from './StructureLines';
import { ToneBox } from './ToneBox';

/** Everything on a page is sized from these, so zooming never changes where its lines break. */
export function sizePages({ style }: HTMLElement, paper: PaperSize, zoom: number, emptyRowsAtEnd: number): void {
  const set = (name: string, value: number) => style.setProperty(name, String(value));
  set('--zoom', zoom);
  set('--paper-width', paper.width);
  set('--paper-height', paper.height);
  set('--columns', paper.columns);
  set('--rows', paper.rows);
  set('--dual-columns', dualColumns(paper));
  set('--end-rows', emptyRowsAtEnd);
}

/** How pages look with your settings. */
export const pagesClass = ({ pageView, darkPage }: { pageView: boolean; darkPage: boolean }, boldHeadings: boolean) =>
  ['pages', pageView ? 'paged' : 'continuous', darkPage && 'dark', !boldHeadings && 'plain-headings'].filter(Boolean).join(' ');

/** Keys that don't do anything until another one's pressed with them. */
const holding = new Set(['Shift', 'Control', 'Alt', 'Meta', 'CapsLock']);

/** Where the script page sits. */
export function Desk({ app, session }: { app: App; session: Session }) {
  const { editor } = session;
  // It's not drawn again for every letter, only when one of these changes.
  const settings = usePart(editor.snapshot, (now) => now.settings);
  const pageCount = usePart(editor.snapshot, ({ layout }) => layout.pageCount);
  const emptyRowsAtEnd = usePart(editor.snapshot, ({ layout }) => layout.emptyRowsAtEnd);
  const { pageView, darkPage, typewriter, highlightLine, fadeInFocus, showTags, showShots, showStructure, showNotes, offerTones } = useStore(app.preferences);
  const { isPhone } = useStore(device);
  const isFocused = useStore(app.isFocused);
  const followed = useFollowed(session)?.id ?? null;
  const planned = useStructure(session);
  const structure = showStructure && !isFocused && !isPhone ? planned : null;
  const stickies = useStickies(app, session);
  const notes = showNotes && !isFocused ? stickies : null;
  const room = roomForNotes(notes?.map(({ sticky }) => sticky) ?? []);
  const isFinding = useStore(app.isFinding);
  const desk = useRef<HTMLDivElement>(null);
  const page = useRef<HTMLDivElement>(null);
  const isPressBeside = useRef(false);
  const paper = papers[settings.paper];
  const { zoom, room: across } = usePageSize(app, desk, paper, structure?.width);
  usePinchToZoom(app, desk);
  useScrollTogether(app, desk, pageCount + (pageView && hasTitlePage(settings.titlePage) ? 1 : 0));

  const drawn = useRef(zoom);
  useLayoutEffect(() => {
    const draw = () => sizePages(page.current!.parentElement!, paper, zoom, emptyRowsAtEnd);
    if (zoom === drawn.current) draw();
    else keepPlace(desk.current!, draw);
    drawn.current = zoom;
  }, [zoom, paper, emptyRowsAtEnd]);

  useLayoutEffect(() => {
    page.current!.append(editor.view.dom);
    // Starts where you left off. A script that's never been written in has the title page just above.
    if (!editor.showCursor()) page.current!.scrollIntoView();
  }, [editor]);
  useLayoutEffect(() => bringInPage(desk.current!, page.current!), [editor, zoom, across]);

  // A note on the left makes room for itself, and the page stays where it is while that happens.
  const leftRoom = useRef(room.left);
  useLayoutEffect(() => {
    const pages = page.current!.parentElement!;
    const startWith = (left: number) => {
      pages.style.setProperty('--left-notes', String(left));
      return parseFloat(getComputedStyle(pages).marginLeft);
    };
    const before = startWith(leftRoom.current);
    desk.current!.scrollLeft += startWith(room.left) - before;
    leftRoom.current = room.left;
  }, [room.left]);

  useEffect(() => editor.follow(followed), [editor, followed]);

  return (
    <div className="desk-area">
      {isFinding && <FindBar app={app} session={session} />}
      {followed && !isFocused && <FollowBar app={app} session={session} />}
      <div
        ref={desk}
        className="desk"
        data-tags={showTags || undefined}
        data-notes={notes !== null || undefined}
        data-highlights={showNotes || undefined}
        onMouseDown={(event) => {
          isPressBeside.current = event.button === 0 && isBesidePage(event.currentTarget, event.nativeEvent);
          if (!isPressBeside.current) return;
          // The cursor stays in the script, unless you were writing in a note.
          event.preventDefault();
          if (session.stickyWriting.value) (document.activeElement as HTMLElement | null)?.blur();
        }}
        // A click beside the page is about the whole script. Dragging there makes a sticky note.
        onClick={() => isPressBeside.current && session.inspect({ kind: 'script' })}
        data-typewriter={typewriter || undefined}
        data-highlight={highlightLine || undefined}
        data-fade={(fadeInFocus && isFocused) || undefined}
      >
        <div
          className={pagesClass({ pageView, darkPage }, settings.boldHeadings)}
          style={{ '--strip': structure?.width, '--left-notes': room.left, '--right-notes': room.right, ...stickyVariables(darkPage) } as CSSProperties}
        >
          {pageView && hasTitlePage(settings.titlePage) && (
            <button
              className="title-sheet"
              data-tip="Edit the title page"
              onClick={() => app.run('title-page', 'button')}
            >
              <SheetView sheet={titleSheet(settings.titlePage, paper)} paper={paper} label="Title page" />
            </button>
          )}
          <div
            ref={page}
            className="page"
            onKeyDown={({ key, target }) => {
              if (isBesideWords(target)) return;
              session.inspect({ kind: 'cursor' });
              if (!holding.has(key)) session.toneBox.set(null);
            }}
            onMouseDown={(event) => {
              const { target, currentTarget, button } = event;
              if (isBesideWords(target)) return;
              session.inspect({ kind: 'cursor' });
              if (button !== 0) session.toneBox.set(null);
              const note = (target as Element).closest<HTMLElement>('.tone-note');
              // A click in the empty space under the script puts the cursor at the end.
              if (target !== currentTarget && !note) return;
              event.preventDefault();
              if (note && button === 0) editor.goToTone(note.dataset.note!);
              editor.focus();
            }}
            onClick={({ target }) => {
              if (isBesideWords(target)) return;
              const note = (target as Element).closest<HTMLElement>('.tone-note');
              if (note) session.toneBox.set({ reach: { note: note.dataset.note! }, writeIn: note.dataset.side as 'above' | 'below' });
              // Whatever you click or select in a speech can be given a tone. Anywhere else, nothing shows.
              // On a phone it'd be over half the script, so there it's only in the menus.
              else session.toneBox.set(offerTones && !isFocused && !isPhone ? { reach: 'here' } : null);
            }}
          >
            {structure && <StructureLines app={app} session={session} structure={structure} />}
            {showShots && <ShotMarks app={app} session={session} />}
            {notes && <StickyNotes app={app} session={session} notes={notes} hasGaps={pageView} strip={structure?.width} />}
          </div>
        </div>
      </div>
      <SuggestionList session={session} />
      <OfferBox session={session} />
      <ToneBox app={app} session={session} />
    </div>
  );
}

/** Whether this was in a note, a marker or a line beside the script, which look after their own. */
const isBesideWords = (target: EventTarget) => (target as Element).closest('.shot-marks, .structure, .stickies') !== null;

/** Goes through a storyline from here, while everything that isn't part of it is faded. */
function FollowBar({ app, session }: { app: App; session: Session }) {
  useStore(session.editor.settled);
  usePart(session.editor.snapshot, ({ scene }) => scene?.id);
  useStore(session.inspected);
  const steps = stepsIn(session, useFollowed(session)!.id);
  const here = hereInStory(session);
  const at = steps.findIndex(({ id }) => id === here);
  return (
    <div className="follow-bar">
      <FollowStoryline app={app} session={session} />
      <span className="quiet">{at < 0 ? formatCount(steps.length, 'scene or beat', 'scenes and beats') : `${at + 1} of ${steps.length}`}</span>
    </div>
  );
}

/** Keeps a small box beside some words, under them if it fits, while everything scrolls. */
function useBesideText(box: RefObject<HTMLElement | null>, { view }: Session['editor'], pos: number | undefined): void {
  useLayoutEffect(() => {
    if (pos === undefined) return;
    const place = () => {
      const { style, offsetWidth, offsetHeight, parentElement } = box.current!;
      const { left, top, bottom } = view.coordsAtPos(pos);
      const gap = 4;
      const fitsBelow = bottom + gap + offsetHeight <= parentElement!.getBoundingClientRect().bottom;
      style.left = `${Math.max(gap, Math.min(left, innerWidth - offsetWidth - gap))}px`;
      style.top = `${fitsBelow ? bottom + gap : top - gap - offsetHeight}px`;
    };
    place();
    // Scrolling doesn't bubble, so this listens on the way down to whatever scrolls.
    document.addEventListener('scroll', place, true);
    return () => document.removeEventListener('scroll', place, true);
  });
}

/** What Scripter thinks a line is, when it isn't sure enough to do it alone. */
function OfferBox({ session: { editor } }: { session: Session }) {
  const offer = usePart(editor.snapshot, (now) => now.offer);
  const box = useRef<HTMLDivElement>(null);
  useBesideText(box, editor, offer ? offer.pos + 1 : undefined);
  if (!offer) return null;
  const isTitle = offer.kind === 'title';
  const question = isTitle
    ? `Is “${offer.title.split(/\s/)[0]}” a shot type here?`
    : `Make this a ${offer.kind === 'element' ? offer.name : 'Shot'}?`;
  const details = offer.kind === 'shot' ? Object.entries(offer.details).filter(([, value]) => value) : [];
  return (
    <div ref={box} className="suggestions offer" role="status">
      <p>{question}</p>
      {details.length > 0 && (
        <p className="quiet">{details.map(([name, value]) => `${name[0]!.toUpperCase()}${name.slice(1)}: ${value}`).join(' · ')}</p>
      )}
      <div className="offer-answers">
        <button className="main" onMouseDown={keepFocus} onClick={editor.acceptOffer}>
          Yes
        </button>
        <button onMouseDown={keepFocus} onClick={editor.refuseOffer}>
          {isTitle ? 'No, It’s a Name' : 'No'}
        </button>
        <span className="tip">Tab for yes · Esc for no</span>
      </div>
    </div>
  );
}

function SuggestionList({ session }: { session: Session }) {
  const { editor } = session;
  const suggestions = usePart(editor.snapshot, (now) => now.suggestions);
  const list = useRef<HTMLUListElement>(null);
  useBesideText(list, editor, suggestions?.from);
  if (!suggestions) return null;
  return (
    <ul ref={list} className="suggestions" role="listbox" aria-label="Suggestions">
      {suggestions.items.map((item, index) => (
        <li
          key={item}
          role="option"
          aria-selected={index === suggestions.picked}
          onMouseDown={(event) => {
            event.preventDefault();
            editor.acceptSuggestion(index);
          }}
        >
          {item}
        </li>
      ))}
      <li className="tip" role="presentation">
        Enter or Tab to use · Esc to ignore
      </li>
    </ul>
  );
}

function FindBar({ app, session }: { app: App; session: Session }) {
  const { editor } = session;
  const { isPhone } = useStore(device);
  const { matches, current } = usePart(editor.snapshot, (now) => now.find);
  const [text, setText] = useState(() => {
    const { from, to } = editor.state.selection;
    const selected = editor.doc.textBetween(from, to, '\n');
    return selected.includes('\n') ? '' : selected;
  });
  const [replacement, setReplacement] = useState('');
  const [matchCase, setMatchCase] = useState(false);
  const [wholeWords, setWholeWords] = useState(false);
  const field = useRef<HTMLInputElement>(null);

  useEffect(() => {
    field.current?.focus();
    field.current?.select();
    return () => {
      if (!editor.view.isDestroyed) editor.search(null);
    };
  }, [editor]);
  useEffect(() => editor.search({ text, matchCase, wholeWords }), [editor, text, matchCase, wholeWords]);

  const close = () => {
    app.isFinding.set(false);
    editor.focus();
  };
  useCloseWithBack(isPhone ? close : null);
  const replaceOne = () => {
    if (current >= 0) editor.apply(replaceCurrent(editor.state, replacement));
    editor.selectMatch(1);
  };
  const replaceAll = () => {
    const count = matches.length;
    if (editor.apply(replaceEvery(editor.state, replacement))) {
      app.say(`Replaced ${formatCount(count, 'match', 'matches')}. Undo puts them all back.`);
    }
  };
  const found =
    !text ? '' : matches.length === 0 ? 'No matches' : current < 0 ? formatCount(matches.length, 'match', 'matches') : `${current + 1} of ${matches.length}`;

  return (
    <div
      className="find-bar"
      role="search"
      onKeyDown={(event) => {
        if (event.key === 'Escape') close();
      }}
    >
      <div>
        <input
          ref={field}
          type="text"
          aria-label="Find"
          placeholder="Find"
          value={text}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') editor.selectMatch(event.shiftKey ? -1 : 1);
          }}
        />
        <button data-tip="Previous match" aria-label="Previous match" onClick={() => editor.selectMatch(-1)}>
          <Icon name="up" />
        </button>
        <button data-tip="Next match" aria-label="Next match" onClick={() => editor.selectMatch(1)}>
          <Icon name="down" />
        </button>
        <label className="tick">
          <input type="checkbox" checked={matchCase} onChange={(event) => setMatchCase(event.target.checked)} />
          Match capitals
        </label>
        <label className="tick">
          <input type="checkbox" checked={wholeWords} onChange={(event) => setWholeWords(event.target.checked)} />
          Whole words
        </label>
        <span className="found" role="status">
          {found}
        </span>
        <span className="spring" />
        <button data-tip="Close" data-tip-keys="Esc" aria-label="Close find" onClick={close}>
          <Icon name="close" />
        </button>
      </div>
      <div>
        <input
          type="text"
          aria-label="Replace with"
          placeholder="Replace with"
          value={replacement}
          onChange={(event) => setReplacement(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') replaceOne();
          }}
        />
        <button disabled={matches.length === 0} data-tip="Replace this match" onClick={replaceOne}>
          Replace
        </button>
        <button disabled={matches.length === 0} data-tip="Replace every match" onClick={replaceAll}>
          Replace All
        </button>
      </div>
    </div>
  );
}
