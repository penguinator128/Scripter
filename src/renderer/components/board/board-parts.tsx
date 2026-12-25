import { type MouseEvent, type PointerEvent, type ReactNode, useLayoutEffect, useRef } from 'react';
import type { Point } from '../../../shared/film/people';
import { type Box, overlaps } from '../../../shared/board/routes';
import type { Shape } from '../../../shared/board/shapes';
import type { BoardFrame, BoardLink, BoardNode } from '../../../shared/script/board';
import { type LabelColour, labelColours } from '../../../shared/script/schema';
import { device } from '../../device';
import type { Session } from '../../session';
import { useStore } from '../../store';
import type { View } from '../canvas';
import { Icon } from '../Icon';
import { type AddKind, addTools, areaTools, isAddTool, isAreaTool, pictureKey, type ToolChoice } from './tools';

/** What you can add. A button stays on until you're done, so it's easy to add several. */
export function BoardTools(props: {
  tool: ToolChoice;
  isSnapping: boolean;
  /** Whether there's anything in the script that isn't on this board yet. */
  hasScript: boolean;
  onTool: (tool: ToolChoice) => void;
  onPicture: () => void;
  onScript: (event: MouseEvent) => void;
  onSnap: () => void;
}) {
  const { tool, isSnapping, hasScript, onTool, onPicture, onScript, onSnap } = props;
  const { isTouch } = useStore(device);
  const toolButton = (choice: ToolChoice, { name, key, icon, hint }: (typeof addTools)[AddKind], more = '') => (
    <button
      key={choice}
      className="tool with-text"
      aria-pressed={tool === choice}
      data-tip={`${name} (${key})`}
      data-tip-hint={`${hint}${more}`}
      onClick={() => onTool(tool === choice ? 'select' : choice)}
    >
      <Icon name={icon} />
      <span>{name}</span>
    </button>
  );
  return (
    <div className="board-bar" role="toolbar" aria-label="Add to the board">
      <button className="tool with-text" aria-pressed={tool === 'select'} data-tip="Select (V)" data-tip-hint="Move, join and change things" onClick={() => onTool('select')}>
        <Icon name="pointer" />
        <span>Select</span>
      </button>
      {isTouch && (
        <button className="tool with-text" aria-label="Select Several" aria-pressed={tool === 'several'} onClick={() => onTool(tool === 'several' ? 'select' : 'several')}>
          <Icon name="several" />
          <span>Several</span>
        </button>
      )}
      <span className="bar-group" role="group" aria-label="Add">
        <small className="quiet">Add</small>
        {(Object.keys(addTools) as AddKind[]).map((kind) => toolButton(kind, addTools[kind]))}
        <button className="tool with-text" data-tip={`Picture (${pictureKey})`} data-tip-hint="Choose one, or several at once" onClick={onPicture}>
          <Icon name="picture" />
          <span>Picture</span>
        </button>
        {hasScript && (
          <button className="tool with-text" aria-haspopup="menu" data-tip="From the Script" data-tip-hint="Your scenes, shots, beats and characters" onClick={onScript}>
            <Icon name="action" />
            <span>From the Script</span>
          </button>
        )}
      </span>
      <span className="bar-group" role="group" aria-label="Area">
        <small className="quiet">Area</small>
        {(Object.keys(areaTools) as Shape[]).map((shape) => toolButton(shape, areaTools[shape]))}
      </span>
      <span className="space" />
      <button className="tool with-text" aria-pressed={isSnapping} data-tip="Snap" data-tip-hint="Lines cards up with the dots as you move them" onClick={onSnap}>
        <Icon name="grid" />
        <span>Snap</span>
      </button>
    </div>
  );
}

/** One short line about whatever's switched on. */
export function ToolHint({ tool, isReshaping }: { tool: ToolChoice; isReshaping: boolean }) {
  const { isTouch } = useStore(device);
  let hint: ReactNode = null;
  if (tool === 'several') hint = 'Drag around some cards, or tap them one at a time.';
  else if (isTouch && isAddTool(tool)) hint = 'Tap wherever you’d like one, as many times as you like. Tap Select when you’re done.';
  else if (isTouch && tool === 'drawn') hint = 'Draw all the way around things, and it snaps into a clean shape.';
  else if (isTouch && isAreaTool(tool)) hint = 'Drag from one corner to the other.';
  else if (isAddTool(tool)) hint = <>Click wherever you’d like one, as many times as you like. <kbd>Tab</kbd> adds the next one along, and <kbd>Esc</kbd> finishes.</>;
  else if (tool === 'drawn') hint = <>Draw all the way around things, and it snaps into a clean shape. <kbd>Esc</kbd> stops.</>;
  else if (isAreaTool(tool)) hint = <>Drag from one corner to the other. <kbd>Esc</kbd> stops.</>;
  else if (isReshaping) hint = <>Drag any point, or a small dot between two to add one. Double-click a point to make it sharp or smooth.</>;
  return hint && <p className="board-hint">{hint}</p>;
}

