import { type PointerEvent, useRef, useState } from 'react';
import type { Point, Relationship } from '../../shared/film/people';
import { type Character, shortDetails } from '../../shared/script/cast';
import { grid } from '../../shared/script/board';
import { cardSize, mapLines, notConnected, type Placed, placeCast } from '../../shared/script/map';
import type { App } from '../app';
import { steady } from '../device';
import { connectPeople, labelRelationship, placePeople, removeRelationships } from '../editor/people-commands';
import type { Session } from '../session';
import { useStore } from '../store';
import { areaAround, dotsFor, spaceFor, useCanvas, type View, ZoomButtons } from './canvas';
import { AddCharacter, CastHeader } from './CharactersPanel';
import { keepFocus, useLetGo } from './controls';
import { Icon } from './Icon';
import { addToBoard, useCast } from './people-parts';
import { Portrait } from './Portrait';
import { type MenuChoice, PopupMenu } from './PopupMenu';

/** What the pointer is dragging. A line starts at somebody's card, and connects them to whoever it's dropped on. */
type Drag = { start: Point; now: Point } & ({ kind: 'pan'; view: View } | { kind: 'move' | 'connect'; name: string });

const middleOfCard = { x: cardSize.width / 2, y: cardSize.height / 2 };
const placesOf = (people: Placed[]) =>
  new Map(people.map(({ character, x, y }) => [character.about.name, { x: Math.round(x), y: Math.round(y) }]));

