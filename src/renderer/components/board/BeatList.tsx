import { type DragEvent, useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { beatLength, formatPages } from '../../../shared/board/faces';
import { type Act, actName, beatsByScene, type BeatNow, type Step } from '../../../shared/script/plan';
import type { App } from '../../app';
import { addToPlan, changeAct, changeBeat, newAct } from '../../editor/plan-commands';
import { knownIn } from '../../known';
import { actChoices, addBeat, beatMenu, goToStep, moveInStory, sendToScript, stepChoices, stepInStory, storyNow } from '../../plan';
import type { Session } from '../../session';
import { useStore } from '../../store';
import { tip } from '../controls';
import { formatCount } from '../format';
import { Icon } from '../Icon';
import { PictureBox } from '../PictureBox';
import { GoalBox, ProposedOrder } from '../plan-parts';
import { type MenuChoice, PopupMenu } from '../PopupMenu';
import { StorylineChips } from '../storyline-parts';
import { TextBox } from '../TextBox';

type Props = { app: App; session: Session };
type Target = { id: string; side: 'before' | 'after' };

/** The same beats as on the board, in the order of the story. */
export function BeatList({ app, session, search }: Props & { search: string }) {
  const { editor } = session;
  const snapshot = useStore(editor.settled);
  const moves = useStore(session.proposed);
  const { plan } = snapshot.settings;
  const { beats } = knownIn(snapshot);
  const [menu, setMenu] = useState<{ x: number; y: number; choices: MenuChoice[] } | null>(null);
  const [dragged, setDragged] = useState<string | null>(null);
  const [target, setTarget] = useState<Target | null>(null);
  /** A beat you've just added, which is ready for its title. */
  const [added, setAdded] = useState<string | null>(null);
  const holder = useRef<HTMLDivElement>(null);

  const story = storyNow(session, moves);
  const written = beatsByScene(plan);
  const acts = plan.filter((item) => item.kind === 'act');
  const wanted = search.trim().toLowerCase();
  const isShown = ({ title, text, scene }: BeatNow) => [title, text, scene?.heading].join('\n').toLowerCase().includes(wanted);
  const rows = story.flatMap((step): ({ step: Step } & ({ act: Act } | { beat: BeatNow }))[] => {
    if (step.kind === 'act') return [{ step, act: acts.find(({ id }) => id === step.id)! }];
    const beat = beats.get(step.kind === 'beat' ? step.id : (written.get(step.id)?.id ?? ''));
    return beat && isShown(beat) ? [{ step, beat }] : [];
  });
  const waiting = story.flatMap(({ kind, id }) => (kind === 'beat' ? [id] : []));
  const planned = [...beats.values()].reduce((total, { goal }) => total + (goal ?? 0), 0);

  useEffect(() => {
    if (!added) return;
    holder.current?.querySelector<HTMLElement>(`[data-beat="${added}"] .beat-words input`)?.focus();
    setAdded(null);
  }, [added]);

  const addAfter = (step: Step | null) => {
    // In the story as it is, in case something's been moved but not agreed to yet.
    const { story: now } = knownIn(editor.snapshot.value);
    setAdded(addBeat(session, step ? (now[now.findIndex(({ id }) => id === step.id) + 1]?.id ?? null) : null));
  };
  const openMenu = ({ currentTarget }: { currentTarget: Element }, choices: MenuChoice[]) => {
    const { left, bottom } = currentTarget.getBoundingClientRect();
    setMenu({ x: left, y: bottom + 2, choices });
  };

  const targetAt = (event: DragEvent<HTMLElement>): Target | null => {
    const row = (event.target as Element).closest<HTMLElement>('[data-step]');
    if (!row) return null;
    const { top, height } = row.getBoundingClientRect();
    return { id: row.dataset.step!, side: event.clientY < top + height / 2 ? 'before' : 'after' };
  };
  const over = (event: DragEvent<HTMLElement>) => {
    if (!event.dataTransfer.types.includes('text/x-step')) return;
    event.preventDefault();
    setTarget(targetAt(event));
  };
  const drop = (event: DragEvent<HTMLElement>) => {
    const id = event.dataTransfer.getData('text/x-step');
    const place = targetAt(event);
    setTarget(null);
    setDragged(null);
    if (!id || !place) return;
    event.preventDefault();
    const at = story.findIndex((step) => step.id === place.id);
    const before = place.side === 'before' ? place.id : (story[at + 1]?.id ?? null);
    if (id !== place.id && id !== before) moveInStory(session, { id, before });
  };
  const handle = (step: Step, name: string) => (
    <button
      className="tiny grip"
      draggable
      aria-label={`Move ${name}`}
      data-tip="Drag to move it"
      data-tip-hint="Or press the up and down arrows"
      onKeyDown={(event) => {
        const by = { ArrowUp: -1, ArrowDown: 1 }[event.key];
        if (!by) return;
        event.preventDefault();
        flushSync(() => stepInStory(session, step.id, by));
        // Its row's somewhere else now, and the keyboard stays with it.
        holder.current!.querySelector<HTMLElement>(`[data-step="${step.id}"] .grip`)?.focus();
      }}
      onDragStart={(event) => {
        event.dataTransfer.setData('text/x-step', step.id);
        event.dataTransfer.effectAllowed = 'move';
        const row = event.currentTarget.closest('li')!;
        event.dataTransfer.setDragImage(row, 12, 16);
        setTimeout(() => setDragged(step.id));
      }}
      onDragEnd={() => {
        setDragged(null);
        setTarget(null);
      }}
    >
      <Icon name="grip" />
    </button>
  );
  const rowOf = ({ id }: Step) => ({
    'data-step': id,
    'data-drop': target?.id === id && dragged !== id ? target.side : undefined,
    className: dragged === id ? 'dragged' : undefined,
  });

  return (
    <div className="beat-list" ref={holder}>
      <div className="beat-bar">
        <button className="tool with-text" {...tip('Add a Beat', 'At the end. Press Enter in a title to add one after it.')} onClick={() => addAfter(null)}>
          <Icon name="add" />
          Beat
        </button>
        <button className="tool with-text" {...tip('Add an Act', 'At the end, ready for more beats')} onClick={() => editor.apply(addToPlan(editor.state, newAct()))}>
          <Icon name="add" />
          Act
        </button>
        {waiting.length > 0 && (
          <button className="tool with-text" {...tip('Send All to Script', 'Every beat that isn’t a scene yet becomes one, with your notes')} onClick={() => sendToScript(app, session, waiting)}>
            <Icon name="send" />
            Send All to Script
          </button>
        )}
        <span className="quiet">
          {[
            formatCount(beats.size, 'beat'),
            planned > 0 && `${formatPages(planned)} planned`,
            waiting.length > 0 && beats.size > waiting.length && `${waiting.length} still to write`,
          ]
            .filter(Boolean)
            .join(' · ')}
        </span>
      </div>
      <ProposedOrder app={app} session={session} />
      {rows.length === 0 && (
        <p className="empty">
          {beats.size > 0
            ? 'No beats match.'
            : 'Plan your story here, one beat at a time. Each one can become a scene in the script whenever you’re ready.'}
        </p>
      )}
      <ol
        onDragEnter={over}
        onDragOver={over}
        onDragLeave={(event) => event.currentTarget.contains(event.relatedTarget as Element) || setTarget(null)}
        onDrop={drop}
      >
        {rows.map((row) => {
          const { step } = row;
          if ('act' in row) {
            const { act } = row;
            const name = actName(act, acts.indexOf(act));
            return (
              <li key={act.id} {...rowOf(step)} data-act={act.id} data-label={act.colour ?? undefined}>
                {handle(step, name)}
                <TextBox label={`Name of ${name}`} isBare isShort placeholder={name} value={act.name} session={session} onChange={(text) => editor.apply(changeAct(editor.state, act.id, { name: text }))} />
                <button className="tiny" aria-label={`More for ${name}`} aria-haspopup="menu" onClick={(event) => openMenu(event, actChoices(app, session, act, stepChoices(session, act.id, ['Up', 'Down'])))}>
                  <Icon name="more" />
                </button>
              </li>
            );
          }
          const { beat } = row;
          const { id, scene } = beat;
          const name = beat.title.trim() || scene?.heading || 'this beat';
          const change = (part: Parameters<typeof changeBeat>[2]) => void editor.apply(changeBeat(editor.state, id, part));
          return (
            <li key={id} {...rowOf(step)} data-beat={id} data-label={beat.colour ?? undefined}>
              {handle(step, name)}
              <PictureBox app={app} picture={beat.picture} alt={name} onChange={(picture) => change({ picture })} />
              <div
                className="beat-words"
                onKeyDown={(event) => {
                  if (event.key !== 'Enter' || !(event.target as Element).matches('input') || event.nativeEvent.isComposing) return;
                  event.preventDefault();
                  session.finishTyping();
                  addAfter(step);
                }}
              >
                <TextBox label="Title" isBare isShort placeholder={scene?.heading || 'Title'} value={beat.title} session={session} onChange={(title) => change({ title })} />
                <TextBox label="What happens" isBare rows={1} value={beat.text} session={session} onChange={(text) => change({ text })} />
                <StorylineChips app={app} session={session} value={beat.storylines} onChange={(storylines) => change({ storylines })} />
              </div>
              <div className="beat-facts">
                <span>
                  <GoalBox session={session} beat={beat} />
                  <small className="quiet">pages</small>
                </span>
                {scene ? (
                  <button className="link" data-tip={scene.heading || 'Untitled scene'} onClick={() => goToStep(app, session, { kind: 'scene', id: scene.id })}>
                    Scene {scene.number}
                  </button>
                ) : (
                  <button {...tip('Send to Script', 'Adds it as a scene, with your notes')} onClick={() => sendToScript(app, session, [id])}>
                    Send to Script
                  </button>
                )}
                {scene && <small className="quiet">{beatLength({ goal: null, scene }, snapshot.layout.scenes)} now</small>}
              </div>
              <button
                className="tiny"
                aria-label={`More for ${name}`}
                aria-haspopup="menu"
                onClick={(event) => openMenu(event, beatMenu(app, session, id, stepChoices(session, step.id, ['Up', 'Down'])))}
              >
                <Icon name="more" />
              </button>
            </li>
          );
        })}
      </ol>
      {menu && <PopupMenu label="Beat" {...menu} onClose={() => setMenu(null)} />}
    </div>
  );
}
