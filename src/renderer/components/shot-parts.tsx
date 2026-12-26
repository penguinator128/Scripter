import { type CSSProperties, type DragEvent, type RefObject, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { PanelName } from '../../shared/panels';
import type { Scene } from '../../shared/script/scenes';
import {
  type Choice, choicesFor, type Column, columnsIn, frameShapes, readFrame, type ShotColumn, ticked,
} from '../../shared/script/shot-list';
import { cellOf, moveShot, placeShot, settleUpdate, type Shot, shotsIn, totalTime } from '../../shared/script/shots';
import { listSpeeches } from '../../shared/script/speeches';
import { readTime, timeText } from '../../shared/time';
import type { App } from '../app';
import { dialogueToLink, linkWords, unlinkWords } from '../editor/shot-commands';
import type { Session } from '../session';
import {
  changeShotList, chooseOwn, fillIn, goToShot, goToWords, isDraggingWords, linkDragged, shorten, shotNow, speechMenu, usedIn,
} from '../shots';
import { useStore } from '../store';
import { ChoiceBox } from './ChoiceBox';
import { tip } from './controls';
import { formatCount } from './format';
import { Icon } from './Icon';
import { PictureBox } from './PictureBox';
import { PopupMenu } from './PopupMenu';
import { TextBox } from './TextBox';

// What the shot list, storyboard and Inspector share, so a shot looks and works the same in all of them.

type Props = { app: App; session: Session };

/** What each drop-down offers. */
export type Choices = Partial<Record<ShotColumn, Choice[]>>;

export function useShots({ app, session }: Props) {
  const { doc, scenes, settings } = useStore(session.editor.settled);
  const { shotChoices } = useStore(app.preferences);
  const { shotList: list } = settings;
  const shots = shotsIn(doc, scenes);
  const columns = useMemo(() => columnsIn(list.columns), [list.columns]);
  const drops = columns.filter(({ kind }) => kind === 'choice');
  const used = JSON.stringify(drops.map(({ key }) => usedIn(shots, key)));
  // Only new when there's something different to offer, so typing in the script doesn't draw every row again.
  const choices = useMemo((): Choices => {
    const words = JSON.parse(used) as string[][];
    const added = shotChoices as Partial<Record<ShotColumn, string[]>>;
    const all = columns.filter(({ kind }) => kind === 'choice');
    return Object.fromEntries(all.map((column, index) => [column.key, choicesFor(column, added[column.key] ?? [], words[index] ?? [])]));
  }, [columns, shotChoices, used]);
  const inspected = useStore(session.inspected);
  return { list, shots, scenes, columns, choices, chosen: inspected.kind === 'shot' ? inspected.id : null };
}

interface BoxProps extends Props {
  shot: Shot;
  column: Column;
  choices: Choices;
  /** To choose a scene from. */
  scenes?: Scene[];
  /** Fills a box in a table or on a card, where its label is only read out. */
  isCell?: boolean;
  placeholder?: string;
  /** Makes a box for writing this tall, instead of a single line. */
  rows?: number;
}

/** One detail of a shot, in whatever kind of box suits it. */
export function ShotBox(props: BoxProps) {
  const { app, session, shot, column, choices, isCell, placeholder, rows } = props;
  const { key, kind, name } = column;
  const { id, number } = shot;
  const label = isCell ? `${name}, shot ${number}` : name;
  const value = cellOf(shot, key);
  const set = (value: string) => void fillIn(session, id, key, value);
  const heading = !isCell && <span className="quiet">{name}</span>;

  switch (kind) {
    case 'choice':
      return (
        <ChoiceBox
          label={label}
          value={value}
          choices={choices[key] ?? []}
          isCell={isCell}
          placeholder={placeholder}
          onChange={set}
          onWrite={(words) => chooseOwn(app, session, id, column, words)}
        />
      );
    case 'scene':
      if (shot.isOwn) return <SceneBox {...props} label={label} />;
      break;
    case 'dialogue':
      return (
        <>
          {heading}
          <DialogueBox app={app} session={session} shot={shot} />
        </>
      );
    case 'total': {
      const total = totalTime(shot);
      const text = total === null ? '' : timeText(total);
      return isCell ? (
        <span className="cell">{text}</span>
      ) : (
        <>
          {heading}
          <p className="worked-out">{text || '–'}</p>
        </>
      );
    }
    case 'tick':
      return (
        <label className="tick">
          <input
            type="checkbox"
            aria-label={isCell ? label : undefined}
            checked={value === ticked}
            onChange={({ target }) => set(target.checked ? ticked : '')}
          />
          {!isCell && name}
        </label>
      );
    case 'picture':
      return (
        <>
          {heading}
          <PictureBox
            app={app}
            picture={value}
            alt={`${name} for shot ${number}`}
            isFine={key === 'frame'}
            onSketch={key === 'frame' ? () => app.dialog.set({ kind: 'sketch', shot: id }) : undefined}
            onChange={set}
          />
        </>
      );
  }
  const isRead = kind !== 'time' || !value.trim() || readTime(value) !== null;
  return (
    <>
      <TextBox
        label={label}
        isCell={isCell}
        isShort={!isCell && !rows}
        isNumber={kind === 'number'}
        rows={rows}
        placeholder={placeholder}
        value={value}
        session={session}
        onChange={set}
      />
      {!isRead && (
        <small className="quiet" {...tip('Not in the total', 'Write it like 20 min or 1 h 30, and it’ll be added up.')}>
          Not added up
        </small>
      )}
    </>
  );
}

const sceneChoices = new WeakMap<Scene[], { value: string; text: string }[]>();
/** Every scene to choose from, put together once for all the shots. */
function choicesFrom(scenes: Scene[]): { value: string; text: string }[] {
  let choices = sceneChoices.get(scenes);
  if (!choices) {
    choices = scenes.filter(({ omitted }) => !omitted).map(({ id, number, heading }) => ({ value: id, text: `${number}. ${heading || 'Untitled scene'}` }));
    sceneChoices.set(scenes, choices);
  }
  return choices;
}

/** A shot you've added is in whichever scene it's beside, so choosing another one moves it there. */
function SceneBox({ app, session, shot, column, scenes = [], isCell, label }: BoxProps & { label: string }) {
  const { id, sceneId, cells, edits } = shot;
  const isWritten = edits.scene !== undefined;
  return (
    <ChoiceBox
      label={label}
      value={isWritten ? cells.scene : (sceneId ?? '')}
      shown={cells.scene}
      choices={choicesFrom(scenes)}
      isCell={isCell}
      onChange={(scene) =>
        void changeShotList(session, (list, shots) => {
          // It could have been written in by hand before.
          const { scene: _written, ...rest } = edits;
          const next = placeShot(list, shots, id, scene ? [scene] : []);
          return { ...next, rows: next.rows.map((row) => (row.id === id ? { ...row, edits: rest } : row)) };
        })
      }
      onWrite={(words) => chooseOwn(app, session, id, column, words)}
    />
  );
}

/** What's said during a shot. It's the script's own words, so it changes whenever they do. */
export function DialogueBox({ app, session, shot }: Props & { shot: Shot }) {
  const { editor } = session;
  const { id, number, words, colour, coversMore } = shot;
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  return (
    <div className="shot-words" style={{ '--shot': colour } as CSSProperties}>
      {words.map(({ speaker, text }, index) => (
        <p key={index}>
          <button className="link" data-tip="Go to it in the script" onClick={() => goToWords(app, session, id, index)}>
            {speaker && <b>{speaker}</b>} {text}
          </button>
          <button
            className="tiny"
            aria-label={`Unlink “${shorten(text)}” from shot ${number}`}
            data-tip="Unlink. The script stays as it is."
            onClick={() => {
              const now = shotNow(session, id)?.words[index];
              if (now) editor.apply(unlinkWords(editor.state, id, [now]));
            }}
          >
            <Icon name="close" />
          </button>
        </p>
      ))}
      <div className="answers">
        {coversMore > 0 && (
          <button
            className="tool with-text"
            data-tip="Link everything said on the lines it covers"
            onClick={() => editor.apply(linkWords(editor.state, dialogueToLink(editor.doc, shotNow(session, id)!), id))}
          >
            Link the {formatCount(coversMore, 'line')} it covers
          </button>
        )}
        <button
          className="tool"
          aria-label={`Link dialogue to shot ${number}`}
          aria-haspopup="menu"
          {...tip('Link dialogue', 'Choose what’s said during this shot. You can also drag words here from the script.')}
          onClick={(event) => {
            const { left, bottom } = event.currentTarget.getBoundingClientRect();
            setMenu({ x: left, y: bottom + 2 });
          }}
        >
          <Icon name="add" />
        </button>
      </div>
      {menu && (
        <PopupMenu
          label="Dialogue"
          {...menu}
          message={listSpeeches(editor.doc, []).length === 0 ? 'Nobody says anything in the script yet.' : 'What’s said during this shot'}
          choices={speechMenu(session, id, listSpeeches(editor.doc, editor.snapshot.value.scenes))}
          onClose={() => setMenu(null)}
        />
      )}
    </div>
  );
}

/** Says when a shot isn't in the script, and asks before the script replaces anything of yours. */
export function ShotLink({ session, shot }: { session: Session; shot: Shot }) {
  const { id, hasUpdate, seen, written, isGone, isOmitted, place } = shot;
  const settle = (takeScript: boolean) => () => void changeShotList(session, (list, shots) => settleUpdate(list, shots, id, takeScript));
  if (hasUpdate) {
    return (
      <div className="shot-update">
        <strong>Update available</strong>
        <p>
          <span className="quiet">Was</span> {seen}
        </p>
        <p>
          <span className="quiet">Now</span> {written.description}
        </p>
        <button onClick={settle(true)}>Use the Script</button>
        <button onClick={settle(false)}>Keep Mine</button>
      </div>
    );
  }
  if (isOmitted) return <small className="quiet">Its scene is omitted</small>;
  if (place) return null;
  return <small className="quiet">{isGone ? 'No longer in the script' : 'Not placed in the script yet'}</small>;
}

/** The shape of this film's picture. */
export function FrameShape({ app, session }: Props) {
  const { frameShape } = useStore(session.editor.settled).settings;
  const change = (shape: string) => {
    if (readFrame(shape)) session.editor.changeSettings({ frameShape: shape });
    else app.say('Write it as two numbers, such as 16:9 or 2.39:1.');
  };
  return (
    <span className="frame-shape">
      <ChoiceBox label="Frame" value={frameShape} choices={frameShapes} isNeeded onChange={change} onWrite={change} />
    </span>
  );
}

/** How wide a storyboard card is. Tall frames get narrower ones, so you can still see a few at once. */
export const storyWidth = (shape: number): number => Math.round(Math.max(15, Math.min(26, 13 + shape * 5.4)));

/** What a shot is while it's being dragged. The page, the list and the storyboard all know what to do with it. */
export const shotDrag = 'text/x-shot';
export const startShotDrag = (event: DragEvent, id: string) => {
  event.dataTransfer.effectAllowed = 'copyMove';
  event.dataTransfer.setData(shotDrag, id);
};

/** Where something would land: beside a shot, or on it. */
export interface DropTarget {
  id: string;
  side: 'before' | 'after' | 'link';
}

/** What you can drop on a shot: another shot, to put it just before or after, or words from the script, to link them. */
export function dropOn(
  session: Session,
  id: string,
  sideAt: (event: DragEvent) => 'before' | 'after',
  onTarget: (target: DropTarget | null) => void,
) {
  const over = (event: DragEvent) => {
    const isWords = isDraggingWords(session);
    if (!isWords && !event.dataTransfer.types.includes(shotDrag)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = isWords ? 'copy' : 'move';
    onTarget({ id, side: isWords ? 'link' : sideAt(event) });
  };
  return {
    // Safari only says "enter" at first, so letting go straight away would be missed without it.
    onDragEnter: over,
    onDragOver: over,
    onDrop(event: DragEvent) {
      const isWords = isDraggingWords(session);
      const moved = event.dataTransfer.getData(shotDrag);
      if (!isWords && !moved) return;
      event.preventDefault();
      onTarget(null);
      if (isWords) return void linkDragged(session, id);
      const isBefore = sideAt(event) === 'before';
      changeShotList(session, (list, shots) => {
        const next = shots[shots.findIndex((one) => one.id === id) + 1];
        return moveShot(list, shots, moved, isBefore ? id : (next?.id ?? null));
      });
    },
  };
}

/** A shot's number, to click or drag, and a small menu with everything you can do with it. */
export function ShotHandle(
  props: Props & {
    shot: Shot;
    onMenu: (menu: { x: number; y: number; shot: string }) => void;
    onDrag: (id: string | null) => void;
    onTarget: (target: DropTarget | null) => void;
  },
) {
  const { app, session, shot, onMenu, onDrag, onTarget } = props;
  const { id, number, place } = shot;
  const openMenu = ({ currentTarget }: { currentTarget: Element }) => {
    const { left, bottom } = currentTarget.getBoundingClientRect();
    onMenu({ x: left, y: bottom + 2, shot: id });
  };
  return (
    <>
      <button
        className="shot-number"
        draggable
        aria-label={`Shot ${number}`}
        {...tip(
          `Shot ${number}`,
          place
            ? 'Click to go to it in the script. Drag to move it.'
            : 'It isn’t in the script yet. Drag it onto the page, or click for more.',
        )}
        onDragStart={(event) => {
          startShotDrag(event, id);
          // The picture of what's being dragged is taken first, so fading it has to wait.
          setTimeout(() => onDrag(id));
        }}
        onDragEnd={() => {
          onDrag(null);
          onTarget(null);
        }}
        onClick={(event) => (place ? goToShot(app, session, id) : openMenu(event))}
      >
        {number}
      </button>
      <button className="tiny shot-more" aria-label={`More for shot ${number}`} aria-haspopup="menu" onClick={openMenu}>
        <Icon name="more" />
      </button>
    </>
  );
}

/** Brings a shot into view when it's opened from somewhere else, ready to write in if it's new. */
export function useShotToShow(session: Session, panel: PanelName, holder: RefObject<HTMLElement | null>): void {
  const toShow = useStore(session.shotToShow);
  const shown = useRef<typeof toShow>(null);
  useLayoutEffect(() => {
    const found = toShow && toShow !== shown.current && holder.current?.querySelector(`[data-shot="${toShow.id}"]`);
    if (!found) return;
    shown.current = toShow;
    found.scrollIntoView({ block: 'nearest' });
    if (toShow.writeIn !== panel) return;
    session.shotToShow.set((shown.current = { id: toShow.id }));
    found.querySelector<HTMLElement>('[data-column="description"] textarea, textarea')?.focus({ preventScroll: true });
  });
}

/** Whether a shot would look just the same as before, so typing in the script doesn't draw them all again. */
export function isSameShot(one: Shot, other: Shot): boolean {
  if (one === other) return true;
  return looks(one) === looks(other);
}
const looks = ({ words, place, ...shot }: Shot) =>
  JSON.stringify({
    ...shot,
    words: words.map(({ speaker, text }) => [speaker, text]),
    place: place && [place.first, place.last, place.lines],
  });
