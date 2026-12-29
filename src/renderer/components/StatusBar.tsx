import { useMemo } from 'react';
import type { StatusFact } from '../../shared/preferences';
import { castOf } from '../../shared/script/cast';
import { pagesUsed } from '../../shared/script/layout';
import { count } from '../../shared/script/scenes';
import type { App } from '../app';
import type { Session } from '../session';
import { useStore } from '../store';
import { keepFocus } from './controls';
import { formatCount, formatRunningTime } from './format';
import { Icon } from './Icon';
import { useCast } from './people-parts';
import { GoalsHere } from './stats/Goals';
import { SaveState } from './TopBar';

/** How many characters are in the scene you're on. Clicking shows who they are. */
function ScenePeople({ app, session }: { app: App; session: Session }) {
  const { scene } = useStore(session.editor.snapshot);
  const { cast } = useCast(session);
  const count = scene ? castOf(cast, scene).length : 0;
  return (
    <button
      className="with-icon"
      aria-label={`Characters in this scene: ${count}`}
      aria-haspopup="menu"
      data-tip="Characters in this scene"
      onMouseDown={keepFocus}
      onClick={({ currentTarget }) => {
        const { left, top } = currentTarget.getBoundingClientRect();
        app.quickMenu.set({ kind: 'people', x: left, y: top - 4, from: currentTarget, isAbove: true });
      }}
    >
      <Icon name="people" />
      {count}
    </button>
  );
}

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
      {scene && <ScenePeople app={app} session={session} />}
      <span className="spring" />
      <GoalsHere app={app} />
      {isFocused && (
        <button data-tip="Bring back the top bar and panels" onClick={() => app.run('focus', 'button')}>
          Leave Focus
        </button>
      )}
      {isFocused && <SaveState app={app} session={session} />}
    </footer>
  );
}
