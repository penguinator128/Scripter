import { type CSSProperties, type DragEvent, memo, type PointerEvent, useRef, useState } from 'react';
import type { Scene } from '../../shared/script/scenes';
import {
  applyLayout, type Column, defaultColumns, isOwnColumn, type ShotColumn, type ShotColumnSetting,
} from '../../shared/script/shot-list';
import { cellOf, deleteColumn, lockShots, type Shot, tickShot, totalTime, useScriptOrder } from '../../shared/script/shots';
import { addTimes, readTime, timeText } from '../../shared/time';
import type { App } from '../app';
import { device } from '../device';
import type { Session } from '../session';
import { useStore } from '../store';
import { addShotBy, addShotHere, changeColumns, changeShotList, placeHere, shotMenu, shotName } from '../shots';
import { tip } from './controls';
import { formatCount } from './format';
import { Icon } from './Icon';
import { type MenuChoice, PopupMenu } from './PopupMenu';
import { ShotTicks } from './ShotTicks';
import {
  type Choices, dropOn, type DropTarget, isSameShot, ShotBox, ShotHandle, ShotLink, startShotDrag, useShots, useShotToShow,
} from './shot-parts';

type Props = { app: App; session: Session };
type Menu = { x: number; y: number } & ({ shot: string } | { column: ShotColumn } | { add: true });

/** Every shot, as a table you can fill in and arrange however you like. */
export function ShotsPanel({ app, session }: Props) {
  const { list, shots, scenes, columns: all, choices, chosen } = useShots({ app, session });
  const { isPhone } = useStore(device);
  const [menu, setMenu] = useState<Menu | null>(null);
  const [dragged, setDragged] = useState<string | null>(null);
  const [target, setTarget] = useState<DropTarget | null>(null);
  const holder = useRef<HTMLDivElement>(null);
  const columns = all.filter(({ isShown }) => isShown);
  const waiting = shots.filter(({ place, isOmitted }) => !place && !isOmitted);
  const filmed = shots.filter(({ isOmitted }) => !isOmitted);
  const length = addTimes(filmed.flatMap(({ cells }) => [cells.setup, cells.time]));

  useShotToShow(session, 'shots', holder);

  const openMenu = (element: Element, menu: { shot: string } | { column: ShotColumn } | { add: true }) => {
    const { left, bottom } = element.getBoundingClientRect();
    setMenu({ x: left, y: bottom + 2, ...menu });
  };

  return (
    <div className="shots">
      <header>
        <button
          className="tool with-text"
          {...tip('Add Shot', 'Starts beside the line you last clicked in the script')}
          onClick={() => (isPhone ? app.inspect({ kind: 'shot', id: addShotHere(session) }) : addShotHere(session, 'shots'))}
        >
          <Icon name="add" />
          Add Shot
        </button>
        <button
          className="tool with-text"
          aria-pressed={list.isLocked}
          data-tip="Keep every shot’s number. New ones become 2A, 2B and so on."
          onClick={() => changeShotList(session, (now, shots) => lockShots(now, shots, !now.isLocked))}
        >
          <Icon name={list.isLocked ? 'lock' : 'unlock'} />
          Lock Numbers
        </button>
        <button className="tool with-text" data-tip="A card for each shot, with a picture or a sketch" onClick={() => app.showPanel('storyboard')}>
          <Icon name="storyboard" />
          Storyboard
        </button>
        {list.isOrdered && (
          <button className="tool with-text" onClick={() => changeShotList(session, useScriptOrder)}>
            Use Script Order
          </button>
        )}
        {list.removed.length > 0 && (
          <button className="tool with-text" onClick={() => changeShotList(session, (now) => ({ ...now, removed: [] }))}>
            Put Back {formatCount(list.removed.length, 'Removed Shot')}
          </button>
        )}
        <span className="quiet">
          {shots.filter(({ isDone }) => isDone).length} of {formatCount(shots.length, 'shot')} done
          {length !== null && ` · ${timeText(length)}`}
        </span>
      </header>
      {waiting.length > 0 && (
        <div className="not-placed" role="group" aria-label="Not placed">
          <span className="quiet">Not placed</span>
          {waiting.map((shot) => (
            <button
              key={shot.id}
              className="chip"
              style={{ '--shot': shot.colour } as CSSProperties}
              draggable
              {...tip(`Place shot ${shot.number}`, 'Drag it onto the script, or click to put it beside the line you’re on.')}
              onDragStart={(event) => startShotDrag(event, shot.id)}
              onClick={() => placeHere(app, session, shot.id)}
            >
              {shotName(shot)}
            </button>
          ))}
        </div>
      )}
      {shots.length === 0 ? (
        <p className="empty">
          Shots you write in the script are listed here by themselves. You can also add one, and it starts beside the line you’re on.
        </p>
      ) : isPhone ? (
        <ShotTicks app={app} session={session} shots={shots} scenes={scenes} columns={columns} onMenu={setMenu} />
      ) : (
        <div className="shot-table" ref={holder}>
          <table style={{ width: `${(columns.reduce((total, { width }) => total + width, 0) + 84 + 32) / 10}rem` }}>
            <colgroup>
              <col style={{ width: '2.8rem' }} />
              <col style={{ width: '5.6rem' }} />
              {columns.map(({ key, width }) => (
                <col key={key} style={{ width: `${width / 10}rem` }} />
              ))}
              <col style={{ width: '3.2rem' }} />
            </colgroup>
            <thead>
              <tr>
                <th aria-label="Done" />
                <th>Shot</th>
                {columns.map((column) => (
                  <Heading
                    key={column.key}
                    column={column}
                    onMenu={(element) => openMenu(element, { column: column.key })}
                    onChange={(make) => changeColumns(session, make)}
                  />
                ))}
                <th className="more-columns">
                  <button
                    className="tool"
                    aria-label="Add a column"
                    aria-haspopup="menu"
                    {...tip('Add a Column', 'Switch on more details, make your own, or save the way it’s set out')}
                    onClick={(event) => openMenu(event.currentTarget, { add: true })}
                  >
                    <Icon name="add" />
                  </button>
                </th>
              </tr>
            </thead>
            <tbody onDragLeave={(event) => event.currentTarget.contains(event.relatedTarget as Element) || setTarget(null)}>
              {shots.map((shot) => (
                <Row
                  key={shot.id}
                  app={app}
                  session={session}
                  shot={shot}
                  columns={columns}
                  choices={choices}
                  scenes={scenes}
                  isChosen={chosen === shot.id}
                  isDragged={dragged === shot.id}
                  side={target?.id === shot.id ? target.side : undefined}
                  onMenu={setMenu}
                  onDrag={setDragged}
                  onTarget={setTarget}
                />
              ))}
            </tbody>
            <Totals shots={filmed} columns={columns} />
          </table>
        </div>
      )}
      {menu && (
        <PopupMenu
          label={'shot' in menu ? 'Shot' : 'column' in menu ? 'Column' : 'Add a Column'}
          x={menu.x}
          y={menu.y}
          onClose={() => setMenu(null)}
          choices={
            'shot' in menu
              ? shotMenu(app, session, menu.shot, 'shots')
              : 'column' in menu
                ? headingMenu(app, session, all.find(({ key }) => key === menu.column)!, columns)
                : addMenu(app, session, all, list.columns)
          }
        />
      )}
    </div>
  );
}

