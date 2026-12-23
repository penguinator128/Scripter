import { type KeyboardEvent, useState } from 'react';
import { commandGroups } from '../../../shared/commands';
import { builtInWorkspaces } from '../../../shared/workspaces';
import type { App } from '../../app';
import { useStore } from '../../store';
import { allTools, iconFor, isTool, toolInfo, type ToolName } from '../../tools';
import { tip } from '../controls';
import { Icon } from '../Icon';
import { type Details, type Section, startingWith } from './rows';

export function topBarSection({ app, preferences }: Details): Section {
  return {
    id: 'top-bar',
    name: 'Top Bar & Workspaces',
    icon: 'layout',
    usual: {
      ...startingWith('topBar'),
      workspaces: preferences.workspaces.filter(({ name }) => !builtInWorkspaces.some((one) => one.name === name)),
    },
    keeps: 'The workspaces you made stay as they are.',
    groups: [
      {
        name: 'Top bar',
        scope: 'app',
        rows: [
          {
            name: 'Your icons, in order',
            hint: 'Pick one to move it or take it out. In the bar itself, you can drag them.',
            words: 'toolbar tools buttons reorder customise',
            isWide: true,
            control: <IconOrder app={app} />,
          },
          {
            name: 'Everything you can add',
            words: 'toolbar tools buttons icons choose customise',
            isWide: true,
            control: <IconChoices app={app} />,
          },
        ],
      },
      {
        name: 'Workspaces',
        scope: 'app',
        rows: [
          {
            name: 'Layouts for your panels',
            hint: 'Move the panels how you like them, then save that as a workspace.',
            words: 'workspace panels save delete reset',
            isWide: true,
            control: <Workspaces app={app} />,
          },
        ],
      },
    ],
  };
}

const pictureOf = (tool: ToolName) => (tool === 'element-menu' ? 'elements' : tool === 'text-size' ? 'text-size' : iconFor(tool));

function IconOrder({ app }: { app: App }) {
  const { topBar } = useStore(app.preferences);
  const [chosen, setChosen] = useState<ToolName | null>(null);
  const names = topBar.filter(isTool);
  const at = chosen ? names.indexOf(chosen) : -1;
  const save = (next: ToolName[]) => app.changePreferences({ topBar: next });
  const move = (step: number) => {
    const next = names.filter((name) => name !== chosen);
    next.splice(Math.max(0, Math.min(at + step, next.length)), 0, chosen!);
    save(next);
  };
  const press = (event: KeyboardEvent) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!step || !event.altKey || at < 0) return;
    event.preventDefault();
    move(step);
  };
  return (
    <div className="icon-order" onKeyDown={press}>
      <div role="listbox" aria-label="Your top bar">
        {names.map((tool) => {
          const icon = pictureOf(tool);
          const { name } = toolInfo(tool);
          return (
            <button
              key={tool}
              role="option"
              className={icon ? 'tool' : 'tool with-text'}
              aria-label={name}
              aria-selected={tool === chosen}
              onClick={() => setChosen(tool === chosen ? null : tool)}
              {...tip(name)}
            >
              {icon ? <Icon name={icon} /> : name}
            </button>
          );
        })}
        {names.length === 0 && <span className="quiet">Your top bar is empty.</span>}
      </div>
      <p>
        <span>{at < 0 ? 'Nothing picked' : toolInfo(chosen!).name}</span>
        <button disabled={at < 1} onClick={() => move(-1)}>
          Move Left
        </button>
        <button disabled={at < 0 || at === names.length - 1} onClick={() => move(1)}>
          Move Right
        </button>
        <button disabled={at < 0} onClick={() => save(names.filter((name) => name !== chosen))}>
          Take Out
        </button>
      </p>
    </div>
  );
}

function IconChoices({ app }: { app: App }) {
  const { topBar } = useStore(app.preferences);
  return (
    <div className="icon-choices">
      {commandGroups.map((group) => (
        <fieldset key={group}>
          <legend>{group}</legend>
          {allTools
            .filter((tool) => toolInfo(tool).group === group)
            .map((tool) => {
              const icon = pictureOf(tool);
              return (
                <label key={tool} className="tick">
                  <input
                    type="checkbox"
                    checked={topBar.includes(tool)}
                    onChange={(event) =>
                      app.changePreferences({
                        topBar: event.target.checked ? [...topBar, tool] : topBar.filter((name) => name !== tool),
                      })
                    }
                  />
                  <span className="tool-icon">{icon && <Icon name={icon} />}</span>
                  {toolInfo(tool).name}
                </label>
              );
            })}
        </fieldset>
      ))}
    </div>
  );
}

function Workspaces({ app }: { app: App }) {
  const { workspace, workspaces } = useStore(app.preferences);
  return (
    <ul className="settings-list">
      {app.workspaces.map(({ name }) => {
        const isBuiltIn = builtInWorkspaces.some((one) => one.name === name);
        const isMine = workspaces.some((one) => one.name === name);
        return (
          <li key={name}>
            <span>
              {name}
              <small>
                {[name === workspace && 'In use', isMine && (isBuiltIn ? 'Changed by you' : 'Yours')].filter(Boolean).join(' · ')}
              </small>
            </span>
            <button onClick={() => app.useWorkspace(name)}>{name === workspace ? 'Put It Back' : 'Use'}</button>
            {isMine && (
              <button onClick={() => app.deleteWorkspace(name)}>{isBuiltIn ? 'Undo My Changes' : 'Delete'}</button>
            )}
          </li>
        );
      })}
      <li>
        <span />
        <button onClick={() => app.dialog.set({ kind: 'save-workspace', isFromSettings: true })}>Save the Panels As They Are Now…</button>
      </li>
    </ul>
  );
}
