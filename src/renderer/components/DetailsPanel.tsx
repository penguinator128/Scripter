import { useId } from 'react';
import { formatEighths } from '../../shared/script/layout';
import type { Scene } from '../../shared/script/scenes';
import { labelColours, type SceneInfo, type Status, statuses } from '../../shared/script/schema';
import type { App } from '../app';
import { changeSceneInfo } from '../editor/scene-commands';
import type { Session } from '../session';
import { useStore } from '../store';
import { formatCount } from './format';
import { startingTags, TagBox } from './TagBox';
import { TextBox } from './TextBox';

export function DetailsPanel({ app, session }: { app: App; session: Session }) {
  const { scene } = useStore(session.editor.snapshot);
  if (scene) return <SceneDetails key={scene.id} scene={scene} session={session} />;
  return (
    <div className="empty">
      <p>Details about each scene go here, such as a synopsis, a status and a colour label.</p>
      <button onClick={() => app.run('add-scene', 'button')}>Add a Scene</button>
    </div>
  );
}

function SceneDetails({ scene, session }: { scene: Scene; session: Session }) {
  const { editor } = session;
  const { layout, settings, scenes } = useStore(editor.snapshot);
  const { info } = scene;
  const length = layout.scenes.get(scene.id);
  const change = (part: Partial<SceneInfo>) => editor.apply(changeSceneInfo(editor.state, scene.id, part));
  const statusId = useId();

  return (
    <div className="details">
      <h3>
        {scene.number}. {scene.heading || 'Untitled scene'}
      </h3>
      <p className="quiet">
        {scene.omitted
          ? 'Omitted. It keeps its number, and you can restore it at any time.'
          : length && `Page ${length.page}, ${formatEighths(length.eighths)} of a page`}
      </p>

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

      <h4>Tags</h4>
      <TagBox
        tags={info.tags}
        noticed={scene.noticed}
        known={[...new Set([...startingTags, ...scenes.flatMap((one) => one.info.tags)])]}
        onChange={(tags) => change({ tags })}
      />

      <fieldset>
        <legend>Label</legend>
        <div className="swatches">
          <button aria-pressed={!info.label} data-tip="No label" onClick={() => change({ label: null })}>
            None
          </button>
          {labelColours.map((label) => (
            <button
              key={label}
              className="swatch"
              data-label={label}
              aria-pressed={info.label === label}
              aria-label={settings.labelNames[label] || label}
              data-tip={settings.labelNames[label] || label}
              onClick={() => change({ label })}
            />
          ))}
        </div>
        {info.label && (
          <TextBox
            key={info.label}
            label="Label name"
            placeholder={`Name the ${info.label} label`}
            value={settings.labelNames[info.label] ?? ''}
            session={session}
            isShort
            onChange={(name) =>
              editor.changeSettings({ labelNames: { ...settings.labelNames, [info.label!]: name } })
            }
          />
        )}
      </fieldset>

      <h4>Characters</h4>
      {scene.characters.length === 0 ? (
        <p className="quiet">Nobody speaks in this scene yet.</p>
      ) : (
        <p>{scene.characters.join(', ')}</p>
      )}
      <p className="quiet">{formatCount(scene.characters.length, 'speaking character')}</p>
    </div>
  );
}
