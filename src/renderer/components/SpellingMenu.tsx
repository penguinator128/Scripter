import { useCallback } from 'react';
import type { App } from '../app';
import type { Session } from '../session';
import { useStore } from '../store';
import { PopupMenu } from './PopupMenu';

export function SpellingMenu({ app, session }: { app: App; session: Session }) {
  const menu = useStore(session.spellingMenu);
  const close = useCallback(() => {
    session.spellingMenu.set(null);
    session.editor.focus();
  }, [session]);
  if (!menu) return null;
  const { mistake, x, y, suggestions } = menu;
  return (
    <PopupMenu
      label={`Spelling of ${mistake.word}`}
      x={x}
      y={y}
      message={suggestions === null ? 'Looking…' : suggestions.length === 0 ? 'No suggestions' : undefined}
      onClose={close}
      choices={[
        ...(suggestions ?? []).map((word) => ({
          name: word,
          run: () => session.editor.replaceText(mistake.from, mistake.to, word),
        })),
        { name: `Add “${mistake.word}” to Dictionary`, separate: true, run: () => app.allowWord(mistake.word) },
      ]}
    />
  );
}
