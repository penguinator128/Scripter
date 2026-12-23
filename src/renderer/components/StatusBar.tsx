import { useMemo } from 'react';
import type { StatusFact } from '../../shared/preferences';
import { pagesUsed } from '../../shared/script/layout';
import { count } from '../../shared/script/scenes';
import type { App } from '../app';
import type { Session } from '../session';
import { useStore } from '../store';
import { formatCount, formatRunningTime } from './format';
import { SaveState } from './TopBar';

export function StatusBar({ app, session }: { app: App; session: Session }) {
  const { doc, layout, page, scene } = useStore(session.editor.snapshot);
  const isFocused = useStore(app.isFocused);
  const { statusBar } = useStore(app.preferences);
  const counts = useMemo(() => count(doc), [doc]);
  const facts: Record<StatusFact, string | null> = {
    page: `Page ${layout.labels[page - 1]} of ${layout.pageCount}`,
    scene: scene ? `Scene ${scene.number}` : null,
    words: formatCount(counts.words, 'word'),
    scenes: formatCount(counts.scenes, 'scene'),
    // One page of a script runs for about a minute.
    time: `About ${formatRunningTime(pagesUsed(layout))}`,
  };
  return (
    <footer className="status-bar">
      {statusBar.map((fact) => facts[fact] && <span key={fact}>{facts[fact]}</span>)}
      <span className="spring" />
      {isFocused && (
        <button data-tip="Bring back the top bar and panels" onClick={() => app.run('focus', 'button')}>
          Leave Focus
        </button>
      )}
      {isFocused && <SaveState app={app} session={session} />}
    </footer>
  );
}