interface RowProps extends Props {
  shot: Shot;
  columns: Column[];
  choices: Choices;
  scenes: Scene[];
  isChosen: boolean;
  isDragged: boolean;
  /** Which side of it something would land on. */
  side: DropTarget['side'] | undefined;
  onMenu: (menu: Menu) => void;
  onDrag: (id: string | null) => void;
  onTarget: (target: DropTarget | null) => void;
}

const isSameList = (one: unknown[], other: unknown[]) => one.length === other.length && one.every((each, index) => each === other[index]);
const sceneNames = (scenes: Scene[]) => scenes.map(({ id, number, heading, omitted }) => `${id} ${number} ${heading} ${omitted}`).join('\n');

const sideAt = ({ currentTarget, clientY }: DragEvent) => {
  const { top, height } = currentTarget.getBoundingClientRect();
  return clientY < top + height / 2 ? 'before' : 'after';
};

const Row = memo(
  function Row({ app, session, shot, columns, choices, scenes, isChosen, isDragged, side, onMenu, onDrag, onTarget }: RowProps) {
    const { id, number, isDone, colour } = shot;
    return (
      <tr
        data-shot={id}
        data-drop={side}
        className={[isDone && 'done', isDragged && 'dragged', isChosen && 'chosen'].filter(Boolean).join(' ')}
        style={{ '--shot': colour } as CSSProperties}
        onFocus={() => session.inspect({ kind: 'shot', id })}
        {...dropOn(session, id, sideAt, onTarget)}
        onContextMenu={(event) => {
          event.preventDefault();
          onMenu({ x: event.clientX, y: event.clientY, shot: id });
        }}
      >
        <td>
          <input
            type="checkbox"
            aria-label={`Shot ${number} done`}
            checked={isDone}
            onChange={({ target }) => changeShotList(session, (list, shots) => tickShot(list, shots, id, target.checked))}
          />
        </td>
        <td className="number-cell">
          <ShotHandle app={app} session={session} shot={shot} onMenu={onMenu} onDrag={onDrag} onTarget={onTarget} />
          <button
            className="tiny add-between"
            aria-label={`Add a shot after shot ${number}`}
            {...tip('Add a Shot Here')}
            onClick={() => addShotBy(session, id, 'below', 'shots')}
          >
            <Icon name="add" />
          </button>
        </td>
        {columns.map((column) => (
          <td key={column.key} data-column={column.key} data-kind={column.kind}>
            <ShotBox app={app} session={session} shot={shot} column={column} choices={choices} scenes={scenes} isCell />
            {column.key === 'description' && <ShotLink session={session} shot={shot} />}
          </td>
        ))}
        <td className="more-columns" />
      </tr>
    );
  },
  (before, now) =>
    before.session === now.session && before.isChosen === now.isChosen && before.isDragged === now.isDragged && before.side === now.side &&
    before.choices === now.choices && isSameList(before.columns, now.columns) && isSameShot(before.shot, now.shot) &&
    (before.scenes === now.scenes || sceneNames(before.scenes) === sceneNames(now.scenes)),
);

