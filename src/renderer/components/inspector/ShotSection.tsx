import { type CSSProperties, memo } from 'react';
import { isOwnColumn, type ShotColumn, shotColours, shotFields } from '../../../shared/script/shot-list';
import { colourShot, placeShot, type Shot, tickShot } from '../../../shared/script/shots';
import { moveEnds } from '../../editor/shot-commands';
import { changeShotList, goToShot, placeHere } from '../../shots';
import { tip } from '../controls';
import { formatCount } from '../format';
import { Icon } from '../Icon';
import { ShotBox, ShotLink, useShots } from '../shot-parts';
import type { PartProps } from './Inspector';
import { Section } from './Section';

/** These have a place of their own here. The rest go side by side. */
const apart: ShotColumn[] = ['description', 'dialogue', 'notes', 'frame', 'image'];

/** Every detail of one shot. It's the same shot as in the shot list and storyboard, so changing one changes them all. */
export const ShotSection = memo(function ShotSection({ app, session, shot }: PartProps & { shot: Shot }) {
  const { columns, choices, scenes } = useShots({ app, session });
  const { id, cells, number, isDone, colour } = shot;
  const box = (key: ShotColumn, rows?: number) => (
    <ShotBox
      app={app}
      session={session}
      shot={shot}
      column={columns.find((column) => column.key === key)!}
      choices={choices}
      scenes={scenes}
      rows={rows}
    />
  );
  // Less common details only take up room here once you use them.
  const others = columns.filter(
    ({ key, isShown }) => !apart.includes(key) && (isShown || cells[key] || (!isOwnColumn(key) && !shotFields[key].isExtra)),
  );
  return (
    <Section app={app} name="shot" title={`Shot ${number}`}>
      <label className="tick">
        <input
          type="checkbox"
          checked={isDone}
          onChange={({ target }) => changeShotList(session, (list, shots) => tickShot(list, shots, id, target.checked))}
        />
        Done
      </label>
      {box('description', 2)}
      <ShotLink session={session} shot={shot} />
      {box('dialogue')}
      <ShotPlace app={app} session={session} shot={shot} />
      <div className="pairs">
        {others.map(
          ({ key, kind }) =>
            kind !== 'picture' && (
              <div key={key} data-kind={kind}>
                {box(key)}
              </div>
            ),
        )}
      </div>
      {box('notes', 2)}
      {box('frame')}
      {box('image')}
      {others.map(({ key, kind }) => kind === 'picture' && <div key={key}>{box(key)}</div>)}
      <fieldset>
        <legend>Colour</legend>
        <div className="swatches">
          {Object.entries(shotColours).map(([name, value]) => (
            <button
              key={value}
              className="swatch"
              style={{ '--label': value } as CSSProperties}
              aria-pressed={value === colour}
              aria-label={name}
              data-tip={name}
              onClick={() => changeShotList(session, (list, shots) => colourShot(list, shots, id, value))}
            />
          ))}
        </div>
      </fieldset>
      <div className="answers">
        <button className="link" onClick={() => app.showPanel('shots')}>
          Open the Shot List
        </button>
        <button className="link" onClick={() => app.showPanel('storyboard')}>
          Open the Storyboard
        </button>
      </div>
    </Section>
  );
});

/** Which lines it's beside. The buttons do the same as dragging either end of its marker. */
function ShotPlace({ app, session, shot }: PartProps & { shot: Shot }) {
  const { id, place, isOmitted } = shot;
  if (isOmitted) return null;
  if (!place) {
    return (
      <button
        {...tip('Put It in the Script', 'It goes beside the line you last clicked. You can drag it anywhere after.')}
        onClick={() => placeHere(app, session, id)}
      >
        Put It Beside Your Line
      </button>
    );
  }
  const { doc } = session.editor;
  const end = (name: string, which: 'first' | 'last') => (
    <span className="stepper" role="group" aria-label={name}>
      {name}
      {([-1, 1] as const).map((by) => {
        const covers = moveEnds(doc, place, { [which]: by });
        return (
          <button
            key={by}
            className="tool"
            aria-label={`${name} a line ${by < 0 ? 'earlier' : 'later'}`}
            data-tip={`${name} a line ${by < 0 ? 'earlier' : 'later'}`}
            disabled={!covers}
            onClick={() => covers && changeShotList(session, (list, shots) => placeShot(list, shots, id, covers))}
          >
            <Icon name={by < 0 ? 'up' : 'down'} />
          </button>
        );
      })}
    </span>
  );
  return (
    <div className="shot-place">
      <button className="link" data-tip="Go to it in the script" onClick={() => goToShot(app, session, id)}>
        Covers {formatCount(place.lines, 'line')}
      </button>
      {end('Starts', 'first')}
      {end('Ends', 'last')}
    </div>
  );
}
