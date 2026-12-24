import { useState } from 'react';
import { newId } from '../../shared/id';
import { type Column, isOwnColumn, type OwnKind, ownKinds, shotFields, type ShotColumn } from '../../shared/script/shot-list';
import type { App } from '../app';
import type { Session } from '../session';
import { changeColumns } from '../shots';
import { Dialog } from './Dialog';

const kindHints: Record<OwnKind, string> = {
  text: 'Anything you’d like to write.',
  number: 'Only a number.',
  choice: 'One of a few choices. You can always write your own.',
  tick: 'On or off.',
  time: 'Added up at the bottom, such as 20 min or 1 h 30.',
  picture: 'A photo or drawing for each shot.',
};

/** One on each line, without any repeats. */
function readChoices(text: string): string[] {
  const lines = text.split('\n').map((line) => line.trim()).filter(Boolean);
  return lines.filter((line, index) => lines.findIndex((one) => one.toLowerCase() === line.toLowerCase()) === index);
}

/** Adds a column to the shot list, or changes the name and choices of one that's there. */
export function ColumnDialog({ app, session, column, onClose }: { app: App; session: Session; column?: Column; onClose: () => void }) {
  const { shotChoices } = app.preferences.value;
  const key = column?.key;
  const field = key && !isOwnColumn(key) ? key : null;
  const added = (field ? shotChoices[field] : column?.choices) ?? [];
  const [name, setName] = useState(column?.name ?? '');
  const [kind, setKind] = useState((column?.kind ?? 'text') as OwnKind);
  const [choices, setChoices] = useState(added.join('\n'));
  const usual = field ? (shotFields[field].choices ?? []) : [];

  const finish = () => {
    const list = readChoices(choices);
    const title = name.trim() || column?.usualName || 'Untitled';
    if (field && kind === 'choice') app.changePreferences({ shotChoices: { ...shotChoices, [field]: list } });
    changeColumns(session, (columns) => {
      if (key) return columns.map((one) => (one.key === key ? { ...one, name: title, ...(!field && { choices: list }) } : one));
      const made = { key: `own-${newId()}` as ShotColumn, width: 120, isShown: true, name: title, usualName: title, kind, choices: list, isOwn: true };
      return [...columns, made];
    });
    onClose();
  };

  return (
    <Dialog title={column ? 'Change Column' : 'New Column'} className="small" onClose={onClose}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          finish();
        }}
      >
        <label className="field">
          Name
          <input
            type="text"
            value={name}
            placeholder={column?.usualName}
            autoFocus
            onFocus={(event) => event.target.select()}
            onChange={(event) => setName(event.target.value)}
          />
        </label>
        {!column && (
          <label className="field">
            What goes in it
            <select value={kind} onChange={(event) => setKind(event.target.value as OwnKind)}>
              {Object.entries(ownKinds).map(([value, name]) => (
                <option key={value} value={value}>
                  {name}
                </option>
              ))}
            </select>
            <small className="quiet">{kindHints[kind]}</small>
          </label>
        )}
        {kind === 'choice' && (
          <label className="field">
            {field ? 'Your own choices, one on each line' : 'Choices, one on each line'}
            <textarea rows={5} value={choices} onChange={(event) => setChoices(event.target.value)} />
            {usual.length > 0 && <small className="quiet">It also has {usual.map(({ value }) => value).join(', ')}.</small>}
          </label>
        )}
        <footer>
          <button type="button" onClick={onClose}>
            Cancel
          </button>
          <button className="main" disabled={!column && !name.trim()}>
            {column ? 'Done' : 'Add Column'}
          </button>
        </footer>
      </form>
    </Dialog>
  );
}
