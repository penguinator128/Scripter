import { angleChoices, movementChoices, sizeChoices } from '../../../shared/cleanup/shot-words';
import { type ShotColumn, shotColumns } from '../../../shared/script/shot-list';
import { changeCell, settleUpdate, type Shot, tickShot } from '../../../shared/script/shots';
import { PictureBox } from '../PictureBox';
import { ShotLink, useShots } from '../shot-parts';
import { TextBox } from '../TextBox';
import type { PartProps } from './Inspector';
import { Section } from './Section';

const short: { key: ShotColumn; choices?: string[] }[] = [
  { key: 'size', choices: sizeChoices.map(({ short }) => short) },
  { key: 'angle', choices: angleChoices },
  { key: 'movement', choices: movementChoices },
  { key: 'lens' },
  { key: 'audio' },
  { key: 'equipment' },
  { key: 'location' },
  { key: 'cast' },
  { key: 'time' },
  { key: 'status' },
];

/** Every detail of one shot. It's the same shot as in the shot list, so changing one changes both. */
export function ShotSection({ app, session, shot }: PartProps & { shot: Shot }) {
  const { change } = useShots(session);
  const box = (key: ShotColumn, more: { choices?: string[]; isShort?: boolean; rows?: number }) => (
    <TextBox
      label={shotColumns[key]}
      value={shot.cells[key]}
      session={session}
      onChange={(value) => change((now, all) => changeCell(now, all, shot.id, key, value))}
      {...more}
    />
  );
  return (
    <Section app={app} name="shot" title={`Shot ${shot.number}`}>
      <label className="tick">
        <input
          type="checkbox"
          checked={shot.isDone}
          onChange={(event) => change((now, all) => tickShot(now, all, shot.id, event.target.checked))}
        />
        Done
      </label>
      {box('description', { rows: 2 })}
      <ShotLink shot={shot} onSettle={(takeScript) => change((now, all) => settleUpdate(now, all, shot.id, takeScript))} />
      <div className="pairs">
        {short.map(({ key, choices }) => (
          <div key={key}>{box(key, { isShort: true, choices })}</div>
        ))}
      </div>
      {box('notes', { rows: 2 })}
      <h4>Picture</h4>
      <PictureBox
        picture={shot.cells.image}
        alt={`Reference for shot ${shot.number}`}
        onChange={(name) => change((now, all) => changeCell(now, all, shot.id, 'image', name))}
      />
      <button className="link" onClick={() => app.showPanel('shots')}>
        Open the Shot List
      </button>
    </Section>
  );
}
