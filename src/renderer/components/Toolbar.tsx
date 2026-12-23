import { useEffect, useRef } from 'react';
import type { Command } from '../../shared/commands';
import { elementChoices } from '../../shared/script/elements';
import type { App } from '../app';
import type { Session } from '../session';
import { useStore } from '../store';
import { ElementIcons } from './ElementIcons';

export function Toolbar({ app, session }: { app: App; session: Session }) {
  const { element, marks } = useStore(session.editor.snapshot);
  const { pageView } = useStore(app.preferences);
  const name = useStore(session.name);
  const elementMenu = useRef<HTMLSelectElement>(null);
  const key = app.info.isMac ? '⌘' : 'Ctrl+';

  useEffect(() => {
    app.openElementMenu = () => {
      elementMenu.current?.focus();
      try {
        elementMenu.current?.showPicker();
      } catch {
        // The menu is focused, so the arrow keys still work.
      }
    };
  }, [app]);

  const markButton = (mark: 'bold' | 'italic' | 'underline', letter: string) => (
    <button
      className={`mark ${mark}`}
      aria-label={mark[0]!.toUpperCase() + mark.slice(1)}
      aria-pressed={marks[mark]}
      title={`${mark[0]!.toUpperCase() + mark.slice(1)} (${key}${letter})`}
      onMouseDown={(event) => event.preventDefault()}
      onClick={() => app.run(mark, 'button')}
    >
      {letter}
    </button>
  );

  return (
    <header className="toolbar" role="toolbar" aria-label="Formatting">
      <strong className="project-name" title={name}>
        {name}
      </strong>
      <select
        ref={elementMenu}
        aria-label="Element"
        title={`What kind of line this is (${key}K)`}
        value={element ?? ''}
        disabled={!element}
        onChange={(event) => app.run(`element-${event.target.value}` as Command, 'button')}
        onKeyDown={(event) => {
          if (event.key === 'Escape' || event.key === 'Enter') session.editor.focus();
        }}
      >
        {!element && <option value="">No line selected</option>}
        {elementChoices.map(({ choice, name }) => (
          <option key={choice} value={choice}>
            {name}
          </option>
        ))}
      </select>
      <ElementIcons app={app} session={session} />
      <div className="group">
        {markButton('bold', 'B')}
        {markButton('italic', 'I')}
        {markButton('underline', 'U')}
      </div>
      <button
        title={`Put two speeches side by side, or split them again (${key}D)`}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => app.run('dual', 'button')}
      >
        Dual
      </button>
      <span className="spring" />
      <div className="group" role="group" aria-label="View">
        <button
          aria-pressed={pageView}
          title="See the script as pages"
          onClick={() => !pageView && app.run('page-view', 'button')}
        >
          Pages
        </button>
        <button
          aria-pressed={!pageView}
          title="See the script as one long page"
          onClick={() => pageView && app.run('page-view', 'button')}
        >
          Continuous
        </button>
      </div>
      <button title={`Find and replace (${key}F)`} onClick={() => app.run('find', 'button')}>
        Find
      </button>
      <button title="Title, author and contact details" onClick={() => app.run('title-page', 'button')}>
        Title Page
      </button>
      <button
        className="main"
        title={`Preview and save a PDF (${key}E)`}
        onClick={() => app.run('export-pdf', 'button')}
      >
        Export PDF
      </button>
    </header>
  );
}
