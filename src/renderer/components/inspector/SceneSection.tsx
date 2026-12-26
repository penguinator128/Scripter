import { memo, useId } from 'react';
import { castOf } from '../../../shared/script/cast';
import { formatEighths } from '../../../shared/script/layout';
import { parseHeading, type Scene } from '../../../shared/script/scenes';
import { type SceneInfo, type Status, statuses } from '../../../shared/script/schema';
import { changeSceneInfo } from '../../editor/scene-commands';
import { goToShot, openShot } from '../../shots';
import { useStore } from '../../store';
import { formatCount, formatShortTime } from '../format';
import { useCast } from '../people-parts';
import { useShots } from '../shot-parts';
import { StorylineChips } from '../storyline-parts';
import { startingTags, TagBox } from '../TagBox';
import { TextBox } from '../TextBox';
import { ColourPicker } from './ColourPicker';
import type { PartProps } from './Inspector';
import { SceneItems } from './ItemSection';
import { PersonChips } from './PeopleSections';
import { Facts, Section } from './Section';

export const SceneSection = memo(function SceneSection({ app, session, scene }: PartProps & { scene: Scene }) {
  const { editor } = session;
  const { layout } = useStore(editor.settled);
  const { settings, scenes, cast } = useCast(session);
  const { shots } = useShots({ app, session });
  const { info } = scene;
  const length = layout.scenes.get(scene.id);
  const { time } = parseHeading(scene.heading);
  const here = shots.filter(({ sceneId }) => sceneId === scene.id);
  const change = (part: Partial<SceneInfo>) => editor.apply(changeSceneInfo(editor.state, scene.id, part));
  const statusId = useId();
  const people = castOf(cast, scene);

  return (
    <Section app={app} name="scene" title="Scene">
      <h3>
        {scene.number}. {scene.heading || 'Untitled scene'}
      </h3>
      <p className="quiet">
        {scene.omitted
          ? 'Omitted. It keeps its number, and you can restore it at any time.'
          : length && `Page ${length.page}, ${formatEighths(length.eighths)} of a page`}
      </p>
      <Facts
        facts={[
          [
            'Location',
            scene.location && (
              <button className="link" onClick={() => app.inspect({ kind: 'location', name: scene.location })}>
                {scene.location}
              </button>
            ),
          ],
          ['Time of day', time],
          ['Runs for', !scene.omitted && length ? `About ${formatShortTime(length.eighths / 8)}` : ''],
        ]}
      />

      <TextBox label="Synopsis" value={info.synopsis} session={session} onChange={(synopsis) => change({ synopsis })} />

      <label htmlFor={statusId}>Status</label>
      <select
        id={statusId}
        value={info.status ?? ''}
        onChange={(event) => change({ status: (event.target.value || null) as Status | null })}
      >
        <option value="">None</option>
        {statuses.map((status) => (
          <option key={status}>{status}</option>
        ))}
      </select>

      <h4>Storylines</h4>
      <StorylineChips app={app} session={session} value={info.storylines} onChange={(storylines) => change({ storylines })} />

      <h4>Tags</h4>
      <TagBox
        tags={info.tags}
        noticed={scene.noticed}
        known={[...new Set([...startingTags, ...scenes.flatMap((one) => one.info.tags)])]}
        onChange={(tags) => change({ tags })}
      />

      <ColourPicker session={session} colour={info.label} onChange={(label) => change({ label })} />
      {info.label && (
        <TextBox
          key={info.label}
          label="Label name"
          placeholder={`Name the ${info.label} label`}
          value={settings.labelNames[info.label] ?? ''}
          session={session}
          isShort
          onChange={(name) => editor.changeSettings({ labelNames: { ...settings.labelNames, [info.label!]: name } })}
        />
      )}

      <h4>Characters</h4>
      {people.length === 0 ? <p className="quiet">Nobody’s in this scene yet.</p> : <PersonChips app={app} people={people} />}

      <SceneItems app={app} session={session} scene={scene} />

      <h4>Shots</h4>
      {here.length === 0 ? (
        <p className="quiet">Shots you write or place in this scene are listed here.</p>
      ) : (
        <>
          <ol className="jump-list">
            {here.map((shot) => (
              <li key={shot.id}>
                <button
                  data-tip={shot.place ? 'Go to this shot' : 'See this shot'}
                  onClick={() => (shot.place ? goToShot(app, session, shot.id) : openShot(app, session, shot.id))}
                >
                  <span className="quiet">{shot.number}. </span>
                  {shot.cells.description || 'No description yet'}
                  {shot.cells.size && <span className="quiet"> {shot.cells.size}</span>}
                </button>
              </li>
            ))}
          </ol>
          <p className="quiet">
            {here.filter(({ isDone }) => isDone).length} of {formatCount(here.length, 'shot')} done
          </p>
        </>
      )}
    </Section>
  );
});