/** Every column of times, added up. */
function Totals({ shots, columns }: { shots: Shot[]; columns: Column[] }) {
  if (!columns.some(({ kind }) => kind === 'time' || kind === 'total')) return null;
  return (
    <tfoot>
      <tr>
        <th colSpan={2} scope="row">
          Total
        </th>
        {columns.map(({ key, kind }) => {
          const texts = shots.map((shot) => cellOf(shot, key));
          const total = kind === 'total' ? sum(shots.map(totalTime)) : kind === 'time' ? addTimes(texts) : null;
          const missed = kind === 'time' ? texts.filter((text) => text.trim() && readTime(text) === null).length : 0;
          return (
            <td key={key} data-column={key} data-tip={missed > 0 ? `${formatCount(missed, 'time')} couldn’t be added up` : undefined}>
              {total !== null && timeText(total)}
              {missed > 0 && ' +'}
            </td>
          );
        })}
        <td className="more-columns" />
      </tr>
    </tfoot>
  );
}

function sum(times: (number | null)[]): number | null {
  const known = times.filter((time) => time !== null);
  return known.length > 0 ? known.reduce((total, time) => total + time, 0) : null;
}

type ChangeColumns = (make: (columns: Column[]) => Column[]) => void;

/** Puts a column where another one is, moving the others along. */
function moveColumn(columns: Column[], key: ShotColumn, to: ShotColumn): Column[] {
  const moved = columns.find((one) => one.key === key);
  if (!moved || key === to) return columns;
  const isLater = columns.indexOf(moved) < columns.findIndex((one) => one.key === to);
  const others = columns.filter((one) => one !== moved);
  return others.toSpliced(others.findIndex((one) => one.key === to) + (isLater ? 1 : 0), 0, moved);
}

/** The least room a column can have. */
const narrowest = 50;

function Heading({ column, onMenu, onChange }: { column: Column; onMenu: (element: Element) => void; onChange: ChangeColumns }) {
  const { key, name, width } = column;
  const header = useRef<HTMLTableCellElement>(null);
  const start = useRef<{ at: number; unit: number } | null>(null);
  const widthAt = ({ clientX }: PointerEvent) => Math.max(narrowest, Math.round(width + (clientX - start.current!.at) / start.current!.unit));
  const resize = (width: number) => onChange((all) => all.map((one) => (one.key === key ? { ...one, width } : one)));
  return (
    <th
      ref={header}
      scope="col"
      draggable
      onDragStart={(event) => {
        if (start.current) return event.preventDefault();
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData('text/x-column', key);
      }}
      onDragOver={(event) => {
        if (event.dataTransfer.types.includes('text/x-column')) event.preventDefault();
      }}
      onDrop={(event) => {
        const moved = event.dataTransfer.getData('text/x-column') as ShotColumn;
        if (!moved || moved === key) return;
        event.preventDefault();
        onChange((all) => moveColumn(all, moved, key));
      }}
      onContextMenu={(event) => {
        event.preventDefault();
        onMenu(event.currentTarget);
      }}
    >
      <button
        className="heading"
        aria-haspopup="menu"
        {...tip(name, 'Click to rename, move or remove it. Drag to move it.')}
        onClick={() => onMenu(header.current!)}
      >
        {name}
      </button>
      <button
        className="tiny"
        aria-label={`Remove the ${name} column`}
        {...tip('Remove Column', 'What’s in it is kept, and comes back with it from the + at the end.')}
        onClick={() => onChange((all) => all.map((one) => (one.key === key ? { ...one, isShown: false } : one)))}
      >
        <Icon name="close" />
      </button>
      <span
        className="column-edge"
        onPointerDown={(event) => {
          event.preventDefault();
          event.currentTarget.setPointerCapture(event.pointerId);
          // Columns get wider with everything else when the interface is bigger.
          start.current = { at: event.clientX, unit: parseFloat(getComputedStyle(document.documentElement).fontSize) / 10 };
        }}
        onPointerMove={(event) => {
          if (!start.current) return;
          const index = [...header.current!.parentElement!.children].indexOf(header.current!);
          const cols = header.current!.closest('table')!.querySelectorAll('col');
          cols[index]!.style.width = `${widthAt(event) / 10}rem`;
        }}
        onPointerUp={(event) => {
          if (!start.current) return;
          const wanted = widthAt(event);
          start.current = null;
          if (wanted !== width) resize(wanted);
        }}
      />
    </th>
  );
}

