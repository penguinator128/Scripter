import { Fragment, type KeyboardEvent, type PointerEvent as ReactPointerEvent, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Command } from '../../shared/commands';
import { pinnedFirst } from '../../shared/film/summary';
import { isWebsite } from '../../shared/platform';
import { startingTopBar } from '../../shared/preferences';
import { elementChoices } from '../../shared/script/elements';
import { builtInWorkspaces } from '../../shared/workspaces';
import { type App, zoomSteps } from '../app';
import { device } from '../device';
import type { Session } from '../session';
import { usePart, useStore } from '../store';
import { iconFor, isTool, toolInfo, type ToolName } from '../tools';
import { AllTools } from './AllTools';
import { CommandButton, commandTip, keepFocus, tip } from './controls';
import { FilmDrive, useIsOnlyHere } from './DriveParts';
import { formatTime } from './format';
import { Icon } from './Icon';
import { PopupMenu } from './PopupMenu';

type Props = { app: App; session: Session };
type Point = { x: number; y: number };

/** Where you are, then every tool you've chosen in one row. */
export function TopBar({ app, session }: Props) {
  return (
    <header className="top-bar">
      <div className="title-row">
        <BackButton app={app} label="Film Page" command="home" />
        <FilmName app={app} session={session} />
        <ScriptMenu app={app} session={session} />
        <SaveState app={app} session={session} />
        <FilmDrive app={app} session={session} />
        <span className="spring" />
        <WorkspaceMenu app={app} />
        <CommandButton app={app} command="settings" />
      </div>
      <ToolRow app={app} session={session} />
    </header>
  );
}

/** Always first, in the top left corner of every screen. */
export function BackButton({ app, label, command }: { app: App; label: string; command: Command }) {
  return (
    <button className="back" onMouseDown={keepFocus} onClick={() => app.run(command, 'button')} {...commandTip(app, command)}>
      <Icon name="back" />
      {label}
    </button>
  );
}

function FilmName({ app, session }: Props) {
  const name = useStore(session.name);
  const [isTyping, setIsTyping] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => field.current?.select(), [isTyping]);

  const finish = (typed: string | null) => {
    setIsTyping(false);
    if (typed !== null) void app.rename(typed);
  };
  if (!isTyping) {
    return (
      <button className="project-name" onClick={() => setIsTyping(true)} {...tip(name, 'Click to change the name. Its file is renamed too.')}>
        <span>{name}</span>
        <Icon name="pencil" />
      </button>
    );
  }
  return (
    <input
      ref={field}
      type="text"
      className="project-name"
      aria-label="Project name"
      defaultValue={name}
      autoFocus
      onBlur={(event) => finish(event.target.value)}
      onKeyDown={(event) => {
        if (event.key !== 'Enter' && event.key !== 'Escape') return;
        // Otherwise the same key press would go on to add a line to the script.
        event.preventDefault();
        if (event.key === 'Escape') finish(null);
        else event.currentTarget.blur();
        session.editor.focus();
      }}
    />
  );
}

/** Which script you're in, and a quick way to the others. It's only here once a film has more than one. */
function ScriptMenu({ app, session }: Props) {
  const { scripts } = useStore(session.index);
  const [menu, setMenu] = useState<Point | null>(null);
  if (scripts.length < 2) return null;
  const { name } = scripts.find(({ id }) => id === session.script)!;
  return (
    <>
      <button
        className="tool with-text script-menu"
        aria-haspopup="menu"
        aria-label={`Script: ${name}`}
        onMouseDown={keepFocus}
        onClick={(event) => {
          const { left, bottom } = event.currentTarget.getBoundingClientRect();
          setMenu({ x: left, y: bottom + 2 });
        }}
        {...tip('Scripts in This Film', 'Go to another one')}
      >
        <span>{name}</span>
        <Icon name="collapse" />
      </button>
      {menu && (
        <PopupMenu
          label="Scripts in this film"
          x={menu.x}
          y={menu.y}
          onClose={() => setMenu(null)}
          choices={[
            ...pinnedFirst(scripts).map((script) => ({
              name: script.name,
              isTicked: script.id === session.script,
              run: () => void app.showScript(script.id),
            })),
            { name: 'Rename This One…', separate: true, run: () => void app.renameScript(session.script) },
            { name: 'New Script', run: () => app.run('new-script', 'button') },
          ]}
        />
      )}
    </>
  );
}

const saveHint = 'It saves by itself as you write';
const onlyHereHint = `${saveHint}, in this browser only. Download a copy now and then to keep it safe.`;

