import {
  type ComponentType,
  type DragEvent,
  Fragment,
  type KeyboardEvent,
  type PointerEvent,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import {
  arrange,
  foldGroup,
  foldToFit,
  group,
  groupWith,
  headerHeight,
  type Handle,
  movePanel,
  type PlacedGroup,
  placesFor,
  type Rect,
  resize,
  showTab,
  type Side,
} from '../../shared/dock';
import { type PanelName, panels } from '../../shared/panels';
import { joinWithAnd } from '../../shared/script/credits';
import { newId } from '../../shared/script/schema';
import type { App } from '../app';
import { covered, device, isKeyboardUp, showWhereYouType, sizeOnTouch } from '../device';
import type { ExportPart } from '../export/contents';
import type { Session } from '../session';
import { useStore } from '../store';
import { BesidePanel } from './BesidePanel';
import { BoardPanel } from './board/BoardPanel';
import { CharactersPanel } from './CharactersPanel';
import { ChecksPanel } from './ChecksPanel';
import { ComparePanel } from './ComparePanel';
import { barStep } from './controls';
import { Desk } from './Desk';
import { ElementsPanel } from './ElementsPanel';
import { Inspector } from './inspector/Inspector';
import { Icon } from './Icon';
import { NotesPanel } from './NotesPanel';
import { OutlinePanel } from './outline/OutlinePanel';
import { type MenuChoice, PopupMenu } from './PopupMenu';
import { RevisionsPanel } from './RevisionsPanel';
import { ScenesPanel } from './ScenesPanel';
import { ShotsPanel } from './ShotsPanel';
import { StatsPanel } from './stats/StatsPanel';
import { StoryboardPanel } from './StoryboardPanel';

const contents: Record<PanelName, ComponentType<{ app: App; session: Session }>> = {
  script: Desk,
  scenes: ScenesPanel,
  details: Inspector,
  notes: NotesPanel,
  tracker: StatsPanel,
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

/** What each panel's own Export button opens. */
const printed: Partial<Record<PanelName, ExportPart>> = {
  shots: 'shots', storyboard: 'storyboard', characters: 'characters', elements: 'elements', board: 'board', outline: 'outline', notes: 'notes',
};

const place = ({ x, y, width, height }: Rect) => ({ left: x, top: y, width, height });

/** Everything between the top bar and the status bar: panels you can drag, resize, stack and fold. */
export function DockView({ app, session }: { app: App; session: Session }) {
  const { dock, interfaceSize } = useStore(app.preferences);
  const { isTouch, isPhone } = useStore(device);
  const isFocused = useStore(app.isFocused);
  const filling = useStore(app.filling);
  const opened = useStore(app.opened);
  useStore(app.phonePath);
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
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
  // The on-screen keyboard has just come up, or gone.
  useLayoutEffect(() => {
    showWhereYouType();
    if (isKeyboardUp(covered.value) && session.editor.view.hasFocus()) session.editor.keepInView();
  }, [session, size]);
  const isMeasured = size !== null;
  useEffect(() => {
    if (isMeasured) session.editor.focus();
  }, [session, isMeasured]);
  // Drawn once there's a size for them, so the page is never tiny for a moment first.
  if (!size) return <div ref={area} className="dock" />;

  const pixel = sizeOnTouch(isTouch) * interfaceSize;
  const header = Math.round((isTouch ? 32 : headerHeight) * pixel);
  // Focus shows the script by itself. Its place keeps its ID, so the page stays where it was.
  const all = isFocused ? group(groupWith(dock, 'script')!.id, 'script') : app.dock;
  // With a mouse you can make things as small as you like. Fingers need more room.
  const shown = isTouch && size.width > 0 ? foldToFit(all, size.width, { panel: 230 * pixel, script: 400 * pixel, header }, opened) : all;
  const { groups, handles } = arrange(shown, { x: 0, y: 0, ...size }, header);
  // The others stay where they are underneath, so they're just the same when they come back.
  const isFull = !isFocused && groups.some(({ group }) => group.id === filling);
  const bars = isFull ? [] : handles.filter(({ direction }) => shown === all || direction === 'column');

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
        <Fragment key={placed.group.id}>
          <GroupView
            app={app}
            session={session}
            placed={isFull && placed.group.id === filling ? { ...placed, x: 0, y: 0, ...size } : placed}
            isFull={isFull && placed.group.id === filling}
            isCovered={isFull && placed.group.id !== filling}
            isAlone={isFocused || isPhone}
            isMadeToFit={shown !== all}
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
          {/* The keyboard comes to a bar between the two panels it's between. */}
          {bars
            .filter(({ after }) => after === placed.group.id)
            .map((handle) => (
              <HandleView key={`${handle.path.join('.')}/${handle.index}`} app={app} handle={handle} />
            ))}
        </Fragment>
      ))}
    </div>
  );
}