function headingMenu(app: App, session: Session, column: Column, shown: Column[]): MenuChoice[] {
  const { key, name, isOwn, kind, width } = column;
  const index = shown.findIndex((one) => one.key === key);
  const resize = (by: number) => () =>
    void changeColumns(session, (all) => all.map((one) => (one.key === key ? { ...one, width: Math.max(narrowest, width + by) } : one)));
  const move = (to: Column | undefined) => ({ isOff: !to, run: () => void changeColumns(session, (all) => moveColumn(all, key, to!.key)) });
  return [
    { name: kind === 'choice' ? 'Rename or Change Choices…' : 'Rename…', run: () => app.dialog.set({ kind: 'column', column }) },
    { name: 'Move Left', separate: true, ...move(shown[index - 1]) },
    { name: 'Move Right', ...move(shown[index + 1]) },
    { name: 'Make It Wider', separate: true, run: resize(40) },
    { name: 'Make It Narrower', isOff: width <= narrowest, run: resize(-40) },
    {
      name: 'Remove Column',
      separate: true,
      run: () => void changeColumns(session, (all) => all.map((one) => (one.key === key ? { ...one, isShown: false } : one))),
    },
    ...(isOwn && isOwnColumn(key)
      ? [
          {
            name: 'Delete Column and What’s in It',
            run: () => {
              changeShotList(session, (list) => deleteColumn(list, key));
              app.sayWithUndo(`Deleted the ${name} column.`, session);
            },
          },
        ]
      : []),
  ];
}

const isSameLayout = (one: ShotColumnSetting[], other: ShotColumnSetting[]) =>
  JSON.stringify(one.filter(({ isShown }) => isShown).map(({ key, name }) => [key, name])) ===
  JSON.stringify(other.filter(({ isShown }) => isShown).map(({ key, name }) => [key, name]));

function addMenu(app: App, session: Session, all: Column[], saved: ShotColumnSetting[]): MenuChoice[] {
  const { shotLayouts } = app.preferences.value;
  const use = (columns: ShotColumnSetting[]) => void changeShotList(session, (list) => ({ ...list, columns: applyLayout(list.columns, columns) }));
  const save = async () => {
    const name = await app.askFor({ title: 'Save This Layout', label: 'Name', value: '', button: 'Save' });
    if (!name) return;
    app.changePreferences({ shotLayouts: [...shotLayouts.filter((one) => one.name !== name), { name, columns: saved }] });
    app.say(`Saved “${name}”. You can use it in any shot list, from the + at the end of the headings.`);
  };
  return [
    { name: 'New Column…', run: () => app.dialog.set({ kind: 'column' }) },
    ...all
      .filter(({ isShown }) => !isShown)
      .map((column, index) => ({
        name: column.name,
        separate: index === 0,
        // It goes at the end, beside the button you've just used.
        run: () => void changeColumns(session, (now) => [...now.filter(({ key }) => key !== column.key), { ...column, isShown: true }]),
      })),
    {
      name: 'Layouts',
      separate: true,
      choices: [
        { name: 'Usual Columns', isTicked: isSameLayout(saved, defaultColumns), run: () => use(defaultColumns) },
        ...shotLayouts.map(({ name, columns }) => ({ name, isTicked: isSameLayout(saved, columns), run: () => use(columns) })),
        { name: 'Save This Layout…', separate: true, run: () => void save() },
        ...(shotLayouts.length > 0
          ? [
              {
                name: 'Delete a Layout',
                choices: shotLayouts.map(({ name }) => ({
                  name,
                  run: () => {
                    app.changePreferences({ shotLayouts: shotLayouts.filter((one) => one.name !== name) });
                    app.say(`Deleted the “${name}” layout. Your shot lists haven’t changed.`, {
                      name: 'Undo',
                      run: () => app.changePreferences({ shotLayouts }),
                    });
                  },
                })),
              },
            ]
          : []),
      ],
    },
  ];
}
