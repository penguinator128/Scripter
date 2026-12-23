import { useDeferredValue, useMemo } from 'react';
import { checkFormatting } from '../../shared/script/checks';
import type { App } from '../app';
import type { Session } from '../session';
import { useStore } from '../store';

export function ChecksPanel({ app, session }: { app: App; session: Session }) {
  const doc = useDeferredValue(useStore(session.editor.snapshot).doc);
  const problems = useMemo(() => checkFormatting(doc), [doc]);
  if (problems.length === 0) {
    return (
      <p className="empty">
        Nothing to fix. This lists layout slips, such as an empty line or a character with no dialogue.
      </p>
    );
  }
  return (
    <ol className="jump-list">
      {problems.map(({ id, message }, index) => (
        <li key={`${id}${message}`}>
          <button title="Go to this line" onClick={() => app.goToLine(id)}>
            {index + 1}. {message}
          </button>
        </li>
      ))}
    </ol>
  );
}
