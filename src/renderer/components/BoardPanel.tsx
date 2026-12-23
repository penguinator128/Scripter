import { type KeyboardEvent, type PointerEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  type Board, type BoardFrame, type BoardLink, type BoardNode, connect, emptyBoard, fillBoard, frameAround, grid, heightOf, moveItems, type NodeKind, nodeKinds, nodeWidth, removeItems, snap,
} from '../../shared/script/board';
import type { Scene } from '../../shared/script/scenes';
import { type LabelColour, emptySceneInfo, labelColours, newId, newLine } from '../../shared/script/schema';
import { shotLines } from '../../shared/script/shots';
import type { App } from '../app';
import { changeBoard } from '../editor/board-commands';
import { changeLineText, changeSceneInfo } from '../editor/scene-commands';
import type { Session } from '../session';
import { useStore } from '../store';
import { pictureUrl } from '../pictures';
import { readPicture } from '../title-art';
import { BoardOrderDialog } from './BoardOrderDialog';
import { Dialog } from './Dialog';
import { Icon } from './Icon';
import { type MenuChoice, PopupMenu } from './PopupMenu';

interface Point {
  x: number;
  y: number;
}
interface View extends Point {
  zoom: number;
}
type Drag = { start: Point; now: Point } & (
  | { kind: 'pan'; view: View }
  | { kind: 'select' }
  | { kind: 'move'; ids: Set<string>; clicked: string }
  | { kind: 'link'; from: string }
  | { kind: 'size'; frame: BoardFrame }
);

const furthest = { out: 0.2, in: 2 };
const limit = (zoom: number) => Math.min(furthest.in, Math.max(furthest.out, zoom));
const capitalise = (text: string) => text[0]!.toUpperCase() + text.slice(1);

/** Everything around the nodes and frames, or a small space when there's nothing. */
function boundsOf({ nodes, frames }: Board) {
  const boxes = [...nodes.map((node) => ({ x: node.x, y: node.y, width: nodeWidth, height: heightOf(node) })), ...frames];
  if (boxes.length === 0) return { x: 0, y: 0, width: 400, height: 300 };
  const x = Math.min(...boxes.map((box) => box.x));
  const y = Math.min(...boxes.map((box) => box.y));
  const width = Math.max(...boxes.map((box) => box.x + box.width)) - x;
  return { x, y, width, height: Math.max(...boxes.map((box) => box.y + box.height)) - y };
}

