import { useCallback, useDeferredValue, useEffect, useId, useState } from 'react';
import { alwaysKey, checkKinds, findProblems, type Fix, onceKey, type Problem, worthShowing } from '../../shared/checks';
import type { App } from '../app';
import { nameSpeaker } from '../editor/cleanup-commands';
import { applyFix, ignore } from '../editor/line-commands';
import { spellingProblems } from '../editor/plugins/spelling';
import type { Session } from '../session';
import { openShot } from '../shots';
import { useStore } from '../store';
import { keepFocus, tip, useOneEnter } from './controls';
import { PopupMenu } from './PopupMenu';

/** Everything the checks have noticed, without what you've ignored or turned off. */
export function useProblems(app: App, { editor }: Session): Problem[] {
  const { doc, scenes, settings } = useDeferredValue(useStore(editor.snapshot));
  useStore(app.preferences);
  return worthShowing([...findProblems(doc, scenes), ...spellingProblems(editor.state)], settings.ignored, app.checksOff);
}

/** What the checks have noticed about one line. */
export function useLineProblems(app: App, { editor }: Session, id: string): Problem[] {
  const { doc, scenes, settings } = useDeferredValue(useStore(editor.snapshot));
  useStore(app.preferences);
  const found = findProblems(doc, scenes).filter(({ line }) => line === id);
  return worthShowing([...found, ...spellingProblems(editor.state, id)], settings.ignored, app.checksOff);
}

/** A few spellings to choose from. Null while it's still looking. */
function useSuggestions(session: Session, { kind, words }: Problem): string[] | null {
  const [found, setFound] = useState<{ word: string; suggestions: string[] } | null>(null);
  useEffect(() => {
    if (kind !== 'spelling') return;
    let isWanted = true;
    void session.editor.suggestSpellings(words).then((suggestions) => {
      if (isWanted) setFound({ word: words, suggestions: suggestions.slice(0, 3) });
    });
    return () => void (isWanted = false);
  }, [session, kind, words]);
  if (kind !== 'spelling') return [];
  return found?.word === words ? found.suggestions : null;
}

/** One thing that might be worth a second look, with what a click can do about it. */
export function ProblemRow(props: {
  app: App;
  session: Session;
  problem: Problem;
  /** True when you're on the line it's about already. */
  isHere?: boolean;
}) {
  const { app, session, problem, isHere = false } = props;
  const { editor } = session;
  const { kind, line, shot, message, words, always, fixes, needsName } = problem;
  const suggestions = useSuggestions(session, problem);
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const closeMenu = useCallback(() => setMenu(null), []);
  const leave = (key: string) => void editor.apply(ignore(editor.state, key));

  const fix = (one: Fix) => {
    if (one.do === 'ignore') return leave(alwaysKey(problem));
    const isDone = editor.apply(applyFix(editor.state, problem, one));
    // There's a new line, ready for you to type in.
    if (isDone && one.do === 'add') app.backToScript();
  };
  const all: Fix[] = [...fixes, ...(suggestions ?? []).map((to): Fix => ({ name: to, do: 'spelling', to }))];
  const goThere = () => {
    if (line) return app.goToLine(line);
    app.showPanel('shots');
    if (shot) openShot(app, session, shot);
  };

  return (
    <li className="check">
      {isHere ? (
        <p>{message}</p>
      ) : (
        <button className="link" data-tip={line ? 'Go to this line' : 'Go to this shot'} onClick={goThere}>
          {message}
        </button>
      )}
      {words && !isHere && kind !== 'spelling' && <p className="quiet check-words">{words}</p>}
      {needsName && line && <SpeakerBox session={session} id={line} />}
      <div className="check-fixes">
        {suggestions === null ? (
          <span className="quiet">Looking for spellings…</span>
        ) : (
          <>
            {all.map((one) => (
              <button key={one.name} {...tip(one.hint ?? '')} onMouseDown={keepFocus} onClick={() => fix(one)}>
                {one.name}
              </button>
            ))}
            {kind === 'spelling' && (
              <button data-tip="Never mark this word again, in any film" onMouseDown={keepFocus} onClick={() => app.allowWord(words)}>
                Add to Dictionary
              </button>
            )}
          </>
        )}
        <button
          className="ignore"
          aria-haspopup="menu"
          aria-expanded={menu !== null}
          onClick={(event) => {
            const { left, bottom } = event.currentTarget.getBoundingClientRect();
            setMenu({ x: left, y: bottom + 2 });
          }}
        >
          Ignore ▾
        </button>
      </div>
      {menu && (
        <PopupMenu
          label="Ignore"
          {...menu}
          onClose={closeMenu}
          choices={[
            ...(always
              ? [
                  { name: 'Ignore Just This One', run: () => leave(onceKey(problem)) },
                  { name: `Always Ignore ${always}`, run: () => leave(alwaysKey(problem)) },
                ]
              : [{ name: 'Ignore This', run: () => leave(alwaysKey(problem)) }]),
            { name: `Turn Off “${checkKinds[kind].name}”`, separate: true, run: () => app.turnOffCheck(kind) },
          ]}
        />
      )}
    </li>
  );
}

/** Asks who's speaking on a line that doesn't say, with the names you've used so far. */
export function SpeakerBox({ session, id }: { session: Session; id: string }) {
  const { editor } = session;
  const list = useId();
  const names = [...new Set(editor.snapshot.value.scenes.flatMap(({ characters }) => characters))].sort();
  const oneEnter = useOneEnter();
  return (
    <form
      onKeyDown={oneEnter}
      onSubmit={(event) => {
        event.preventDefault();
        editor.apply(nameSpeaker(editor.state, id, String(new FormData(event.currentTarget).get('name'))));
      }}
    >
      <input
        type="text"
        name="name"
        aria-label="Who’s speaking"
        placeholder="Who’s speaking? Then Enter"
        autoComplete="off"
        list={list}
      />
      <datalist id={list}>
        {names.map((name) => (
          <option key={name} value={name} />
        ))}
      </datalist>
    </form>
  );
}
