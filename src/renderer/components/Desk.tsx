import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { dualColumns, papers } from '../../shared/script/layout';
import { hasTitlePage, titleSheet } from '../../shared/script/sheets';
import type { App } from '../app';
import { replaceCurrent, replaceEvery } from '../editor/plugins/find';
import type { Session } from '../session';
import { useStore } from '../store';
import { formatCount } from './format';
import { SheetView } from './SheetView';

/** Where the script page sits. */
export function Desk({ app, session }: { app: App; session: Session }) {
  const { editor } = session;
  const { layout, settings } = useStore(editor.snapshot);
  const { pageView, darkPage, typewriter, zoom } = useStore(app.preferences);
  const isFinding = useStore(app.isFinding);
  const page = useRef<HTMLDivElement>(null);
  const paper = papers[settings.paper];

  // Everything on the page is sized from these, so zooming never changes where lines break.
  useLayoutEffect(() => {
    const { style } = page.current!.parentElement!;
    const set = (name: string, value: number | string) => style.setProperty(name, String(value));
    set('--zoom', zoom);
    set('--paper-width', paper.width);
    set('--paper-height', paper.height);
    set('--columns', paper.columns);
    set('--rows', paper.rows);
    set('--dual-columns', dualColumns(paper));
    set('--end-rows', layout.emptyRowsAtEnd);
  }, [zoom, paper, layout.emptyRowsAtEnd]);

  useLayoutEffect(() => {
    page.current!.append(editor.view.dom);
    // Starts at the script, with the title page just above.
    page.current!.scrollIntoView();
  }, [editor]);

  return (
    <main className="desk-area" aria-label="Script">
      {isFinding && <FindBar app={app} session={session} />}
      <div className="desk" data-typewriter={typewriter || undefined}>
        <div className={['pages', pageView ? 'paged' : 'continuous', darkPage && 'dark'].filter(Boolean).join(' ')}>
          {pageView && hasTitlePage(settings.titlePage) && (
            <button
              className="title-sheet"
              title="Edit the title page"
              onClick={() => app.run('title-page', 'button')}
            >
              <SheetView sheet={titleSheet(settings.titlePage, paper)} paper={paper} label="Title page" />
            </button>
          )}
          <div
            ref={page}
            className="page"
            onMouseDown={(event) => {
              // A click in the empty space under the script puts the cursor at the end.
              if (event.target !== event.currentTarget) return;
              event.preventDefault();
              editor.focus();
            }}
          />
        </div>
      </div>
      <SuggestionList session={session} />
    </main>
  );
}

function SuggestionList({ session }: { session: Session }) {
  const { editor } = session;
  const { suggestions } = useStore(editor.snapshot);
  const list = useRef<HTMLUListElement>(null);
  useLayoutEffect(() => {
    if (!suggestions || !list.current) return;
    const { left, bottom } = editor.view.coordsAtPos(suggestions.from);
    list.current.style.left = `${left}px`;
    list.current.style.top = `${bottom + 4}px`;
  }, [suggestions, editor]);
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
        Tab to use
      </li>
    </ul>
  );
}

function FindBar({ app, session }: { app: App; session: Session }) {
  const { editor } = session;
  const { matches, current } = useStore(editor.snapshot).find;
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
        <button title="Previous match" aria-label="Previous match" onClick={() => editor.selectMatch(-1)}>
          ↑
        </button>
        <button title="Next match" aria-label="Next match" onClick={() => editor.selectMatch(1)}>
          ↓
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
        <button title="Close (Esc)" aria-label="Close find" onClick={close}>
          ✕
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
        <button disabled={matches.length === 0} title="Replace this match" onClick={replaceOne}>
          Replace
        </button>
        <button disabled={matches.length === 0} title="Replace every match" onClick={replaceAll}>
          Replace All
        </button>
      </div>
    </div>
  );
}
