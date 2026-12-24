import { useMemo } from 'react';
import {
  type Board, type BoardFrame, type BoardLink, type BoardNode, emptyBoard, fillBoard, heightOf, type NodeKind, nodeKinds, nodeWidth,
} from '../../../shared/script/board';
import { characterName, type Scene } from '../../../shared/script/scenes';
import { changeBoard } from '../../editor/board-commands';
import { changePerson } from '../../editor/people-commands';
import type { Session } from '../../session';
import { useStore } from '../../store';
import { formatCount } from '../format';
import { useCast } from '../people-parts';
import { TextBox } from '../TextBox';
import { ColourPicker } from './ColourPicker';
import type { PartProps } from './Inspector';
import { Section } from './Section';

type BoardProps = PartProps & { board: Board };

/** A board just as it's drawn, with every scene that turns up on it by itself. */
export function useBoard({ editor }: Session, id: string | null): Board | null {
  const { scenes, settings } = useStore(editor.snapshot);
  return useMemo(() => {
    if (!id) return null;
    const board = settings.boards.find((one) => one.id === id) ?? emptyBoard('scenes', 'Scenes', true);
    return fillBoard(board, scenes.map((scene) => scene.id));
  }, [id, scenes, settings.boards]);
}

const firstLine = (text: string) => text.trim().split('\n')[0]!;

/** What to call a node: its scene's number, or the start of its own words. */
export function nodeName({ kind, link, text }: BoardNode, scenes: Scene[]): string {
  const scene = kind === 'scene' && link ? scenes.find(({ id }) => id === link) : undefined;
  if (scene) return `Scene ${scene.number}`;
  const start = firstLine(text);
  return start ? (start.length > 24 ? `${start.slice(0, 24).trimEnd()}…` : start) : nodeKinds[kind];
}

export function NodeSection({ app, session, board, node }: BoardProps & { node: BoardNode }) {
  const { editor } = session;
  const { scenes, cast } = useCast(session);
  const name = node.kind === 'character' ? characterName(node.text) : '';
  const change = (part: Partial<BoardNode>) =>
    editor.apply(
      changeBoard(editor.state, editor.snapshot.value.scenes, board, (now) => ({
        ...now,
        nodes: now.nodes.map((one) => (one.id === node.id ? { ...one, ...part } : one)),
      })),
    );
  const links = board.links.filter(({ from, to }) => from === node.id || to === node.id);
  const isOwn = node.link === null;
  // These say what a node is about. The others are tied to the script, or to a picture.
  const kinds: NodeKind[] = ['idea', 'note', 'character'];
  return (
    <Section app={app} name="node" title="Node">
      {isOwn && kinds.includes(node.kind) ? (
        <select aria-label="What kind of node this is" value={node.kind} onChange={(event) => change({ kind: event.target.value as NodeKind })}>
          {kinds.map((kind) => (
            <option key={kind} value={kind}>
              {nodeKinds[kind]}
            </option>
          ))}
        </select>
      ) : (
        <p>{isOwn ? nodeKinds[node.kind] : `${nodeKinds[node.kind]}, linked to the script`}</p>
      )}
      {isOwn && <TextBox label="Words" value={node.text} session={session} onChange={(text) => change({ text })} />}
      {name && !cast.some((one) => one.name === name) && (
        <button data-tip="Gives them a page of their own" onClick={() => editor.apply(changePerson(editor.state, name, { isAdded: true }))}>
          Add “{name}” to Your Characters
        </button>
      )}
      {/* A linked scene has its own label, which is the colour of its node. */}
      {(isOwn || node.kind !== 'scene') && <ColourPicker title="Colour" session={session} colour={node.colour} onChange={(colour) => change({ colour })} />}
      <h4>Connections</h4>
      {links.length === 0 ? (
        <p className="quiet">Drag from the edge of a node to another one to connect them.</p>
      ) : (
        <ul className="jump-list">
          {links.map((link) => {
            const other = board.nodes.find(({ id }) => id === (link.from === node.id ? link.to : link.from));
            const arrow = link.direction === 'both' ? '↔' : link.direction === 'none' ? '–' : link.from === node.id ? '→' : '←';
            return (
              <li key={link.id}>
                <button data-tip="See this connection" onClick={() => app.inspect({ kind: 'link', board: board.id, id: link.id })}>
                  <span className="quiet">{arrow} </span>
                  {other && nodeName(other, scenes)}
                  {link.label && <span className="quiet"> {link.label}</span>}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </Section>
  );
}

const directions: Record<BoardLink['direction'], string> = { forward: 'One way', both: 'Both ways', none: 'No arrows' };

export function LinkSection({ app, session, board, link }: BoardProps & { link: BoardLink }) {
  const { editor } = session;
  const { scenes } = useStore(editor.snapshot);
  const change = (part: Partial<BoardLink>) =>
    editor.apply(
      changeBoard(editor.state, editor.snapshot.value.scenes, board, (now) => ({
        ...now,
        links: now.links.map((one) => (one.id === link.id ? { ...one, ...part } : one)),
      })),
    );
  const ends = [link.from, link.to].map((id) => board.nodes.find((node) => node.id === id));
  return (
    <Section app={app} name="connection" title="Connection">
      <div className="chips">
        {ends.map(
          (node, index) =>
            node && (
              <button key={index} className="chip" onClick={() => app.inspect({ kind: 'node', board: board.id, id: node.id })}>
                {nodeName(node, scenes)}
              </button>
            ),
        )}
      </div>
      <TextBox label="Label" value={link.label} isShort session={session} onChange={(label) => change({ label })} />
      <label className="inline">
        Arrows
        <select value={link.direction} onChange={(event) => change({ direction: event.target.value as BoardLink['direction'] })}>
          {Object.entries(directions).map(([direction, name]) => (
            <option key={direction} value={direction}>
              {name}
            </option>
          ))}
        </select>
      </label>
      <ColourPicker title="Colour" session={session} colour={link.colour} onChange={(colour) => change({ colour })} />
    </Section>
  );
}

export function FrameSection({ app, session, board, frame }: BoardProps & { frame: BoardFrame }) {
  const { editor } = session;
  const change = (part: Partial<BoardFrame>) =>
    editor.apply(
      changeBoard(editor.state, editor.snapshot.value.scenes, board, (now) => ({
        ...now,
        frames: now.frames.map((one) => (one.id === frame.id ? { ...one, ...part } : one)),
      })),
    );
  const inside = board.nodes.filter((node) => {
    const [x, y] = [node.x + nodeWidth / 2, node.y + heightOf(node) / 2];
    return x > frame.x && x < frame.x + frame.width && y > frame.y && y < frame.y + frame.height;
  });
  return (
    <Section app={app} name="frame" title="Frame">
      <TextBox label="Name" value={frame.name} isShort session={session} onChange={(name) => change({ name })} />
      <ColourPicker title="Colour" session={session} colour={frame.colour} onChange={(colour) => change({ colour })} />
      <p className="quiet">{formatCount(inside.length, 'node')} inside. Moving the frame moves them too.</p>
    </Section>
  );
}
