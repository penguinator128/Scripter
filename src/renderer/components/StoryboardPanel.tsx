import { type CSSProperties, type DragEvent, memo, useRef, useState } from 'react';
import type { Scene } from '../../shared/script/scenes';
import type { Column, ShotField } from '../../shared/script/shot-list';
import { readFrame, usualFrame } from '../../shared/script/shot-list';
import type { Shot } from '../../shared/script/shots';
import type { App } from '../app';
import { pictureUrl } from '../pictures';
import type { Session } from '../session';
import { addShotHere, fillIn, shotMenu } from '../shots';
import { useStore } from '../store';
import { readPicture } from '../title-art';
import { tip } from './controls';
import { formatCount } from './format';
import { Icon } from './Icon';
import { PicturePicker } from './PictureBox';
import { PopupMenu } from './PopupMenu';
import {
  type Choices, dropOn, type DropTarget, FrameShape, isSameShot, ShotBox, ShotHandle, ShotLink, storyWidth, useShots, useShotToShow,
} from './shot-parts';

type Props = { app: App; session: Session };

/** A card for each shot, in order, with a picture of what it'll look like. */
export function StoryboardPanel({ app, session }: Props) {
  const { shots, scenes, columns, choices, chosen } = useShots({ app, session });
  const { frameShape } = useStore(session.editor.snapshot).settings;
  const shape = readFrame(frameShape) ?? readFrame(usualFrame)!;
  const [menu, setMenu] = useState<{ x: number; y: number; shot: string } | null>(null);
  const [dragged, setDragged] = useState<string | null>(null);
  const [target, setTarget] = useState<DropTarget | null>(null);
  const holder = useRef<HTMLDivElement>(null);
  useShotToShow(session, 'storyboard', holder);

  // Shots from the same scene share a heading. One that's been moved away from the rest gets its own.
  const parts: { name: string; shots: Shot[] }[] = [];
  for (const shot of shots) {
    const name = nameOfScene(shot, scenes);
    const last = parts.at(-1);
    if (last?.name === name) last.shots.push(shot);
    else parts.push({ name, shots: [shot] });
  }

  return (
    <div className="storyboard">
      <header>
        <button
          className="tool with-text"
          {...tip('Add Shot', 'Starts beside the line you last clicked in the script')}
          onClick={() => addShotHere(session, 'storyboard')}
        >
          <Icon name="add" />
          Add Shot
        </button>
        <button className="tool with-text" data-tip="Every shot as a table" onClick={() => app.showPanel('shots')}>
          <Icon name="shots" />
          Shot List
        </button>
        <FrameShape app={app} session={session} />
        <span className="quiet">
          {shots.filter(({ cells }) => cells.frame).length} of {formatCount(shots.length, 'shot')} with a picture
        </span>
      </header>
      {shots.length === 0 ? (
        <p className="empty">
          There’s a card here for every shot. Write one in the script, or add one here, then give it a photo, a picture or a quick sketch.
        </p>
      ) : (
        <div
          className="story-parts"
          ref={holder}
          style={{ '--shape': shape, '--card': `${storyWidth(shape)}rem` } as CSSProperties}
          onDragLeave={(event) => event.currentTarget.contains(event.relatedTarget as Element) || setTarget(null)}
        >
          {parts.map(({ name, shots }) => (
            <section key={shots[0]!.id} aria-label={name}>
              <h4>{name}</h4>
              <ol>
                {shots.map((shot) => (
                  <Card
                    key={shot.id}
                    app={app}
                    session={session}
                    shot={shot}
                    columns={columns}
                    choices={choices}
                    isChosen={chosen === shot.id}
                    isDragged={dragged === shot.id}
                    side={target?.id === shot.id ? target.side : undefined}
                    onMenu={setMenu}
                    onDrag={setDragged}
                    onTarget={setTarget}
                  />
                ))}
              </ol>
            </section>
          ))}
        </div>
      )}
      {menu && (
        <PopupMenu
          label="Shot"
          x={menu.x}
          y={menu.y}
          choices={shotMenu(app, session, menu.shot, 'storyboard')}
          onClose={() => setMenu(null)}
        />
      )}
    </div>
  );
}

