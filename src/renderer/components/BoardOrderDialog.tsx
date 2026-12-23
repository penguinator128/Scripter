import { useMemo, useState } from 'react';
import { type Board, boardOrder } from '../../shared/script/board';
import type { Scene } from '../../shared/script/scenes';
import type { App } from '../app';
import { reorderScenes } from '../editor/scene-commands';
import type { Session } from '../session';
import { sceneName } from './BoardPanel';
import { Dialog } from './Dialog';

/** Shows the order the connections make, and asks where they split. Nothing moves until Apply. */
export function BoardOrderDialog(props: { board: Board; scenes: Scene[]; app: App; session: Session; onClose: () => void }) {
  const { board, scenes, app, session, onClose } = props;
  const { editor } = session;
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const { order, questions } = useMemo(() => boardOrder(board, scenes.map(({ id }) => id), answers), [board, scenes, answers]);
  const byId = new Map(scenes.map((scene) => [scene.id, scene]));
  const name = (id: string) => sceneName(byId.get(id)!);
  const isSame = order.every((id, index) => id === scenes[index]!.id);
  const isWaiting = questions.some(({ key }) => !answers[key]);

  return (
    <Dialog title="Apply board order to script" onClose={onClose}>
      {isSame && questions.length === 0 ? (
        <p>
          {board.links.length === 0
            ? 'Connect some scenes first. Drag from the dot on one scene to the next one.'
            : 'Your script is already in this order.'}
        </p>
      ) : (
        <>
          {questions.map(({ key, kind, after, options }) => (
            <label key={key} className="order-question">
              {kind === 'branch' ? `Which comes first after ${name(after!)}?` : 'These go round in a circle. Which comes first?'}
              <select value={answers[key] ?? ''} onChange={(event) => setAnswers({ ...answers, [key]: event.target.value })}>
                <option value="" disabled>
                  Choose…
                </option>
                {options.map((id) => (
                  <option key={id} value={id}>
                    {name(id)}
                  </option>
                ))}
              </select>
            </label>
          ))}
          <p className="quiet">The new order, with today’s scene numbers. Scenes with no connections stay where they are.</p>
          <ol className="order-preview">
            {order.map((id, index) => (
              <li key={id} className={id === scenes[index]!.id ? undefined : 'moved'}>
                {name(id)}
              </li>
            ))}
          </ol>
        </>
      )}
      <footer>
        <button onClick={onClose}>Cancel</button>
        <button
          className="main"
          disabled={isSame || isWaiting}
          onClick={() => {
            onClose();
            if (editor.apply(reorderScenes(editor.state, order))) app.say('Your scenes are in their new order. Undo puts them back.');
          }}
        >
          Apply
        </button>
      </footer>
    </Dialog>
  );
}
