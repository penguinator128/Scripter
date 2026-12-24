import { useEffect, useLayoutEffect, useRef } from 'react';
import { formatEighths } from '../../shared/script/layout';
import { type BeatNow, readPages, sameOrder } from '../../shared/script/plan';
import { sceneName } from '../../shared/script/scenes';
import type { App } from '../app';
import { changeBeat } from '../editor/plan-commands';
import { changeOrder, storyNow } from '../plan';
import { afterPress } from '../press';
import type { Session } from '../session';
import { useStore } from '../store';
import { tip } from './controls';
import { formatCount } from './format';

type Props = { app: App; session: Session };

const pagesText = (goal: number | null) => (goal ? formatEighths(goal) : '');

/** How long you'd like a beat to be, in pages. It takes 2, 1.5 or 1 3/8, and shows it the way scripts do. */
export function GoalBox({ session, beat: { id: beatId, goal }, id }: { session: Session; beat: BeatNow; id?: string }) {
  const { editor, unfinished } = session;
  const box = useRef<HTMLInputElement>(null);
  const text = pagesText(goal);
  useLayoutEffect(() => {
    // It never changes under you while you're typing in it.
    if (document.activeElement !== box.current) box.current!.value = text;
  }, [text]);
  useEffect(() => {
    const element = box.current!;
    let isTyped = false;
    const finish = () => {
      if (isTyped) editor.apply(changeBeat(editor.state, beatId, { goal: readPages(element.value) }));
      isTyped = false;
    };
    const type = () => (isTyped = true);
    const leave = () => {
      element.value = pagesText(readPages(element.value));
      afterPress(finish);
    };
    element.addEventListener('input', type);
    element.addEventListener('blur', leave);
    unfinished.add(finish);
    return () => {
      element.removeEventListener('input', type);
      element.removeEventListener('blur', leave);
      unfinished.delete(finish);
      finish();
    };
  }, [editor, unfinished, beatId]);
  return (
    <input
      ref={box}
      id={id}
      type="text"
      className="goal-box"
      aria-label={id ? undefined : 'Page goal'}
      placeholder="Goal"
      {...tip('Page Goal', 'How long you’d like this to be, such as 2 or 1 1/2')}
      defaultValue={text}
      onKeyDown={({ key, currentTarget }) => key === 'Enter' && currentTarget.blur()}
    />
  );
}

/** Asks before the script changes, once you've dragged something that's written somewhere new. */
export function ProposedOrder({ app, session }: Props) {
  const { scenes } = useStore(session.editor.snapshot);
  const moves = useStore(session.proposed);
  if (moves.length === 0) return null;
  const now = storyNow(session, moves).flatMap(({ kind, id }) => (kind === 'scene' ? [id] : []));
  const stayed = sameOrder(scenes.map(({ id }) => id), now);
  const moved = scenes.filter(({ id }) => !stayed.has(id));
  const [only] = moved;
  const next = moved.length === 1 && scenes.find(({ id }) => id === now[now.indexOf(only!.id) + 1]);
  return (
    <div className="proposed" role="alert">
      <p>
        {moved.length !== 1
          ? `${formatCount(moved.length, 'scene')} would move in your script.`
          : `Scene ${only!.number} would go ${next ? `before ${sceneName(next)}` : 'to the end of your script'}.`}
      </p>
      <button className="main" onClick={() => changeOrder(app, session)}>
        Change the Script
      </button>
      <button onClick={() => session.proposed.set([])}>Keep It as It Was</button>
    </div>
  );
}