/** Says plainly whether your words are saved. */
export function SaveState({ app, session }: Props) {
  const status = useStore(session.status);
  const { autosave } = useStore(app.preferences);
  const isOnlyHere = useIsOnlyHere(app, useStore(session.key)) && isWebsite;
  if (status?.kind === 'problem') {
    return (
      <button className="save-state problem" onClick={() => void app.saveAs()} {...tip('Couldn’t save', status.message)}>
        <Icon name="warning" />
        {isWebsite ? 'Couldn’t save. Download a copy' : 'Couldn’t save. Choose where…'}
      </button>
    );
  }
  if (status?.kind === 'kept' && autosave > 0) {
    return (
      <span className="save-state" {...tip('Kept safe', 'In a safety copy. The film’s own file is saved a little later, as often as you’ve chosen in Settings.')}>
        <Icon name="tick" />
        Kept safe
      </span>
    );
  }
  const isSaved = status === null || status.kind === 'saved';
  return (
    <span className="save-state" {...tip(isSaved ? 'Saved' : 'Saving', isOnlyHere ? onlyHereHint : saveHint)}>
      {isSaved && <Icon name="tick" />}
      {status === null ? 'Saved' : status.kind === 'saved' ? `Saved at ${formatTime(status.at)}` : 'Saving…'}
      {isSaved && isOnlyHere && ' on this device only'}
    </span>
  );
}

// The row of tools

interface Drag {
  tool: ToolName;
  /** Where it would go, or null when it's not over the row. */
  index: number | null;
  /** Where the line that shows that is drawn. */
  line: number;
  isFromRow: boolean;
}

