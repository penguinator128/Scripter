import { type ReactNode, useState } from 'react';
import { settingChoices } from '../../shared/film/people';
import { type Character, type Location, shortDetails } from '../../shared/script/cast';
import { hasVoiceoverMark } from '../../shared/script/scenes';
import type { App } from '../app';
import { castViews } from '../cast-view';
import { changePerson, changePlace, removePerson, removePlace } from '../editor/people-commands';
import type { Session } from '../session';
import { pictureUrl } from '../pictures';
import { useStore } from '../store';
import { CharacterMap } from './CharacterMap';
import { MoreButton } from './controls';
import { formatCount } from './format';
import { Icon } from './Icon';
import { AddByName, addToBoard, Segments, tidyName, useCast } from './people-parts';
import { Portrait } from './Portrait';
import { type MenuChoice, PopupMenu } from './PopupMenu';

type Props = { app: App; session: Session };

/** Everyone in the film, how they're connected, and everywhere it goes. */
export function CharactersPanel(props: Props) {
  const view = useStore(props.session.castView);
  const Part = { characters: People, map: CharacterMap, locations: Places }[view];
  return (
    <div className="cast">
      <Part {...props} />
    </div>
  );
}

/** The top of each part, with the buttons that swap between them. */
export function CastHeader({ session, children }: { session: Session; children: ReactNode }) {
  const view = useStore(session.castView);
  return (
    <header>
      <Segments label="Show" value={view} choices={castViews} onChange={(view) => session.castView.set(view)} />
      {children}
    </header>
  );
}

/** Adds somebody before they've said anything, and opens their page. */
export function AddCharacter({ app, session, onAdd }: Props & { onAdd?: () => void }) {
  const { cast } = useCast(session);
  const { editor } = session;
  const add = (text: string) => {
    const name = tidyName('character', text);
    if (!name) return;
    if (cast.some((one) => one.name === name)) app.say(`“${name}” is already here.`);
    else editor.apply(changePerson(editor.state, name, { isAdded: true, ...(hasVoiceoverMark(text) && { heard: 'voice' }) }));
    app.inspect({ kind: 'character', name });
    onAdd?.();
  };
  return <AddByName label="Add a character" onAdd={add} />;
}

interface Menu {
  x: number;
  y: number;
  choices: MenuChoice[];
}

function People({ app, session }: Props) {
  const { cast } = useCast(session);
  const [menu, setMenu] = useState<Menu | null>(null);
  const { editor } = session;
  const choicesFor = ({ name, about, isHere }: Character): MenuChoice[] => [
    { name: 'Open Their Page', run: () => app.inspect({ kind: 'character', name }) },
    { name: 'Add to Node Board', run: () => addToBoard(app, session, name) },
    {
      name: 'Delete Character',
      separate: true,
      // Anyone in the script is only here because of the script.
      isOff: isHere,
      run: () => {
        editor.apply(removePerson(editor.state, about.name));
        app.sayWithUndo(`Took “${name}” out of your characters.`, session);
      },
    },
  ];
  const cards = (people: Character[]) => (
    <ul className="cards">
      {people.map((character) => {
        const { name, about, scenes, speeches } = character;
        return (
          <Card
            key={name}
            app={app}
            session={session}
            what={{ kind: 'character', name }}
            onMenu={(at) => setMenu({ ...at, choices: choicesFor(character) })}
            onDrag={(data) => data.setData('text/x-character', name)}
          >
            <Portrait picture={about.picture} />
            <span className="card-words">
              <b>{name}</b>
              <small>{shortDetails(character)}</small>
              <small>
                {[scenes.length > 0 && formatCount(scenes.length, 'scene'), speeches.length > 0 && formatCount(speeches.length, 'speech', 'speeches')]
                  .filter(Boolean)
                  .join(' · ')}
              </small>
            </span>
          </Card>
        );
      })}
    </ul>
  );
  const others = cast.filter(({ isHere }) => !isHere);
  return (
    <>
      <CastHeader session={session}>
        <AddCharacter app={app} session={session} />
        <span className="quiet" role="status">
          {formatCount(cast.length, 'character')}
        </span>
      </CastHeader>
      <div className="cast-list">
        {cast.length === 0 && (
          <p className="empty">Everyone who speaks in your script turns up here by themselves. You can also add somebody before they’ve said anything.</p>
        )}
        {cards(cast.filter(({ isHere }) => isHere))}
        {others.length > 0 && (
          <>
            <h4>Not in This Script</h4>
            {cards(others)}
          </>
        )}
      </div>
      {menu && <PopupMenu label="Character" {...menu} onClose={() => setMenu(null)} />}
    </>
  );
}

