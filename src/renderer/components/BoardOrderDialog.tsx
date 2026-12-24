import { useMemo, useState } from 'react';
import { type Board, type BoardNode, boardOrder } from '../../shared/script/board';
import { actName } from '../../shared/script/plan';
import { sceneName } from '../../shared/script/scenes';
import type { App } from '../app';
import { applyStory } from '../editor/plan-commands';
import { filledBoard, knownIn } from '../known';
import type { Session } from '../session';
import { useStore } from '../store';
import { Dialog } from './Dialog';

/** Shows the order the connections make, and asks where they split. Nothing moves until Apply. */
export function BoardOrderDialog(props: { app: App; session: Session; board: Board; onClose: () => void }) {
  const { app, session, board, onClose } = props;
  const { editor } = session;
  const snapshot = useStore(editor.snapshot);
  const { story, beats, scenes } = knownIn(snapshot);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const { order, questions } = useMemo(() => {
    const stepOf = ({ kind, link }: BoardNode) =>
      kind === 'beat' ? ((link && beats.get(link)?.scene?.id) ?? link) : kind === 'scene' ? link : null;
    return boardOrder(filledBoard(snapshot, board), story.map(({ id }) => id), answers, stepOf);
  }, [snapshot, board, story, beats, answers]);
  const acts = snapshot.settings.plan.filter((item) => item.kind === 'act');
  const name = (id: string) => {
    const scene = scenes.get(id);
    if (scene) return sceneName(scene);
    const act = acts.findIndex((one) => one.id === id);
    return act < 0 ? `Beat: ${beats.get(id)?.title.trim() || 'Untitled'}` : actName(acts[act]!, act);
  };
  const isSame = order.every((id, index) => id === story[index]!.id);
  const isWaiting = questions.some(({ key }) => !answers[key]);

  return (
    <Dialog title="Apply board order to script" onClose={onClose}>
      {isSame && questions.length === 0 ? (
        <p>
          {board.links.length === 0
            ? 'Connect some scenes first. Drag from the dot on the edge of one to the next one.'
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
          <p className="quiet">The new order, with today’s scene numbers. Anything with no connections stays where it is.</p>
          <ol className="order-preview">
            {order.map((id, index) => (
              <li key={id} className={id === story[index]!.id ? undefined : 'moved'}>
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
            const steps = order.map((id) => story.find((step) => step.id === id)!);
            if (editor.apply(applyStory(editor.state, steps))) app.sayWithUndo('Everything’s in its new order.', session);
          }}
        >
          Apply
        </button>
      </footer>
    </Dialog>
  );
}
