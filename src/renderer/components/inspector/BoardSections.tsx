import { useId, useMemo } from 'react';
import { type Board, type BoardFrame, type BoardLink, type BoardNode, boardsIn, insideOf, type NodeKind, nodeKinds, removeItems } from '../../../shared/script/board';
import { faceOf } from '../../../shared/board/faces';
import { characterName } from '../../../shared/script/scenes';
import { shorten } from '../../../shared/shorten';
import { changePerson } from '../../editor/people-commands';
import { changeBoard, filledBoard, knownIn, type KnownNow } from '../../known';
import type { Session } from '../../session';
import { useStore } from '../../store';
import { smallest } from '../board/BoardAreas';
import { formatCount } from '../format';
import { useCast } from '../people-parts';
import { PictureBox } from '../PictureBox';
import { StorylineChips } from '../storyline-parts';
import { TextBox } from '../TextBox';
import { ColourPicker } from './ColourPicker';
import type { PartProps } from './Inspector';
import { Section } from './Section';
import { SizeBoxes } from './SizeBoxes';

type BoardProps = PartProps & { board: Board };

/** Takes something off a board, and goes back to where you were writing. */
function takeOff(session: Session, board: Board, id: string): void {
  const { editor } = session;
  editor.apply(changeBoard(editor, board.id, (now) => removeItems(now, new Set([id]))));
  session.inspect({ kind: 'cursor' });
}

/** A board just as it's drawn, with every scene and beat that turns up on it by itself. */
export function useBoard({ editor }: Session, id: string | null): Board | null {
  const snapshot = useStore(editor.settled);
  return useMemo(() => {
    const board = id && boardsIn(snapshot.settings.boards).find((one) => one.id === id);
    return board ? filledBoard(snapshot, board) : null;
  }, [id, snapshot]);
}

/** What to call a card: its scene's number, or the start of its own words. */
export function nodeName(node: BoardNode, known: KnownNow): string {
  const face = faceOf(node, known);
  if (!face) return nodeKinds[node.kind];
  if (node.kind === 'scene' && node.link) return face.label;
  const start = (face.title || face.text).trim().split('\n')[0]!;
  return shorten(start, 26) || nodeKinds[node.kind];
}

const useKnown = ({ editor }: Session) => knownIn(useStore(editor.settled));

