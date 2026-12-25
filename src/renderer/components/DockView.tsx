import { type ComponentType, type DragEvent, type PointerEvent, useLayoutEffect, useRef, useState } from 'react';
import {
  arrange,
  foldGroup,
  group,
  groupWith,
  type Handle,
  movePanel,
  type PlacedGroup,
  type Rect,
  resize,
  showTab,
  type Side,
} from '../../shared/dock';
import { type PanelName, panels } from '../../shared/panels';
import { newId } from '../../shared/script/schema';
import type { App } from '../app';
import type { ExportPart } from '../export/contents';
import type { Session } from '../session';
import { useStore } from '../store';
import { BesidePanel } from './BesidePanel';
import { BoardPanel } from './board/BoardPanel';
import { CharactersPanel } from './CharactersPanel';
import { ChecksPanel } from './ChecksPanel';
import { ComparePanel } from './ComparePanel';
import { Desk } from './Desk';
import { ElementsPanel } from './ElementsPanel';
import { Inspector } from './inspector/Inspector';
import { Icon } from './Icon';
import { NotesPanel } from './NotesPanel';
import { OutlinePanel } from './outline/OutlinePanel';
import { RevisionsPanel } from './RevisionsPanel';
import { ScenesPanel } from './ScenesPanel';
import { ShotsPanel } from './ShotsPanel';
import { StoryboardPanel } from './StoryboardPanel';
import { TrackerPanel } from './TrackerPanel';

const contents: Record<PanelName, ComponentType<{ app: App; session: Session }>> = {
  script: Desk,
  scenes: ScenesPanel,
  details: Inspector,
  notes: NotesPanel,
  tracker: TrackerPanel,
  checks: ChecksPanel,
  revisions: RevisionsPanel,
  shots: ShotsPanel,
  storyboard: StoryboardPanel,
  characters: CharactersPanel,
  elements: ElementsPanel,
  board: BoardPanel,
  outline: OutlinePanel,
  beside: BesidePanel,
  compare: ComparePanel,
};

/** What each panel's own Export button opens. The Elements panel has one beside each of its lists instead. */
const printed: Partial<Record<PanelName, ExportPart>> = {
  shots: 'shots', storyboard: 'storyboard', characters: 'characters', board: 'board', outline: 'outline', notes: 'notes',
};

const place = ({ x, y, width, height }: Rect) => ({ left: x, top: y, width, height });

/** Everything between the top bar and the status bar: panels you can drag, resize, stack and fold. */
export function DockView({ app, session }: { app: App; session: Session }) {
  const { dock } = useStore(app.preferences);
  const isFocused = useStore(app.isFocused);
  const filling = useStore(app.filling);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [dragged, setDragged] = useState<PanelName | null>(null);
  const [target, setTarget] = useState<{ id: string; side: Side } | null>(null);
  const area = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const measure = () => {
      const { clientWidth: width, clientHeight: height } = area.current!;
      setSize({ width, height });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(area.current!);
    return () => observer.disconnect();
  }, []);

  // Focus shows the script by itself. Its place keeps its ID, so the page stays where it was.
  const shown = isFocused ? group(groupWith(dock, 'script')!.id, 'script') : dock;
  const { groups, handles } = arrange(shown, { x: 0, y: 0, ...size });
  // The others stay where they are underneath, so they're just the same when they come back.
  const isFull = !isFocused && groups.some(({ group }) => group.id === filling);

  const drop = () => {
    if (dragged && target) {
      app.changeDock((now) => movePanel(now, dragged, target.id, target.side, newId()));
    }
    setDragged(null);
    setTarget(null);
  };

  return (
    <div ref={area} className="dock">
      {groups.map((placed) => (
        <GroupView
          key={placed.group.id}
          app={app}
          session={session}
          placed={isFull && placed.group.id === filling ? { ...placed, x: 0, y: 0, ...size } : placed}
          isFull={isFull && placed.group.id === filling}
          isCovered={isFull && placed.group.id !== filling}
          isAlone={isFocused}
          isDragging={dragged !== null}
          side={target?.id === placed.group.id ? target.side : null}
          onDragStart={setDragged}
          onDragOver={(side) => setTarget({ id: placed.group.id, side })}
          onDrop={drop}
          onDragEnd={() => {
            setDragged(null);
            setTarget(null);
          }}
        />
      ))}
      {!isFull &&
        handles.map((handle) => (
          <HandleView key={`${handle.path.join('.')}/${handle.index}`} app={app} handle={handle} />
        ))}
    </div>
  );
}

