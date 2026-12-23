import { useMemo } from 'react';
import { count } from '../../shared/script/scenes';
import type { App } from '../app';
import type { SaveStatus, Session } from '../session';
import { useStore } from '../store';
import { formatCount, formatTime } from './format';

export function StatusBar({ app, session }: { app: App; session: Session }) {
  const { doc, layout, page, scene } = useStore(session.editor.snapshot);
  const { zoom } = useStore(app.preferences);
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
        <button title="Bring back the toolbar and panels" onClick={() => app.run('focus', 'button')}>
          Leave Focus
        </button>
      )}
      <span className="group">
        <button title="Zoom out" aria-label="Zoom out" onClick={() => app.run('zoom-out', 'button')}>
          −
        </button>
        <button title="Actual size" onClick={() => app.run('zoom-reset', 'button')}>
          {Math.round(zoom * 100)}%
        </button>
        <button title="Zoom in" aria-label="Zoom in" onClick={() => app.run('zoom-in', 'button')}>
          +
        </button>
      </span>
      <SaveState app={app} session={session} />
    </footer>
  );
}

function SaveState({ app, session }: { app: App; session: Session }) {
  const status = useStore(session.status);
  const isDraft = useStore(session.isDraft);
  if (status?.kind === 'problem') {
    return (
      <button className="save-state problem" onClick={() => void app.saveAs()} title={status.message}>
        {status.reason === 'missing' ? 'File not found' : 'Not saved'}. Choose where to save…
      </button>
    );
  }
  if (isDraft) {
    return (
      <button
        className="save-state"
        onClick={() => void app.saveAs()}
        title="It's kept safe inside the app until you choose where the file goes"
      >
        {status?.kind === 'draft' ? 'Kept safe. ' : ''}Save as a file…
      </button>
    );
  }
  return <span className="save-state">{describe(status)}</span>;
}

function describe(status: SaveStatus): string {
  switch (status?.kind) {
    case 'changed':
    case 'saving':
      return 'Saving…';
    case 'saved':
      return status.changedElsewhere
        ? `Saved ${formatTime(status.at)}. The file had changed elsewhere, so that version is in your backups.`
        : `Saved ${formatTime(status.at)}`;
    default:
      return 'Saved';
  }
}
