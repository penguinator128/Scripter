import { type MouseEvent, useMemo, useState } from 'react';
import { eachLine } from '../../shared/script/scenes';
import { lineOf, textOf } from '../../shared/script/schema';
import { type ListedSticky, listStickies, pointsAt, stickyName } from '../../shared/script/stickies';
import { stickyPalette } from '../../shared/script/sticky-colours';
import type { App } from '../app';
import { device } from '../device';
import { changeSceneInfo } from '../editor/scene-commands';
import type { Session } from '../session';
import { changeNote, noteMenu } from '../stickies';
import { useStore } from '../store';
import { CommandButton, MoreButton } from './controls';
import { formatCount } from './format';
import { Icon } from './Icon';
import { PopupMenu } from './PopupMenu';
import { TextBox } from './TextBox';

/** Your notes: a box for the scene you're in, every sticky note, and every note line in the script. */
export function NotesPanel({ app, session }: { app: App; session: Session }) {
  const { editor } = session;
  const { doc, scene, scenes } = useStore(editor.snapshot);
  const notes = useMemo(() => {
    const found: { id: string; text: string; number: string | undefined }[] = [];
    eachLine(doc, (line, pos) => {
      const { id, type } = lineOf(line);
      const number = scenes.findLast(({ from }) => from <= pos)?.number;
      if (type === 'note' && textOf(line).trim()) found.push({ id, text: textOf(line), number });
    });
    return found;
  }, [doc, scenes]);

  return (
    <div className="details">
      {scene && (
        <TextBox
          key={scene.id}
          label={`Notes for scene ${scene.number}`}
          value={scene.info.notes}
          session={session}
          onChange={(text) => editor.apply(changeSceneInfo(editor.state, scene.id, { notes: text }))}
        />
      )}
      <StickyList app={app} session={session} />
      <h4>Notes in the script</h4>
      {notes.length === 0 ? (
        <p className="quiet">Lines you mark as a Note are listed here. They aren’t printed unless you ask.</p>
      ) : (
        <ol className="jump-list">
          {notes.map(({ id, text, number }) => (
            <li key={id}>
              <button data-tip="Go to this note" onClick={() => app.goToLine(id)}>
                {number && <span className="quiet">{number}. </span>}
                {text}
              </button>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

/** Every sticky note beside the script, in order. Clicking one goes to it. */
function StickyList({ app, session }: { app: App; session: Session }) {
  const { doc, scenes, settings } = useStore(session.editor.snapshot);
  const { showNotes, showDoneNotes } = useStore(app.preferences);
  const inspected = useStore(session.inspected);
  const [menu, setMenu] = useState<{ id: string; x: number; y: number } | null>(null);
  const all = useMemo(() => listStickies(doc, scenes, settings.stickies), [doc, scenes, settings.stickies]);
  const done = all.filter(({ sticky }) => sticky.isDone).length;
  const listed = showDoneNotes ? all : all.filter(({ sticky }) => !sticky.isDone);
  return (
    <section className="sticky-list" aria-label="Sticky notes">
      <div>
        <h4>Sticky notes</h4>
        <CommandButton app={app} command="add-note" />
        <CommandButton app={app} command="show-notes" />
      </div>
      {all.length === 0 && (
        <p className="quiet">
          {device.value.isTouch ? 'Add one with the button above.' : 'Drag in the space beside the page to draw one.'} Then drag from its round handle to a word, or to
          the side of a line, to show what it’s about.
        </p>
      )}
      {all.length > 0 && !showNotes && <p className="quiet">They’re hidden beside the script for now. Choosing one shows them again.</p>}
      {done > 0 && (
        <label className="tick">
          <input type="checkbox" checked={showDoneNotes} onChange={({ target }) => app.changePreferences({ showDoneNotes: target.checked })} />
          Show the {done === 1 ? 'one that’s done' : `${done} that are done`}
        </label>
      )}
      {listed.length > 0 && (
        <ol>
          {listed.map((note) => (
            <StickyRow
              key={note.sticky.id}
              app={app}
              session={session}
              note={note}
              isPicked={inspected.kind === 'sticky' && inspected.id === note.sticky.id}
              onMenu={(event) => {
                event.preventDefault();
                setMenu({ id: note.sticky.id, x: event.clientX, y: event.clientY });
              }}
            />
          ))}
        </ol>
      )}
      {menu && <PopupMenu label="Sticky Note" x={menu.x} y={menu.y} choices={noteMenu(app, session, menu.id)} onClose={() => setMenu(null)} />}
    </section>
  );
}

function StickyRow({ app, session, note, isPicked, onMenu }: {
  app: App; session: Session; note: ListedSticky; isPicked: boolean; onMenu: (event: MouseEvent) => void;
}) {
  const { sticky, scene, arrows } = note;
  const { id, colour, isDone } = sticky;
  const lost = arrows.filter(({ place, isOmitted }) => !place && !isOmitted);
  const [first] = arrows;
  const about = [
    scene && `Scene ${scene.number}`,
    lost.length > 0 && lost.length === arrows.length ? 'Not attached' : first && pointsAt(first, 28),
    arrows.length > 1 && lost.length < arrows.length && `and ${formatCount(arrows.length - 1, 'more', 'more')}`,
  ].filter(Boolean);
  return (
    <li className={isDone ? 'done' : undefined} onContextMenu={onMenu}>
      <button className="plain" aria-current={isPicked || undefined} data-tip="Go to this note" onClick={() => app.goToNote(id)}>
        <span className="dot" style={{ background: stickyPalette[colour].dot }} />
        <span>
          <span className={sticky.text.trim() ? undefined : 'quiet'}>{stickyName(sticky)}</span>
          <small className="quiet">{about.join(' · ')}</small>
        </span>
      </button>
      <button className="tiny" aria-label={`Done: ${stickyName(sticky)}`} aria-pressed={isDone} data-tip={isDone ? 'Not done yet' : 'Mark as done'} onClick={() => changeNote(session, id, { isDone: !isDone })}>
        <Icon name="tick" />
      </button>
      <MoreButton label={stickyName(sticky)} />
    </li>
  );
}
