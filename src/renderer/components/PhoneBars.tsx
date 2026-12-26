import { useEffect, useState } from 'react';
import { type PanelName, panelNames, panels } from '../../shared/panels';
import { elementChoices } from '../../shared/script/elements';
import type { App } from '../app';
import { covered, isKeyboardUp } from '../device';
import type { Session } from '../session';
import { usePart, useStore } from '../store';
import { iconFor, isTool } from '../tools';
import { CommandButton, keepFocus } from './controls';
import { ExportPanel } from './DockView';
import { FilmDrive } from './DriveParts';
import { Icon } from './Icon';
import { PhoneMenu } from './MenuBar';
import { PopupMenu } from './PopupMenu';
import { SaveState, Tool } from './TopBar';

type Props = { app: App; session: Session };

/** The top of a phone's screen: a way back, what you're looking at, and what you need wherever you are. */
export function PhoneBar({ app, session }: Props) {
  const path = useStore(app.phonePath);
  const name = useStore(session.name);
  const { layout, page, scene } = useStore(session.editor.snapshot);
  const panel = path.at(-1)!;
  const before = path.at(-2);
  const isScript = panel === 'script';
  return (
    <header className="phone-bar">
      <button className="tool" aria-label={before ? `Back to ${panels[before].title}` : 'Film Page'} onMouseDown={keepFocus} onClick={() => app.run('home', 'button')}>
        <Icon name="back" />
      </button>
      <h1>
        <span>{isScript ? name : panels[panel].title}</span>
        <small className="quiet">
          {isScript ? [`Page ${layout.labels[page - 1]} of ${layout.pageCount}`, scene && `Scene ${scene.number}`].filter(Boolean).join(' · ') : name}
        </small>
      </h1>
      <SaveState app={app} session={session} />
      <FilmDrive app={app} session={session} />
      <ExportPanel app={app} session={session} panel={panel} className="tool" />
      <CommandButton app={app} command="undo" />
      <CommandButton app={app} command="redo" />
      <PhoneMenu app={app} />
    </header>
  );
}

/** The ones you're likeliest to want on a phone. More has the rest. */
const tabs: PanelName[] = ['script', 'scenes', 'notes', 'shots'];
/** Short enough to go under a tab's picture. */
const tabName = (panel: PanelName): string => (panel === 'shots' ? 'Shots' : panel === 'compare' ? 'Compare' : panels[panel].title);

/** The bottom of a phone's screen: tabs to go between panels or, while you're writing, your tools. */
export function PhoneTabs({ app, session }: Props) {
  const here = useStore(app.phonePath).at(-1)!;
  const isTyping = isKeyboardUp(useStore(covered));
  const isInScript = useIsInScript(session);
  const [isChoosing, setIsChoosing] = useState(false);
  if (isTyping) return isInScript ? <PhoneTools app={app} session={session} /> : null;
  const isElsewhere = !tabs.includes(here);
  return (
    <nav className="phone-tabs" aria-label="Panels">
      {tabs.map((panel) => (
        <button key={panel} aria-current={panel === here ? 'page' : undefined} onClick={() => app.goToPanel(panel)}>
          <Icon name={iconFor(`panel-${panel}`)!} />
          {tabName(panel)}
        </button>
      ))}
      <button aria-haspopup="menu" aria-expanded={isChoosing} aria-current={isElsewhere ? 'page' : undefined} onClick={() => setIsChoosing(true)}>
        <Icon name={isElsewhere ? iconFor(`panel-${here}`)! : 'more'} />
        {isElsewhere ? tabName(here) : 'More'}
      </button>
      {isChoosing && (
        <PopupMenu
          label="More Panels"
          x={0}
          y={0}
          onClose={() => setIsChoosing(false)}
          choices={panelNames
            .filter((panel) => !tabs.includes(panel))
            .map((panel) => ({
              name: panels[panel].title,
              icon: iconFor(`panel-${panel}`)!,
              isTicked: panel === here,
              run: () => app.goToPanel(panel),
            }))}
        />
      )}
    </nav>
  );
}

/** Whether what you type goes into the script, and not a box somewhere else. */
function useIsInScript({ editor }: Session): boolean {
  const [isInScript, setIsInScript] = useState(() => editor.view.hasFocus());
  useEffect(() => {
    const look = () => setIsInScript(editor.view.hasFocus());
    look();
    for (const name of ['focusin', 'focusout']) document.addEventListener(name, look);
    return () => {
      for (const name of ['focusin', 'focusout']) document.removeEventListener(name, look);
    };
  }, [editor]);
  return isInScript;
}

/** Just above the on-screen keyboard: what kind of line this is, then the top bar you've chosen, in a row that slides. */
function PhoneTools({ app, session }: Props) {
  const { topBar } = useStore(app.preferences);
  const element = usePart(session.editor.snapshot, (now) => now.element);
  return (
    <div className="phone-tools" role="toolbar" aria-label="Tools">
      <button className="tool with-text" aria-haspopup="menu" aria-label="Line type" onMouseDown={keepFocus} onClick={() => app.run('choose-element', 'button')}>
        {elementChoices.find(({ choice }) => choice === element)?.name ?? 'Line Type'}
        <Icon name="collapse" />
      </button>
      <div>
        <CommandButton app={app} command="line-menu" />
        {topBar
          .filter(isTool)
          .filter((name) => !['element-menu', 'line-menu', 'undo', 'redo'].includes(name))
          .map((name) => (
            <Tool key={name} app={app} session={session} name={name} />
          ))}
      </div>
      <button className="link" onClick={() => (document.activeElement as HTMLElement | null)?.blur()}>
        Done
      </button>
    </div>
  );
}
