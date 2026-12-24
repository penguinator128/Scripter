import { useEffect, useId } from 'react';
import { beatLength, formatPages } from '../../../shared/board/faces';
import {
  type Act, actName, beatsByScene, type BeatNow, plannedLength, type Step, stepsOfAct, type Storyline, storylineName,
} from '../../../shared/script/plan';
import { sceneName } from '../../../shared/script/scenes';
import { changeAct, changeBeat, changeStoryline, linkBeat } from '../../editor/plan-commands';
import { knownIn } from '../../known';
import { actChoices, addBeat, deleteBeats, dropStoryline, follow, goToStep, nameIt, sendToScript, stepsIn } from '../../plan';
import type { Session } from '../../session';
import { useStore } from '../../store';
import { tip } from '../controls';
import { formatCount, formatShortTime } from '../format';
import { PictureBox } from '../PictureBox';
import { GoalBox } from '../plan-parts';
import { StorylineChips, useFollowed } from '../storyline-parts';
import { TextBox } from '../TextBox';
import { ColourPicker } from './ColourPicker';
import type { PartProps } from './Inspector';
import { Facts, Section } from './Section';

/** An ID for the box with something's name, which is ready to type in if you've only just added it. */
function useNaming({ toName }: Session, id: string): string {
  const box = useId();
  useEffect(() => {
    if (toName.value !== id) return;
    toName.set(null);
    document.getElementById(box)?.focus();
  });
  return box;
}

export function BeatSection({ app, session, beat }: PartProps & { beat: BeatNow }) {
  const { editor } = session;
  const { scenes, layout, settings } = useStore(editor.snapshot);
  const goalId = useId();
  const { id, title, text, scene } = beat;
  const change = (part: Parameters<typeof changeBeat>[2]) => void editor.apply(changeBeat(editor.state, id, part));
  const taken = beatsByScene(settings.plan);
  const free = scenes.filter((one) => !taken.has(one.id));
  const titleId = useNaming(session, id);
  return (
    <Section app={app} name="beat" title="Beat">
      <TextBox id={titleId} label="Title" isShort placeholder={scene?.heading} value={title} session={session} onChange={(value) => change({ title: value })} />
      <TextBox label="What happens" value={text} session={session} onChange={(value) => change({ text: value })} />
      {scene && <p className="quiet">These are scene {scene.number}’s notes too, so changing one changes both.</p>}
      <label htmlFor={goalId}>Page goal</label>
      <GoalBox id={goalId} session={session} beat={beat} />
      <Facts facts={[['Now', scene ? beatLength(beat, layout.scenes) : '']]} />
      <ColourPicker title="Colour" session={session} colour={beat.colour} onChange={(colour) => change({ colour })} />
      <h4>Storylines</h4>
      <StorylineChips app={app} session={session} value={beat.storylines} onChange={(storylines) => change({ storylines })} />
      <h4>Picture</h4>
      <PictureBox app={app} picture={beat.picture} alt={title || 'this beat'} onChange={(picture) => change({ picture })} />
      <div className="actions">
        {scene ? (
          <button onClick={() => goToStep(app, session, { kind: 'scene', id: scene.id })}>Go to Scene {scene.number}</button>
        ) : (
          <button className="main" {...tip('Send to Script', 'Adds it as a scene, with your notes')} onClick={() => sendToScript(app, session, [id])}>
            Send to Script
          </button>
        )}
        <button onClick={() => deleteBeats(app, session, [id])}>Delete Beat</button>
      </div>
      {!scene && free.length > 0 && (
        <select aria-label="It’s this scene already" value="" onChange={(event) => editor.apply(linkBeat(editor.state, id, event.target.value))}>
          <option value="">Already written? Choose its scene…</option>
          {free.map((one) => (
            <option key={one.id} value={one.id}>
              {sceneName(one)}
            </option>
          ))}
        </select>
      )}
    </Section>
  );
}

