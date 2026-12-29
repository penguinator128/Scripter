import { progressText } from '../../../shared/writing/words';
import type { App } from '../../app';
import { useStore } from '../../store';
import { keepFocus, tip } from '../controls';
import { Icon } from '../Icon';
import { useGoals } from './use-writing';

/** A thin bar that fills up. The words beside it say the same thing, so it's only a picture. */
export function Meter({ part }: { part: number }) {
  return (
    <span className="meter" aria-hidden="true">
      <span style={{ width: `${Math.min(1, part) * 100}%` }} />
    </span>
  );
}

export const openGoals = (app: App) => app.dialog.set({ kind: 'settings', section: 'goals' });

/** Your goals and how they're going, or somewhere to start if you'd like one. */
export function GoalList({ app }: { app: App }) {
  const { keepWriting } = useStore(app.preferences);
  const progress = useGoals(app);
  if (!keepWriting) return <CountingIsOff app={app} />;
  if (progress.length === 0) {
    return (
      <>
        <p className="quiet">If you’d like something to aim for, pick a number of words, pages or minutes. You can change it whenever you like.</p>
        <button onClick={() => openGoals(app)}>Set a Goal…</button>
      </>
    );
  }
  return (
    <>
      <ul className="goal-list">
        {progress.map((goal) => (
          <li key={`${goal.period} ${goal.measure}`} data-reached={goal.isReached || undefined}>
            <span>
              {goal.isReached && <Icon name="tick" />}
              {progressText(goal)}
            </span>
            <Meter part={goal.done / goal.amount} />
          </li>
        ))}
      </ul>
      <button className="link" onClick={() => openGoals(app)}>
        Change your goals
      </button>
    </>
  );
}

export function CountingIsOff({ app }: { app: App }) {
  return (
    <>
      <p className="quiet">Your writing isn’t being counted at the moment.</p>
      <button onClick={() => app.changePreferences({ keepWriting: true })}>Start Counting</button>
    </>
  );
}

/** Your goals in the bar along the bottom, to keep an eye on while you write. Today's come before the week's. */
export function GoalsHere({ app }: { app: App }) {
  const { showGoals, keepWriting } = useStore(app.preferences);
  const progress = useGoals(app);
  if (!showGoals || !keepWriting || progress.length === 0) return null;
  const today = progress.filter(({ period }) => period === 'day');
  return (
    <button className="goals-here" {...tip('Your goals', 'Opens your stats')} onMouseDown={keepFocus} onClick={() => app.showPanel('tracker')}>
      {(today.length > 0 ? today : progress).map((goal) => (
        <span key={`${goal.period} ${goal.measure}`} data-reached={goal.isReached || undefined}>
          {goal.isReached ? <Icon name="tick" /> : <Meter part={goal.done / goal.amount} />}
          {progressText(goal)}
        </span>
      ))}
    </button>
  );
}