/** Scenes, ideas and anything else as nodes you can move around and connect. */
export function BoardPanel({ app, session }: { app: App; session: Session }) {
  const { editor } = session;
  const { doc, scenes, scene: current, settings } = useStore(editor.snapshot);
  const [boardId, setBoardId] = useState(settings.boards[0]?.id ?? '');
  const [view, setView] = useState<View>({ x: 20, y: 20, zoom: 1 });
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [drag, setDrag] = useState<Drag | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [isSnapping, setIsSnapping] = useState(true);
  const [menu, setMenu] = useState<{ x: number; y: number; choices: MenuChoice[] } | null>(null);
  const [naming, setNaming] = useState<'new' | 'rename' | null>(null);
  const [isOrdering, setIsOrdering] = useState(false);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const canvas = useRef<HTMLDivElement>(null);
  const picture = useRef<HTMLInputElement>(null);
  const pictureAt = useRef<Point>({ x: 0, y: 0 });
  const isSpaceDown = useRef(false);
  const fitted = useRef('');

  const saved = settings.boards.find(({ id }) => id === boardId) ?? settings.boards[0] ?? emptyBoard('scenes', 'Scenes', true);
  const sceneById = useMemo(() => new Map(scenes.map((scene) => [scene.id, scene])), [scenes]);
  const shots = useMemo(() => new Map(shotLines(doc, scenes).map((shot) => [shot.id, shot])), [doc, scenes]);
  const filled = useMemo(() => fillBoard(saved, scenes.map(({ id }) => id)), [saved, scenes]);
  // While something is being dragged, it's only drawn in its new place. Letting go is one change.
  const step = drag ? { x: (drag.now.x - drag.start.x) / view.zoom, y: (drag.now.y - drag.start.y) / view.zoom } : { x: 0, y: 0 };
  const snapped = isSnapping ? { x: snap(step.x), y: snap(step.y) } : { x: Math.round(step.x), y: Math.round(step.y) };
  const sized = (frame: BoardFrame) => ({
    ...frame,
    width: Math.max(nodeWidth, frame.width + snapped.x),
    height: Math.max(4 * grid, frame.height + snapped.y),
  });
  const board =
    drag?.kind === 'move'
      ? moveItems(filled, drag.ids, snapped.x, snapped.y)
      : drag?.kind === 'size'
        ? { ...filled, frames: filled.frames.map((frame) => (frame.id === drag.frame.id ? sized(frame) : frame)) }
        : filled;
  // A node whose scene has been deleted waits out of sight, in case Undo brings the scene back.
  const isHere = ({ kind, link }: BoardNode) => !link || (kind === 'shot' ? shots.has(link) : sceneById.has(link));
  const nodes = board.nodes.filter(isHere);
  const nodeById = new Map(nodes.map((node) => [node.id, node]));
  const links = board.links.filter(({ from, to }) => nodeById.has(from) && nodeById.has(to));

  const change = (make: (board: Board) => Board, tr = editor.state.tr) =>
    void editor.apply(changeBoard(editor.state, editor.snapshot.value.scenes, saved, make, tr));
  const changeNode = (id: string, part: Partial<BoardNode>) =>
    change((now) => ({ ...now, nodes: now.nodes.map((node) => (node.id === id ? { ...node, ...part } : node)) }));

  const textOf = (node: BoardNode) => {
    if (!node.link) return node.text;
    return node.kind === 'shot' ? shots.get(node.link)!.text : sceneById.get(node.link)!.heading;
  };
  const colourOf = (node: BoardNode) => (node.kind === 'scene' && node.link ? sceneById.get(node.link)!.info.label : node.colour);
  const wanted = search.trim().toLowerCase();
  const isMatch = (node: BoardNode) => {
    const scene = node.kind === 'scene' && node.link ? sceneById.get(node.link) : undefined;
    return [textOf(node), scene?.info.synopsis, scene?.number, ...(scene?.characters ?? [])].join('\n').toLowerCase().includes(wanted);
  };

  const pointIn = (event: { clientX: number; clientY: number }): Point => {
    const { left, top } = canvas.current!.getBoundingClientRect();
    return { x: event.clientX - left, y: event.clientY - top };
  };
  const onBoard = ({ x, y }: Point): Point => ({ x: (x - view.x) / view.zoom, y: (y - view.y) / view.zoom });
  const middle = () => onBoard({ x: size.width / 2 - (nodeWidth / 2) * view.zoom, y: size.height / 2 - 40 * view.zoom });

  const zoomTo = (zoom: number, at: Point = { x: size.width / 2, y: size.height / 2 }) =>
    setView((now) => {
      const next = limit(zoom);
      const scale = next / now.zoom;
      return { zoom: next, x: at.x - (at.x - now.x) * scale, y: at.y - (at.y - now.y) * scale };
    });
  const fit = () => {
    const { x, y, width, height } = boundsOf({ ...board, nodes });
    const zoom = limit(Math.min(1, (size.width - 40) / width, (size.height - 60) / height));
    setView({ zoom, x: (size.width - width * zoom) / 2 - x * zoom, y: (size.height - height * zoom) / 2 - y * zoom });
  };
  const centreOn = (point: Point) =>
    setView((now) => ({ ...now, x: size.width / 2 - point.x * now.zoom, y: size.height / 2 - point.y * now.zoom }));

  useEffect(() => {
    const element = canvas.current!;
    const observer = new ResizeObserver(() => setSize({ width: element.clientWidth, height: element.clientHeight }));
    observer.observe(element);
    // React's own wheel events can't stop the window from zooming.
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      const { left, top } = element.getBoundingClientRect();
      const at = { x: event.clientX - left, y: event.clientY - top };
      setView((now) => {
        if (!event.ctrlKey && !event.metaKey) return { ...now, x: now.x - event.deltaX, y: now.y - event.deltaY };
        const zoom = limit(now.zoom * Math.exp(-event.deltaY / 200));
        const scale = zoom / now.zoom;
        return { zoom, x: at.x - (at.x - now.x) * scale, y: at.y - (at.y - now.y) * scale };
      });
    };
    element.addEventListener('wheel', wheel, { passive: false });
    return () => {
      observer.disconnect();
      element.removeEventListener('wheel', wheel);
    };
  }, []);

  useEffect(() => {
    if (size.width < 100 || fitted.current === saved.id) return;
    fitted.current = saved.id;
    fit();
  });

  const add = (kind: NodeKind, at: Point, part: Partial<BoardNode> = {}) => {
    const id = newId();
    const place = isSnapping ? { x: snap(at.x), y: snap(at.y) } : { x: Math.round(at.x), y: Math.round(at.y) };
    change((now) => ({
      ...now,
      removed: now.removed.filter((scene) => scene !== part.link),
      nodes: [...now.nodes, { id, kind, ...place, text: '', link: null, colour: null, image: '', ...part }],
    }));
    setSelected(new Set([id]));
    if (!part.link && !part.image && !part.text) setEditing(id);
  };
  const addScene = (link: string, at: Point) => {
    const here = board.nodes.find((node) => node.kind === 'scene' && node.link === link);
    if (here) changeNode(here.id, { x: snap(at.x), y: snap(at.y) });
    else add('scene', at, { link });
  };
  const remove = (ids: Set<string>) => {
    change((now) => removeItems(now, ids));
    setSelected(new Set());
  };

  /** What the Inspector shows for something on the board. */
  const inspect = (id: string) => {
    const kind = links.some((link) => link.id === id) ? 'link' : board.frames.some((frame) => frame.id === id) ? 'frame' : 'node';
    session.inspect({ kind, board: saved.id, id });
  };
  const picked = selected.size === 1 ? [...selected][0]! : null;
  useEffect(() => {
    if (picked) inspect(picked);
    else if ('board' in session.inspected.value) session.inspect({ kind: 'cursor' });
    // Only when something else is picked, and not every time the board is drawn.
  }, [picked, saved.id]);

  const jump = (node: BoardNode) => {
    if (!node.link) return;
    if (node.kind === 'shot') app.goToLine(node.link);
    else app.goToScene(node.link);
    inspect(node.id);
    // The keys stay with the board, so Delete can't reach the script by surprise.
    canvas.current?.focus({ preventScroll: true });
  };

  /** Adds a scene to the script from an idea. The words are the idea's own. */
  const makeScene = (node: BoardNode) => {
    const [heading = '', ...rest] = node.text.split('\n');
    const synopsis = rest.join('\n').trim();
    const line = newLine('scene', heading.trim(), { scene: { ...emptySceneInfo, synopsis } });
    const from = links.find(({ to }) => to === node.id)?.from;
    const before = from && nodeById.get(from);
    const place = before && before.kind === 'scene' && before.link ? sceneById.get(before.link) : undefined;
    const { state } = editor;
    const link = line.attrs.id as string;
    change((now) => ({
      ...now,
      nodes: now.nodes.filter((one) => one.link !== link).map((one) => (one.id === node.id ? { ...one, kind: 'scene', link, text: '' } : one)),
    }), state.tr.insert(place ? place.to : state.doc.content.size, line));
  };

  const finishEditing = (node: BoardNode, text: string) => {
    setEditing(null);
    if (text === textOf(node)) return;
    if (node.link) editor.apply(changeLineText(editor.state, node.link, text.replaceAll('\n', ' ')));
    else changeNode(node.id, { text });
  };

  const setColour = (colour: LabelColour | null) => {
    const tr = editor.state.tr;
    for (const id of selected) {
      const node = nodeById.get(id);
      if (node?.kind === 'scene' && node.link) changeSceneInfo(editor.state, node.link, { label: colour }, tr);
    }
    const paint = <T extends { id: string; colour: LabelColour | null }>(item: T): T =>
      selected.has(item.id) && item.colour !== colour ? { ...item, colour } : item;
    change((now) => ({ ...now, nodes: now.nodes.map(paint), links: now.links.map(paint), frames: now.frames.map(paint) }), tr);
  };

  const addChoices = (at: Point, open: Point): MenuChoice[] => {
    const offBoard = scenes.filter(({ id }) => !nodes.some(({ kind, link }) => kind === 'scene' && link === id));
    const newShots = [...shots.values()].filter(({ id }) => !nodes.some(({ link }) => link === id));
    const people = [...new Set(scenes.flatMap(({ characters }) => characters))].sort();
    const more = (name: string, choices: MenuChoice[], separate = false): MenuChoice[] =>
      choices.length > 0 ? [{ name, separate, run: () => setMenu({ ...open, choices }) }] : [];
    return [
      ...(['idea', 'shot', 'character', 'note'] as const).map((kind) => ({ name: nodeKinds[kind], run: () => add(kind, at) })),
      {
        name: 'Image…',
        run: () => {
          pictureAt.current = at;
          picture.current!.click();
        },
      },
      ...more('Scene from the Script…', offBoard.map((scene) => ({ name: sceneName(scene), run: () => addScene(scene.id, at) })), true),
      ...more('Shot from the Script…', newShots.map((shot) => ({ name: shot.text, run: () => add('shot', at, { link: shot.id }) }))),
      ...more('Character from the Script…', people.map((text) => ({ name: text, run: () => add('character', at, { text }) }))),
    ];
  };
  const nodeChoices = (node: BoardNode): MenuChoice[] => [
    ...(node.link ? [{ name: 'Go to It in the Script', run: () => jump(node) }] : []),
    { name: 'Edit', run: () => setEditing(node.id) },
    ...(node.kind === 'idea' ? [{ name: 'Turn into a Scene', run: () => makeScene(node) }] : []),
    { name: 'Take off the Board', separate: true, run: () => remove(selected.has(node.id) ? selected : new Set([node.id])) },
  ];
  const boardChoices = (): MenuChoice[] => [
    {
      name: 'Connect Scenes in Script Order',
      run: () =>
        change((now) => {
          const inOrder = scenes.flatMap(({ id }) => now.nodes.filter((node) => node.kind === 'scene' && node.link === id));
          return inOrder.slice(1).reduce((all, node, index) => connect(all, inOrder[index]!.id, node.id, newId()), now);
        }),
    },
    {
      name: `${saved.hasAllScenes ? '✓' : '\u2003'} Show Every Scene`,
      run: () => change((now) => ({ ...now, hasAllScenes: !now.hasAllScenes, removed: [] })),
    },
    { name: 'New Board…', separate: true, run: () => setNaming('new') },
    { name: 'Rename Board…', run: () => setNaming('rename') },
    ...(settings.boards.length > 1
      ? [
          {
            name: 'Delete Board',
            run: () => {
              const boards = settings.boards.filter(({ id }) => id !== saved.id);
              editor.changeSettings({ boards });
              setBoardId(boards[0]!.id);
              app.say(`Deleted the “${saved.name}” board. Undo brings it back.`);
            },
          },
        ]
      : []),
  ];

  const idAt = (event: { target: EventTarget }, name: string) =>
    (event.target as Element).closest<HTMLElement>(`[data-${name}]`)?.getAttribute(`data-${name}`) ?? null;

  const press = (event: PointerEvent<HTMLDivElement>) => {
    if ((event.target as Element).closest('input, textarea, button, select, .board-tools, .mini-map')) return;
    const start = pointIn(event);
    const begin = (drag: Drag) => {
      canvas.current!.setPointerCapture(event.pointerId);
      setDrag(drag);
    };
    if (event.button === 1 || (event.button === 0 && isSpaceDown.current)) return begin({ kind: 'pan', view, start, now: start });
    if (event.button !== 0) return;
    canvas.current!.focus({ preventScroll: true });
    const from = idAt(event, 'port');
    if (from) return begin({ kind: 'link', from, start, now: start });
    const resizing = board.frames.find(({ id }) => id === idAt(event, 'size'));
    if (resizing) return begin({ kind: 'size', frame: resizing, start, now: start });
    const isAdding = event.shiftKey || event.metaKey || event.ctrlKey;
    const link = idAt(event, 'link');
    if (link) return setSelected(new Set([link]));
    const item = idAt(event, 'item');
    if (!item) {
      if (!isAdding) setSelected(new Set());
      return begin({ kind: 'select', start, now: start });
    }
    let ids = selected.has(item) ? selected : new Set([item]);
    if (isAdding) {
      ids = new Set(selected);
      if (!ids.delete(item)) ids.add(item);
    }
    setSelected(ids);
    if (ids.has(item)) begin({ kind: 'move', ids, clicked: isAdding ? '' : item, start, now: start });
  };

  const release = (event: PointerEvent<HTMLDivElement>) => {
    if (!drag) return;
    setDrag(null);
    const hasMoved = Math.hypot(drag.now.x - drag.start.x, drag.now.y - drag.start.y) > 3;
    if (drag.kind === 'move') {
      const node = nodeById.get(drag.clicked);
      if (hasMoved) change((now) => moveItems(now, drag.ids, snapped.x, snapped.y));
      else if (node) jump(node);
    } else if (drag.kind === 'size' && hasMoved) {
      change((now) => ({ ...now, frames: now.frames.map((frame) => (frame.id === drag.frame.id ? sized(frame) : frame)) }));
    } else if (drag.kind === 'link') {
      const under = document.elementFromPoint(event.clientX, event.clientY)?.closest('[data-item]')?.getAttribute('data-item');
      if (under && nodeById.has(under)) change((now) => connect(now, drag.from, under, newId()));
    } else if (drag.kind === 'select' && hasMoved) {
      const a = onBoard(drag.start);
      const b = onBoard(drag.now);
      const [left, right] = [Math.min(a.x, b.x), Math.max(a.x, b.x)];
      const [top, bottom] = [Math.min(a.y, b.y), Math.max(a.y, b.y)];
      const caught = nodes.filter((node) => node.x < right && node.x + nodeWidth > left && node.y < bottom && node.y + heightOf(node) > top);
      setSelected((now) => new Set([...now, ...caught.map(({ id }) => id)]));
    }
  };

  const pressKey = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget) return;
    const arrows: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    const arrow = arrows[event.key];
    if (event.key === ' ') isSpaceDown.current = true;
    else if (selected.size === 0) return;
    else if (event.key === 'Delete' || event.key === 'Backspace') remove(selected);
    else if (event.key === 'Escape') setSelected(new Set());
    else if (event.key === 'Enter' && selected.size === 1) setEditing([...selected][0]!);
    else if (arrow) change((now) => moveItems(now, selected, arrow[0] * grid, arrow[1] * grid));
    else return;
    event.preventDefault();
  };

  const showNextMatch = () => {
    const matches = nodes.filter(isMatch);
    if (!wanted || matches.length === 0) return;
    const at = matches.findIndex(({ id }) => selected.has(id));
    const node = matches[(at + 1) % matches.length]!;
    setSelected(new Set([node.id]));
    centreOn({ x: node.x + nodeWidth / 2, y: node.y + heightOf(node) / 2 });
  };

  const openMenu = (event: { currentTarget: Element }, choices: (open: Point) => MenuChoice[]) => {
    const { left, bottom } = event.currentTarget.getBoundingClientRect();
    const open = { x: left, y: bottom + 2 };
    setMenu({ ...open, choices: choices(open) });
  };

  const pickedLink = selected.size === 1 ? links.find(({ id }) => selected.has(id)) : undefined;
  const pickedNodes = nodes.filter(({ id }) => selected.has(id));
  const pickedColours = [...pickedNodes.map(colourOf), ...[...links, ...board.frames].filter(({ id }) => selected.has(id)).map(({ colour }) => colour)];
  const drawing = drag?.kind === 'link' ? nodeById.get(drag.from) : undefined;

  return (
    <div className="board">
      <header>
        <select aria-label="Board" value={saved.id} onChange={(event) => { setBoardId(event.target.value); setSelected(new Set()); }}>
          {settings.boards.map(({ id, name }) => (
            <option key={id} value={id}>{name}</option>
          ))}
        </select>
        <button className="tool" aria-label="Board options" data-tip="Board options" aria-haspopup="menu" onClick={(event) => openMenu(event, boardChoices)}>⋯</button>
        <button className="tool with-text" aria-haspopup="menu" data-tip="Add a node. You can also double-click an empty space." onClick={(event) => openMenu(event, (open) => addChoices(middle(), open))}>
          <Icon name="add" />
          Add Node
        </button>
        <button className="tool with-text" data-tip="Put the scenes in your script in the order they’re connected here" onClick={() => setIsOrdering(true)}>
          Apply Board Order…
        </button>
        <input type="search" placeholder="Search" aria-label="Search the board" value={search} onChange={(event) => setSearch(event.target.value)} onKeyDown={(event) => event.key === 'Enter' && showNextMatch()} />
        <span className="space" />
        <button className="tool with-text" aria-pressed={isSnapping} data-tip="Line nodes up with the dots" onClick={() => setIsSnapping(!isSnapping)}>Snap</button>
        <button className="tool" aria-label="Zoom out" onClick={() => zoomTo(view.zoom / 1.25)}>−</button>
        <button className="tool with-text" data-tip="Back to 100%" onClick={() => zoomTo(1)}>{Math.round(view.zoom * 100)}%</button>
        <button className="tool" aria-label="Zoom in" onClick={() => zoomTo(view.zoom * 1.25)}>+</button>
        <button className="tool with-text" data-tip="Show the whole board" onClick={fit}>Fit</button>
      </header>
      <div
        ref={canvas}
        className={`board-canvas${drag?.kind === 'pan' ? ' panning' : ''}`}
        role="application"
        aria-label="Node board"
        tabIndex={0}
        style={{
          backgroundPosition: `${view.x}px ${view.y}px`,
          backgroundSize: `${grid * view.zoom * (view.zoom < 0.5 ? 4 : 1)}px ${grid * view.zoom * (view.zoom < 0.5 ? 4 : 1)}px`,
        }}
        onPointerDown={press}
        onPointerMove={(event) => {
          if (!drag) return;
          const now = pointIn(event);
          setDrag({ ...drag, now });
          if (drag.kind === 'pan') setView({ ...drag.view, x: drag.view.x + now.x - drag.start.x, y: drag.view.y + now.y - drag.start.y });
        }}
        onPointerUp={release}
        onPointerCancel={() => setDrag(null)}
        onKeyDown={pressKey}
        onKeyUp={(event) => {
          if (event.key === ' ') isSpaceDown.current = false;
        }}
        onBlur={() => (isSpaceDown.current = false)}
        onDoubleClick={(event) => {
          if ((event.target as Element).closest('input, textarea, button, select, .board-tools, .mini-map, [data-link]')) return;
          const item = idAt(event, 'item');
          if (item) return setEditing(item);
          const { x, y } = onBoard(pointIn(event));
          add('idea', { x: x - nodeWidth / 2, y: y - 2 * grid });
        }}
        onContextMenu={(event) => {
          event.preventDefault();
          const open = { x: event.clientX, y: event.clientY };
          const node = nodeById.get(idAt(event, 'item') ?? '');
          setMenu({ ...open, choices: node ? nodeChoices(node) : addChoices(onBoard(pointIn(event)), open) });
        }}
        onDragOver={(event) => {
          if (event.dataTransfer.types.includes('text/x-scene')) event.preventDefault();
        }}
        onDrop={(event) => {
          const id = event.dataTransfer.getData('text/x-scene');
          if (!id) return;
          event.preventDefault();
          const { x, y } = onBoard(pointIn(event));
          addScene(id, { x: x - nodeWidth / 2, y: y - 2 * grid });
        }}
      >
        <div className="board-space" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.zoom})` }}>
          {board.frames.map((frame) => (
            <div
              key={frame.id}
              className={`board-frame${selected.has(frame.id) ? ' selected' : ''}`}
              data-label={frame.colour ?? undefined}
              style={{ left: frame.x, top: frame.y, width: frame.width, height: frame.height }}
            >
              <div className="frame-name" data-item={frame.id}>
                {editing === frame.id ? (
                  <NodeText
                    label="Group name"
                    text={frame.name}
                    onDone={(name) => {
                      setEditing(null);
                      if (name !== frame.name) change((now) => ({ ...now, frames: now.frames.map((one) => (one.id === frame.id ? { ...one, name } : one)) }));
                    }}
                  />
                ) : (
                  frame.name || 'Group'
                )}
              </div>
              <span className="frame-size" data-size={frame.id} />
            </div>
          ))}
          <svg className="board-links" aria-hidden="true">
            <defs>
              <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                <path d="M0 0 10 5 0 10z" fill="context-stroke" />
              </marker>
            </defs>
            {links.map((link) => (
              <LinkLine key={link.id} link={link} from={nodeById.get(link.from)!} to={nodeById.get(link.to)!} isSelected={selected.has(link.id)} />
            ))}
            {drawing && drag && (
              <path className="link-line" d={curve({ x: drawing.x + nodeWidth, y: drawing.y + heightOf(drawing) / 2 }, onBoard(drag.now))} />
            )}
          </svg>
          {nodes.map((node) => {
            const scene = node.kind === 'scene' && node.link ? sceneById.get(node.link) : undefined;
            const text = textOf(node);
            return (
              <div
                key={node.id}
                className={['board-node', `${node.kind}-node`, selected.has(node.id) && 'selected', scene && scene.id === current?.id && 'current', wanted && !isMatch(node) && 'faded', scene?.omitted && 'omitted-scene'].filter(Boolean).join(' ')}
                data-item={node.id}
                data-label={colourOf(node) ?? undefined}
                role="group"
                aria-label={`${nodeKinds[node.kind]}: ${text || 'blank'}`}
                style={{ left: node.x, top: node.y, width: nodeWidth, height: heightOf(node) }}
              >
                <small>{scene ? `Scene ${scene.number}` : nodeKinds[node.kind]}</small>
                {node.image && <img src={pictureUrl(node.image)} alt="" draggable={false} />}
                {editing === node.id && !scene?.omitted ? (
                  <NodeText label={`${nodeKinds[node.kind]} text`} text={text} onDone={(value) => finishEditing(node, value)} />
                ) : (
                  <p className="node-text">{text || (scene ? 'Untitled scene' : '')}</p>
                )}
                {scene?.info.synopsis && <p className="node-synopsis">{scene.info.synopsis}</p>}
                <span className="port" data-port={node.id} data-tip="Drag to another node to connect them" />
              </div>
            );
          })}
        </div>
        {drag?.kind === 'select' && (
          <div
            className="selection-box"
            style={{
              left: Math.min(drag.start.x, drag.now.x),
              top: Math.min(drag.start.y, drag.now.y),
              width: Math.abs(drag.now.x - drag.start.x),
              height: Math.abs(drag.now.y - drag.start.y),
            }}
          />
        )}
        {nodes.length === 0 && board.frames.length === 0 && (
          <p className="empty">Double-click to add an idea, or drag a scene here from the Scenes panel.</p>
        )}
        {selected.size > 0 && !drag && (
          <div className="board-tools">
            {pickedLink && (
              <>
                <input
                  key={pickedLink.id}
                  type="text"
                  aria-label="Connection label"
                  placeholder="Label"
                  defaultValue={pickedLink.label}
                  onKeyDown={(event) => event.key === 'Enter' && event.currentTarget.blur()}
                  onBlur={(event) => {
                    const label = event.target.value.trim();
                    if (label !== pickedLink.label) changeLink(pickedLink.id, { label });
                  }}
                />
                <select aria-label="Direction" value={pickedLink.direction} onChange={(event) => changeLink(pickedLink.id, { direction: event.target.value as BoardLink['direction'] })}>
                  <option value="forward">One way</option>
                  <option value="both">Both ways</option>
                  <option value="none">No arrows</option>
                </select>
                <button onClick={() => changeLink(pickedLink.id, { from: pickedLink.to, to: pickedLink.from })}>Turn Round</button>
              </>
            )}
            <div className="swatches">
              <button aria-label="No colour" data-tip="No colour" className="swatch none" aria-pressed={pickedColours.every((colour) => !colour)} onClick={() => setColour(null)} />
              {labelColours.map((colour) => (
                <button key={colour} className="swatch" data-label={colour} aria-label={capitalise(colour)} data-tip={settings.labelNames[colour] || capitalise(colour)} aria-pressed={pickedColours.every((one) => one === colour)} onClick={() => setColour(colour)} />
              ))}
            </div>
            {pickedNodes.length > 0 && <button data-tip="Put a titled box around these" onClick={() => change((now) => frameAround(now, selected, newId()))}>Group</button>}
            {pickedNodes.length === 1 && pickedNodes[0]!.kind === 'idea' && <button onClick={() => makeScene(pickedNodes[0]!)}>Turn into a Scene</button>}
            <button data-tip="Take it off the board. The script stays as it is." onClick={() => remove(selected)}>Remove</button>
          </div>
        )}
        <MiniMap board={{ ...board, nodes }} view={view} size={size} onMove={centreOn} />
      </div>
      <input
        ref={picture}
        type="file"
        accept="image/*"
        hidden
        onChange={async (event) => {
          const input = event.currentTarget;
          const file = input.files?.[0];
          input.value = '';
          if (!file) return;
          const image = await readPicture(file, 640);
          if (image) add('image', pictureAt.current, { image });
          else app.say('That picture couldn’t be opened. Try a PNG or JPEG.');
        }}
      />
      {menu && <PopupMenu key={menu.choices[0]?.name} label="Board" x={menu.x} y={menu.y} choices={menu.choices} onClose={() => setMenu(null)} />}
      {naming && (
        <BoardName
          name={naming === 'rename' ? saved.name : ''}
          onClose={() => setNaming(null)}
          onDone={(name) => {
            setNaming(null);
            if (naming === 'rename') return change((now) => ({ ...now, name }));
            const id = newId();
            editor.changeSettings({ boards: [...settings.boards, emptyBoard(id, name)] });
            setBoardId(id);
            setSelected(new Set());
          }}
        />
      )}
      {isOrdering && <BoardOrderDialog board={{ ...board, nodes }} scenes={scenes} session={session} app={app} onClose={() => setIsOrdering(false)} />}
    </div>
  );

  function changeLink(id: string, part: Partial<BoardLink>) {
    change((now) => ({ ...now, links: now.links.map((link) => (link.id === id ? { ...link, ...part } : link)) }));
  }
}

export const sceneName = ({ number, heading }: Scene) => `${number}. ${heading || 'Untitled scene'}`;

function curve(from: Point, to: Point): string {
  const bend = Math.max(40, Math.min(160, Math.abs(to.x - from.x) / 2));
  return `M${from.x} ${from.y} C${from.x + bend} ${from.y} ${to.x - bend} ${to.y} ${to.x} ${to.y}`;
}

function LinkLine({ link, from, to, isSelected }: { link: BoardLink; from: BoardNode; to: BoardNode; isSelected: boolean }) {
  const start = { x: from.x + nodeWidth, y: from.y + heightOf(from) / 2 };
  const end = { x: to.x, y: to.y + heightOf(to) / 2 };
  const path = curve(start, end);
  return (
    <g data-link={link.id} data-label={link.colour ?? undefined} className={isSelected ? 'selected' : undefined}>
      <path className="link-reach" d={path} />
      <path
        className="link-line"
        d={path}
        markerEnd={link.direction === 'none' ? undefined : 'url(#arrow)'}
        markerStart={link.direction === 'both' ? 'url(#arrow)' : undefined}
      />
      {link.label && (
        <text x={(start.x + end.x) / 2} y={(start.y + end.y) / 2 - 6} textAnchor="middle">
          {link.label}
        </text>
      )}
    </g>
  );
}

/** Enter finishes, Shift Enter starts a new row, Escape leaves it as it was. */
function NodeText({ label, text, onDone }: { label: string; text: string; onDone: (text: string) => void }) {
  const isOver = useRef(false);
  const finish = (value: string) => {
    if (isOver.current) return;
    isOver.current = true;
    onDone(value);
  };
  return (
    <textarea
      aria-label={label}
      autoFocus
      defaultValue={text}
      onFocus={(event) => event.target.select()}
      onBlur={(event) => finish(event.target.value)}
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.key === 'Escape') finish(text);
        else if (event.key === 'Enter' && !event.shiftKey) {
          event.preventDefault();
          finish(event.currentTarget.value);
        }
      }}
    />
  );
}

function MiniMap({ board, view, size, onMove }: { board: Board; view: View; size: { width: number; height: number }; onMove: (point: Point) => void }) {
  const map = useRef<SVGSVGElement>(null);
  if (size.width < 420 || size.height < 200) return null;
  const seen = { x: -view.x / view.zoom, y: -view.y / view.zoom, width: size.width / view.zoom, height: size.height / view.zoom };
  const all = boundsOf(board);
  const x = Math.min(all.x, seen.x);
  const y = Math.min(all.y, seen.y);
  const width = Math.max(all.x + all.width, seen.x + seen.width) - x;
  const height = Math.max(all.y + all.height, seen.y + seen.height) - y;
  const move = (event: PointerEvent) => {
    if (event.buttons !== 1) return;
    const at = new DOMPoint(event.clientX, event.clientY).matrixTransform(map.current!.getScreenCTM()!.inverse());
    onMove({ x: at.x, y: at.y });
  };
  return (
    <svg ref={map} className="mini-map" viewBox={`${x} ${y} ${width} ${height}`} aria-hidden="true" onPointerDown={move} onPointerMove={move}>
      {board.frames.map((frame) => (
        <rect key={frame.id} className="mini-frame" x={frame.x} y={frame.y} width={frame.width} height={frame.height} />
      ))}
      {board.nodes.map((node) => (
        <rect key={node.id} className="mini-node" x={node.x} y={node.y} width={nodeWidth} height={heightOf(node)} />
      ))}
      <rect className="mini-view" {...seen} />
    </svg>
  );
}

function BoardName({ name, onDone, onClose }: { name: string; onDone: (name: string) => void; onClose: () => void }) {
  const [value, setValue] = useState(name);
  return (
    <Dialog title={name ? 'Rename board' : 'New board'} className="small" onClose={onClose}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (value.trim()) onDone(value.trim());
        }}
      >
        <input type="text" aria-label="Board name" autoFocus value={value} onChange={(event) => setValue(event.target.value)} />
        <footer>
          <button type="button" onClick={onClose}>
            Cancel
          </button>
          <button className="main" disabled={!value.trim()}>
            Save
          </button>
        </footer>
      </form>
    </Dialog>
  );
}