function GroupView(props: {
  app: App;
  session: Session;
  placed: PlacedGroup;
  isAlone: boolean;
  /** Whether there's only room for one panel beside the script, so the others are folded for now. */
  isMadeToFit: boolean;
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
  const { app, session, placed, isAlone, isMadeToFit, isFull, isCovered, isDragging, side } = props;
  const { group, isStrip } = placed;
  const { id, tabs, active, isCollapsed } = group;
  const [menu, setMenu] = useState<{ x: number; y: number; panel: PanelName } | null>(null);
  const show = (panel: PanelName) => {
    app.changeDock((dock) => showTab(dock, panel));
    if (isCollapsed) app.opened.set(id);
  };
  const fold = () => {
    if (isCollapsed) return show(active);
    if (isMadeToFit && app.opened.value === id) app.opened.set(null);
    else app.changeDock((dock) => foldGroup(dock, id));
  };
  const isScript = tabs.includes('script');
  const canFill = active !== 'script' && !isCollapsed;

  /** Everything the buttons beside the tabs do, and a way to move a panel without dragging it. */
  const menuFor = (panel: PanelName): MenuChoice[] => {
    const isShown = panel === active && !isCollapsed;
    const move = (target: string, side: Side) => {
      app.changeDock((dock) => movePanel(dock, panel, target, side, newId()));
      // Its tab is somewhere else now, so the keyboard goes there with it.
      requestAnimationFrame(() => document.querySelector<HTMLElement>(`.tabs [data-panel="${panel}"]`)?.focus());
    };
    const fill = () => {
      if (!isShown) show(panel);
      app.fillWindow(id);
    };
    return [
      ...(isShown ? [] : [{ name: 'Show', run: () => show(panel) }]),
      ...(panel === 'script' ? [] : [{ name: isFull ? 'Put It Back' : 'Fill the Window', run: fill }]),
      ...(isScript || isFull || isCollapsed ? [] : [{ name: 'Fold Away', run: fold }]),
      ...(isFull
        ? []
        : [
            {
              name: 'Move',
              separate: true,
              choices: placesFor(app.preferences.value.dock, panel).map(({ target, others, sides }) => ({
                name: joinWithAnd(others.map((other) => panels[other].title)),
                choices: sides.map((side) => ({ name: sideNames[side], run: () => move(target.id, side) })),
              })),
            },
          ]),
      ...(panel === 'script' ? [] : [{ name: 'Close', separate: true, run: () => app.closePanel(panel) }]),
    ];
  };

  return (
    <section
      className={['dock-group', isStrip && 'strip'].filter(Boolean).join(' ')}
      style={{ ...place(placed), visibility: isCovered ? 'hidden' : undefined }}
      data-group={id}
      aria-label={panels[active].title}
    >
      {!isAlone && (
        <header>
          <div
            className="tabs"
            role="tablist"
            onKeyDown={({ key, target, currentTarget }) => {
              const by = { ArrowLeft: -1, ArrowRight: 1 }[key];
              const all = [...currentTarget.children] as HTMLElement[];
              if (by) all[all.indexOf(target as HTMLElement) + by]?.focus();
            }}
          >
            {tabs.map((panel) => (
              <button
                key={panel}
                role="tab"
                data-panel={panel}
                aria-selected={panel === active && !isCollapsed}
                draggable
                data-tip="Drag to move this panel"
                data-tip-hint="Right-click for more"
                onContextMenu={(event) => {
                  event.preventDefault();
                  setMenu({ x: event.clientX, y: event.clientY, panel });
                }}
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
          {!isCollapsed && <ExportPanel app={app} session={session} panel={active} className="tiny" />}
          {canFill && (
            <button
              className="tiny fill"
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
              className="tiny close"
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
              onClick={fold}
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
      {menu && <PopupMenu label={panels[menu.panel].title} x={menu.x} y={menu.y} choices={menuFor(menu.panel)} onClose={() => setMenu(null)} />}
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

/** Where a panel goes, next to another one. */
const sideNames: Record<Side, string> = {
  middle: 'Into the Same Place, as a Tab',
  left: 'To the Left of It',
  right: 'To the Right of It',
  top: 'Above It',
  bottom: 'Below It',
};

/** A panel's own Export button, if there's something to export from it. It starts with the list you're looking at. */
export function ExportPanel({ app, session, panel, className }: { app: App; session: Session; panel: PanelName; className: string }) {
  const part = printed[panel];
  if (!part) return null;
  const open = () => {
    if (part === 'characters' && session.castView.value === 'locations') return app.export('locations');
    if (part !== 'elements') return app.export(part);
    const { isPacking, packFor, scene } = session.itemView.value;
    const listed = session.editor.snapshot.value.scenes.some(({ id }) => id === scene) ? [scene] : null;
    const scenes = isPacking ? packFor : listed;
    app.export(part, { elements: { what: isPacking ? 'packing' : 'list', which: scenes ? 'scenes' : 'all', ...(scenes && { scenes }) } });
  };
  return (
    <button className={className} aria-label={`Export ${panels[panel].title}…`} data-tip="Export…" onClick={open}>
      <Icon name="export" />
    </button>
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
  const step = (event: KeyboardEvent) => {
    const by = barStep(event, isRow);
    if (by === 0) return;
    event.preventDefault();
    app.changeDock((dock) => resize(dock, handle, by));
  };
  const name = `Between ${joinWithAnd(handle.between.map((panel) => panels[panel].title))}`;
  return (
    <div
      className={`handle ${handle.direction}`}
      style={place(handle)}
      role="separator"
      aria-orientation={isRow ? 'vertical' : 'horizontal'}
      aria-label={name}
      aria-valuenow={Math.round(handle.share * 100)}
      tabIndex={0}
      data-key-tip={name}
      data-tip-hint="The arrow keys move this line."
      data-tips-beside={isRow || undefined}
      onKeyDown={step}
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
