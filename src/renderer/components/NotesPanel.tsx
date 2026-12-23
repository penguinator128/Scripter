import { useMemo } from 'react';
import { eachLine } from '../../shared/script/scenes';
import { lineOf, textOf } from '../../shared/script/schema';
import type { App } from '../app';
import { changeSceneInfo } from '../editor/scene-commands';
import type { Session } from '../session';
import { useStore } from '../store';
import { TextBox } from './TextBox';

/** Your notes: a box for the scene you're in, and every note line in the script. */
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
