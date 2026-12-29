import { useState } from 'react';
import { onThisDevice } from '../../../shared/platform';
import { type StatGroup, statGroups, statsIn } from '../../../shared/stat-choices';
import { type Measure, measures } from '../../../shared/writing/days';
import { type Goal, mostOf, type Period, periods, withGoal } from '../../../shared/writing/goals';
import { measureNames } from '../../../shared/writing/words';
import type { App } from '../../app';
import { device } from '../../device';
import { useStore } from '../../store';
import { type Details, type Section, startingWith, switchFor } from './rows';

const periodNames: Record<Period, string> = { day: 'Each day', week: 'Each week' };

/** What you're aiming for, and which stats you'd like to see. */
export function goalsSection({ app, preferences, change }: Details): Section {
  return {
    id: 'goals',
    name: 'Goals & Stats',
    icon: 'tracker',
    usual: startingWith('goals', 'showGoals', 'keepWriting', 'statsOff'),
    keeps: 'What you’ve written so far stays.',
    groups: [
      {
        name: 'Goals',
        scope: 'app',
        note: 'Pick any you’d like, or none at all. A week starts on Monday.',
        rows: [
          {
            name: 'What to aim for',
            hint: 'Leave a box blank for no goal.',
            words: 'words pages minutes time daily weekly target day week',
            isWide: true,
            control: <GoalBoxes goals={preferences.goals} onChange={(goals) => change({ goals })} />,
          },
          {
            name: 'Show goals while I write',
            hint: device.value.isPhone ? 'With a kind word when you reach one.' : 'Along the bottom of the window, with a kind word when you reach one.',
            words: 'status bar progress message',
            control: switchFor(preferences.showGoals, (showGoals) => change({ showGoals })),
          },
        ],
      },
      {
        name: 'Stats',
        scope: 'app',
        rows: [
          {
            name: 'What to show',
            hint: 'In the Stats panel. View › Panels › Stats opens it.',
            words: `tracker statistics charts choose ${Object.values(statGroups).map(({ name }) => name).join(' ')}`,
            isWide: true,
            control: <StatChoices off={preferences.statsOff} onChange={(statsOff) => change({ statsOff })} />,
          },
        ],
      },
      {
        name: 'What you’ve written',
        scope: 'app',
        note: `Only words you type count, not ones you paste or bring in, and cutting never takes any away. A day runs until 4\u00a0am, so a late night counts as one day. It’s only ever kept ${onThisDevice}, never in a film or in Google Drive.`,
        rows: [
          {
            name: 'Count what I write each day',
            hint: 'Words, the pages they fill, and how long you spend.',
            words: 'history diary tracking privacy keep',
            control: switchFor(preferences.keepWriting, (keepWriting) => change({ keepWriting })),
          },
          {
            name: 'Start again from nothing',
            hint: 'Forgets every day so far. Your films don’t change.',
            words: 'delete clear history forget reset privacy',
            control: <Forget app={app} />,
          },
        ],
      },
    ],
  };
}

function GoalBoxes({ goals, onChange }: { goals: Goal[]; onChange: (goals: Goal[]) => void }) {
  return (
    <div className="goal-boxes">
      <span />
      {periods.map((period) => (
        <small key={period} aria-hidden="true">
          {periodNames[period]}
        </small>
      ))}
      {measures.flatMap((measure) => [
        <span key={measure} aria-hidden="true">
          {measureNames[measure]}
        </span>,
        ...periods.map((period) => (
          <GoalBox
            key={`${measure} ${period}`}
            label={`${measureNames[measure]} ${periodNames[period].toLowerCase()}`}
            measure={measure}
            amount={goals.find((goal) => goal.measure === measure && goal.period === period)?.amount ?? null}
            onChange={(amount) => onChange(withGoal(goals, measure, period, amount))}
          />
        )),
      ])}
    </div>
  );
}

function GoalBox(props: { label: string; measure: Measure; amount: number | null; onChange: (amount: number | null) => void }) {
  const { label, measure, amount, onChange } = props;
  /** What's in the box while you're in it, which might not be a number yet. */
  const [typed, setTyped] = useState<string | null>(null);
  return (
    <input
      type="number"
      inputMode="decimal"
      aria-label={label}
      min={0}
      max={mostOf[measure]}
      step={measure === 'pages' ? 'any' : 1}
      placeholder="–"
      value={typed ?? amount ?? ''}
      onChange={({ target }) => {
        setTyped(target.value);
        const next = Number(target.value);
        if (target.value === '') onChange(target.validity.badInput ? amount : null);
        else if (next > 0 && next <= mostOf[measure]) onChange(next);
      }}
      onBlur={() => setTyped(null)}
    />
  );
}

function StatChoices({ off, onChange }: { off: string[]; onChange: (off: string[]) => void }) {
  const others = (names: string[]) => off.filter((name) => !names.includes(name));
  return (
    <div className="stat-choices">
      {(Object.keys(statGroups) as StatGroup[]).map((group) => {
        const stats = statsIn(group);
        const names: string[] = stats.map(([name]) => name);
        const isOn = names.some((name) => !off.includes(name));
        return (
          <div key={group} {...(stats.length > 1 && { role: 'group', 'aria-label': statGroups[group].name })}>
            <label className="tick">
              <input type="checkbox" checked={isOn} onChange={() => onChange(isOn ? [...others(names), ...names] : others(names))} />
              {statGroups[group].name}
            </label>
            {stats.length > 1 && isOn && (
              <div className="ticks">
                {stats.map(([name, title]) => (
                  <label key={name} className="tick">
                    <input
                      type="checkbox"
                      checked={!off.includes(name)}
                      onChange={({ target }) => onChange(target.checked ? others([name]) : [...others([name]), name])}
                    />
                    {title}
                  </label>
                ))}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

/** Asks once more, right here, because it can't be undone. */
function Forget({ app }: { app: App }) {
  const days = useStore(app.diary.days);
  const [isSure, setSure] = useState(false);
  if (Object.keys(days).length === 0) return <span className="quiet">Nothing’s been counted yet.</span>;
  if (!isSure) return <button onClick={() => setSure(true)}>Forget It All…</button>;
  return (
    <span className="sure">
      <button onClick={() => setSure(false)}>Keep It</button>
      <button className="danger" onClick={() => void app.diary.forget().then(() => setSure(false))}>
        Forget Every Day
      </button>
    </span>
  );
}