export function NodeSection({ app, session, board, node }: BoardProps & { node: BoardNode }) {
  const { editor } = session;
  const known = useKnown(session);
  const { cast } = useCast(session);
  const name = node.kind === 'character' ? characterName(node.text) : '';
  const change = (part: Partial<BoardNode>) =>
    editor.apply(
      changeBoard(editor, board.id, (now) => ({ ...now, nodes: now.nodes.map((one) => (one.id === node.id ? { ...one, ...part } : one)) })),
    );
  const links = board.links.filter(({ from, to }) => from === node.id || to === node.id);
  const isOwn = node.link === null;
  // These say what a card is about. The others are tied to the script, or to a picture.
  const kinds: NodeKind[] = ['idea', 'note', 'character'];
  return (
    <Section app={app} name="node" title="Card">
      {isOwn && kinds.includes(node.kind) ? (
        <select aria-label="What kind of card this is" value={node.kind} onChange={(event) => change({ kind: event.target.value as NodeKind })}>
          {kinds.map((kind) => (
            <option key={kind} value={kind}>
              {nodeKinds[kind]}
            </option>
          ))}
        </select>
      ) : (
        <p>{isOwn ? nodeKinds[node.kind] : `${nodeKinds[node.kind]}, from your ${node.kind === 'beat' ? 'plan' : 'script'}`}</p>
      )}
      {isOwn && node.kind !== 'image' && <TextBox label="Words" value={node.text} session={session} onChange={(text) => change({ text })} />}
      {name && !cast.some((one) => one.name === name) && (
        <button data-tip="Gives them a page of their own" onClick={() => editor.apply(changePerson(editor.state, name, { isAdded: true }))}>
          Add “{name}” to Your Characters
        </button>
      )}
      {/* A scene and a beat have their own colour, storylines and picture, which are the card's too. */}
      {(isOwn || node.kind === 'shot') && (
        <>
          <ColourPicker title="Colour" session={session} colour={node.colour} onChange={(colour) => change({ colour })} />
          {node.kind !== 'character' && (
            <>
              <h4>Picture</h4>
              <PictureBox app={app} picture={node.image} alt={nodeName(node, known)} onChange={(image) => change({ image })} />
            </>
          )}
        </>
      )}
      {isOwn && (
        <>
          <h4>Storylines</h4>
          <StorylineChips app={app} session={session} value={node.storylines ?? []} onChange={(storylines) => change({ storylines })} />
        </>
      )}
      <label className="inline">
        <input type="checkbox" checked={Boolean(node.isLocked)} onChange={(event) => change({ isLocked: event.target.checked })} />
        Locked in place
      </label>
      <h4>Connections</h4>
      {links.length === 0 ? (
        <p className="quiet">Drag from the dot on the edge of a card to another one to join them, or choose Connect To from its menu.</p>
      ) : (
        <ul className="jump-list">
          {links.map((link) => {
            const other = board.nodes.find(({ id }) => id === (link.from === node.id ? link.to : link.from));
            const arrow = link.direction === 'both' ? '↔' : link.direction === 'none' ? '–' : link.from === node.id ? '→' : '←';
            return (
              <li key={link.id}>
                <button data-tip="See this connection" onClick={() => app.inspect({ kind: 'link', board: board.id, id: link.id })}>
                  <span className="quiet">{arrow} </span>
                  {other && nodeName(other, known)}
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
  const arrowsId = useId();
  const known = useKnown(session);
  const change = (part: Partial<BoardLink>) =>
    editor.apply(
      changeBoard(editor, board.id, (now) => ({ ...now, links: now.links.map((one) => (one.id === link.id ? { ...one, ...part } : one)) })),
    );
  const ends = [link.from, link.to].map((id) => board.nodes.find((node) => node.id === id));
  return (
    <Section app={app} name="connection" title="Connection">
      <div className="chips">
        {ends.map(
          (node, index) =>
            node && (
              <button key={index} className="chip" onClick={() => app.inspect({ kind: 'node', board: board.id, id: node.id })}>
                {nodeName(node, known)}
              </button>
            ),
        )}
      </div>
      <TextBox label="Label" value={link.label} isShort session={session} onChange={(label) => change({ label })} />
      <label htmlFor={arrowsId}>Arrows</label>
      <select
        id={arrowsId}
        value={link.direction}
        onChange={(event) => change({ direction: event.target.value as BoardLink['direction'] })}
      >
        {Object.entries(directions).map(([direction, name]) => (
          <option key={direction} value={direction}>
            {name}
          </option>
        ))}
      </select>
      <ColourPicker title="Colour" session={session} colour={link.colour} onChange={(colour) => change({ colour })} />
      <button onClick={() => takeOff(session, board, link.id)}>Remove Connection</button>
    </Section>
  );
}

export function FrameSection({ app, session, board, frame }: BoardProps & { frame: BoardFrame }) {
  const { editor } = session;
  const { heights } = useKnown(session);
  const change = (part: Partial<BoardFrame>) =>
    editor.apply(
      changeBoard(editor, board.id, (now) => ({ ...now, frames: now.frames.map((one) => (one.id === frame.id ? { ...one, ...part } : one)) })),
    );
  const areas = new Set(board.frames.map(({ id }) => id));
  const inside = [...insideOf(board, frame, heights)].filter((id) => !areas.has(id));
  return (
    <Section app={app} name="frame" title="Area">
      <TextBox label="Name" value={frame.name} isShort session={session} onChange={(name) => change({ name })} />
      <ColourPicker title="Colour" session={session} colour={frame.colour} onChange={(colour) => change({ colour })} />
      <SizeBoxes size={frame} least={{ width: smallest, height: smallest }} onChange={change} />
      <p className="quiet">{formatCount(inside.length, 'card')} inside. Moving the area moves them too, and Tidy leaves them alone.</p>
      <button onClick={() => takeOff(session, board, frame.id)}>Remove Area</button>
    </Section>
  );
}