function nameOfScene({ sceneId, cells, edits, place, isOmitted }: Shot, scenes: Scene[]): string {
  const scene = scenes.find(({ id }) => id === sceneId);
  if (edits.scene === undefined && scene) return `${scene.number}. ${scene.heading || 'Untitled scene'}`;
  if (cells.scene) return cells.scene;
  return isOmitted ? 'In an omitted scene' : place ? 'Before the first scene' : 'Not placed yet';
}

interface CardProps extends Props {
  shot: Shot;
  columns: Column[];
  choices: Choices;
  isChosen: boolean;
  isDragged: boolean;
  side: DropTarget['side'] | undefined;
  onMenu: (menu: { x: number; y: number; shot: string }) => void;
  onDrag: (id: string | null) => void;
  onTarget: (target: DropTarget | null) => void;
}

const Card = memo(
  function Card({ app, session, shot, columns, choices, isChosen, isDragged, side, onMenu, onDrag, onTarget }: CardProps) {
    const { id, number, isDone, colour, cells } = shot;
    const { frame } = cells;
    const drop = dropOn(session, id, (event) => {
      const { left, width } = event.currentTarget.getBoundingClientRect();
      return event.clientX < left + width / 2 ? 'before' : 'after';
    }, onTarget);
    const isFile = ({ dataTransfer }: { dataTransfer: DataTransfer }) => dataTransfer.types.includes('Files');
    const over = (event: DragEvent) => {
      if (!isFile(event)) return drop.onDragOver(event);
      event.preventDefault();
      onTarget({ id, side: 'link' });
    };
    const setPicture = (name: string) => void fillIn(session, id, 'frame', name);
    const sketch = () => app.dialog.set({ kind: 'sketch', shot: id });
    const box = (key: ShotField, more?: { placeholder: string }) => (
      <ShotBox app={app} session={session} shot={shot} column={columns.find((one) => one.key === key)!} choices={choices} isCell {...more} />
    );
    return (
      <li
        data-shot={id}
        data-drop={side}
        className={['story-card', isDone && 'done', isDragged && 'dragged', isChosen && 'chosen'].filter(Boolean).join(' ')}
        style={{ '--shot': colour } as CSSProperties}
        onFocus={() => session.inspect({ kind: 'shot', id })}
        onContextMenu={(event) => {
          event.preventDefault();
          onMenu({ x: event.clientX, y: event.clientY, shot: id });
        }}
        onDragEnter={over}
        onDragOver={over}
        onDrop={async (event) => {
          if (!isFile(event)) return drop.onDrop(event);
          event.preventDefault();
          onTarget(null);
          const file = [...event.dataTransfer.files].find(({ type }) => type.startsWith('image/'));
          const name = file && (await readPicture(file, 1280));
          if (name) setPicture(name);
          else app.say('That isn’t a picture Scripter can read. Try a JPG or a PNG.');
        }}
      >
        <header>
          <ShotHandle app={app} session={session} shot={shot} onMenu={onMenu} onDrag={onDrag} onTarget={onTarget} />
        </header>
        <div className="story-frame">
          {frame ? (
            <>
              <button
                className="story-picture"
                aria-label={`Storyboard for shot ${number}`}
                data-tip="Double-click to draw on it"
                onDoubleClick={sketch}
              >
                <img src={pictureUrl(frame)} alt="" draggable={false} />
              </button>
              <div className="story-tools">
                <button onClick={sketch}>Draw</button>
                <PicturePicker label={`Change the picture for shot ${number}`} className="button" isFine onChange={setPicture}>
                  Change
                </PicturePicker>
                <button onClick={() => setPicture('')}>Remove</button>
              </div>
            </>
          ) : (
            <div className="story-tools">
              <PicturePicker label={`Add a picture to shot ${number}`} className="button" isFine onChange={setPicture}>
                Picture
              </PicturePicker>
              <button aria-label={`Sketch shot ${number}`} onClick={sketch}>
                Sketch
              </button>
            </div>
          )}
        </div>
        <div className="story-row">
          {box('size', { placeholder: 'Size' })}
          {box('angle', { placeholder: 'Angle' })}
          {box('movement', { placeholder: 'Movement' })}
        </div>
        <div data-column="description">{box('description', { placeholder: 'Description' })}</div>
        <ShotLink session={session} shot={shot} />
        {box('dialogue')}
      </li>
    );
  },
  (before, now) =>
    before.session === now.session && before.isChosen === now.isChosen && before.isDragged === now.isDragged && before.side === now.side &&
    before.choices === now.choices && before.columns === now.columns && isSameShot(before.shot, now.shot),
);
