import { useDeferredValue, useMemo } from 'react';
import { checkFormatting } from '../../shared/script/checks';
import { type Unnamed, unnamedSpeakers } from '../../shared/script/needs-info';
import type { App } from '../app';
import { nameSpeaker } from '../editor/cleanup-commands';
import type { Session } from '../session';
import { useStore } from '../store';

export function ChecksPanel({ app, session }: { app: App; session: Session }) {
  const doc = useDeferredValue(useStore(session.editor.snapshot).doc);
  const unnamed = useMemo(() => unnamedSpeakers(doc), [doc]);
  const problems = useMemo(() => {
    const waiting = new Set(unnamed.map(({ id }) => id));
    return checkFormatting(doc).filter(({ id }) => !waiting.has(id));
  }, [doc, unnamed]);
  if (problems.length === 0 && unnamed.length === 0) {
    return (
      <p className="empty">
        Nothing to fix. This lists layout slips, such as an empty line or a character with no dialogue.
      </p>
    );
  }
  return (
    <>
      {unnamed.length > 0 && <NeedsInfo app={app} session={session} unnamed={unnamed} />}
    <ol className="jump-list">
      {problems.map(({ id, message }, index) => (
        <li key={`${id}${message}`}>
          <button data-tip="Go to this line" onClick={() => app.goToLine(id)}>
            {index + 1}. {message}
          </button>
        </li>
      ))}
    </ol>
    </>
  );
}

/** Speeches that Cleanup sorted without knowing who says them. */
function NeedsInfo({ app, session, unnamed }: { app: App; session: Session; unnamed: Unnamed[] }) {
  const { editor } = session;
  return (
    <section className="needs-info">
      <h4>Needs info</h4>
      {unnamed.map(({ id, words, isVoiceover }) => (
        <div key={id}>
          <button className="link" data-tip="Go to this line" onClick={() => app.goToLine(id)}>
            {isVoiceover ? 'Voiceover: ' : ''}“{words}”
          </button>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              editor.apply(nameSpeaker(editor.state, id, String(new FormData(event.currentTarget).get('name'))));
            }}
          >
            <input type="text" name="name" aria-label="Who’s speaking" placeholder="Who’s speaking? Then Enter" />
          </form>
        </div>
      ))}
    </section>
  );
}
