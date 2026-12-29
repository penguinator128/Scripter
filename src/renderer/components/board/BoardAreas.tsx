import { halfwaysOf, type ShapePoint, shapeOf, shapePath } from '../../../shared/board/shapes';
import { type BoardFrame, grid } from '../../../shared/script/board';
import { CardText, type Finish } from './BoardCard';

/** An area's never smaller than this either way. */
export const smallest = 4 * grid;

/** Every edge and corner you can drag, by the sides it moves. */
const edges = ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw'];

/** An area after dragging one of its edges or corners. */
export function resized(area: BoardFrame, sides: string, x: number, y: number): BoardFrame {
  const across = sides.includes('e') ? x : sides.includes('w') ? -x : 0;
  const down = sides.includes('s') ? y : sides.includes('n') ? -y : 0;
  const width = Math.max(smallest, area.width + across);
  const height = Math.max(smallest, area.height + down);
  return {
    ...area,
    width,
    height,
    x: sides.includes('w') ? area.x + area.width - width : area.x,
    y: sides.includes('n') ? area.y + area.height - height : area.y,
  };
}

/** Coloured areas behind the cards. The biggest go first, so smaller ones inside them can be clicked. */
export function BoardAreas(props: {
  areas: BoardFrame[];
  selected: Set<string>;
  /** The one you're naming. */
  naming: string | null;
  onName: (id: string, name: string, how: Finish) => void;
}) {
  const { areas, selected, naming, onName } = props;
  return areas
    .toSorted((one, two) => two.width * two.height - one.width * one.height)
    .map((area) => {
      const { id, name, colour, x, y, width, height } = area;
      return (
        <div
          key={id}
          className={`board-frame ${shapeOf(area)}-area${selected.has(id) ? ' selected' : ''}`}
          data-label={colour ?? undefined}
          role="group"
          aria-label={`Area: ${name || 'no name'}`}
          style={{ left: x, top: y, width, height }}
        >
          <svg aria-hidden="true">
            <path className="area-fill" data-area={id} d={shapePath(area)} />
            <path className="area-edge" d={shapePath(area)} />
            {/* Its edge is easier to catch than it looks. */}
            <path className="area-reach" data-edge={id} d={shapePath(area)} />
          </svg>
          <div className="frame-name" data-edge={id} style={nameSpot(area)}>
            {naming === id ? (
              <CardText label="Area name" text={name} hint="Name this area" onFinish={(text, how) => onName(id, how === 'cancel' ? name : text.trim(), how)} />
            ) : (
              <span className={name ? undefined : 'quiet'}>{name || 'Area'}</span>
            )}
          </div>
        </div>
      );
    });
}

/** Inside the top corner of a rectangle, or above the highest part of any other shape. */
function nameSpot(area: BoardFrame) {
  if (shapeOf(area) === 'rectangle') return undefined;
  const top = shapeOf(area) === 'drawn' ? area.points!.reduce((highest, point) => (point.y < highest.y ? point : highest)).x : 0.5;
  return { left: `${top * 100}%`, top: -26, transform: 'translateX(-50%)' };
}

/** What you drag to change an area: its edges and corners, or every point along its edge. */
export function AreaHandles({ area, points, picked }: { area: BoardFrame; points: ShapePoint[] | null; picked: number | null }) {
  if (!points) {
    return (
      <div className="area-handles" style={{ left: area.x, top: area.y, width: area.width, height: area.height }}>
        {edges.map((sides) => (
          <span key={sides} className={`frame-size ${sides}`} data-size={sides} />
        ))}
      </div>
    );
  }
  return (
    <>
      {halfwaysOf(area).map(({ x, y }, index) => (
        <span key={`half ${index}`} className="area-point half" data-half={index} data-tip="Drag to add a point here" style={{ left: x, top: y }} />
      ))}
      {points.map(({ x, y, isCorner }, index) => (
        <span
          key={index}
          className={`area-point${isCorner ? ' corner' : ''}${picked === index ? ' picked' : ''}`}
          data-point={index}
          style={{ left: x, top: y }}
        />
      ))}
    </>
  );
}