function ToolRow({ app, session }: Props) {
  const { isTouch } = useStore(device);
  const { topBar } = useStore(app.preferences);
  const isOpen = useStore(app.isChoosingTools);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [menu, setMenu] = useState<(Point & { tool: ToolName }) | null>(null);
  const [isLong, setIsLong] = useState(false);
  const [isUnfolded, setIsUnfolded] = useState(false);
  const row = useRef<HTMLDivElement>(null);
  const arrow = useRef<HTMLButtonElement>(null);
  const latest = useRef<Drag | null>(null);
  const names = topBar.filter(isTool);

  const save = (next: ToolName[]) => app.changePreferences({ topBar: next });
  const put = (tool: ToolName, index: number) => {
    const before = names.slice(0, index).filter((name) => name !== tool);
    save([...before, tool, ...names.slice(index).filter((name) => name !== tool)]);
  };

  // More icons than fit are tucked away under a small arrow, never lost.
  useLayoutEffect(() => {
    const element = row.current!;
    const measure = () => {
      const dividers = element.querySelectorAll('.divider');
      const round = dividers[0] ? parseFloat(getComputedStyle(dividers[0]).marginLeft) * 2 : 0;
      const needed = [...element.children]
        .filter((child) => !child.matches('.drop-line'))
        .reduce((sum, child) => sum + child.getBoundingClientRect().width + 1, dividers.length * round);
      // The arrow takes up room itself, so what matters is whether they'd all fit if it weren't there.
      const { right, width } = element.getBoundingClientRect();
      const room = arrow.current ? arrow.current.getBoundingClientRect().right - right : 0;
      setIsLong(needed > width + room);
    };
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    measure();
    return () => observer.disconnect();
  }, [topBar]);

  const startDrag = (tool: ToolName, isFromRow: boolean) => (event: ReactPointerEvent) => {
    if (event.button !== 0 || (event.target instanceof HTMLSelectElement)) return;
    const start = { x: event.clientX, y: event.clientY };
    const show = (next: Drag | null) => {
      latest.current = next;
      setDrag(next);
    };
    const move = ({ clientX: x, clientY: y }: PointerEvent) => {
      if (!latest.current && Math.hypot(x - start.x, y - start.y) < 6) return;
      const slots = [...row.current!.querySelectorAll<HTMLElement>('.tool-slot')].map((slot) => slot.getBoundingClientRect());
      const area = row.current!.getBoundingClientRect();
      const isOver = y > area.top - 14 && y < area.bottom + 14;
      let index = slots.findIndex((slot) => y < slot.bottom && x < (slot.left + slot.right) / 2);
      if (index < 0) index = slots.length;
      const next = slots[index];
      const line = (next ? next.left : (slots.at(-1)?.right ?? area.left)) - area.left;
      show({ tool, index: isOver ? index : null, line, isFromRow });
    };
    const stop = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', drop);
      window.removeEventListener('pointercancel', cancel);
      window.removeEventListener('keydown', cancel, true);
    };
    const cancel = (stopped: Event) => {
      if (stopped instanceof window.KeyboardEvent && stopped.key !== 'Escape') return;
      stop();
      show(null);
    };
    const drop = () => {
      stop();
      const now = latest.current;
      show(null);
      if (!now) return;
      // The click that ends a drag shouldn't also press the button.
      const ignore = (click: Event) => click.stopPropagation();
      window.addEventListener('click', ignore, { capture: true });
      setTimeout(() => window.removeEventListener('click', ignore, { capture: true }), 0);
      if (now.index !== null) put(tool, now.index);
      else if (isFromRow && isOpen) save(names.filter((name) => name !== tool));
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', drop);
    window.addEventListener('pointercancel', cancel);
    window.addEventListener('keydown', cancel, true);
  };

  const move = (tool: ToolName, step: number) => {
    const next = names.filter((name) => name !== tool);
    next.splice(Math.max(0, names.indexOf(tool) + step), 0, tool);
    save(next);
  };
  /** Alt and an arrow moves an icon along, for anyone not using a mouse. */
  const moveWithKeys = (tool: ToolName) => (event: KeyboardEvent) => {
    const step = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0;
    if (!event.altKey || step === 0) return;
    event.preventDefault();
    move(tool, step);
    const slot = event.currentTarget;
    requestAnimationFrame(() => slot.querySelector<HTMLElement>('button, select')?.focus());
  };

  return (
    <div className={isUnfolded && isLong ? 'tool-row unfolded' : 'tool-row'} role="toolbar" aria-label="Tools">
      <div className="tools" ref={row}>
        {names.map((name, index) => {
          const before = names[index - 1];
          return (
            <Fragment key={name}>
              {before && toolInfo(before).group !== toolInfo(name).group && <span className="divider" />}
              <span
                className={drag?.tool === name ? 'tool-slot dragged' : 'tool-slot'}
                data-tool={name}
                onPointerDown={startDrag(name, true)}
                onKeyDown={moveWithKeys(name)}
                onContextMenu={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  setMenu({ x: event.clientX, y: event.clientY, tool: name });
                }}
              >
                <Tool app={app} session={session} name={name} />
              </span>
            </Fragment>
          );
        })}
        {names.length === 0 && <span className="quiet">Your top bar is empty. All Tools has everything.</span>}
        {drag && drag.index !== null && <span className="drop-line" style={{ left: drag.line }} />}
      </div>
      {isLong && (
        <button
          ref={arrow}
          className="tool"
          aria-expanded={isUnfolded}
          aria-label={isUnfolded ? 'Show one row' : 'Show the rest of your icons'}
          onMouseDown={keepFocus}
          onClick={() => setIsUnfolded(!isUnfolded)}
          {...tip(isUnfolded ? 'Show one row' : 'More', 'The rest of your icons')}
        >
          <Icon name={isUnfolded ? 'up' : 'collapse'} />
        </button>
      )}
      {/* Holding a finger on the script selects words, so what a right-click opens is here as well. */}
      {isTouch && <CommandButton app={app} command="line-menu" />}
      <button
        className="tool with-text all-tools-button"
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        onMouseDown={keepFocus}
        onClick={() => app.isChoosingTools.set(!isOpen)}
        {...commandTip(app, 'all-tools')}
      >
        <Icon name="grid" />
        All Tools
      </button>
      {isOpen && (
        <AllTools
          app={app}
          chosen={names}
          onDrag={(tool) => startDrag(tool, false)}
          onToggle={(tool) => save(names.includes(tool) ? names.filter((name) => name !== tool) : [...names, tool])}
          onReset={() => app.changePreferences({ topBar: startingTopBar })}
          onClose={() => app.isChoosingTools.set(false)}
        />
      )}
      {drag && <DragLabel name={toolInfo(drag.tool).name} isLeaving={drag.isFromRow && isOpen && drag.index === null} />}
      {menu && (
        <PopupMenu
          label={toolInfo(menu.tool).name}
          x={menu.x}
          y={menu.y}
          onClose={() => setMenu(null)}
          choices={[
            { name: 'Move Left', run: () => move(menu.tool, -1) },
            { name: 'Move Right', run: () => move(menu.tool, 1) },
            { name: 'Take Out of Top Bar', run: () => save(names.filter((name) => name !== menu.tool)) },
            { name: 'Choose Icons…', run: () => app.isChoosingTools.set(true) },
            { name: 'Reset Top Bar', separate: true, run: () => app.changePreferences({ topBar: startingTopBar }) },
          ]}
        />
      )}
    </div>
  );
}

/** Follows the pointer while you're moving an icon. */
function DragLabel({ name, isLeaving }: { name: string; isLeaving: boolean }) {
  const label = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const follow = ({ clientX, clientY }: PointerEvent) => {
      label.current!.style.translate = `${clientX + 12}px ${clientY + 14}px`;
    };
    window.addEventListener('pointermove', follow);
    return () => window.removeEventListener('pointermove', follow);
  }, []);
  return (
    <div ref={label} className="drag-label">
      {isLeaving ? `Take out ${name}` : name}
    </div>
  );
}

