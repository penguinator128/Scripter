import { useEffect, useRef, useState } from 'react';
import type { Command } from '../../shared/commands';
import { panelNames, panels } from '../../shared/panels';
import { elementChoices, extensions } from '../../shared/script/elements';
import { groupWith } from '../../shared/dock';
import { builtInWorkspaces } from '../../shared/workspaces';
import type { App } from '../app';
import type { Session } from '../session';
import { useStore } from '../store';
import { CommandButton, keepFocus, shortcutText } from './controls';
import { ElementIcons } from './ElementIcons';
import { PopupMenu } from './PopupMenu';

type Props = { app: App; session: Session };

const tabs = { Home: HomeTab, Insert: InsertTab, Layout: LayoutTab, Review: ReviewTab, View: ViewTab };
type TabName = keyof typeof tabs;

/** A slim row of tabs, with one row of controls under it. */
export function Ribbon({ app, session }: Props) {
  const { ribbonTab } = useStore(app.preferences);
  const name = useStore(session.name);
  const current: TabName = ribbonTab in tabs ? (ribbonTab as TabName) : 'Home';
  const Tab = tabs[current];
  return (
    <header className="ribbon">
      <div className="ribbon-tabs">
        <div role="tablist" aria-label="Ribbon">
          {Object.keys(tabs).map((tab) => (
            <button
              key={tab}
              role="tab"
              aria-selected={tab === current}
              onMouseDown={keepFocus}
              onClick={() => app.changePreferences({ ribbonTab: tab })}
            >
              {tab}
            </button>
          ))}
        </div>
        <span className="project-name" title={name}>
          {name}
        </span>
        <WorkspaceMenu app={app} />
        <CommandButton app={app} command="export-pdf" name="Export PDF" hint="Preview and save a PDF" icon="export">
          Export PDF
        </CommandButton>
      </div>
      <div className="ribbon-row" role="toolbar" aria-label={current}>
        <Tab app={app} session={session} />
      </div>
    </header>
  );
}

const Divider = () => <span className="divider" />;

function HomeTab({ app, session }: Props) {
  const { element, marks } = useStore(session.editor.snapshot);
  const elementMenu = useRef<HTMLSelectElement>(null);
  const mark = (name: 'bold' | 'italic' | 'underline', title: string) => (
    <CommandButton app={app} command={name} name={title} isOn={marks[name]}>
      <span className={`mark ${name}`}>{title[0]}</span>
    </CommandButton>
  );

  useEffect(() => {
    app.openElementMenu = () => {
      elementMenu.current?.focus();
      try {
        elementMenu.current?.showPicker();
      } catch {
        // The menu is focused, so the arrow keys still work.
      }
    };
  }, [app]);

  return (
    <>
      <CommandButton app={app} command="undo" name="Undo" icon="undo" />
      <CommandButton app={app} command="redo" name="Redo" icon="redo" />
      <Divider />
      <select
        ref={elementMenu}
        aria-label="Element"
        title={`What kind of line this is (${shortcutText('choose-element', app.info.isMac)})`}
        value={element ?? ''}
        disabled={!element}
        onChange={(event) => app.run(`element-${event.target.value}` as Command, 'button')}
        onKeyDown={(event) => {
          if (event.key === 'Escape' || event.key === 'Enter') session.editor.focus();
        }}
      >
        {!element && <option value="">No line selected</option>}
        {elementChoices.map(({ choice, name }) => (
          <option key={choice} value={choice}>
            {name}
          </option>
        ))}
      </select>
      <ElementIcons app={app} session={session} />
      <Divider />
      {mark('bold', 'Bold')}
      {mark('italic', 'Italic')}
      {mark('underline', 'Underline')}
      <Divider />
      <CommandButton app={app} command="find" name="Find and Replace" icon="find" />
      <Divider />
      <CommandButton app={app} command="cleanup" name="Cleanup" hint="Sort rough notes into dialogue, shots and so on" icon="cleanup">
        Cleanup
      </CommandButton>
    </>
  );
}

function InsertTab({ app }: Props) {
  return (
    <>
      <CommandButton app={app} command="add-scene" name="Scene" hint="Add a scene after this one" icon="add">
        Scene
      </CommandButton>
      <CommandButton app={app} command="title-page" name="Title Page" hint="Title, credits and contact details" icon="title">
        Title Page
      </CommandButton>
      <Divider />
      <CommandButton app={app} command="element-fade" name="Fade In" icon="fade" />
      <CommandButton app={app} command="element-subheader" name="Subheader" icon="subheader" />
      <CommandButton app={app} command="element-intercut" name="Intercut" icon="intercut" />
      <CommandButton app={app} command="element-voiceover" name="Voiceover" icon="voiceover" />
      <CommandButton app={app} command="element-text" name="On-screen Text" icon="text" />
      <CommandButton app={app} command="element-audio" name="Audio/SFX" icon="audio" />
      <CommandButton app={app} command="dual" name="Dual Dialogue" hint="Put two speeches side by side, or split them again" icon="dual" />
      <Divider />
      <span className="quiet">After a name</span>
      {extensions.map((extension) => (
        <CommandButton key={extension} app={app} command={`extension-${extension}`} name={extension} hint={`Add or remove ${extension}`}>
          {extension}
        </CommandButton>
      ))}
    </>
  );
}