/** Everyone in the film, with a line between any two who are connected. */
export function CharacterMap({ app, session }: { app: App; session: Session }) {
  const { editor } = session;
  const { cast, settings } = useCast(session);
  const { relationships } = settings;
  const inspected = useStore(session.inspected);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [labelling, setLabelling] = useState<string | null>(null);
  const [menu, setMenu] = useState<{ x: number; y: number; choices: MenuChoice[] } | null>(null);
  /** Goes up whenever the whole map should be shown again. */
  const [looks, setLooks] = useState(0);
  const settled = placeCast(cast, relationships);
  const canvas = useCanvas(`map ${looks}`, () =>
    areaAround(settled.map(({ x, y }) => ({ x: x - middleOfCard.x, y: y - middleOfCard.y, ...cardSize }))),
  );
  const { view, setView, pointIn, onCanvas } = canvas;

  // While somebody's being dragged, they're only drawn in their new place. Letting go is one change.
  const people = settled.map((one): Placed => {
    if (drag?.kind !== 'move' || one.character.about.name !== drag.name) return one;
    return { ...one, x: one.x + (drag.now.x - drag.start.x) / view.zoom, y: one.y + (drag.now.y - drag.start.y) / view.zoom };
  });
  const lines = mapLines(people, relationships);
  const personAt = (element: Element | null) => element?.closest<HTMLElement>('[data-person]')?.dataset.person;
  const nameOf = (key: string) => cast.find(({ about }) => about.name === key)?.name ?? key;
  const open = (key: string) => app.inspect({ kind: 'character', name: nameOf(key) });
  const connect = (from: string, to: string) => {
    const { change, relationship } = connectPeople(editor.state, from, to, placesOf(settled));
    editor.apply(change);
    setLabelling(relationship.id);
  };

  const press = (event: PointerEvent<HTMLDivElement>) => {
    const target = event.target as Element;
    if (event.button > 1 || target.closest('input, button')) return;
    const line = target.closest<SVGElement>('[data-line]')?.dataset.line;
    if (line) {
      event.preventDefault();
      return setLabelling(line);
    }
    const start = pointIn(event);
    const name = event.button === 0 ? personAt(target) : undefined;
    canvas.element.current!.setPointerCapture(event.pointerId);
    if (name) setDrag({ kind: target.closest('.port') ? 'connect' : 'move', name, start, now: start });
    else setDrag({ kind: 'pan', view, start, now: start });
  };
  const move = (event: PointerEvent) => {
    if (!drag) return;
    const now = pointIn(event);
    setDrag({ ...drag, now });
    if (drag.kind === 'pan') setView({ ...drag.view, x: drag.view.x + now.x - drag.start.x, y: drag.view.y + now.y - drag.start.y });
  };
  const release = (event: PointerEvent) => {
    setDrag(null);
    if (!drag || drag.kind === 'pan') return;
    const { kind, name, start, now } = drag;
    const under = personAt(document.elementFromPoint(event.clientX, event.clientY));
    if (kind === 'connect') {
      if (under && under !== name) connect(name, under);
    } else if (Math.hypot(now.x - start.x, now.y - start.y) > steady()) editor.apply(placePeople(editor.state, placesOf(people)));
    else open(name);
  };
  const letGo = useLetGo(move, release);
  const nudge = (name: string, x: number, y: number) => {
    const places = placesOf(settled);
    const at = places.get(name)!;
    editor.apply(placePeople(editor.state, places.set(name, { x: at.x + x * grid, y: at.y + y * grid })));
  };
  const choicesFor = ({ name, about }: Character): MenuChoice[] => {
    const others = notConnected(cast, relationships, about.name);
    return [
      { name: 'Open Their Page', run: () => open(about.name) },
      {
        name: 'Connect Them To',
        isOff: others.length === 0,
        choices: others.map((other) => ({ name: other.name, run: () => connect(about.name, other.about.name) })),
      },
      { name: 'Add to Node Board', separate: true, run: () => addToBoard(app, session, name) },
    ];
  };

  const from = drag?.kind === 'connect' ? people.find(({ character }) => character.about.name === drag.name) : undefined;
  const to = drag && onCanvas(drag.now);
  return (
    <>
      <CastHeader session={session}>
        <AddCharacter app={app} session={session} onAdd={() => setLooks(looks + 1)} />
        <button
          className="tool with-text"
          data-tip="Puts everyone in place for you, with anyone who’s connected side by side"
          disabled={!cast.some(({ about }) => about.at)}
          onClick={() => {
            editor.apply(placePeople(editor.state, new Map(cast.map(({ about }) => [about.name, null]))));
            setLooks(looks + 1);
          }}
        >
          Tidy
        </button>
        <span className="space" />
        <ZoomButtons canvas={canvas} all="Show everyone" />
      </CastHeader>
      <div
        ref={canvas.element}
        className={`board-canvas cast-map${drag?.kind === 'pan' ? ' panning' : ''}`}
        role="group"
        aria-label="Character map"
        style={dotsFor(view)}
        onPointerDown={press}
        onPointerMove={move}
        onPointerUp={letGo}
        onPointerCancel={() => setDrag(null)}
      >
        <div className="board-space" style={spaceFor(view)}>
          <svg className="board-links" aria-hidden="true">
            {lines.map(({ relationship, from, to }) => {
              const path = `M${from.x} ${from.y} L${to.x} ${to.y}`;
              return (
                <g key={relationship.id} data-line={relationship.id} className={labelling === relationship.id ? 'selected' : undefined}>
                  <path className="link-reach" d={path} />
                  <path className="link-line" d={path} />
                </g>
              );
            })}
            {from && to && <path className="link-line" d={`M${from.x} ${from.y} L${to.x} ${to.y}`} />}
          </svg>
          {people.map(({ character, x, y }) => {
            const { name, about, isHere } = character;
            const isOpen = inspected.kind === 'character' && inspected.name === name;
            return (
              <div
                key={about.name}
                className={`map-card${isHere ? '' : ' away'}`}
                role="button"
                tabIndex={0}
                aria-label={name}
                aria-current={isOpen || undefined}
                data-person={about.name}
                style={{ left: x - middleOfCard.x, top: y - middleOfCard.y, ...cardSize }}
                onKeyDown={(event) => {
                  const steps: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
                  const step = steps[event.key];
                  if (step) nudge(about.name, ...step);
                  else if (event.key === 'Enter' || event.key === ' ') open(about.name);
                  else return;
                  event.preventDefault();
                }}
                onContextMenu={(event) => {
                  event.preventDefault();
                  setMenu({ x: event.clientX, y: event.clientY, choices: choicesFor(character) });
                }}
              >
                <Portrait picture={about.picture} />
                <div>
                  <b>{name}</b>
                  <span>{shortDetails(character)}</span>
                </div>
                <span className="port" data-tip="Drag this to somebody else to connect them" />
              </div>
            );
          })}
          {lines.map(({ relationship, label, from, to }) => {
            const style = { left: label.x, top: label.y };
            const names = `${from.character.name} and ${to.character.name}`;
            if (labelling === relationship.id) {
              return (
                <LabelBox
                  key={relationship.id}
                  relationship={relationship}
                  names={names}
                  style={style}
                  onDone={(text) => {
                    setLabelling(null);
                    if (text !== relationship.label) editor.apply(labelRelationship(editor.state, relationship.id, text));
                  }}
                  onRemove={() => {
                    setLabelling(null);
                    editor.apply(removeRelationships(editor.state, new Set([relationship.id])));
                  }}
                />
              );
            }
            return (
              <button
                key={relationship.id}
                className={`map-label${relationship.label ? '' : ' blank'}`}
                style={style}
                aria-label={`${names}: ${relationship.label || 'connected'}`}
                data-tip={relationship.label ? 'Change how they’re connected' : 'Say how they’re connected'}
                onClick={() => setLabelling(relationship.id)}
              >
                {relationship.label || '+'}
              </button>
            );
          })}
        </div>
        {cast.length === 0 && <p className="empty">Everyone who speaks in your script turns up here by themselves.</p>}
        {cast.length > 1 && relationships.length === 0 && (
          <p className="map-hint">Drag the dot on somebody’s card to somebody else to say how they’re connected.</p>
        )}
      </div>
      {menu && <PopupMenu label="Character" {...menu} onClose={() => setMenu(null)} />}
    </>
  );
}

/** Says how two people are connected, right on their line. Enter keeps it, and Escape leaves it as it was. */
function LabelBox(props: {
  relationship: Relationship;
  names: string;
  style: { left: number; top: number };
  onDone: (text: string) => void;
  onRemove: () => void;
}) {
  const { relationship, names, style, onDone, onRemove } = props;
  const isOver = useRef(false);
  const finish = (act: () => void) => {
    if (isOver.current) return;
    isOver.current = true;
    act();
  };
  return (
    <div className="label-box" style={style}>
      <input
        type="text"
        aria-label={`How ${names} are connected`}
        placeholder="How they’re connected"
        autoFocus
        defaultValue={relationship.label}
        onFocus={({ target }) => target.select()}
        onBlur={({ target }) => finish(() => onDone(target.value.trim()))}
        onKeyDown={({ key, currentTarget }) => {
          if (key === 'Enter') finish(() => onDone(currentTarget.value.trim()));
          else if (key === 'Escape') finish(() => onDone(relationship.label));
        }}
      />
      <button className="tool" aria-label={`Disconnect ${names}`} data-tip="They aren’t connected" onMouseDown={keepFocus} onClick={() => finish(onRemove)}>
        <Icon name="bin" />
      </button>
    </div>
  );
}
