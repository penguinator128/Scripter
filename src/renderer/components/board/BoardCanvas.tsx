import { type ClipboardEvent, type DragEvent, type KeyboardEvent, type PointerEvent, type RefObject, useEffect, useMemo, useRef, useState } from 'react';
import type { Point } from '../../../shared/film/people';
import { type Face, faceOf } from '../../../shared/board/faces';
import { closestTo, nextThatWay, type Way } from '../../../shared/board/near';
import { type Box, overlaps } from '../../../shared/board/routes';
import { pointsOf, type Shape, shapeFrom, type ShapePoint, shapePath, shapeThrough } from '../../../shared/board/shapes';
import { tidy } from '../../../shared/board/tidy';
import {
  areaColour, blankNode, type Board, type BoardFrame, type BoardLink, type BoardNode, boardsIn, connect, frameAround, grid, insideOf, isInArea, moveItems,
  type NodeKind, nodeHeight, nodeWidth, removeItems, snap, spotAfter, spotNear,
} from '../../../shared/script/board';
import { characterName, sceneName } from '../../../shared/script/scenes';
import { emptySceneInfo, type LabelColour, newId, newLine } from '../../../shared/script/schema';
import type { App } from '../../app';
import { device, steady } from '../../device';
import { addToPlan, changeBeat, newBeat, removeBeats, toggled } from '../../editor/plan-commands';
import { changeLineText, changeSceneInfo } from '../../editor/scene-commands';
import { changeBoard, filledBoard, knownIn } from '../../known';
import { isFromKeys } from '../../menu-key';
import { beatInScript, colourChoices, deleteBeats, sendToScript, stepAfterBeat, storylineChoices } from '../../plan';
import type { Session } from '../../session';
import { fillIn } from '../../shots';
import { useStore } from '../../store';
import { readPicture, unreadable } from '../../title-art';
import { areaAround, dotsFor, spaceFor, useCanvas, type View, ZoomButtons } from '../canvas';
import { useLetGo } from '../controls';
import { formatCount } from '../format';
import { Icon } from '../Icon';
import { nodeName } from '../inspector/BoardSections';
import { type MenuChoice, PopupMenu } from '../PopupMenu';
import { AreaHandles, BoardAreas, resized } from './BoardAreas';
import { BoardCard, type Finish } from './BoardCard';
import { BoardLines, useRoutes } from './BoardLines';
import { BoardTools, EmptyBoard, MiniMap, SelectionTools, ToolHint } from './board-parts';
import { type AddKind, addTools, isAddTool, isAreaTool, pictureKey, type ToolChoice, toolFor } from './tools';

type Drag = { start: Point; now: Point } & (
  | { kind: 'pan'; view: View; area?: string | null }
  /** Catching everything in a box. A click picks the area it was in. */
  | { kind: 'catch'; area: string | null }
  | { kind: 'place'; add: AddKind }
  | { kind: 'move'; ids: Set<string>; clicked: string }
  /** Going into a card from what comes before it, or out to what comes after. */
  | { kind: 'link'; from: string; isInto: boolean }
  | { kind: 'size'; area: BoardFrame; sides: string }
  | { kind: 'shape'; shape: Shape; stroke: Point[] }
  | { kind: 'point'; area: BoardFrame; points: ShapePoint[]; index: number }
);

/** Kinds that take turns when you keep pressing Tab, such as a shot, an idea, then another shot. */
const turns: NodeKind[] = ['idea', 'beat', 'shot', 'note'];
/** Things on the canvas that look after their own clicks. */
const ownClicks = 'input, textarea, button, select, .board-tools, .board-corner, .mini-map';

