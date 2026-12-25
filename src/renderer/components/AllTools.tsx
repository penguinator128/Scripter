import { type PointerEventHandler, useEffect, useRef, useState } from 'react';
import { commandGroups } from '../../shared/commands';
import type { App } from '../app';
import { opensKeyboard } from '../device';
import { allTools, iconFor, toolInfo, type ToolName } from '../tools';
import { shortcutText, tip } from './controls';
import { Icon } from './Icon';

/** Every tool in one place. Click one to use it, or pin it to put it in your top bar. */
export function AllTools(props: {
  app: App;
  chosen: ToolName[];
  onDrag: (tool: ToolName) => PointerEventHandler;
  onToggle: (tool: ToolName) => void;
  onReset: () => void;
  onClose: () => void;
}) {
  const { app, chosen, onDrag, onToggle, onReset, onClose } = props;
  const [search, setSearch] = useState('');
  const element = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!opensKeyboard()) field.current!.focus();
    const closeOutside = (event: Event) => {
      const target = event.target as Element;
      if (!target.closest('.all-tools, .tool-row, .popup-menu')) onClose();
    };
    document.addEventListener('pointerdown', closeOutside);
    return () => document.removeEventListener('pointerdown', closeOutside);
  }, [onClose]);

  const wanted = search.trim().toLowerCase();
  const matches = (tool: ToolName) => {
    const { name, hint, group } = toolInfo(tool) as { name: string; hint?: string; group: string };
    return !wanted || `${name} ${hint ?? ''} ${group}`.toLowerCase().includes(wanted);
  };
  const groups = commandGroups
    .map((group) => ({ group, tools: allTools.filter((tool) => toolInfo(tool).group === group && matches(tool)) }))
    .filter(({ tools }) => tools.length > 0);

  const use = (tool: ToolName) => {
    // The two small controls only work in the bar itself.
    if (tool === 'element-menu' || tool === 'text-size') return onToggle(tool);
    onClose();
    app.run(tool, 'button');
  };

  return (
    <div
      ref={element}
      className="all-tools"
      role="dialog"
      aria-label="All Tools"
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return;
        event.stopPropagation();
        onClose();
        app.session.value?.editor.focus();
      }}
    >
      <header>
        <input
          ref={field}
          type="text"
          aria-label="Search tools"
          placeholder="Search tools"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        <button onClick={onReset} {...tip('Reset Top Bar', 'Put back the icons it started with')}>
          Reset Top Bar
        </button>
        <button className="tiny" aria-label="Close" onClick={onClose} {...tip('Close', undefined, 'Esc')}>
          <Icon name="close" />
        </button>
      </header>
      <p className="quiet">
        Click a tool to use it. Pin it, or drag it up, to keep it in your top bar. Drag along the bar to change the order.
      </p>
      <div className="tool-groups" data-tips-beside>
        {groups.map(({ group, tools }) => (
          <section key={group} aria-label={group}>
            <h3>{group}</h3>
            <ul>
              {tools.map((tool) => {
                const { name, hint } = toolInfo(tool) as { name: string; hint?: string };
                const isChosen = chosen.includes(tool);
                const icon = tool === 'element-menu' ? 'elements' : tool === 'text-size' ? 'text-size' : iconFor(tool);
                const keys = tool === 'element-menu' || tool === 'text-size' ? '' : shortcutText(app, tool);
                return (
                  <li key={tool} onPointerDown={onDrag(tool)}>
                    <button className="use" onClick={() => use(tool)} {...tip(name, hint, keys)}>
                      <span className="tool-icon">{icon && <Icon name={icon} />}</span>
                      {name}
                    </button>
                    <button
                      className="tiny pin"
                      aria-label={`${name} in my top bar`}
                      aria-pressed={isChosen}
                      onClick={() => onToggle(tool)}
                      {...tip(isChosen ? 'Take out of my top bar' : 'Put in my top bar')}
                    >
                      <Icon name="pin" />
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
        {groups.length === 0 && <p className="empty">Nothing matches “{search.trim()}”.</p>}
      </div>
    </div>
  );
}
