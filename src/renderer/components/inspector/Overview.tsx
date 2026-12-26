import { useDeferredValue, useMemo } from 'react';
import { formatEighths, pagesUsed } from '../../../shared/script/layout';
import { count, type Scene } from '../../../shared/script/scenes';
import { statuses } from '../../../shared/script/schema';
import { track } from '../../../shared/script/tracker';
import { useStore } from '../../store';
import { formatCount, formatRunningTime } from '../format';
import { useProblems } from '../ProblemRow';
import { useShots } from '../shot-parts';
import type { PartProps } from './Inspector';
import { Facts, Section } from './Section';

/** The biggest parts. Everybody's in the Stats panel. */
const mostRoles = 5;

/** The whole script at a glance, for when you haven't clicked anything in particular. */
export function Overview({ app, session }: PartProps) {
  const { doc, scenes, layout } = useDeferredValue(useStore(session.editor.snapshot));
  const { shots } = useShots({ app, session });
  const problems = useProblems(app, session);
  const { characters, locations } = useMemo(() => track(doc, scenes), [doc, scenes]);
  const { words } = useMemo(() => count(doc), [doc]);
  const kept = scenes.filter(({ omitted }) => !omitted);
  const lengthOf = (scene: Scene) => layout.scenes.get(scene.id)?.eighths ?? 0;
  const longest = kept.reduce<Scene | null>((best, scene) => (!best || lengthOf(scene) > lengthOf(best) ? scene : best), null);
  const roles = [...characters].sort((a, b) => b.speeches - a.speeches).slice(0, mostRoles);
  const stages = statuses
    .map((status) => [status, kept.filter(({ info }) => info.status === status).length] as const)
    .filter(([, scenesHere]) => scenesHere > 0);

  return (
    <Section app={app} name="script" title="Script">
      <Facts
        facts={[
          ['Pages', layout.pageCount.toLocaleString('en-AU')],
          ['Runs for', `About ${formatRunningTime(pagesUsed(layout))}`],
          ['Words', words.toLocaleString('en-AU')],
          ['Scenes', kept.length.toLocaleString('en-AU')],
          ['Characters', characters.length.toLocaleString('en-AU')],
          ['Locations', locations.length.toLocaleString('en-AU')],
          ['Shots', shots.length > 0 ? `${shots.filter(({ isDone }) => isDone).length} of ${shots.length} done` : ''],
        ]}
      />
      {scenes.length === 0 && (
        <>
          <p className="quiet">Pick a line, a scene or anything else to see all about it here.</p>
          <button onClick={() => app.run('add-scene', 'button')}>Add a Scene</button>
        </>
      )}
      {stages.length > 0 && (
        <>
          <h4>Where scenes are up to</h4>
          <p>{stages.map(([status, scenesHere]) => `${status} ${scenesHere}`).join(' · ')}</p>
        </>
      )}
      {longest && kept.length > 1 && (
        <>
          <h4>Longest scene</h4>
          <button className="link" onClick={() => app.goToScene(longest.id)}>
            {longest.number}. {longest.heading || 'Untitled scene'}
          </button>
          <p className="quiet">{formatEighths(lengthOf(longest))} pages</p>
        </>
      )}
      {roles.length > 0 && (
        <>
          <h4>Biggest roles</h4>
          <ul className="jump-list">
            {roles.map(({ name, speeches }) => (
              <li key={name}>
                <button onClick={() => app.inspect({ kind: 'character', name })}>
                  {name} <span className="quiet">{formatCount(speeches, 'speech', 'speeches')}</span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      {scenes.length > 0 && (
        <>
          <h4>Checks</h4>
          {problems.length === 0 ? (
            <p className="quiet">Nothing to look at right now.</p>
          ) : (
            <button className="link" onClick={() => app.showPanel('checks')}>
              {formatCount(problems.length, 'thing')} you might like to look at
            </button>
          )}
        </>
      )}
    </Section>
  );
}
