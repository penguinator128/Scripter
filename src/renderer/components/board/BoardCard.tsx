import { memo, useRef } from 'react';
import { type Face, rowsOn } from '../../../shared/board/faces';
import { type BoardNode, type NodeKind, nodeKinds, nodeWidth } from '../../../shared/script/board';
import { type Storyline, storylineName } from '../../../shared/script/plan';
import { device } from '../../device';
import { pictureUrl } from '../../pictures';
import { Icon, type IconName } from '../Icon';
import { Portrait } from '../Portrait';

export const kindIcons: Record<NodeKind, IconName> = {
  scene: 'scene', beat: 'beat', idea: 'idea', shot: 'shot', character: 'character', note: 'note', image: 'picture',
};

/** How you finished writing something: Escape leaves it as it was, Tab goes on to a new one, and clicking away just leaves. */
export type Finish = 'done' | 'cancel' | 'next' | 'left';

interface Props {
  node: BoardNode;
  face: Face;
  height: number;
  storylines: Storyline[];
  /** What's different about it right now, as class names. */
  look: string;
  /** What's in its text box, while you're writing in it. */
  writing: string | null;
  onFinish: (text: string, how: Finish) => void;
}

/** One card on a board. It's only drawn again when something on it changes. */
export const BoardCard = memo(
  function BoardCard({ node, face, height, storylines, look, writing, onFinish }: Props) {
    const { id, kind, x, y, isLocked } = node;
    const { label, title, text, detail, picture, isPerson, colour } = face;
    const isWriting = writing !== null;
    const rows = rowsOn(face);
    const lines = storylines.filter((one) => face.storylines.includes(one.id));
    return (
      <div
        className={`board-node ${kind}-node ${look}${isWriting ? ' writing' : ''}`}
        data-item={id}
        data-label={colour ?? undefined}
        role="group"
        aria-label={`${nodeKinds[kind]}: ${title || text || 'blank'}`}
        style={{ left: x, top: y, width: nodeWidth, height: isWriting ? Math.max(height, 120) : height }}
      >
        <div className="node-top">
          <Icon name={kindIcons[kind]} />
          <small>{label}</small>
          {detail && <small className="node-detail">{detail}</small>}
          {isLocked && (
            <span className="node-lock" data-tip="Locked, so it stays where it is">
              <Icon name="lock" />
            </span>
          )}
        </div>
        {isWriting ? (
          <CardText label={`${nodeKinds[kind]} text`} text={writing} hint={kind === 'beat' ? 'What happens' : undefined} onFinish={onFinish} />
        ) : (
          <>
            {picture && !isPerson && <img src={pictureUrl(picture)} alt="" draggable={false} />}
            <div className="node-words">
              {isPerson && <Portrait picture={picture} />}
              <div>
                {title && (
                  <p className="node-title" style={{ WebkitLineClamp: rows.title }}>
                    {title}
                  </p>
                )}
                {text && (
                  <p className="node-text" style={{ WebkitLineClamp: rows.text }}>
                    {text}
                  </p>
                )}
                {!title && !text && !picture && <p className="node-text">{device.value.isTouch ? 'Double-tap' : 'Double-click'} to write</p>}
              </div>
            </div>
          </>
        )}
        {lines.length > 0 && (
          <div className="node-lines">
            {lines.map((storyline) => (
              <span
                key={storyline.id}
                data-label={storyline.colour ?? undefined}
                data-tip={storylineName(storyline, storylines.indexOf(storyline))}
              />
            ))}
          </div>
        )}
        <span className="port-in" data-port={id} data-tip="Drag back to whatever comes before this" />
        <span className="port" data-port={id} data-tip="Drag to another card to join them" data-tip-hint="Click it to add the next one" />
      </div>
    );
  },
  (one, two) =>
    one.writing === null && two.writing === null && one.look === two.look && one.height === two.height && one.storylines === two.storylines &&
    isSame(one.node, two.node, ['id', 'kind', 'x', 'y', 'isLocked']) &&
    isSame(one.face, two.face, ['label', 'title', 'text', 'detail', 'picture', 'isPerson', 'colour']) &&
    one.face.storylines.join() === two.face.storylines.join(),
);

const isSame = <T,>(one: T, two: T, keys: (keyof T)[]) => keys.every((key) => one[key] === two[key]);

/** Enter finishes, Shift Enter starts a new row, Tab goes on to the next card and Escape leaves it as it was. */
export function CardText(props: { label: string; text: string; hint?: string; onFinish: (text: string, how: Finish) => void }) {
  const { label, text, hint, onFinish } = props;
  const isOver = useRef(false);
  const finish = (value: string, how: Finish) => {
    if (isOver.current) return;
    isOver.current = true;
    onFinish(value, how);
  };
  return (
    <textarea
      aria-label={label}
      autoFocus
      placeholder={hint}
      defaultValue={text}
      onFocus={(event) => event.target.select()}
      onBlur={(event) => finish(event.target.value, 'left')}
      onKeyDown={(event) => {
        const { key, shiftKey, currentTarget } = event;
        event.stopPropagation();
        if (event.nativeEvent.isComposing) return;
        const how = key === 'Escape' ? 'cancel' : key === 'Enter' && !shiftKey ? 'done' : key === 'Tab' && !shiftKey ? 'next' : null;
        if (!how) return;
        event.preventDefault();
        finish(how === 'cancel' ? text : currentTarget.value, how);
      }}
    />
  );
}