/** What to do with a board that's got nothing on it yet. It goes as soon as you've chosen, so you can click anywhere. */
export function EmptyBoard({ isForBeats, onTool }: { isForBeats: boolean; onTool: (tool: AddKind) => void }) {
  const kinds: AddKind[] = isForBeats ? ['beat', 'idea', 'note'] : ['idea', 'beat', 'shot', 'character', 'note'];
  return (
    <div className="board-empty">
      <p>{isForBeats ? 'Plan your story here, one beat at a time.' : 'What would you like to start with?'}</p>
      <div>
        {kinds.map((kind) => (
          <button key={kind} onClick={() => onTool(kind)}>
            <Icon name={addTools[kind].icon} />
            {addTools[kind].name}
            <kbd>{addTools[kind].key}</kbd>
          </button>
        ))}
      </div>
      <p className="quiet">
        Choose one, then click where you’d like it. <kbd>Tab</kbd> adds the next one along, already joined up.
      </p>
    </div>
  );
}

/** What you can do to whatever's picked. */
export function SelectionTools(props: {
  session: Session;
  /** The colour of everything that's picked. */
  colours: (LabelColour | null)[];
  link: BoardLink | undefined;
  nodes: BoardNode[];
  area: BoardFrame | undefined;
  /** Where what's picked is, inside the board, and everything else. Null while something's being dragged. */
  places: { picked: Box[]; others: Box[] } | null;
  isReshaping: boolean;
  isBeatBoard: boolean;
  /** Beats that aren't in the script yet. */
  waiting: string[];
  onLink: (id: string, part: Partial<BoardLink>) => void;
  onColour: (colour: LabelColour | null) => void;
  onNext: (node: BoardNode) => void;
  onArea: () => void;
  onStorylines: (event: MouseEvent) => void;
  onLock: (isLocked: boolean) => void;
  onScene: (node: BoardNode) => void;
  onSend: (beats: string[]) => void;
  onReshape: () => void;
  onRemove: () => void;
}) {
  const { session, colours, link, nodes, area, places, isReshaping, isBeatBoard, waiting, onLink, onColour, onNext, onArea, onStorylines, onLock, onScene, onSend, onReshape, onRemove } = props;
  const { labelNames } = useStore(session.editor.snapshot).settings;
  const only = nodes.length === 1 && !link && !area ? nodes[0]! : undefined;
  const isLocked = nodes.length > 0 && nodes.every((node) => node.isLocked);
  const isBeats = isBeatBoard && nodes.length > 0 && nodes.every(({ kind }) => kind === 'beat');
  const name = (colour: LabelColour) => labelNames[colour] || colour[0]!.toUpperCase() + colour.slice(1);
  const bar = useRef<HTMLDivElement>(null);
  const isLow = useRef(false);
  // On a small board it moves out of the way of what you've just picked: to the bottom, or else beside
  // it. It keeps off the other cards too, if there's anywhere that does.
  useLayoutEffect(() => {
    if (!places) return;
    const { picked, others } = places;
    const tools = bar.current!;
    const board = tools.parentElement!.getBoundingClientRect();
    const rooms = {
      left: Math.min(board.width, ...picked.map(({ x }) => x)),
      right: board.width - Math.max(0, ...picked.map(({ x, width }) => x + width)),
    };
    /** Puts it somewhere, and says how bad that is: covering what's picked is worst, then being cut off, then covering a card. */
    const put = (spot: string) => {
      tools.className = `board-tools ${spot}`.trimEnd();
      tools.style.setProperty('--room', spot === 'left' || spot === 'right' ? `${rooms[spot]}px` : null);
      const { left, top, width, height } = tools.getBoundingClientRect();
      const here = { x: left - board.left, y: top - board.top, width, height };
      const covers = (boxes: Box[]) => boxes.filter((box) => overlaps(here, box)).length;
      return (covers(picked) > 0 ? 1e6 : 0) + Math.max(0, -here.y, here.y + height - board.height) * 100 + covers(others);
    };
    let best = { spot: '', harm: Infinity };
    for (const spot of [...(isLow.current ? ['below', ''] : ['', 'below']), ...(rooms.left > rooms.right ? ['left', 'right'] : ['right', 'left'])]) {
      // It's tidiest across the top or the bottom, so it's only beside things when it has to be.
      if (best.harm < 100 && (spot === 'left' || spot === 'right')) break;
      const harm = put(spot);
      if (harm < best.harm) best = { spot, harm };
      if (harm === 0) break;
    }
    put(best.spot);
    isLow.current = best.spot === 'below';
  });
  return (
    <div ref={bar} className="board-tools" role="toolbar" aria-label="What’s picked">
      {link && (
        <>
          <input
            key={link.id}
            type="text"
            aria-label="Connection label"
            placeholder="Label"
            defaultValue={link.label}
            onKeyDown={(event) => event.key === 'Enter' && event.currentTarget.blur()}
            onBlur={(event) => {
              const label = event.target.value.trim();
              if (label !== link.label) onLink(link.id, { label });
            }}
          />
          <select aria-label="Direction" value={link.direction} onChange={(event) => onLink(link.id, { direction: event.target.value as BoardLink['direction'] })}>
            <option value="forward">One way</option>
            <option value="both">Both ways</option>
            <option value="none">No arrows</option>
          </select>
          <button onClick={() => onLink(link.id, { from: link.to, to: link.from })}>Turn Round</button>
        </>
      )}
      <div className="swatches">
        <button aria-label="No colour" data-tip="No colour" className="swatch none" aria-pressed={colours.every((colour) => !colour)} onClick={() => onColour(null)} />
        {labelColours.map((colour) => (
          <button
            key={colour}
            className="swatch"
            data-label={colour}
            aria-label={name(colour)}
            data-tip={name(colour)}
            aria-pressed={colours.every((one) => one === colour)}
            onClick={() => onColour(colour)}
          />
        ))}
      </div>
      {only && (
        <button data-tip="Adds the next one along, joined to this" data-tip-hint="Or press Tab" onClick={() => onNext(only)}>
          Add Next
        </button>
      )}
      {only?.kind === 'idea' && <button onClick={() => onScene(only)}>Turn into a Scene</button>}
      {waiting.length > 0 && (
        <button data-tip="Adds a scene to the script, with your notes" onClick={() => onSend(waiting)}>
          Send to Script
        </button>
      )}
      {nodes.some(({ kind, link: scriptLink }) => kind !== 'shot' || !scriptLink) && (
        <button aria-haspopup="menu" data-tip="Which storylines it’s part of" onClick={onStorylines}>
          Storylines
        </button>
      )}
      {nodes.length > 0 && (
        <button data-tip="Puts a coloured area around these" onClick={onArea}>
          Area
        </button>
      )}
      {area && (
        <button aria-pressed={isReshaping} data-tip="Shows the points along its edge, to drag" onClick={onReshape}>
          Reshape
        </button>
      )}
      {nodes.length > 0 && (
        <button
          className="tool"
          aria-label="Lock in place"
          aria-pressed={isLocked}
          data-tip={isLocked ? 'Unlock' : 'Lock in place'}
          data-tip-hint={isLocked ? undefined : 'So Tidy leaves it alone, and it can’t be dragged by mistake'}
          onClick={() => onLock(!isLocked)}
        >
          <Icon name={isLocked ? 'lock' : 'unlock'} />
        </button>
      )}
      <button
        className="tool"
        aria-label={isBeats ? 'Delete' : 'Remove'}
        data-tip={isBeats ? 'Delete' : 'Take it off the board'}
        data-tip-hint={nodes.length > 0 ? 'The script stays as it is' : undefined}
        onClick={onRemove}
      >
        <Icon name="bin" />
      </button>
    </div>
  );
}