/** Scenes and beats, in the order of the story. Each one takes you there. */
function Steps({ app, session, steps, none }: PartProps & { steps: Step[]; none: string }) {
  const { scenes, beats } = knownIn(useStore(session.editor.snapshot));
  if (steps.length === 0) return <p className="quiet">{none}</p>;
  return (
    <ol className="jump-list">
      {steps.map((step) => {
        const scene = scenes.get(step.id);
        return (
          <li key={step.id}>
            <button onClick={() => goToStep(app, session, step)}>
              {scene ? (
                sceneName(scene)
              ) : (
                <>
                  <span className="quiet">Beat: </span>
                  {beats.get(step.id)?.title.trim() || 'Untitled'}
                </>
              )}
            </button>
          </li>
        );
      })}
    </ol>
  );
}

export const useActs = ({ editor }: Session): Act[] => useStore(editor.snapshot).settings.plan.filter((item) => item.kind === 'act');

export function ActSection({ app, session, act }: PartProps & { act: Act }) {
  const { editor } = session;
  const snapshot = useStore(editor.snapshot);
  const { settings, layout } = snapshot;
  const { story } = knownIn(snapshot);
  const index = useActs(session).findIndex(({ id }) => id === act.id);
  const name = actName(act, index);
  const steps = stepsOfAct(story, act.id).slice(1);
  const lengths = new Map([...layout.scenes].map(([id, { eighths }]) => [id, eighths]));
  const [planned, whole] = [steps, story].map((part) => plannedLength(part, settings.plan, lengths)) as [number, number];
  const written = plannedLength(steps, [], lengths);
  const [, , remove] = actChoices(app, session, act);
  const nameId = useNaming(session, act.id);
  return (
    <Section app={app} name="act" title="Act">
      <TextBox id={nameId} label="Name" isShort placeholder={name} value={act.name} session={session} onChange={(text) => editor.apply(changeAct(editor.state, act.id, { name: text }))} />
      <Facts
        facts={[
          ['Written', written > 0 ? `${formatPages(written)}, about ${formatShortTime(written / 8)}` : 'Nothing yet'],
          ['As planned', planned > written ? formatPages(planned) : ''],
          ['Of the story', planned > 0 ? `${Math.round((planned / whole) * 100)}%` : ''],
        ]}
      />
      <ColourPicker title="Colour" session={session} colour={act.colour} onChange={(colour) => editor.apply(changeAct(editor.state, act.id, { colour }))} />
      <h4>What’s in it</h4>
      <Steps app={app} session={session} steps={steps} none="Nothing yet. Drag scenes and beats here in the outline." />
      <button onClick={remove!.run}>Remove Act</button>
    </Section>
  );
}

export function StorylineSection({ app, session, storyline, index }: PartProps & { storyline: Storyline; index: number }) {
  const { editor } = session;
  useStore(editor.snapshot);
  const isFollowed = useFollowed(session)?.id === storyline.id;
  const steps = stepsIn(session, storyline.id);
  const name = storylineName(storyline, index);
  const change = (part: Partial<Storyline>) => editor.apply(changeStoryline(editor.state, storyline.id, part));
  return (
    <Section app={app} name="storyline" title="Storyline">
      <TextBox label="Name" isShort placeholder={name} value={storyline.name} session={session} onChange={(text) => change({ name: text })} />
      <ColourPicker title="Colour" session={session} colour={storyline.colour} onChange={(colour) => change({ colour })} />
      <button aria-pressed={isFollowed} {...tip('Follow This Storyline', 'Fades everything else on the board, in the outline and in your scenes')} onClick={() => follow(session, isFollowed ? null : storyline)}>
        {isFollowed ? 'Stop Following' : 'Follow This Storyline'}
      </button>
      <h4>{formatCount(steps.length, 'scene or beat', 'scenes and beats')}</h4>
      <Steps app={app} session={session} steps={steps} none="Nothing yet. Put a scene or a beat in it from the outline, a board or the Inspector." />
      <div className="actions">
        <button
          data-tip="Adds a blank beat that’s part of it"
          onClick={() => {
            nameIt(session, { kind: 'beat', id: addBeat(session, null, { storylines: [storyline.id] }) });
          }}
        >
          Add a Beat
        </button>
        <button onClick={() => dropStoryline(app, session, storyline)}>Remove Storyline</button>
      </div>
    </Section>
  );
}
