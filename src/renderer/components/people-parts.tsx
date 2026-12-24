import { useLayoutEffect, useRef, useState } from 'react';
import { heardChoices } from '../../shared/film/people';
import { type BoardNode, emptyBoard, freeSpot } from '../../shared/script/board';
import { castOf, type Character, gatherCast, gatherLocations } from '../../shared/script/cast';
import { capitals } from '../../shared/script/elements';
import { characterName } from '../../shared/script/scenes';
import { newId } from '../../shared/id';
import type { App } from '../app';
import { changeBoard } from '../editor/board-commands';
import { rename } from '../editor/line-commands';
import type { Session } from '../session';
import { useStore } from '../store';
import { Icon } from './Icon';
import type { MenuChoice } from './PopupMenu';

// What the Characters panel, the node board and the Inspector share, so somebody looks the same everywhere.

/** Everyone in the film and everywhere it goes, with where this script has them. */
export function useCast({ editor }: Session) {
  const { doc, scenes, settings } = useStore(editor.snapshot);
  return { doc, scenes, settings, cast: gatherCast(doc, scenes), locations: gatherLocations(doc, scenes) };
}

/** Who's in the scene the cursor's in. Each one opens their page. */
export function sceneMenu(app: App, { editor }: Session): { message?: string; choices: MenuChoice[] } {
  const { doc, scene, scenes } = editor.snapshot.value;
  const people = scene ? castOf(gatherCast(doc, scenes), scene) : [];
  return {
    message: people.length === 0 ? 'Nobody’s in this scene yet.' : undefined,
    choices: [
      ...people.map((character) => ({
        name: character.name,
        detail: shortDetails(character) || undefined,
        picture: character.about.picture,
        run: () => app.inspect({ kind: 'character', name: character.name }),
      })),
      { name: 'Everyone in the Film', separate: true, run: () => app.showPanel('characters') },
    ],
  };
}

/** The few words that go under somebody's name. */
export const shortDetails = ({ about, heard }: Character): string =>
  [about.actor || about.voiceActor, about.age, heard === 'voice' ? heardChoices.voice : ''].map((one) => one.trim()).filter(Boolean).join(' · ');

/**
 * Changes a character's or a location's name, everywhere it is. If the new name's already taken, it
 * asks before making the two into one.
 */
export async function renameEverywhere(app: App, session: Session, kind: 'character' | 'location', from: string, to: string): Promise<void> {
  const { editor } = session;
  const { doc, scenes } = editor.snapshot.value;
  const isTaken = (kind === 'character' ? gatherCast(doc, scenes) : gatherLocations(doc, scenes)).some(({ name }) => name === to);
  if (isTaken) {
    const answer = await app.ask({
      title: `“${to}” is already in your film`,
      text: `Would you like to make “${from}” and “${to}” into one? It changes your script to match, and Undo puts it back.`,
      choices: [['cancel', 'Cancel'], ['join', 'Make Them One']],
      onCancel: 'cancel',
    });
    if (answer !== 'join') return;
  }
  if (!editor.apply(rename(editor.state, kind, from, to))) return;
  session.inspect({ kind, name: to });
  app.sayWithUndo(`“${from}” is “${to}” now, everywhere in this script.`, session);
}

/** A name the way the script says it. */
export const tidyName = (kind: 'character' | 'location', text: string): string => {
  const name = text.trim().replace(/\s+/g, ' ');
  return kind === 'character' ? characterName(name) : capitals(name);
};

/** A name that changes everywhere at once, so it waits until you press Enter or leave the box. */
export function NameBox({ app, session, kind, value }: { app: App; session: Session; kind: 'character' | 'location'; value: string }) {
  const box = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => {
    box.current!.value = value;
  }, [value]);
  return (
    <input
      ref={box}
      type="text"
      className="name-box"
      aria-label="Name"
      data-tip="Change it here and it changes everywhere"
      defaultValue={value}
      onBlur={({ target }) => {
        const name = tidyName(kind, target.value);
        // Shows the old name again until it's really changed.
        target.value = value;
        if (name && name !== value) void renameEverywhere(app, session, kind, value, name);
      }}
      onKeyDown={(event) => {
        const { key, currentTarget } = event;
        if (key !== 'Enter' && key !== 'Escape') return;
        // Otherwise the same key press would go on to answer the question that's just opened.
        event.preventDefault();
        if (key === 'Escape') currentTarget.value = value;
        currentTarget.blur();
      }}
    />
  );
}

/** Adds somebody or somewhere by name, before the script mentions them. */
export function AddByName({ label, onAdd }: { label: string; onAdd: (text: string) => void }) {
  const [text, setText] = useState('');
  return (
    <form
      className="add-item"
      onSubmit={(event) => {
        event.preventDefault();
        if (!text.trim()) return;
        onAdd(text);
        setText('');
      }}
    >
      <input type="text" aria-label={label} placeholder={label} value={text} onChange={(event) => setText(event.target.value)} />
      <button aria-label="Add" data-tip="Add" disabled={!text.trim()}>
        <Icon name="add" />
      </button>
    </form>
  );
}

/** Puts somebody on the node board that's open, or shows where they already are. */
export function addToBoard(app: App, session: Session, name: string): void {
  const { editor } = session;
  const { settings, scenes } = editor.snapshot.value;
  const board = settings.boards.find(({ id }) => id === session.board.value) ?? settings.boards[0] ?? emptyBoard('scenes', 'Scenes', true);
  const known = board.nodes.find(({ kind, text }) => kind === 'character' && characterName(text) === name);
  const id = known?.id ?? newId();
  if (!known) {
    const add = (nodes: BoardNode[]): BoardNode => {
      const { x, y } = freeSpot(nodes);
      return { id, kind: 'character', x, y, text: name, link: null, colour: null, image: '' };
    };
    editor.apply(changeBoard(editor.state, scenes, board, (now) => ({ ...now, nodes: [...now.nodes, add(now.nodes)] })));
  }
  app.showPanel('board');
  session.nodeToShow.set(id);
}

/** A choice between a few things, as buttons in a row. */
export function Segments<T extends string>(props: {
  label: string;
  value: T | '';
  choices: Record<T, string>;
  onChange: (value: T) => void;
}) {
  const { label, value, choices, onChange } = props;
  return (
    <div className="segments" role="group" aria-label={label}>
      {(Object.entries(choices) as [T, string][]).map(([key, name]) => (
        <button key={key} aria-pressed={key === value} onClick={() => onChange(key)}>
          {name}
        </button>
      ))}
    </div>
  );
}
