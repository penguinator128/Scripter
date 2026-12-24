import { useState } from 'react';
import { storylineName } from '../../shared/script/plan';
import type { App } from '../app';
import { toggled } from '../editor/plan-commands';
import { follow, goToStep, makeStoryline, nextStep, stepsIn, storylineChoices } from '../plan';
import type { Session } from '../session';
import { useStore } from '../store';
import { tip } from './controls';
import { formatCount } from './format';
import { Icon } from './Icon';
import { type MenuChoice, PopupMenu } from './PopupMenu';

// Storylines look and work the same on the board, in the outline, in your scenes and in the Inspector.

type Props = { app: App; session: Session };
type Menu = { x: number; y: number; choices: MenuChoice[]; message?: string };

const under = ({ currentTarget }: { currentTarget: Element }) => {
  const { left, bottom } = currentTarget.getBoundingClientRect();
  return { x: left, y: bottom + 2 };
};

/** The storyline you're following, if there is one. */
export function useFollowed({ editor, following }: Session) {
  const { storylines } = useStore(editor.snapshot).settings;
  const id = useStore(following);
  const index = storylines.findIndex((one) => one.id === id);
  return index < 0 ? null : { ...storylines[index]!, name: storylineName(storylines[index]!, index) };
}

/** Follows one storyline at a time, wherever it goes. Everything that isn't in it fades. */
export function FollowStoryline({ app, session }: Props) {
  const { storylines } = useStore(session.editor.snapshot).settings;
  const [menu, setMenu] = useState<Menu | null>(null);
  const followed = useFollowed(session);
  // Where you are changes what's next.
  useStore(session.inspected);

  const choices = (): MenuChoice[] => [
    ...storylines.map((storyline, index) => ({
      name: storylineName(storyline, index),
      label: storyline.colour,
      detail: String(stepsIn(session, storyline.id).length),
      isTicked: storyline.id === followed?.id,
      run: () => follow(session, storyline),
    })),
    {
      name: 'New Storyline…',
      separate: storylines.length > 0,
      run: async () => {
        const id = await makeStoryline(app, session);
        if (id) app.inspect({ kind: 'storyline', id });
      },
    },
  ];
  const stepButton = (by: 1 | -1, name: string) => {
    const step = nextStep(session, followed!.id, by);
    return (
      <button
        className="tool"
        aria-label={name}
        data-tip={name}
        disabled={!step}
        onClick={({ currentTarget }) => {
          goToStep(app, session, step!);
          // So you can go on through them with the keyboard too.
          currentTarget.focus();
        }}
      >
        {by > 0 ? '›' : '‹'}
      </button>
    );
  };

  return (
    <span className="following" role="group" aria-label="Storylines" data-label={followed?.colour ?? undefined}>
      <button
        className="tool with-text"
        aria-haspopup="menu"
        {...tip(followed ? `Following ${followed.name}` : 'Storylines', 'Follow one to fade everything that isn’t part of it')}
        onClick={(event) =>
          setMenu({
            ...under(event),
            message: storylines.length === 0 ? 'A storyline is one thread of your story, such as one character’s.' : 'Follow a storyline',
            choices: choices(),
          })
        }
      >
        {followed ? <span className="dot" /> : <Icon name="storylines" />}
        <span>{followed ? followed.name : 'Storylines'}</span>
      </button>
      {followed && (
        <>
          {stepButton(-1, 'The one before in this storyline')}
          {stepButton(1, 'The next one in this storyline')}
          <button className="tool" aria-label="Stop following" data-tip="Stop following" onClick={() => follow(session, null)}>
            ✕
          </button>
        </>
      )}
      {menu && <PopupMenu label="Storylines" {...menu} onClose={() => setMenu(null)} />}
    </span>
  );
}

/** Which storylines something's in. Click one to see all of it. */
export function StorylineChips({ app, session, value, onChange }: Props & { value: string[]; onChange: (storylines: string[]) => void }) {
  const { storylines } = useStore(session.editor.snapshot).settings;
  const [menu, setMenu] = useState<Menu | null>(null);
  return (
    <div className="chips" role="group" aria-label="Storylines">
      {storylines.map(
        (storyline, index) =>
          value.includes(storyline.id) && (
            <button
              key={storyline.id}
              className="chip with-dot"
              data-label={storyline.colour ?? undefined}
              data-tip={formatCount(stepsIn(session, storyline.id).length, 'scene or beat', 'scenes and beats')}
              onClick={() => app.inspect({ kind: 'storyline', id: storyline.id })}
            >
              <span className="dot" />
              {storylineName(storyline, index)}
            </button>
          ),
      )}
      <button
        className="chip faint"
        aria-haspopup="menu"
        onClick={(event) =>
          setMenu({
            ...under(event),
            choices: storylineChoices(app, session, [value], (id) => onChange(toggled(session.editor.snapshot.value.settings.storylines, value, id))),
          })
        }
      >
        {value.length > 0 ? 'Change…' : '+ Storyline'}
      </button>
      {menu && <PopupMenu label="Storylines" {...menu} onClose={() => setMenu(null)} />}
    </div>
  );
}