function LayoutTab({ app, session }: Props) {
  const { settings } = useStore(session.editor.snapshot);
  const isLocked = settings.lockedPages !== null;
  return (
    <>
      <span className="quiet">Paper</span>
      <CommandButton app={app} command="paper-a4" name="A4" isOn={settings.paper === 'a4'}>
        A4
      </CommandButton>
      <CommandButton app={app} command="paper-letter" name="US Letter" isOn={settings.paper === 'letter'}>
        US Letter
      </CommandButton>
      <Divider />
      <CommandButton app={app} command="scene-numbers" name="Scene Numbers" icon="numbers" isOn={settings.sceneNumbers}>
        Scene Numbers
      </CommandButton>
      <CommandButton app={app} command="lock-pages" name="Lock Pages" icon={isLocked ? 'lock' : 'unlock'} isOn={isLocked}>
        Lock Pages
      </CommandButton>
      <CommandButton app={app} command="export-pdf" name="Watermark" hint="Watermark, header and footer, with a preview" icon="watermark">
        Watermark and Header
      </CommandButton>
      <CommandButton app={app} command="print-notes" name="Print Notes" icon="note" isOn={settings.printNotes}>
        Print Notes
      </CommandButton>
    </>
  );
}

function ReviewTab({ app }: Props) {
  const { spellcheck, dock } = useStore(app.preferences);
  return (
    <>
      <CommandButton app={app} command="spellcheck" name="Spelling" hint="Check spelling, on this computer" icon="spelling" isOn={spellcheck}>
        Spelling
      </CommandButton>
      <CommandButton app={app} command="panel-checks" name="Formatting" hint="List layout slips, such as a character with no dialogue" icon="check" isOn={groupWith(dock, 'checks') !== undefined}>
        Formatting
      </CommandButton>
      <CommandButton app={app} command="panel-shots" name="Shot List" hint="Every shot you’ve written, as a table" icon="shots" isOn={groupWith(dock, 'shots') !== undefined}>
        Shot List
      </CommandButton>
      <CommandButton app={app} command="panel-board" name="Node Board" hint="Scenes and ideas as nodes you can move and connect" icon="nodes" isOn={groupWith(dock, 'board') !== undefined}>
        Node Board
      </CommandButton>
      <CommandButton app={app} command="panel-tracker" name="Tracker" hint="Pages, scenes, and where each character and location appears" icon="tracker" isOn={groupWith(dock, 'tracker') !== undefined}>
        Tracker
      </CommandButton>
      <CommandButton app={app} command="panel-revisions" name="Revisions" hint="Coloured revisions, and what changed in each one" icon="revision" isOn={groupWith(dock, 'revisions') !== undefined}>
        Revisions
      </CommandButton>
      <CommandButton app={app} command="find" name="Find and Replace" icon="find">
        Find and Replace
      </CommandButton>
    </>
  );
}

function ViewTab({ app }: Props) {
  const { pageView, darkPage, typewriter, theme, dock } = useStore(app.preferences);
  return (
    <>
      <CommandButton app={app} command="page-view" name="Pages" hint="See the script as pages, or as one long page" icon="pages" isOn={pageView}>
        Pages
      </CommandButton>
      <CommandButton app={app} command="focus" name="Focus" hint="Only the script" icon="focus">
        Focus
      </CommandButton>
      <CommandButton app={app} command="typewriter" name="Typewriter" hint="Keep the line you’re on in the middle" icon="typewriter" isOn={typewriter}>
        Typewriter
      </CommandButton>
      <CommandButton app={app} command="dark-page" name="Dark Page" icon="moon" isOn={darkPage}>
        Dark Page
      </CommandButton>
      <CommandButton app={app} command="light-theme" name="Light Window" isOn={theme === 'light'}>
        Light Window
      </CommandButton>
      <Divider />
      <span className="quiet">Panels</span>
      {panelNames
        .filter((name) => name !== 'script')
        .map((name) => (
          <CommandButton key={name} app={app} command={`panel-${name}`} name={panels[name].title} isOn={groupWith(dock, name) !== undefined}>
            {panels[name].title}
          </CommandButton>
        ))}
    </>
  );
}

function WorkspaceMenu({ app }: { app: App }) {
  const { workspace, workspaces } = useStore(app.preferences);
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const isSaved = workspaces.some(({ name }) => name === workspace);
  const isBuiltIn = builtInWorkspaces.some(({ name }) => name === workspace);
  return (
    <>
      <button
        className="tool with-text"
        aria-haspopup="menu"
        title="Change or save the way your panels are laid out"
        onClick={(event) => {
          const { left, bottom } = event.currentTarget.getBoundingClientRect();
          setMenu({ x: left, y: bottom + 2 });
        }}
      >
        {workspace} ▾
      </button>
      {menu && (
        <PopupMenu
          label="Workspace"
          x={menu.x}
          y={menu.y}
          onClose={() => setMenu(null)}
          choices={[
            ...app.workspaces.map(({ name }) => ({
              name: name === workspace ? `✓ ${name}` : name,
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
