import { useMemo } from 'react';
import { count } from '../../shared/script/scenes';
import type { App } from '../app';
import type { Session } from '../session';
import { useStore } from '../store';
import { formatCount } from './format';
import { SaveState } from './TopBar';

export function StatusBar({ app, session }: { app: App; session: Session }) {
  const { doc, layout, page, scene } = useStore(session.editor.snapshot);
  const isFocused = useStore(app.isFocused);
  const counts = useMemo(() => count(doc), [doc]);
  return (
    <footer className="status-bar">
      <span>
        Page {layout.labels[page - 1]} of {layout.pageCount}
      </span>
      {scene && <span>Scene {scene.number}</span>}
      <span>{formatCount(counts.words, 'word')}</span>
      <span>{formatCount(counts.scenes, 'scene')}</span>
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
