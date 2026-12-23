import type { ElementChoice } from '../../shared/script/elements';
import type { App } from '../app';
import type { Session } from '../session';
import { useStore } from '../store';
import { CommandButton } from './controls';
import type { IconName } from './Icon';

const elements: { choice: ElementChoice; name: string; icon: IconName }[] = [
  { choice: 'scene', name: 'Scene Heading', icon: 'scene' },
  { choice: 'action', name: 'Action', icon: 'action' },
  { choice: 'character', name: 'Character', icon: 'character' },
  { choice: 'parenthetical', name: 'Parenthetical', icon: 'parenthetical' },
  { choice: 'dialogue', name: 'Dialogue', icon: 'dialogue' },
  { choice: 'transition', name: 'Transition', icon: 'transition' },
  { choice: 'shot', name: 'Shot', icon: 'shot' },
  { choice: 'quote', name: 'Quote', icon: 'quote' },
];

/** The main row of icons. The one for the line you're on is lit. */
export function ElementIcons({ app, session }: { app: App; session: Session }) {
  const { element, settings } = useStore(session.editor.snapshot);
  const isLocked = settings.lockedPages !== null;
  return (
    <div className="tools" role="group" aria-label="Elements">
      {elements.map(({ choice, name, icon }) => (
        <CommandButton
          key={choice}
          app={app}
          command={`element-${choice}`}
          name={name}
          icon={icon}
          isOn={element === choice || (choice === 'character' && element === 'voiceover')}
        />
      ))}
      <span className="divider" />
      <CommandButton
        app={app}
        command="scene-numbers"
        name="Scene Numbers"
        hint="Show scene numbers on both sides"
        icon="numbers"
        isOn={settings.sceneNumbers}
      />
      <CommandButton
        app={app}
        command="lock-pages"
        name="Lock Pages"
        hint={isLocked ? 'Unlock the page numbers' : 'Lock the page numbers, so extra pages become 2A, 2B'}
        icon={isLocked ? 'lock' : 'unlock'}
        isOn={isLocked}
      />
      <CommandButton
        app={app}
        command="element-note"
        name="Notes"
        hint="Make this line a note to yourself"
        icon="note"
        isOn={element === 'note'}
      />
    </div>
  );
}
