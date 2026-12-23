import { type PointerEvent, useMemo, useRef, useState } from 'react';
import { newId } from '../../shared/script/schema';
import { type ShotColumn, type ShotColumnSetting, shotColumns, type ShotList } from '../../shared/script/shot-list';
import {
  addShot, changeCell, duplicateShot, gatherShots, lockShots, moveShot, newShot, removeShot, settleUpdate, type Shot, tickShot, useScriptOrder,
} from '../../shared/script/shots';
import type { App } from '../app';
import type { Session } from '../session';
import { useStore } from '../store';
import { pictureUrl } from '../pictures';
import { readPicture } from '../title-art';
import { formatCount } from './format';
import { Icon } from './Icon';
import { PopupMenu } from './PopupMenu';
import { TextBox } from './TextBox';

type Menu = { x: number; y: number; id: string | null };

/** Every shot you've written, as a table you can fill in. */
export function ShotsPanel({ app, session }: { app: App; session: Session }) {
  const { editor } = session;
  const { doc, scenes, settings } = useStore(editor.snapshot);
  const { shotList: list } = settings;
  const shots = useMemo(() => gatherShots(doc, scenes, list), [doc, scenes, list]);
  const [menu, setMenu] = useState<Menu | null>(null);
  const [dragged, setDragged] = useState<string | null>(null);
  const [target, setTarget] = useState<string | null>(null);
  const columns = list.columns.filter(({ isShown }) => isShown);

  // Always starts from what's there now, because a box can pass its words on as another one opens.
  const change = (make: (list: ShotList, shots: Shot[]) => ShotList) => {
    const { doc, scenes, settings } = editor.snapshot.value;
    const next = make(settings.shotList, gatherShots(doc, scenes, settings.shotList));
    if (next !== settings.shotList) editor.changeSettings({ shotList: next });
  };
  const changeColumns = (make: (columns: ShotColumnSetting[]) => ShotColumnSetting[]) =>
    change((now) => ({ ...now, columns: make(now.columns) }));
  const add = (index: number) => change((now, all) => addShot(now, all, newShot(newId()), index));
  const indexOf = (id: string) => shots.findIndex((shot) => shot.id === id);

  const addChoices = (id: string) => {
    const shot = shots[indexOf(id)];
    return [
      ...(shot?.line ? [{ name: 'Go to It in the Script', run: () => app.goToLine(shot.line!) }] : []),
      { name: 'Add a Shot Above', separate: true, run: () => add(indexOf(id)) },
      { name: 'Add a Shot Below', run: () => add(indexOf(id) + 1) },
      { name: 'Duplicate', run: () => change((now, all) => duplicateShot(now, all, id, newId())) },
      { name: 'Remove from the List', separate: true, run: () => change((now) => removeShot(now, id)) },
    ];
  };

  return (
    <div className="shots">
      <header>
        <button className="tool with-text" data-tip="Add a shot of your own at the end" onClick={() => add(shots.length)}>
          <Icon name="add" />
          Add Shot
        </button>
        <button
          className="tool with-text"
          aria-haspopup="menu"
          onClick={(event) => {
            const { left, bottom } = event.currentTarget.getBoundingClientRect();
            setMenu({ x: left, y: bottom + 2, id: null });
          }}
        >
          Columns ▾
        </button>
        <button
          className="tool with-text"
          aria-pressed={list.isLocked}
          data-tip="Keep every shot’s number. New ones become 2A, 2B and so on."
          onClick={() => change((now, all) => lockShots(now, all, !now.isLocked))}
        >
          <Icon name={list.isLocked ? 'lock' : 'unlock'} />
          Lock Numbers
        </button>
        {list.isOrdered && (
          <button className="tool with-text" onClick={() => change(useScriptOrder)}>
            Use Script Order
          </button>
        )}
        {list.removed.length > 0 && (
          <button className="tool with-text" onClick={() => change((now) => ({ ...now, removed: [] }))}>
            Put Back {formatCount(list.removed.length, 'Removed Shot')}
          </button>
        )}
        <span className="quiet">
          {shots.filter(({ isDone }) => isDone).length} of {formatCount(shots.length, 'shot')} done
        </span>
      </header>
      {shots.length === 0 ? (
        <p className="empty">
          Shots you write in the script are listed here by themselves. Mark a line as a Shot, or add one here.
        </p>
      ) : (
        <div className="shot-table">
          <table style={{ width: columns.reduce((total, { width }) => total + width, 84) }}>
            <colgroup>
              <col style={{ width: 28 }} />
              <col style={{ width: 56 }} />
              {columns.map(({ key, width }) => (
                <col key={key} style={{ width }} />
              ))}
            </colgroup>
            <thead>
              <tr>
                <th aria-label="Done" />
                <th>Shot</th>
                {columns.map((column) => (
                  <ColumnHeader key={column.key} column={column} onChange={changeColumns} />
                ))}
              </tr>
            </thead>
            <tbody>
              {shots.map((shot) => (
                <tr
                  key={shot.id}
                  className={[shot.isDone && 'done', dragged === shot.id && 'dragged', target === shot.id && 'drop-row']
                    .filter(Boolean)
                    .join(' ')}
                  onDragOver={(event) => {
                    if (!dragged) return;
                    event.preventDefault();
                    setTarget(shot.id);
                  }}
                  onDrop={(event) => {
                    event.preventDefault();
                    if (!dragged) return;
                    const { top, height } = event.currentTarget.getBoundingClientRect();
                    const isTop = event.clientY < top + height / 2;
                    const before = isTop ? shot.id : (shots[indexOf(shot.id) + 1]?.id ?? null);
                    change((now, all) => moveShot(now, all, dragged, before));
                  }}
                  onContextMenu={(event) => {
                    event.preventDefault();
                    setMenu({ x: event.clientX, y: event.clientY, id: shot.id });
                  }}
                >
                  <td>
                    <input
                      type="checkbox"
                      aria-label={`Shot ${shot.number} done`}
                      checked={shot.isDone}
                      onChange={(event) => change((now, all) => tickShot(now, all, shot.id, event.target.checked))}
                    />
                  </td>
                  <td>
                    <button
                      className="shot-number"
                      draggable
                      aria-label={`Shot ${shot.number}`}
                      data-tip="Drag to move. Click for more."
                      onDragStart={(event) => {
                        event.dataTransfer.effectAllowed = 'move';
                        event.dataTransfer.setData('text/plain', '');
                        setTimeout(() => setDragged(shot.id));
                      }}
                      onDragEnd={() => {
                        setDragged(null);
                        setTarget(null);
                      }}
                      onClick={(event) => {
                        const { left, bottom } = event.currentTarget.getBoundingClientRect();
                        setMenu({ x: left, y: bottom, id: shot.id });
                      }}
                    >
                      {shot.number}
                    </button>
                  </td>
                  {columns.map(({ key }) => (
                    <td key={key}>
                      {key === 'image' ? (
                        <Picture shot={shot} onChange={(name) => change((now, all) => changeCell(now, all, shot.id, 'image', name))} />
                      ) : (
                        <TextBox
                          label={`${shotColumns[key]}, shot ${shot.number}`}
                          isCell
                          value={shot.cells[key]}
                          session={session}
                          onChange={(value) => change((now, all) => changeCell(now, all, shot.id, key, value))}
                        />
                      )}
                      {key === 'description' && (
                        <Link shot={shot} onSettle={(takeScript) => change((now, all) => settleUpdate(now, all, shot.id, takeScript))} />
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {menu && (
        <PopupMenu
          label={menu.id ? 'Shot' : 'Columns'}
          x={menu.x}
          y={menu.y}
          onClose={() => setMenu(null)}
          choices={
            menu.id
              ? addChoices(menu.id)
              : list.columns.map(({ key, isShown }) => ({
                  name: `${isShown ? '✓' : '\u2003'} ${shotColumns[key]}`,
                  run: () => changeColumns((all) => all.map((one) => (one.key === key ? { ...one, isShown: !isShown } : one))),
                }))
          }
        />
      )}
    </div>
  );
}

/** Says how a shot is linked to the script, and asks before the script replaces anything of yours. */
function Link({ shot, onSettle }: { shot: Shot; onSettle: (takeScript: boolean) => void }) {
  if (shot.hasUpdate) {
    return (
      <div className="shot-update">
        <strong>Update available</strong>
        <p>
          <span className="quiet">Was</span> {shot.seen}
        </p>
        <p>
          <span className="quiet">Now</span> {shot.written.description}
        </p>
        <button onClick={() => onSettle(true)}>Use the Script</button>
        <button onClick={() => onSettle(false)}>Keep Mine</button>
      </div>
    );
  }
  if (shot.isOwn) return <small className="quiet">Not linked to the script</small>;
  return shot.isGone ? <small className="quiet">No longer in the script</small> : null;
}

function ColumnHeader(props: {
  column: ShotColumnSetting;
  onChange: (make: (columns: ShotColumnSetting[]) => ShotColumnSetting[]) => void;
}) {
  const { column, onChange } = props;
  const header = useRef<HTMLTableCellElement>(null);
  const start = useRef<{ at: number; width: number } | null>(null);
  const widthAt = (event: PointerEvent) => Math.max(50, Math.round(start.current!.width + event.clientX - start.current!.at));
  return (
    <th
      ref={header}
      draggable
      data-tip="Drag to move this column"
      onDragStart={(event) => {
        if (start.current) return event.preventDefault();
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData('text/x-column', column.key);
      }}
      onDragOver={(event) => {
        if (event.dataTransfer.types.includes('text/x-column')) event.preventDefault();
      }}
      onDrop={(event) => {
        const key = event.dataTransfer.getData('text/x-column') as ShotColumn;
        if (!key || key === column.key) return;
        event.preventDefault();
        onChange((all) => {
          const moved = all.find((one) => one.key === key)!;
          const from = all.indexOf(moved);
          const to = all.findIndex((one) => one.key === column.key);
          const others = all.filter((one) => one !== moved);
          return others.toSpliced(from < to ? to : others.findIndex((one) => one.key === column.key), 0, moved);
        });
      }}
    >
      {shotColumns[column.key]}
      <span
        className="column-edge"
        onPointerDown={(event) => {
          event.preventDefault();
          event.currentTarget.setPointerCapture(event.pointerId);
          start.current = { at: event.clientX, width: column.width };
        }}
        onPointerUp={(event) => {
          if (!start.current) return;
          const width = widthAt(event);
          start.current = null;
          onChange((all) => all.map((one) => (one.key === column.key ? { ...one, width } : one)));
        }}
      />
    </th>
  );
}

function Picture({ shot, onChange }: { shot: Shot; onChange: (name: string) => void }) {
  const { image } = shot.cells;
  return (
    <label className="shot-picture" data-tip={image ? 'Choose another picture' : 'Choose a picture'}>
      {image ? <img src={pictureUrl(image)} alt={`Reference for shot ${shot.number}`} /> : '+ Picture'}
      <input
        type="file"
        accept="image/*"
        onChange={async (event) => {
          const file = event.target.files?.[0];
          const name = file && (await readPicture(file, 640));
          if (name) onChange(name);
        }}
      />
      {image && (
        <button
          type="button"
          className="link"
          onClick={(event) => {
            event.preventDefault();
            onChange('');
          }}
        >
          Remove
        </button>
      )}
    </label>
  );
}