export function Tool({ app, session, name }: Props & { name: ToolName }) {
  if (name === 'element-menu') return <ElementMenu app={app} session={session} />;
  if (name === 'text-size') return <TextSize app={app} />;
  // Without a picture of its own, a tool shows its name.
  return <CommandButton app={app} command={name}>{iconFor(name) ? null : toolInfo(name).name}</CommandButton>;
}

function ElementMenu({ app, session }: Props) {
  const element = usePart(session.editor.snapshot, (now) => now.element);
  return (
    <select
      id="element-menu"
      aria-label="Line type"
      value={element ?? ''}
      disabled={!element}
      onChange={(event) => app.run(`element-${event.target.value}` as Command, 'button')}
      onKeyDown={(event) => {
        if (event.key !== 'Escape' && event.key !== 'Enter') return;
        event.preventDefault();
        session.editor.focus();
      }}
      {...commandTip(app, 'choose-element', 'Line Type', 'What kind of line this is')}
    >
      {!element && <option value="">No line selected</option>}
      {elementChoices.map(({ choice, name }) => (
        <option key={choice} value={choice}>
          {name}
        </option>
      ))}
    </select>
  );
}

/** How big the script looks. It only changes the screen, never what you export. */
function TextSize({ app }: { app: App }) {
  const { zoom } = useStore(app.preferences);
  const [menu, setMenu] = useState<Point | null>(null);
  return (
    <span className="group text-size" role="group" aria-label="Text size">
      <button aria-label="Smaller text" onMouseDown={keepFocus} onClick={() => app.run('zoom-out', 'button')} {...commandTip(app, 'zoom-out')}>
        <Icon name="smaller" />
      </button>
      <button
        className="size"
        aria-haspopup="menu"
        aria-label={`Text size, ${Math.round(zoom * 100)}%`}
        onMouseDown={keepFocus}
        onClick={(event) => {
          const { left, bottom } = event.currentTarget.getBoundingClientRect();
          setMenu({ x: left, y: bottom + 2 });
        }}
        {...tip('Text Size', 'Only on screen. Exports stay at 12 pt.')}
      >
        {Math.round(zoom * 100)}%
      </button>
      <button aria-label="Bigger text" onMouseDown={keepFocus} onClick={() => app.run('zoom-in', 'button')} {...commandTip(app, 'zoom-in')}>
        <Icon name="bigger" />
      </button>
      {menu && (
        <PopupMenu
          label="Text size"
          x={menu.x}
          y={menu.y}
          message="On screen only"
          onClose={() => setMenu(null)}
          choices={[
            { name: 'Fit Page Width', run: () => app.run('zoom-fit', 'button') },
            ...zoomSteps.map((size, index) => ({
              name: `${Math.round(size * 100)}%`,
              separate: index === 0,
              isTicked: Math.abs(size - zoom) < 0.005,
              run: () => app.changePreferences({ zoom: size }),
            })),
          ]}
        />
      )}
    </span>
  );
}

function WorkspaceMenu({ app }: { app: App }) {
  const { workspace, workspaces } = useStore(app.preferences);
  const [menu, setMenu] = useState<Point | null>(null);
  const isSaved = workspaces.some(({ name }) => name === workspace);
  const isBuiltIn = builtInWorkspaces.some(({ name }) => name === workspace);
  return (
    <>
      <button
        className="tool with-text"
        aria-haspopup="menu"
        onMouseDown={keepFocus}
        onClick={(event) => {
          const { left, bottom } = event.currentTarget.getBoundingClientRect();
          setMenu({ x: left, y: bottom + 2 });
        }}
        {...tip('Workspace', 'Change or save the way your panels are laid out')}
      >
        <Icon name="layout" />
        {workspace}
      </button>
      {menu && (
        <PopupMenu
          label="Workspace"
          x={menu.x}
          y={menu.y}
          onClose={() => setMenu(null)}
          choices={[
            ...app.workspaces.map(({ name }) => ({
              name,
              isTicked: name === workspace,
              run: () => app.useWorkspace(name),
            })),
            { name: `Reset ${workspace}`, separate: true, run: () => app.useWorkspace(workspace) },
            { name: 'Save Workspace…', run: () => app.run('save-workspace', 'button') },
            ...(isSaved
              ? [{ name: isBuiltIn ? 'Undo My Changes to It' : `Delete ${workspace}`, run: () => app.deleteWorkspace(workspace) }]
              : []),
          ]}
        />
      )}
    </>
  );
}