/** The cards on a board, with everything you can do to them. */
export function BoardCanvas(props: {
  app: App;
  session: Session;
  board: Board;
  search: string;
  /** Goes to the next card that matches the search. */
  showNext: RefObject<() => void>;
  /** Whether you've just gone to this board, so the keys work on it straight away. */
  isOpened: boolean;
}) {
  const { app, session, board: saved, search, showNext, isOpened } = props;
  const { editor } = session;
  const snapshot = useStore(editor.settled);
  const { scene: current, settings, scenes } = snapshot;
  const { storylines } = settings;
  const view = useStore(session.boardView);
  const { isSnapping } = view;
  const following = useStore(session.following);
  const inspected = useStore(session.inspected);
  const nodeToShow = useStore(session.nodeToShow);
  const stepToShow = useStore(session.stepToShow);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [drag, setDrag] = useState<Drag | null>(null);
  const [tool, setTool] = useState<ToolChoice>('select');
  const [writing, setWriting] = useState<string | null>(null);
  const [menu, setMenu] = useState<{ x: number; y: number; choices: MenuChoice[]; message?: string } | null>(null);
  /** The area whose points are showing, and the point you've picked. */
  const [reshaping, setReshaping] = useState<{ id: string; picked: number | null } | null>(null);
  const [isTidying, setIsTidying] = useState(false);
  const ghost = useRef<HTMLDivElement>(null);
  const isSpaceDown = useRef(false);
  /** A card that's only just been added, which goes again if you change your mind. */
  const fresh = useRef<string | null>(null);
  const picking = useRef<HTMLInputElement>(null);
  /** The card a picture's for, or null for a card of its own. */
  const pictureFor = useRef<string | null>(null);

  const known = knownIn(snapshot);
  const { heights } = known;
  const filled = useMemo(() => filledBoard(snapshot, saved), [snapshot, saved]);
  // A card whose scene or shot has been deleted waits out of sight, in case Undo brings that back.
  const faces = useMemo(
    () => new Map(filled.nodes.flatMap((node): [string, Face][] => ((face) => (face ? [[node.id, face]] : []))(faceOf(node, known)))),
    [filled, known],
  );
  const canvas = useCanvas(saved.id, () => everything);
  const { size, pointIn, onCanvas, centreOn } = canvas;
  const takeKeys = () => canvas.element.current?.focus({ preventScroll: true });
  useEffect(() => {
    if (isOpened) takeKeys();
  }, []);
  const boxOf = (node: BoardNode): Box => ({ x: node.x, y: node.y, width: nodeWidth, height: heights(node) });

  // While something's being dragged it's only drawn in its new place. Letting go is one change.
  const step = drag ? { x: (drag.now.x - drag.start.x) / canvas.view.zoom, y: (drag.now.y - drag.start.y) / canvas.view.zoom } : { x: 0, y: 0 };
  const place = ({ x, y }: Point): Point => (isSnapping ? { x: snap(x), y: snap(y) } : { x: Math.round(x), y: Math.round(y) });
  const snapped = place(step);
  const changedArea =
    drag?.kind === 'size' ? resized(drag.area, drag.sides, snapped.x, snapped.y) : drag?.kind === 'point' ? movedPoint(drag, onCanvas(drag.now)) : null;
  const board =
    drag?.kind === 'move'
      ? moveItems(filled, drag.ids, snapped.x, snapped.y, heights)
      : changedArea
        ? { ...filled, frames: filled.frames.map((area) => (area.id === changedArea.id ? changedArea : area)) }
        : filled;
  const nodes = board.nodes.filter(({ id }) => faces.has(id));
  const nodeById = new Map(nodes.map((node) => [node.id, node]));
  const links = board.links.filter(({ from, to }) => nodeById.has(from) && nodeById.has(to));
  const boxes = new Map(nodes.map((node) => [node.id, boxOf(node)]));
  const everything = areaAround([...boxes.values(), ...board.frames]);
  const moving =
    drag?.kind === 'move' && (snapped.x !== 0 || snapped.y !== 0)
      ? new Set([...drag.ids, ...filled.frames.flatMap((area) => (drag.ids.has(area.id) ? [...insideOf(filled, area, heights)] : []))])
      : null;
  const routes = useRoutes(boxes, links, moving);

  const change = (make: (board: Board) => Board, tr = editor.state.tr) => editor.apply(changeBoard(editor, saved.id, make, tr));
  /** The board as it is this moment, in case something's changed since it was drawn. */
  const boardNow = () => {
    const now = editor.snapshot.value;
    return filledBoard(now, boardsIn(now.settings.boards).find(({ id }) => id === saved.id) ?? saved);
  };
  const changeNodes = (ids: Set<string>, make: (node: BoardNode) => Partial<BoardNode>, tr = editor.state.tr) =>
    change((now) => ({ ...now, nodes: now.nodes.map((node) => (ids.has(node.id) ? { ...node, ...make(node) } : node)) }), tr);
  const changeArea = (id: string, part: Partial<BoardFrame>) =>
    change((now) => ({ ...now, frames: now.frames.map((area) => (area.id === id ? { ...area, ...part } : area)) }));
  const changeLink = (id: string, part: Partial<BoardLink>) =>
    change((now) => ({ ...now, links: now.links.map((link) => (link.id === id ? { ...link, ...part } : link)) }));

  const picked = nodes.filter(({ id }) => selected.has(id));
  const wanted = search.trim().toLowerCase();
  const isMatch = (node: BoardNode) => {
    const { label, title, text, scene } = faces.get(node.id)!;
    return [label, title, text, scene?.info.synopsis, ...(scene?.characters ?? [])].join('\n').toLowerCase().includes(wanted);
  };
  const isIn = (id: string, storyline: string) => faces.get(id)!.storylines.includes(storyline);
  /** Where the cards are on screen. What's in an area counts as picked when the area is. */
  const placesOnScreen = () => {
    const { zoom, ...by } = canvas.view;
    const main = new Set([...selected, ...(onlyArea ? insideOf(filled, onlyArea, heights) : [])]);
    const boxOf = ({ id }: BoardNode) => {
      const { x, y, width, height } = boxes.get(id)!;
      return { x: x * zoom + by.x, y: y * zoom + by.y, width: width * zoom, height: height * zoom };
    };
    return { picked: nodes.filter(({ id }) => main.has(id)).map(boxOf), others: nodes.filter(({ id }) => !main.has(id)).map(boxOf) };
  };

  /** The words in a card's text box. A beat's title is its first row. */
  const wordsOf = (node: BoardNode): string => {
    const beat = node.kind === 'beat' && node.link ? known.beats.get(node.link) : undefined;
    if (beat) return [beat.title, beat.text].join('\n').trimEnd();
    if (node.kind === 'scene' && node.link) return known.scenes.get(node.link)!.heading;
    return node.link ? known.shots.get(node.link)!.text : node.text;
  };

  // Adding

  /** Starts writing on a card. Only a new one goes again if you leave it blank. */
  const write = (id: string, isNew = false) => {
    fresh.current = isNew ? id : null;
    setWriting(id);
  };

  /** Adds a card, joined to another one if it came from there. */
  const add = (kind: NodeKind, at: Point, part: Partial<BoardNode> = {}, joined?: { to: BoardNode; isInto: boolean }) => {
    const id = newId();
    const tr = editor.state.tr;
    let link = part.link ?? null;
    if (kind === 'beat' && !link) {
      const beat = newBeat();
      link = beat.id;
      // It goes beside the beat it's joined to in your story too, or at the end.
      const other = joined?.to.kind === 'beat' ? joined.to.link : null;
      const otherStep = other && (known.beats.get(other)?.scene?.id ?? other);
      addToPlan(editor.state, beat, joined?.isInto ? otherStep : other && stepAfterBeat(session, other), tr);
    }
    const node: BoardNode = { ...blankNode(id, kind, place(at)), ...part, link };
    change((now) => {
      const all = { ...now, removed: now.removed.filter((scene) => scene !== link), nodes: [...now.nodes, node] };
      if (!joined) return all;
      return joined.isInto ? connect(all, id, joined.to.id, newId()) : connect(all, joined.to.id, id, newId());
    }, tr);
    setSelected(new Set([id]));
    if (kind !== 'image' && !part.link && !part.text) write(id, true);
  };

  /** Adds the next one along. Two kinds take turns, such as a shot and an idea. */
  const addNext = (node: BoardNode) => {
    const from = links.find(({ to }) => to === node.id)?.from;
    const before = from && nodeById.get(from)!.kind;
    const isTurn = before && before !== node.kind && turns.includes(before);
    const kind = isTurn ? before : node.kind === 'beat' ? 'beat' : 'idea';
    // What's there now, in case finishing the last one made it taller.
    const now = boardNow();
    const here = now.nodes.find(({ id }) => id === node.id) ?? node;
    const at = spotAfter(now.nodes, here, knownIn(editor.snapshot.value).heights);
    add(kind, at, {}, { to: here, isInto: false });
    show({ x: at.x, y: at.y, width: nodeWidth, height: nodeHeight });
  };

  /** Moves the board just enough to see something. */
  const show = ({ x, y, width, height }: Box) => {
    canvas.setView((now) => {
      const nudge = (from: number, length: number, room: number, edge: number) => (from < edge ? edge - from : from + length > room - edge ? room - edge - from - length : 0);
      return {
        ...now,
        x: now.x + nudge(now.x + x * now.zoom, width * now.zoom, size.width, 30),
        y: now.y + nudge(now.y + y * now.zoom, height * now.zoom, size.height, 40),
      };
    });
  };

  const middle = () => onCanvas({ x: size.width / 2 - (nodeWidth / 2) * canvas.view.zoom, y: size.height / 2 - (nodeHeight / 2) * canvas.view.zoom });
  const cardAt = ({ x, y }: Point) => ({ x: x - nodeWidth / 2, y: y - nodeHeight / 2 });

  /** Puts a scene, shot, beat or somebody from the script on the board, or moves the card that's here already. */
  const bring = (kind: NodeKind, link: string | null, text = '', at = spotNear(nodes, middle(), heights)) => {
    const here = nodes.find((node) => node.kind === kind && (link ? node.link === link : characterName(node.text) === characterName(text)));
    if (!here) return add(kind, at, { link, text });
    changeNodes(new Set([here.id]), () => place(at));
    setSelected(new Set([here.id]));
  };

  const addPictures = async (files: File[], at: Point) => {
    let spot = at;
    const made: BoardNode[] = [];
    for (const file of files) {
      const image = await readPicture(file, 640);
      if (!image) {
        app.say(unreadable);
        continue;
      }
      made.push({ ...blankNode(newId(), 'image', place(spot)), image });
      spot = { x: spot.x + nodeWidth + 2 * grid, y: spot.y };
    }
    if (made.length === 0) return;
    change((now) => ({ ...now, nodes: [...now.nodes, ...made] }));
    setSelected(new Set(made.map(({ id }) => id)));
  };
  const setPicture = async (id: string, file: File | null) => {
    const image = file ? await readPicture(file, 640) : '';
    if (image === null) return app.say(unreadable);
    const node = boardNow().nodes.find((one) => one.id === id);
    if (node?.kind === 'beat' && node.link) editor.apply(changeBeat(editor.state, node.link, { picture: image }));
    else changeNodes(new Set([id]), () => ({ image }));
  };
  const choosePicture = (id: string | null) => {
    pictureFor.current = id;
    picking.current!.multiple = id === null;
    picking.current!.click();
  };

  // Changing

  const finishWriting = (node: BoardNode, text: string, how: Finish) => {
    setWriting(null);
    const isNew = fresh.current === node.id;
    fresh.current = null;
    if (how !== 'left') takeKeys();
    // One you've changed your mind about leaves nothing behind.
    if (how === 'cancel' && isNew) {
      setSelected(new Set());
      if (node.kind === 'beat' && node.link) return void editor.apply(removeBeats(editor.state, [node.link]));
      return void change((now) => removeItems(now, new Set([node.id])));
    }
    if (how !== 'cancel' && text !== wordsOf(node)) setWords(node, text);
    if (how === 'next') addNext(node);
  };
  const setWords = (node: BoardNode, text: string) => {
    if (!node.link) return changeNodes(new Set([node.id]), () => ({ text }));
    if (node.kind === 'beat') {
      const [title = '', ...rest] = text.split('\n');
      return editor.apply(changeBeat(editor.state, node.link, { title: title.trim(), text: rest.join('\n').trim() }));
    }
    const words = text.replaceAll('\n', ' ');
    if (node.kind === 'shot' && !editor.has(node.link)) return fillIn(session, node.link, 'description', words);
    return editor.apply(changeLineText(editor.state, node.link, words));
  };

  /** Takes things off the board. A beat only lives in your plan, so on the board for beats it's deleted. */
  const remove = (ids: Set<string>) => {
    const beats = saved.hasAllBeats ? nodes.flatMap(({ id, kind, link }) => (ids.has(id) && kind === 'beat' && link ? [link] : [])) : [];
    const others = new Set([...ids].filter((id) => beats.length === 0 || nodeById.get(id)?.kind !== 'beat'));
    setSelected(new Set());
    if (others.size > 0) change((now) => removeItems(now, others));
    if (beats.length > 0) deleteBeats(app, session, beats);
  };

  const setColour = (colour: LabelColour | null, ids = selected) => {
    const { state } = editor;
    const tr = state.tr;
    for (const { id, kind, link } of nodes) {
      if (!ids.has(id) || !link) continue;
      if (kind === 'scene') changeSceneInfo(state, link, { label: colour }, tr);
      if (kind === 'beat') changeBeat(state, link, { colour }, tr);
    }
    const paint = <T extends { id: string; colour: LabelColour | null }>(item: T): T => (ids.has(item.id) && item.colour !== colour ? { ...item, colour } : item);
    change((now) => ({ ...now, nodes: now.nodes.map(paint), links: now.links.map(paint), frames: now.frames.map(paint) }), tr);
  };

  /** Puts some cards in a storyline, or takes them out. A shot goes by its scene. */
  const setStoryline = (cards: BoardNode[]) => (id: string, isIn: boolean) => {
    const { state } = editor;
    const tr = state.tr;
    const { storylines: all } = editor.snapshot.value.settings;
    const next = (now: string[]) => (now.includes(id) === isIn ? now : toggled(all, now, id));
    for (const node of cards) {
      const now = faces.get(node.id)!.storylines;
      if (node.kind === 'scene' && node.link) changeSceneInfo(state, node.link, { storylines: next(now) }, tr);
      if (node.kind === 'beat' && node.link) changeBeat(state, node.link, { storylines: next(now) }, tr);
    }
    changeNodes(new Set(cards.filter(({ link }) => !link).map((node) => node.id)), (node) => ({ storylines: next(node.storylines ?? []) }), tr);
  };
  const storylineMenu = (cards = picked) =>
    storylineChoices(app, session, cards.filter(({ kind, link }) => kind !== 'shot' || !link).map(({ id }) => faces.get(id)!.storylines), setStoryline(cards));

  const setLocked = (isLocked: boolean, cards = picked) => changeNodes(new Set(cards.map(({ id }) => id)), () => ({ isLocked }));

  // The words are the idea's own, and its colour and storylines go with them.
  const makeBeat = (node: BoardNode) => {
    const [title = '', ...rest] = node.text.split('\n');
    const { colour, storylines: lines = [], image: picture } = node;
    const beat = newBeat({ title: title.trim(), text: rest.join('\n').trim(), colour, storylines: lines, picture });
    const tr = addToPlan(editor.state, beat, stepAfter(node));
    changeNodes(new Set([node.id]), () => ({ kind: 'beat', link: beat.id, text: '', image: '', colour: null, storylines: [] }), tr);
  };
  const makeScene = (node: BoardNode) => {
    const [heading = '', ...rest] = node.text.split('\n');
    const { colour: label, storylines: lines = [] } = node;
    const line = newLine('scene', heading.trim(), { scene: { ...emptySceneInfo, synopsis: rest.join('\n').trim(), label, storylines: lines } });
    const next = known.scenes.get(known.story.slice(placeAfter(node)).find(({ kind }) => kind === 'scene')?.id ?? '');
    const { state } = editor;
    const link = line.attrs.id as string;
    changeNodes(new Set([node.id]), () => ({ kind: 'scene', link, text: '', colour: null, storylines: [] }), state.tr.insert(next?.from ?? state.doc.content.size, line));
  };
  /** Where something goes in the story if it's straight after what it's joined to on the board, or at the end. */
  const placeAfter = (node: BoardNode): number => {
    const before = links.flatMap(({ from, to }) => (to === node.id ? [faces.get(from)!.scene?.id ?? nodeById.get(from)!.link] : [])).find(Boolean);
    const at = known.story.findIndex(({ id }) => id === before);
    return at < 0 ? known.story.length : at + 1;
  };
  const stepAfter = (node: BoardNode) => known.story[placeAfter(node)]?.id ?? null;

  const runTidy = () => {
    setIsTidying(true);
    // Lets the button show it's busy first. A full board can take a second or two.
    setTimeout(() => {
      const now = boardNow();
      const here = now.nodes.filter(({ id }) => boxes.has(id));
      const isFixed = (node: BoardNode) => Boolean(node.isLocked) || now.frames.some((area) => isInArea(node, area, heights));
      const { moves, before, after } = tidy(new Map(here.map((node) => [node.id, { ...boxOf(node), isFixed: isFixed(node) }])), links, now.frames);
      setIsTidying(false);
      if (moves.size === 0) {
        return app.say(
          before === 0
            ? 'Nothing’s in the way of anything, so nothing had to move.'
            : 'The lines that still cross can’t be untangled with small moves, so nothing’s moved. Locked cards and anything in an area always stay put.',
        );
      }
      changeNodes(new Set(moves.keys()), ({ id }) => moves.get(id)!);
      app.sayWithUndo(`Moved ${formatCount(moves.size, 'card')} a little.${after > 0 ? ' A few lines still have to cross.' : ''}`, session);
    }, 40);
  };

  // Showing

  /** What the Inspector shows for something on the board. */
  const inspect = (id: string) => {
    const kind = links.some((link) => link.id === id) ? 'link' : board.frames.some((area) => area.id === id) ? 'frame' : 'node';
    session.inspect({ kind, board: saved.id, id });
  };
  const only = selected.size === 1 ? [...selected][0]! : null;
  useEffect(() => {
    if (only) inspect(only);
    else if ('board' in session.inspected.value) session.inspect({ kind: 'cursor' });
    if (only !== reshaping?.id) setReshaping(null);
    // Only when something else is picked, and not every time the board is drawn.
  }, [only, saved.id]);

  const showCard = (node: BoardNode) => {
    setSelected(new Set([node.id]));
    centreOn({ x: node.x + nodeWidth / 2, y: node.y + heights(node) / 2 });
  };
  useEffect(() => {
    const node = nodes.find(({ id }) => id === nodeToShow);
    if (!node || size.width < 100) return;
    session.nodeToShow.set(null);
    showCard(node);
  }, [nodeToShow, size]);
  useEffect(() => {
    if (!stepToShow || size.width < 100) return;
    const node = nodes.find(({ id, link }) => link === stepToShow.id || faces.get(id)!.scene?.id === stepToShow.id);
    if (node) centreOn({ x: node.x + nodeWidth / 2, y: node.y + heights(node) / 2 });
  }, [stepToShow]);

  showNext.current = () => {
    const matches = nodes.filter(isMatch);
    if (!wanted || matches.length === 0) return;
    showCard(matches[(matches.findIndex(({ id }) => selected.has(id)) + 1) % matches.length]!);
  };

  /** Goes to what a card stands for in the script. */
  const goTo = (node: BoardNode) => {
    const scene = node.kind === 'shot' ? null : faces.get(node.id)!.scene;
    if (scene) app.goToScene(scene.id);
    else if (node.kind === 'shot' && node.link && editor.has(node.link)) app.goToLine(node.link);
    else return;
    inspect(node.id);
    // The keys stay with the board, so Delete can't reach the script by surprise.
    takeKeys();
  };

  // Menus

  const more = (name: string, choices: MenuChoice[], separate = false): MenuChoice[] => (choices.length > 0 ? [{ name, separate, choices }] : []);
  const isOn = (kind: NodeKind, link: string) => nodes.some((node) => node.kind === kind && node.link === link);
  const scriptChoices = (at?: Point): MenuChoice[] => [
    ...more('Scene', scenes.filter(({ id }) => !isOn('scene', id)).map((scene) => ({ name: sceneName(scene), run: () => bring('scene', scene.id, '', at) }))),
    ...more('Shot', [...known.shots].filter(([id]) => !isOn('shot', id)).map(([id, shot]) => ({ name: [shot.number, shot.text].filter(Boolean).join('. ') || 'Shot', run: () => bring('shot', id, '', at) }))),
    ...more('Beat', known.beatOrder.filter((id) => !isOn('beat', id)).map((id) => ({ name: known.beats.get(id)!.title || 'Untitled beat', run: () => bring('beat', id, '', at) }))),
    ...more('Character', [...known.cast.values()].map(({ name, about }) => ({ name, picture: about.picture, run: () => bring('character', null, name, at) }))),
  ];
  const addChoices = (at: Point, joined?: { to: BoardNode; isInto: boolean }): MenuChoice[] => [
    ...(Object.keys(addTools) as AddKind[]).map((kind) => ({ name: addTools[kind].name, run: () => add(kind, cardAt(at), {}, joined) })),
    ...(joined ? [] : [{ name: 'Picture…', run: () => choosePicture(null) }, ...more('From the Script', scriptChoices(cardAt(at)), true)]),
  ];
  /** The menu for a card. What it does to one that's picked, it does to everything else that is too. */
  const cardChoices = (node: BoardNode): MenuChoice[] => {
    const face = faces.get(node.id)!;
    const beat = node.kind === 'beat' ? known.beats.get(node.link!) : undefined;
    const cards = selected.has(node.id) ? picked : [node];
    const ids = new Set(cards.map(({ id }) => id));
    const joined = new Map(links.flatMap(({ id, from, to }) => (from === node.id ? [[to, id]] : to === node.id ? [[from, id]] : [])));
    const middleOf = ({ x, y }: BoardNode) => ({ x: x + nodeWidth / 2, y: y + nodeHeight / 2 });
    const nearest = (one: BoardNode) => ((a, b) => Math.hypot(a.x - b.x, a.y - b.y))(middleOf(one), middleOf(node));
    const others = nodes.filter((one) => one !== node).toSorted((one, two) => nearest(one) - nearest(two));
    const cardsNamed = (cards: BoardNode[], run: (card: BoardNode) => void) => cards.map((card) => ({ name: nodeName(card, known), run: () => run(card) }));
    return [
      ...(!beat && (face.scene || (node.kind === 'shot' && node.link)) ? [{ name: 'Go to It in the Script', run: () => goTo(node) }] : []),
      ...(face.scene?.omitted || node.kind === 'image' ? [] : [{ name: 'Edit', run: () => write(node.id) }]),
      { name: 'Add the Next One', detail: 'Tab', run: () => addNext(node) },
      ...(node.kind === 'idea' ? [{ name: 'Turn into a Beat', separate: true, run: () => makeBeat(node) }, { name: 'Turn into a Scene', run: () => makeScene(node) }] : []),
      ...(beat ? beatInScript(app, session, beat.id).map((choice, index) => ({ ...choice, separate: index === 0 })) : []),
      ...more('Connect To', cardsNamed(others.filter(({ id }) => !joined.has(id)), ({ id }) => void change((now) => connect(now, node.id, id, newId()))), true),
      ...more('Disconnect From', cardsNamed(others.filter(({ id }) => joined.has(id)), ({ id }) => void change((now) => removeItems(now, new Set([joined.get(id)!])))), others.length === joined.size),
      { name: 'Storylines', separate: true, choices: storylineMenu(cards) },
      { name: 'Colour', choices: colourChoices(session, face.colour, (colour) => setColour(colour, ids)) },
      ...(node.kind === 'character' ? [] : [{ name: face.picture ? 'Change Its Picture…' : 'Add a Picture…', run: () => choosePicture(node.id) }]),
      ...(node.image || beat?.picture ? [{ name: 'Take Its Picture Off', run: () => void setPicture(node.id, null) }] : []),
      { name: node.isLocked ? 'Unlock' : 'Lock in Place', run: () => setLocked(!node.isLocked, cards) },
      { name: saved.hasAllBeats && beat ? 'Delete Beat' : 'Take off the Board', separate: true, run: () => remove(selected.has(node.id) ? selected : ids) },
    ];
  };
  const areaChoices = ({ id, name, colour }: BoardFrame): MenuChoice[] => [
    { name: name ? 'Rename' : 'Name It', run: () => write(id) },
    { name: 'Reshape', run: () => setReshaping({ id, picked: null }) },
    { name: 'Colour', choices: colourChoices(session, colour, (next) => setColour(next, new Set([id]))) },
    { name: 'Remove Area', separate: true, run: () => remove(new Set([id])) },
  ];
  const linkChoices = (link: BoardLink): MenuChoice[] => [
    { name: 'Turn Round', run: () => changeLink(link.id, { from: link.to, to: link.from }) },
    { name: 'Colour', choices: colourChoices(session, link.colour, (next) => setColour(next, new Set([link.id]))) },
    { name: 'Remove Connection', separate: true, run: () => remove(new Set([link.id])) },
  ];
  const closeMenu = () => {
    setMenu(null);
    takeKeys();
  };
  const openMenu = ({ currentTarget }: { currentTarget: Element }, choices: MenuChoice[]) => {
    const { left, bottom } = currentTarget.getBoundingClientRect();
    setMenu({ x: left, y: bottom + 2, choices });
  };

  // The pointer

  const idAt = (event: { target: EventTarget }, name: string) =>
    (event.target as Element).closest<HTMLElement>(`[data-${name}]`)?.getAttribute(`data-${name}`) ?? null;
  const cardUnder = (at: Point) => nodes.findLast((node) => isWithin(at, boxOf(node), 8));

  const press = (event: PointerEvent<HTMLDivElement>) => {
    if ((event.target as Element).closest(ownClicks)) return;
    const start = pointIn(event);
    const begin = (next: Drag) => {
      canvas.element.current!.setPointerCapture(event.pointerId);
      setDrag(next);
    };
    if (event.button === 1 || (event.button === 0 && isSpaceDown.current)) return begin({ kind: 'pan', view: canvas.view, start, now: start });
    if (event.button !== 0) return;
    // Leaving a text box finishes what you were writing, before anything else happens.
    takeKeys();
    if (isAreaTool(tool)) return begin({ kind: 'shape', shape: tool, stroke: [onCanvas(start)], start, now: start });
    const from = idAt(event, 'port');
    if (from) return begin({ kind: 'link', from, isInto: Boolean((event.target as Element).closest('.port-in')), start, now: start });
    const area = board.frames.find(({ id }) => id === only);
    const sides = idAt(event, 'size');
    if (area && sides) return begin({ kind: 'size', area, sides, start, now: start });
    const [point, half] = [idAt(event, 'point'), idAt(event, 'half')];
    if (area && (point || half)) {
      const points = pointsOf(area);
      const index = Number(point ?? Number(half) + 1);
      if (half) points.splice(index, 0, { ...onCanvas(start), isCorner: false });
      setReshaping({ id: area.id, picked: index });
      return begin({ kind: 'point', area, points, index, start, now: start });
    }
    const isAdding = event.shiftKey || event.metaKey || event.ctrlKey || tool === 'several';
    const link = idAt(event, 'link');
    if (link) return setSelected(new Set([link]));
    const inArea = idAt(event, 'area');
    // An area moves by its edge or its name, or by anywhere inside once it's picked.
    const item = idAt(event, 'item') ?? idAt(event, 'edge') ?? (inArea && selected.has(inArea) && !isAdding && !isAddTool(tool) ? inArea : null);
    if (!item) {
      if (isAddTool(tool)) return begin({ kind: 'place', add: tool, start, now: start });
      if (!isAdding) setSelected(new Set());
      // One finger moves the board around, the way it does everywhere else on a touch screen.
      if (event.pointerType === 'touch' && !isAdding) return begin({ kind: 'pan', view: canvas.view, area: inArea, start, now: start });
      return begin({ kind: 'catch', area: inArea, start, now: start });
    }
    let ids = selected.has(item) ? selected : new Set([item]);
    if (isAdding) {
      ids = new Set(selected);
      if (!ids.delete(item)) ids.add(item);
    }
    setSelected(ids);
    if (ids.has(item)) begin({ kind: 'move', ids: new Set([...ids].filter((id) => !nodeById.get(id)?.isLocked)), clicked: isAdding ? '' : item, start, now: start });
  };

  const move = (event: PointerEvent<HTMLDivElement>) => {
    const now = pointIn(event);
    if (ghost.current && !drag) moveGhost(now);
    if (!drag) return;
    if (drag.kind === 'pan') canvas.setView({ ...drag.view, x: drag.view.x + now.x - drag.start.x, y: drag.view.y + now.y - drag.start.y });
    const missed = event.nativeEvent.getCoalescedEvents?.() ?? [];
    const stroke = drag.kind === 'shape' ? (missed.length > 0 ? missed : [event]).map((one) => onCanvas(pointIn(one))) : [];
    setDrag((last) => last && { ...last, now, ...(last.kind === 'shape' && { stroke: [...last.stroke, ...stroke] }) });
  };
  /** Shows where the next card would go. */
  const moveGhost = (at: Point) => {
    const { x, y } = place(cardAt(onCanvas(at)));
    ghost.current!.style.translate = `${x}px ${y}px`;
    ghost.current!.style.opacity = '1';
  };

  const release = () => {
    if (!drag) return;
    setDrag(null);
    const isClick = Math.hypot(drag.now.x - drag.start.x, drag.now.y - drag.start.y) <= steady();
    const [from, to] = [onCanvas(drag.start), onCanvas(drag.now)];
    const caught: Box = { x: Math.min(from.x, to.x), y: Math.min(from.y, to.y), width: Math.abs(to.x - from.x), height: Math.abs(to.y - from.y) };
    switch (drag.kind) {
      case 'pan':
        if (isClick && drag.area) setSelected(new Set([drag.area]));
        return;
      case 'place':
        return add(drag.add, cardAt(to));
      case 'move': {
        const node = nodeById.get(drag.clicked);
        if (isClick) return node && app.filling.value === null && !device.value.isPhone ? goTo(node) : undefined;
        if (drag.ids.size > 0) change((now) => moveItems(now, drag.ids, snapped.x, snapped.y, heights));
        return;
      }
      case 'size':
      case 'point':
        if (changedArea && !isClick) changeArea(changedArea.id, changedArea);
        return;
      case 'shape':
        return makeArea(drag.shape, drag.stroke, caught);
      case 'link': {
        const [node, other] = [nodeById.get(drag.from)!, cardUnder(to)];
        if (isClick) return drag.isInto ? undefined : addNext(node);
        if (other && other !== node) return void change((now) => (drag.isInto ? connect(now, other.id, node.id, newId()) : connect(now, node.id, other.id, newId())));
        if (other) return;
        const { left, top } = canvas.element.current!.getBoundingClientRect();
        const at = drag.isInto ? { x: to.x - nodeWidth / 2, y: to.y } : { x: to.x + nodeWidth / 2, y: to.y };
        return setMenu({ x: left + drag.now.x, y: top + drag.now.y, message: 'What’s next?', choices: addChoices(at, { to: node, isInto: drag.isInto }) });
      }
      case 'catch': {
        if (isClick) return void (drag.area && setSelected(new Set([drag.area])));
        const found = nodes.filter((node) => overlaps(boxOf(node), caught)).map(({ id }) => id);
        return setSelected((now) => new Set([...now, ...found]));
      }
    }
  };

  const letGo = useLetGo(move, release);

  /** Makes an area from what you've drawn. A click makes one of the usual size. */
  const makeArea = (shape: Shape, stroke: Point[], { x, y, width, height }: Box) => {
    const id = newId();
    const isSmall = width < 2 * grid || height < 2 * grid;
    const box = isSmall ? { ...place({ x: x - 12 * grid, y: y - 7 * grid }), width: 24 * grid, height: 14 * grid } : { ...place({ x, y }), ...sizeOf({ width, height }) };
    const shaped = shape === 'drawn' ? shapeFrom(stroke) : { ...box, shape };
    if (!shaped) return app.say('Draw all the way around what you’d like inside it.');
    setTool('select');
    change((now) => ({ ...now, frames: [...now.frames, { id, name: '', colour: areaColour(now), ...shaped }] }));
    setSelected(new Set([id]));
    write(id);
  };
  const sizeOf = ({ width, height }: Pick<Box, 'width' | 'height'>) => ((one) => ({ width: one.x, height: one.y }))(place({ x: width, y: height }));

  /** Makes a point sharp or smooth, or takes it away. */
  const changePoint = (area: BoardFrame, make: (points: ShapePoint[]) => ShapePoint[]) => {
    const points = make(pointsOf(area));
    if (points.length < 3) return app.say('A shape needs at least three points.');
    changeArea(area.id, shapeThrough(points));
    setReshaping({ id: area.id, picked: null });
  };

  // The keyboard

  /** Where everything you can go to is. An area's at its name, so it's never in the same place as what's in it. */
  const spots = () =>
    new Map<string, Point>([
      ...nodes.map((node): [string, Point] => [node.id, { x: node.x + nodeWidth / 2, y: node.y + heights(node) / 2 }]),
      ...board.frames.map(({ id, x, y }): [string, Point] => [id, { x: x + 2 * grid, y: y + grid / 2 }]),
    ]);
  /** Picks the next thing that way from the last one, or whatever's closest to the middle when nothing is. */
  const goTowards = (way: Way, isAdding: boolean) => {
    const all = spots();
    const last = [...selected].findLast((id) => all.has(id));
    const next = last ? nextThatWay(all, last, way) : closestTo(all, onCanvas({ x: size.width / 2, y: size.height / 2 }));
    if (!next) return;
    setSelected(new Set([...(isAdding ? selected : []), next]));
    const card = nodeById.get(next);
    const { x, y } = all.get(next)!;
    show(card ? boxOf(card) : { x: x - 2 * grid, y: y - grid / 2, width: nodeWidth, height: nodeHeight });
  };
  /** In the window, just under a card, or beside an area's name. */
  const underneath = (id: string): Point | null => {
    const card = nodeById.get(id);
    const at = card ? { x: card.x, y: card.y + heights(card) } : board.frames.find((area) => area.id === id);
    const { left, top } = canvas.element.current!.getBoundingClientRect();
    const { x, y, zoom } = canvas.view;
    return at ? { x: left + x + at.x * zoom, y: top + y + at.y * zoom + 4 } : null;
  };
  /** Adds whatever you've chosen, in a free place near the middle, or puts an area around what's picked. */
  const addInMiddle = () => {
    if (isAddTool(tool)) return add(tool, spotNear(nodes, middle(), heights));
    if (picked.length > 0) {
      setTool('select');
      return surround();
    }
    const { x, y } = onCanvas({ x: size.width / 2, y: size.height / 2 });
    if (isAreaTool(tool)) makeArea(tool === 'drawn' ? 'rectangle' : tool, [], { x, y, width: 0, height: 0 });
  };
  const surround = () => {
    const id = newId();
    change((now) => frameAround(now, selected, id, heights));
    setSelected(new Set([id]));
    write(id);
  };
  /** Goes from point to point along an area's edge, and changes the one you're at. */
  const pressOnPoint = (event: KeyboardEvent, area: BoardFrame, way: Way | undefined): boolean => {
    const { key, shiftKey } = event;
    const points = pointsOf(area);
    const at = reshaping!.picked;
    if (key === 'Tab') {
      const next = at === null ? (shiftKey ? points.length - 1 : 0) : at + (shiftKey ? -1 : 1);
      // After the last one, the keyboard goes on to whatever's next.
      if (!points[next]) return false;
      setReshaping({ id: area.id, picked: next });
      return true;
    }
    if (at === null) return false;
    const here = points[at]!;
    const put = (all: ShapePoint[], picked = at) => {
      changeArea(area.id, shapeThrough(all));
      setReshaping({ id: area.id, picked });
    };
    if (way) {
      const step = shiftKey ? 1 : grid / 2;
      put(points.with(at, { ...here, x: here.x + way[0] * step, y: here.y + way[1] * step }));
    } else if (key === 'Enter') put(points.with(at, { ...here, isCorner: !here.isCorner }));
    else if (key === '+' || key === '=' || key === 'Insert') {
      const next = points[(at + 1) % points.length]!;
      put(points.toSpliced(at + 1, 0, { x: (here.x + next.x) / 2, y: (here.y + next.y) / 2, isCorner: false }), at + 1);
    } else return false;
    return true;
  };

  const pressKey = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget) return;
    const { key } = event;
    const isCommand = event.metaKey || event.ctrlKey;
    const arrow = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, Way>)[key];
    const next = isCommand || event.altKey ? null : toolFor(key);
    const node = only ? nodeById.get(only) : undefined;
    const area = reshaping && board.frames.find(({ id }) => id === reshaping.id);
    if (key === ' ') isSpaceDown.current = true;
    else if (key === 'Escape') {
      if (drag) setDrag(null);
      else if (tool !== 'select') setTool('select');
      else if (reshaping) setReshaping(null);
      else if (selected.size > 0) setSelected(new Set());
      else return;
    } else if (next) setTool(next);
    else if (key.toUpperCase() === pictureKey && !isCommand && !event.altKey) choosePicture(null);
    else if (isCommand && key.toLowerCase() === 'a') setSelected(new Set(nodes.map(({ id }) => id)));
    else if (key === 'Enter' && (isAddTool(tool) || isAreaTool(tool))) addInMiddle();
    else if (area && !event.altKey && !isCommand && pressOnPoint(event, area, arrow)) return event.preventDefault();
    else if (arrow && !isCommand && (event.altKey || selected.size === 0)) goTowards(arrow, event.shiftKey);
    else if (selected.size === 0) return;
    else if (key === 'Delete' || key === 'Backspace') {
      if (area && reshaping.picked !== null) changePoint(area, (points) => points.toSpliced(reshaping.picked!, 1));
      else remove(selected);
    } else if (key === 'Enter' && only && !links.some(({ id }) => id === only)) write(only);
    else if (key === 'Tab' && node && !event.shiftKey) addNext(node);
    else if (arrow) {
      const step = event.shiftKey ? 1 : grid;
      change((now) => moveItems(now, new Set([...selected].filter((id) => !nodeById.get(id)?.isLocked)), arrow[0] * step, arrow[1] * step, heights));
    } else return;
    event.preventDefault();
  };

  const over = (event: DragEvent) => {
    if (['text/x-scene', 'text/x-character', 'Files'].some((type) => event.dataTransfer.types.includes(type))) event.preventDefault();
  };
  const drop = (event: DragEvent<HTMLDivElement>) => {
    const { dataTransfer } = event;
    const [scene, person] = [dataTransfer.getData('text/x-scene'), dataTransfer.getData('text/x-character')];
    const files = [...dataTransfer.files].filter(({ type }) => type.startsWith('image/'));
    if (!scene && !person && files.length === 0) return;
    event.preventDefault();
    const at = onCanvas(pointIn(event));
    if (scene) return bring('scene', scene, '', cardAt(at));
    if (person) return bring('character', null, person, cardAt(at));
    const under = cardUnder(at);
    if (under && files.length === 1) return void setPicture(under.id, files[0]!);
    void addPictures(files, cardAt(at));
  };
  const paste = (event: ClipboardEvent<HTMLDivElement>) => {
    const files = [...event.clipboardData.files].filter(({ type }) => type.startsWith('image/'));
    if (event.target !== event.currentTarget || files.length === 0) return;
    event.preventDefault();
    void addPictures(files, spotNear(nodes, middle(), heights));
  };

  const followed = storylines.find(({ id }) => id === following);
  const lookOf = (node: BoardNode) => {
    const { scene, storylines: lines } = faces.get(node.id)!;
    const isFaded = (wanted && !isMatch(node)) || (followed && !lines.includes(followed.id));
    const isShown = inspected.kind === 'beat' && node.kind === 'beat' && inspected.id === node.link;
    return [
      (selected.has(node.id) || isShown) && 'selected',
      scene && scene.id === current?.id && node.kind !== 'shot' && 'current',
      isFaded && 'faded',
      scene?.omitted && 'omitted-scene',
      node.isLocked && 'locked',
      drag?.kind === 'link' && drag.from !== node.id && isWithin(onCanvas(drag.now), boxOf(node), 8) && 'target',
    ].filter(Boolean).join(' ');
  };
  const drawing = ((): [Point, Point] | null => {
    if (drag?.kind !== 'link') return null;
    const { x, y, width, height } = boxOf(nodeById.get(drag.from)!);
    const [at, now] = [{ x: drag.isInto ? x : x + width, y: y + height / 2 }, onCanvas(drag.now)];
    return drag.isInto ? [now, at] : [at, now];
  })();
  const shapeNow = drag?.kind === 'shape' ? drag : null;
  const isBlank = nodes.length === 0 && board.frames.length === 0;
  const onlyArea = board.frames.find(({ id }) => id === only);
  const onlyLink = links.find(({ id }) => id === only);
  const colours = [...picked.map(({ id }) => faces.get(id)!.colour), ...[...links, ...board.frames].filter(({ id }) => selected.has(id)).map(({ colour }) => colour)];

  return (
    <div
      className="board-main"
      onClickCapture={(event) => {
        // After clicking a button the keys go back to the board, so Tab, Delete and the letters still work.
        const button = (event.target as Element).closest('button');
        if (event.detail > 0 && button && !button.closest('.popup-menu')) takeKeys();
      }}
    >
      <BoardTools
        tool={tool}
        isSnapping={isSnapping}
        hasScript={scriptChoices().length > 0}
        onTool={setTool}
        onPicture={() => choosePicture(null)}
        onScript={(event) => openMenu(event, scriptChoices())}
        onSnap={() => session.boardView.set({ ...view, isSnapping: !isSnapping })}
      />
      <div
        ref={canvas.element}
        className={['board-canvas', drag?.kind === 'pan' && 'panning', isAddTool(tool) && 'adding', isAreaTool(tool) && 'drawing-area'].filter(Boolean).join(' ')}
        role="application"
        aria-label="Node board"
        tabIndex={0}
        data-key-tip="Node board"
        data-tip-hint={`The arrow keys pick a card and move it. ${app.info.isMac ? 'Option' : 'Alt'} and an arrow goes on to the next one, and Shift+F10 opens its menu.`}
        style={dotsFor(canvas.view)}
        onPointerDown={press}
        onPointerMove={move}
        onPointerUp={letGo}
        onPointerCancel={() => setDrag(null)}
        onPointerLeave={() => ghost.current && (ghost.current.style.opacity = '0')}
        onKeyDown={pressKey}
        onKeyUp={(event) => {
          if (event.key === ' ') isSpaceDown.current = false;
        }}
        onBlur={() => (isSpaceDown.current = false)}
        onPaste={paste}
        onDoubleClick={(event) => {
          const target = event.target as Element;
          if (target.closest(`${ownClicks}, [data-link], [data-port], [data-size], [data-half]`) || tool !== 'select') return;
          const point = idAt(event, 'point');
          if (point && onlyArea) return changePoint(onlyArea, (points) => points.map((one, index) => (index === Number(point) ? { ...one, isCorner: !one.isCorner } : one)));
          const card = nodeById.get(idAt(event, 'item') ?? '');
          if (card?.kind === 'image' && !card.image) return choosePicture(card.id);
          if (card && faces.get(card.id)!.scene?.omitted) return;
          const item = card?.id ?? idAt(event, 'edge');
          if (item) return write(item);
          add(saved.hasAllBeats ? 'beat' : 'idea', cardAt(onCanvas(pointIn(event))));
        }}
        onContextMenu={(event) => {
          if ((event.target as Element).closest(ownClicks)) return;
          event.preventDefault();
          // With the keyboard, it's about what's picked.
          const last = isFromKeys(event) ? ([...selected].at(-1) ?? '') : null;
          const card = nodeById.get(last ?? idAt(event, 'item') ?? '');
          const area = board.frames.find(({ id }) => id === (last ?? idAt(event, 'edge')));
          const link = links.find(({ id }) => id === (last ?? idAt(event, 'link')));
          const item = card ?? area ?? link;
          if (item && !selected.has(item.id)) setSelected(new Set([item.id]));
          const choices = card ? cardChoices(card) : area ? areaChoices(area) : link ? linkChoices(link) : addChoices(onCanvas(pointIn(event)));
          const at = (last && underneath(last)) || { x: event.clientX, y: event.clientY };
          setMenu({ ...at, choices });
        }}
        onDragEnter={over}
        onDragOver={over}
        onDrop={drop}
      >
        <div className="board-space" style={{ ...spaceFor(canvas.view), '--zoom': canvas.view.zoom } as React.CSSProperties}>
          <BoardAreas
            areas={board.frames}
            selected={selected}
            naming={writing}
            onName={(id, name, how) => {
              setWriting(null);
              if (how !== 'left') takeKeys();
              if (name !== board.frames.find((area) => area.id === id)?.name) changeArea(id, { name });
            }}
          />
          <BoardLines
            links={links}
            routes={routes}
            lookOf={({ id, from, to }) => {
              const isFollowed = followed && isIn(from, followed.id) && isIn(to, followed.id);
              return { isSelected: selected.has(id), isFaded: Boolean(followed && !isFollowed), storyline: isFollowed ? followed : null };
            }}
            drawing={drawing}
          />
          {nodes.map((node) => (
            <BoardCard
              key={node.id}
              node={node}
              face={faces.get(node.id)!}
              height={heights(node)}
              storylines={storylines}
              look={lookOf(node)}
              writing={writing === node.id ? wordsOf(node) : null}
              onFinish={(text, how) => finishWriting(node, text, how)}
            />
          ))}
          {onlyArea && drag?.kind !== 'move' && (
            <AreaHandles
              area={onlyArea}
              points={reshaping ? (drag?.kind === 'point' ? drag.points.map((point, index) => (index === drag.index ? { ...point, ...onCanvas(drag.now) } : point)) : pointsOf(onlyArea)) : null}
              picked={reshaping?.picked ?? null}
            />
          )}
          {shapeNow && (
            <svg className="board-links" aria-hidden="true">
              {shapeNow.shape === 'drawn' ? (
                <path className="area-draft" d={`M${shapeNow.stroke.map(({ x, y }) => `${x} ${y}`).join('L')}`} />
              ) : (
                <AreaDraft shape={shapeNow.shape} from={onCanvas(shapeNow.start)} to={onCanvas(shapeNow.now)} />
              )}
            </svg>
          )}
          {isAddTool(tool) && !drag && <div ref={ghost} className={`board-node ghost ${tool}-node`} style={{ width: nodeWidth, height: nodeHeight }} />}
        </div>
        {drag?.kind === 'catch' && (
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
        {isBlank && !drag && tool === 'select' && (
          <EmptyBoard
            isForBeats={Boolean(saved.hasAllBeats)}
            onTool={(chosen) => {
              setTool(chosen);
              takeKeys();
            }}
          />
        )}
        {!drag && writing === null && <ToolHint tool={tool} isReshaping={reshaping !== null} />}
        {selected.size > 0 && !drag && writing === null && (tool === 'select' || tool === 'several') && (
          <SelectionTools
            session={session}
            colours={colours}
            link={onlyLink}
            nodes={picked}
            area={onlyArea}
            places={drag ? null : placesOnScreen()}
            isReshaping={reshaping !== null}
            isBeatBoard={Boolean(saved.hasAllBeats)}
            waiting={picked.flatMap(({ kind, link }) => (kind === 'beat' && link && !known.beats.get(link)?.scene ? [link] : []))}
            onLink={changeLink}
            onColour={(colour) => setColour(colour)}
            onNext={addNext}
            onArea={surround}
            onStorylines={(event) => openMenu(event, storylineMenu())}
            onLock={(isLocked) => setLocked(isLocked)}
            onScene={makeScene}
            onSend={(ids) => sendToScript(app, session, ids)}
            onReshape={() => setReshaping(reshaping || !onlyArea ? null : { id: onlyArea.id, picked: null })}
            onRemove={() => remove(selected)}
          />
        )}
        <div className="board-corner">
          <MiniMap areas={board.frames} boxes={[...boxes.values()]} view={canvas.view} size={size} bounds={everything} onMove={centreOn} />
          <div>
            <button
              className="tool with-text"
              aria-disabled={isTidying}
              data-tip="Tidy up the lines"
              data-tip-hint="Moves as few cards as it can, and only a little. Locked cards and anything in an area stay put."
              onClick={() => !isTidying && runTidy()}
            >
              <Icon name="tidy" />
              {isTidying ? 'Tidying…' : 'Tidy'}
            </button>
            <ZoomButtons canvas={canvas} all="Show the whole board" />
          </div>
        </div>
      </div>
      <input
        ref={picking}
        type="file"
        accept="image/*"
        aria-label="Pictures for the board"
        hidden
        onChange={({ currentTarget }) => {
          const files = [...(currentTarget.files ?? [])];
          currentTarget.value = '';
          if (files.length === 0) return;
          if (pictureFor.current) void setPicture(pictureFor.current, files[0]!);
          else void addPictures(files, spotNear(nodes, middle(), heights));
        }}
      />
      {menu && <PopupMenu key={menu.choices[0]?.name} label="Board" x={menu.x} y={menu.y} message={menu.message} choices={menu.choices} onClose={closeMenu} />}
    </div>
  );
}

function AreaDraft({ shape, from, to }: { shape: Shape; from: Point; to: Point }) {
  const [x, y] = [Math.min(from.x, to.x), Math.min(from.y, to.y)];
  const area = { x, y, width: Math.abs(to.x - from.x), height: Math.abs(to.y - from.y), shape };
  return <path className="area-draft" transform={`translate(${x} ${y})`} d={shapePath(area)} />;
}

const isWithin = ({ x, y }: Point, box: Box, room = 0) =>
  x > box.x - room && x < box.x + box.width + room && y > box.y - room && y < box.y + box.height + room;

/** An area while one of its points is being dragged. */
function movedPoint({ area, points, index }: Extract<Drag, { kind: 'point' }>, at: Point): BoardFrame {
  return { ...area, ...shapeThrough(points.map((point, each) => (each === index ? { ...point, ...at } : point))) };
}
