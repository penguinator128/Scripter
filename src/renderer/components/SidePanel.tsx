import { useDeferredValue, useEffect, useId, useMemo, useRef } from 'react';
import { checkFormatting } from '../../shared/script/checks';
import { formatEighths } from '../../shared/script/layout';
import type { Scene } from '../../shared/script/scenes';
import { labelColours, type SceneInfo, type Status, statuses } from '../../shared/script/schema';
import type { App } from '../app';
import { changeSceneInfo } from '../editor/scene-commands';
import type { Session } from '../session';
import { useStore } from '../store';
import { formatCount } from './format';

export function SidePanel({ app, session }: { app: App; session: Session }) {
  const { doc, scene } = useStore(session.editor.snapshot);
  const tab = useStore(app.sideTab);
  const checkedDoc = useDeferredValue(doc);
  const problems = useMemo(() => checkFormatting(checkedDoc), [checkedDoc]);
  return (
    <section className="panel side" aria-label={tab === 'details' ? 'Details' : 'Formatting check'}>
      <header>
        <button aria-pressed={tab === 'details'} title="About this scene" onClick={() => app.sideTab.set('details')}>
          Details
        </button>
        <button
          aria-pressed={tab === 'formatting'}
          title="Layout slips, such as a character with no dialogue"
          onClick={() => app.sideTab.set('formatting')}
        >
          Formatting{problems.length > 0 && ` (${problems.length})`}
        </button>
      </header>
      {tab === 'details' ? (
        scene ? (
          <SceneDetails key={scene.id} scene={scene} session={session} />
        ) : (
          <div className="empty">
            <p>Details about each scene go here, such as a synopsis, notes and a colour label.</p>
            <button onClick={() => app.run('add-scene', 'button')}>Add a Scene</button>
          </div>
        )
      ) : problems.length === 0 ? (
        <p className="empty">Nothing to fix. This lists layout slips, such as an empty line or a character with no dialogue.</p>
      ) : (
        <ol className="problems">
          {problems.map(({ id, message }, index) => (
            <li key={`${id}${message}`}>
              <button
                title="Go to this line"
                onClick={() => {
                  session.editor.showLine(id);
                  session.editor.focus();
                }}
              >
                {index + 1}. {message}
              </button>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

function SceneDetails({ scene, session }: { scene: Scene; session: Session }) {
  const { editor } = session;
  const { layout, settings } = useStore(editor.snapshot);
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

      <fieldset>
        <legend>Label</legend>
        <div className="swatches">
          <button aria-pressed={!info.label} title="No label" onClick={() => change({ label: null })}>
            None
          </button>
          {labelColours.map((label) => (
            <button
              key={label}
              className="swatch"
              data-label={label}
              aria-pressed={info.label === label}
              aria-label={settings.labelNames[label] || label}
              title={settings.labelNames[label] || label}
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

      <TextBox label="Notes" value={info.notes} session={session} onChange={(notes) => change({ notes })} />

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

/** A text box that passes on what you typed when you pause or leave it, as one step to undo. */
function TextBox(props: {
  label: string;
  value: string;
  placeholder?: string;
  isShort?: boolean;
  session: Session;
  onChange: (value: string) => void;
}) {
  const { label, value, placeholder, isShort, session, onChange } = props;
  const id = useId();
  const box = useRef<HTMLInputElement & HTMLTextAreaElement>(null);
  const change = useRef(onChange);
  const passedOn = useRef(value);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  change.current = onChange;

  // Follows changes made elsewhere, such as Undo, without touching anything you're typing.
  useEffect(() => {
    if (value === passedOn.current) return;
    passedOn.current = value;
    box.current!.value = value;
  }, [value]);

  useEffect(() => {
    const element = box.current!;
    const finish = () => {
      clearTimeout(timer.current);
      if (element.value === passedOn.current) return;
      passedOn.current = element.value;
      change.current(element.value);
    };
    const wait = () => {
      clearTimeout(timer.current);
      timer.current = setTimeout(finish, 700);
    };
    element.addEventListener('input', wait);
    element.addEventListener('blur', finish);
    session.unfinished.add(finish);
    return () => {
      element.removeEventListener('input', wait);
      element.removeEventListener('blur', finish);
      session.unfinished.delete(finish);
      finish();
    };
  }, [session]);

  // The box keeps its own text, so its own Undo works the way it does everywhere else.
  const shared = { ref: box, id, placeholder, defaultValue: value };
  return (
    <>
      <label htmlFor={id}>{label}</label>
      {isShort ? <input type="text" {...shared} /> : <textarea rows={4} {...shared} />}
    </>
  );
}
