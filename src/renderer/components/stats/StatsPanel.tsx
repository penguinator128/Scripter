import { type StatGroup, statGroups, type StatName, statsIn } from '../../../shared/stat-choices';
import type { App } from '../../app';
import type { Session } from '../../session';
import { useStore } from '../../store';
import { tip } from '../controls';
import { Icon } from '../Icon';
import { Section } from '../inspector/Section';
import { GoalList, openGoals } from './Goals';
import { ScriptParts } from './ScriptParts';
import { WritingChart } from './WritingChart';

/** Your goals, what you've written lately, and everything there is to count in the script. */
export function StatsPanel({ app, session }: { app: App; session: Session }) {
  const { statsOff } = useStore(app.preferences);
  const isOn = (stat: StatName) => !statsOff.includes(stat);
  const hasAny = (group: StatGroup) => statsIn(group).some(([stat]) => isOn(stat));
  const { goals: _goals, writing: _writing, ...aboutScript } = statGroups;
  return (
    <div className="stats">
      <div className="stats-parts">
        <header>
          <button className="tool with-text" onClick={() => openGoals(app)} {...tip('Choose Stats', 'Pick what’s shown here, and set your goals')}>
            <Icon name="settings" />
            Choose Stats…
          </button>
        </header>
        {(hasAny('goals') || hasAny('writing')) && (
          <div>
            {hasAny('goals') && (
              <Section app={app} name="stats-goals" title="Goals">
                <GoalList app={app} />
              </Section>
            )}
            {hasAny('writing') && (
              <Section app={app} name="stats-writing" title="Your Writing">
                <WritingChart app={app} session={session} />
              </Section>
            )}
          </div>
        )}
        {(Object.keys(aboutScript) as StatGroup[]).some(hasAny) && (
          <div>
            <ScriptParts app={app} session={session} isOn={isOn} hasAny={hasAny} />
          </div>
        )}
      </div>
    </div>
  );
}