function GroupView(props: {
  app: App;
  session: Session;
  placed: PlacedGroup;
  isAlone: boolean;
  /** Whether it has the whole window to itself, or is hidden behind one that does. */
  isFull: boolean;
  isCovered: boolean;
  isDragging: boolean;
  side: Side | null;
  onDragStart: (panel: PanelName) => void;
  onDragOver: (side: Side) => void;
  onDrop: () => void;
  onDragEnd: () => void;
}) {
  const { app, session, placed, isAlone, isFull, isCovered, isDragging, side } = props;
  const { group, isStrip } = placed;
  const { id, tabs, active, isCollapsed } = group;
  const show = (panel: PanelName) => app.changeDock((dock) => showTab(dock, panel));
  const isScript = tabs.includes('script');
  const canFill = active !== 'script' && !isCollapsed;

  return (
    <section
      className={['dock-group', isStrip && 'strip'].filter(Boolean).join(' ')}
      style={{ ...place(placed), visibility: isCovered ? 'hidden' : undefined }}
      data-group={id}
      aria-label={panels[active].title}
    >
      {!isAlone && (
        <header>
          <div className="tabs" role="tablist">
            {tabs.map((panel) => (
              <button
                key={panel}
                role="tab"
                aria-selected={panel === active && !isCollapsed}
                draggable
                data-tip="Drag to move this panel"
                onClick={() => show(panel)}
                onDoubleClick={() => canFill && app.fillWindow(id)}
                onDragStart={(event) => {
                  event.dataTransfer.effectAllowed = 'move';
                  event.dataTransfer.setData('text/plain', '');
                  // Waits a moment, because changing the page straight away can cancel the drag.
                  setTimeout(() => props.onDragStart(panel));
                }}
                onDragEnd={props.onDragEnd}
              >
                {panels[panel].title}
              </button>
            ))}
          </div>
          {printed[active] && !isCollapsed && (
            <button
              className="tiny"
              aria-label={`Export ${panels[active].title}…`}
              data-tip="Export…"
              onClick={() => app.export(active === 'characters' && session.castView.value === 'locations' ? 'locations' : printed[active])}
            >
              <Icon name="export" />
            </button>
          )}
          {canFill && (
            <button
              className="tiny"
              aria-pressed={isFull}
              aria-label={isFull ? `Put ${panels[active].title} back` : `Fill the window with ${panels[active].title}`}
              data-tip={isFull ? 'Put it back beside your script' : 'Fill the window'}
              onClick={() => app.fillWindow(id)}
            >
              <Icon name={isFull ? 'shrink' : 'expand'} />
            </button>
          )}
          {active !== 'script' && !isCollapsed && (
            <button
              className="tiny"
              aria-label={`Close ${panels[active].title}`}
              data-tip="Close this panel. View > Panels brings it back."
              onClick={() => app.closePanel(active)}
            >
              <Icon name="close" />
            </button>
          )}
          {!isScript && !isFull && (
            <button
              className="tiny fold"
              aria-expanded={!isCollapsed}
              aria-label={`${isCollapsed ? 'Unfold' : 'Fold'} ${panels[active].title}`}
              data-tip={isCollapsed ? 'Unfold' : 'Fold away'}
              onClick={() => app.changeDock((dock) => foldGroup(dock, id))}
            >
              <Icon name="collapse" />
            </button>
          )}
        </header>
      )}
      {!isCollapsed &&
        tabs.map((panel) => {
          const Panel = contents[panel];
          // The script stays put behind another tab, so it doesn't lose its place.
          if (panel !== active && panel !== 'script') return null;
          return (
            <div key={panel} className={`panel-body ${panel}-body`} hidden={panel !== active}>
              <Panel app={app} session={session} />
            </div>
          );
        })}
      {isDragging && (
        <div
          className="drop-area"
          onDragOver={(event) => {
            event.preventDefault();
            props.onDragOver(sideAt(event));
          }}
          onDrop={(event) => {
            event.preventDefault();
            props.onDrop();
          }}
        >
          {side && <div className={`drop-hint ${side}`} />}
        </div>
      )}
    </section>
  );
}

/** Near an edge means beside it. Anywhere else means as another tab. */
function sideAt(event: DragEvent): Side {
  const { left, top, width, height } = event.currentTarget.getBoundingClientRect();
  const x = (event.clientX - left) / width;
  const y = (event.clientY - top) / height;
  if (event.clientY - top < 28) return 'middle';
  const distances: [Side, number][] = [['left', x], ['right', 1 - x], ['top', y], ['bottom', 1 - y]];
  const [side, distance] = distances.reduce((a, b) => (b[1] < a[1] ? b : a));
  return distance < 0.25 ? side : 'middle';
}

function HandleView({ app, handle }: { app: App; handle: Handle }) {
  const drag = useRef<{ at: number; dock: ReturnType<typeof resize>; handle: Handle } | null>(null);
  const isRow = handle.direction === 'row';
  const position = (event: PointerEvent) => (isRow ? event.clientX : event.clientY);
  return (
    <div
      className={`handle ${handle.direction}`}
      style={place(handle)}
      role="separator"
      aria-orientation={isRow ? 'vertical' : 'horizontal'}
      onPointerDown={(event) => {
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        drag.current = { at: position(event), dock: app.preferences.value.dock, handle };
      }}
      onPointerMove={(event) => {
        const start = drag.current;
        // Always works from where the drag began, so it never drifts away from the pointer.
        if (start) app.previewDock(resize(start.dock, start.handle, position(event) - start.at));
      }}
      onPointerUp={(event) => {
        const start = drag.current;
        drag.current = null;
        if (start) app.changePreferences({ dock: resize(start.dock, start.handle, position(event) - start.at) });
      }}
    />
  );
}