/** The whole board at a glance. Click or drag on it to move around. */
export function MiniMap(props: {
  boxes: Box[];
  areas: BoardFrame[];
  view: View;
  size: { width: number; height: number };
  /** Everything there is on the board. */
  bounds: Box;
  onMove: (point: Point) => void;
}) {
  const { boxes, areas, view, size, bounds, onMove } = props;
  const map = useRef<SVGSVGElement>(null);
  if (size.width < 480 || size.height < 260 || boxes.length < 2) return null;
  const seen = { x: -view.x / view.zoom, y: -view.y / view.zoom, width: size.width / view.zoom, height: size.height / view.zoom };
  const x = Math.min(bounds.x, seen.x);
  const y = Math.min(bounds.y, seen.y);
  const width = Math.max(bounds.x + bounds.width, seen.x + seen.width) - x;
  const height = Math.max(bounds.y + bounds.height, seen.y + seen.height) - y;
  const move = (event: PointerEvent) => {
    if (event.buttons !== 1) return;
    const at = new DOMPoint(event.clientX, event.clientY).matrixTransform(map.current!.getScreenCTM()!.inverse());
    onMove({ x: at.x, y: at.y });
  };
  return (
    <svg ref={map} className="mini-map" viewBox={`${x} ${y} ${width} ${height}`} aria-hidden="true" onPointerDown={move} onPointerMove={move}>
      {areas.map(({ id, colour, x: left, y: top, width: across, height: down }) => (
        <rect key={id} className="mini-frame" data-label={colour ?? undefined} x={left} y={top} width={across} height={down} />
      ))}
      {boxes.map((box, index) => (
        <rect key={index} className="mini-node" {...box} />
      ))}
      <rect className="mini-view" {...seen} />
    </svg>
  );
}
