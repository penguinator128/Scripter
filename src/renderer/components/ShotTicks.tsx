import type { CSSProperties } from 'react';
import { shotsByScene, wordsInCell } from '../../shared/print/shots';
import type { Scene } from '../../shared/script/scenes';
import type { Column } from '../../shared/script/shot-list';
import { type Shot, tickShot } from '../../shared/script/shots';
import type { App } from '../app';
import { pictureUrl } from '../pictures';
import type { Session } from '../session';
import { changeShotList } from '../shots';
import { formatCount } from './format';
import { Icon } from './Icon';
import { ShotLink } from './shot-parts';

/** These have a place of their own on each shot. */
const ownPlace = new Set(['scene', 'description', 'dialogue', 'notes', 'frame', 'image']);

/** The shot list on a phone: big ticks for shots as you film them, scene by scene. Tapping one opens everything about it. */
export function ShotTicks({ app, session, shots, scenes, columns, onMenu }: {
  app: App; session: Session; shots: Shot[]; scenes: Scene[]; columns: Column[]; onMenu: (menu: { x: number; y: number; shot: string }) => void;
}) {
  const short = columns.filter(({ key, kind }) => !ownPlace.has(key) && kind !== 'tick' && kind !== 'picture');
  const has = (key: string) => columns.some((column) => column.key === key);
  return (
    <div className="phone-list shot-ticks">
      {shotsByScene(shots, scenes).map(({ name, shots }) => (
        <section key={shots[0]!.id} aria-label={name}>
          <header>
            <h4>{name}</h4>
            <small className="quiet">
              {shots.every(({ isDone }) => isDone) ? 'All done' : `${formatCount(shots.filter(({ isDone }) => !isDone).length, 'shot')} to go`}
            </small>
          </header>
          <ul>
            {shots.map((shot) => {
              const { id, number, isDone, colour, cells } = shot;
              const details = short.map((column) => wordsInCell(shot, column)).filter((words) => words.trim());
              const said = has('dialogue') ? wordsInCell(shot, { key: 'dialogue', kind: 'dialogue' }) : '';
              return (
                <li
                  key={id}
                  data-shot={id}
                  className={isDone ? 'done' : undefined}
                  style={{ '--shot': colour } as CSSProperties}
                  onContextMenu={(event) => {
                    event.preventDefault();
                    onMenu({ x: event.clientX, y: event.clientY, shot: id });
                  }}
                >
                  <label>
                    <input
                      type="checkbox"
                      aria-label={`Shot ${number} done`}
                      checked={isDone}
                      onChange={({ target }) => changeShotList(session, (list, shots) => tickShot(list, shots, id, target.checked))}
                    />
                  </label>
                  <button className="plain" aria-label={`Shot ${number}`} onClick={() => app.inspect({ kind: 'shot', id })}>
                    <b className="shot-number">{number}</b>
                    <span className="about">
                      <span className={cells.description.trim() ? undefined : 'quiet'}>{cells.description.trim() || 'No description yet'}</span>
                      {details.length > 0 && <small>{details.join(' · ')}</small>}
                      {said && <small className="said">{said}</small>}
                      {has('notes') && cells.notes.trim() && <small>{cells.notes.trim()}</small>}
                    </span>
                    {cells.frame && <img src={pictureUrl(cells.frame)} alt="" />}
                  </button>
                  <button
                    className="tiny"
                    aria-label={`More for shot ${number}`}
                    aria-haspopup="menu"
                    onClick={({ currentTarget }) => {
                      const { left, bottom } = currentTarget.getBoundingClientRect();
                      onMenu({ x: left, y: bottom, shot: id });
                    }}
                  >
                    <Icon name="more" />
                  </button>
                  <ShotLink session={session} shot={shot} />
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