function Places({ app, session }: Props) {
  const { locations } = useCast(session);
  const [menu, setMenu] = useState<Menu | null>(null);
  const { editor } = session;
  const add = (text: string) => {
    const name = tidyName('location', text);
    if (!name) return;
    if (locations.some((one) => one.name === name)) app.say(`“${name}” is already here.`);
    else editor.apply(changePlace(editor.state, name, { isAdded: true }));
    app.inspect({ kind: 'location', name });
  };
  const choicesFor = ({ name, about, scenes }: Location): MenuChoice[] => [
    { name: 'Open Its Page', run: () => app.inspect({ kind: 'location', name }) },
    {
      name: 'Delete Location',
      separate: true,
      isOff: scenes.length > 0,
      run: () => {
        editor.apply(removePlace(editor.state, about.name));
        app.sayWithUndo(`Took “${name}” out of your locations.`, session);
      },
    },
  ];
  const cards = (places: Location[]) => (
    <ul className="cards places">
      {places.map((location) => {
        const { name, about, scenes, setting } = location;
        const [photo] = about.pictures;
        return (
          <Card key={name} app={app} session={session} what={{ kind: 'location', name }} onMenu={(at) => setMenu({ ...at, choices: choicesFor(location) })}>
            <span className="photo">{photo ? <img src={pictureUrl(photo)} alt="" draggable={false} /> : <Icon name="place" />}</span>
            <span className="card-words">
              <b>{name}</b>
              <small>
                {[setting && settingChoices[setting].replace('Both', 'Interior and exterior'), scenes.length > 0 && formatCount(scenes.length, 'scene')]
                  .filter(Boolean)
                  .join(' · ')}
              </small>
              <small>{about.address.trim().split('\n')[0]}</small>
            </span>
          </Card>
        );
      })}
    </ul>
  );
  const others = locations.filter(({ scenes }) => scenes.length === 0);
  return (
    <>
      <CastHeader session={session}>
        <AddByName label="Add a location" onAdd={add} />
        <span className="quiet" role="status">
          {formatCount(locations.length, 'location')}
        </span>
      </CastHeader>
      <div className="cast-list">
        {locations.length === 0 && (
          <p className="empty">Every place in your scene headings turns up here by itself. You can also add one you’re thinking about.</p>
        )}
        {cards(locations.filter(({ scenes }) => scenes.length > 0))}
        {others.length > 0 && (
          <>
            <h4>Not in This Script</h4>
            {cards(others)}
          </>
        )}
      </div>
      {menu && <PopupMenu label="Location" {...menu} onClose={() => setMenu(null)} />}
    </>
  );
}

function Card(props: {
  app: App;
  session: Session;
  what: { kind: 'character' | 'location'; name: string };
  children: ReactNode;
  onMenu: (at: { x: number; y: number }) => void;
  onDrag?: (data: DataTransfer) => void;
}) {
  const { app, session, what, children, onMenu, onDrag } = props;
  const inspected = useStore(session.inspected);
  const isOpen = inspected.kind === what.kind && 'name' in inspected && inspected.name === what.name;
  return (
    <li
      onContextMenu={(event) => {
        event.preventDefault();
        onMenu({ x: event.clientX, y: event.clientY });
      }}
    >
      <button
        className="card"
        aria-current={isOpen || undefined}
        draggable={onDrag !== undefined}
        onDragStart={({ dataTransfer }) => {
          onDrag?.(dataTransfer);
          dataTransfer.effectAllowed = 'copy';
        }}
        onClick={() => app.inspect(what)}
      >
        {children}
      </button>
      <MoreButton label={what.name} />
    </li>
  );
}
