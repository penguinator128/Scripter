import { memo, useRef, useState } from 'react';
import { formatCount } from '../../../shared/count';
import type { Scene } from '../../../shared/script/scenes';
import { findThings, isLeftOut, leaveOut, type Thing } from '../../../shared/script/things';
import type { App } from '../../app';
import { ignore } from '../../editor/line-commands';
import type { ScriptSnapshot } from '../../editor/script-editor';
import { tagThings } from '../../editor/tag-commands';
import type { Session } from '../../session';
import { useLater, useStore } from '../../store';
import { tip } from '../controls';
import { Icon } from '../Icon';
import { Dot } from '../item-parts';
import { PopupMenu } from '../PopupMenu';
import type { PartProps } from './Inspector';
import { Section } from './Section';

const foundIn = new WeakMap<ScriptSnapshot['doc'], Thing[]>();

/** What the script mentions that isn't tagged yet. It's looked for once, however many parts ask. */
function thingsIn({ doc, scenes, settings }: ScriptSnapshot): Thing[] {
  const things = foundIn.get(doc) ?? findThings(doc, scenes, settings);
  foundIn.set(doc, things);
  return things;
}

/** The same, kept up to date as you write. It lets your typing go first. */
const useThings = ({ editor }: Session) => thingsIn(useLater(editor.settled));

const placesOf = (things: Thing[]) => things.reduce((total, { places }) => total + places.length, 0);

/** Tags what's been found, everywhere it is. A category is for something that belongs in another one. */
function tagFound(app: App, session: Session, isWanted: (thing: Thing) => boolean = () => true, category?: string): void {
  const { editor } = session;
  // Looked for again, in case you've written something since the list was drawn.
  const things = thingsIn(editor.snapshot.value).filter(isWanted);
  if (!editor.apply(tagThings(editor.state, category === undefined ? things : things.map((one) => ({ ...one, category }))))) return;
  const [what, places] = [things.length === 1 ? `“${things[0]!.name}”` : `${things.length} things`, placesOf(things)];
  app.sayWithUndo(`Tagged ${what}${places > 1 ? ` in ${places} places` : ''}.`, session);
}

function Summary({ app, session, things }: PartProps & { things: Thing[] }) {
  const { autoTag } = useStore(app.preferences);
  return (
    <>
      {things.length > 0 ? (
        <p>
          {formatCount(things.length, 'thing')} to tag, in {formatCount(placesOf(things), 'place')}.
        </p>
      ) : (
        <p className="quiet">Nothing to tag right now. Props, costumes, weather and so on turn up here as you write.</p>
      )}
      <label className="tick" {...tip('Tag as I write', 'What’s in a line is tagged once you leave it. Undo takes the tags back off.')}>
        <input type="checkbox" checked={autoTag} onChange={(event) => app.changePreferences({ autoTag: event.target.checked })} />
        Tag as I write
      </label>
    </>
  );
}

/** What there is to tag, in a few words. The list has a page of its own. */
export const AutoTagSection = memo(function AutoTagSection({ app, session }: PartProps) {
  const things = useThings(session);
  return (
    <Section app={app} name="auto-tag" title="Auto Tag">
      <Summary app={app} session={session} things={things} />
      {things.length > 0 && (
        <div className="answers">
          <button className="main" onClick={() => tagFound(app, session)}>
            Tag Them All
          </button>
          <button onClick={() => app.inspect({ kind: 'auto-tag' })}>See Them First</button>
        </div>
      )}
    </Section>
  );
});

/** Enough of a category to see what's there, without making the list endless. */
const most = 10;

/** Everything there is to tag, by category, to tag or leave out one at a time or all together. */
export function AutoTagList({ app, session }: PartProps) {
  const { editor } = session;
  const { itemCategories, ignored } = useStore(editor.settled).settings;
  const things = useThings(session);
  const left = ignored.filter(isLeftOut).length;
  const groups = [
    ...itemCategories.map(({ id, name, colour }) => ({ id, name, colour, here: things.filter(({ category }) => category === id) })),
    { id: '', name: 'No Category', colour: undefined, here: things.filter(({ category }) => !itemCategories.some(({ id }) => id === category)) },
  ];
  return (
    <Section app={app} name="auto-tag-list" title="Auto Tag">
      <Summary app={app} session={session} things={things} />
      {things.length > 0 && (
        <button className="main" onClick={() => tagFound(app, session)}>
          Tag Them All
        </button>
      )}
      {groups.map(({ id, name, colour, here }) => here.length > 0 && <Group key={id} app={app} session={session} name={name} colour={colour} things={here} />)}
      {left > 0 && (
        <p className="quiet">
          {left} left out.{' '}
          <button className="link" onClick={() => editor.changeSettings({ ignored: ignored.filter((key) => !isLeftOut(key)) })}>
            {left === 1 ? 'Bring It Back' : 'Bring Them Back'}
          </button>
        </p>
      )}
    </Section>
  );
}

function Group({ app, session, name, colour, things }: PartProps & { name: string; colour?: string; things: Thing[] }) {
  const [isLong, setIsLong] = useState(false);
  const shown = isLong ? things : things.slice(0, most);
  return (
    <section className="found" aria-label={name}>
      <h4>
        <Dot colour={colour} />
        {name} <span className="quiet">{things.length}</span>
        {things.length > 1 && (
          <button className="link" onClick={() => tagFound(app, session, ({ key }) => things.some((one) => one.key === key))}>
            Tag These
          </button>
        )}
      </h4>
      <ul>
        {shown.map((thing) => (
          <Row key={thing.key} app={app} session={session} thing={thing} />
        ))}
      </ul>
      {shown.length < things.length && (
        <button className="link" onClick={() => setIsLong(true)}>
          Show {things.length - shown.length} More
        </button>
      )}
    </section>
  );
}

function Row({ app, session, thing }: PartProps & { thing: Thing }) {
  const { editor } = session;
  const { itemCategories } = useStore(editor.settled).settings;
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const next = useRef(0);
  const { key, name, category, item, places } = thing;
  const isIt = (one: Thing) => one.key === key;
  // Each click goes on to the next place, then back to the first.
  const goThere = () => app.goToWords(places[next.current++ % places.length]!);
  const leave = () => editor.apply(ignore(editor.state, leaveOut(thing)));
  return (
    <li
      onContextMenu={(event) => {
        event.preventDefault();
        setMenu({ x: event.clientX, y: event.clientY });
      }}
    >
      <button className="link" {...tip('Go to it in the script', places.length > 1 ? 'Click again for the next one.' : undefined)} onClick={goThere}>
        {name}
      </button>
      {places.length > 1 && <span className="quiet">×{places.length}</span>}
      <button className="tiny" aria-label={`Tag ${name}`} {...tip('Tag it', 'Right-click for another category.')} onClick={() => tagFound(app, session, isIt)}>
        <Icon name="add" />
      </button>
      <button className="tiny" aria-label={`Leave out ${name}`} {...tip('Leave it out')} onClick={leave}>
        <Icon name="close" />
      </button>
      {menu && (
        <PopupMenu
          label={name}
          {...menu}
          onClose={() => setMenu(null)}
          choices={[
            { name: 'Tag It', run: () => tagFound(app, session, isIt) },
            // Something that's on your list is in a category already.
            ...(item === null
              ? [
                  {
                    name: 'Tag It As',
                    choices: itemCategories.map(({ id, name, colour }) => ({
                      name, colour, isTicked: id === category, run: () => tagFound(app, session, isIt, id),
                    })),
                  },
                ]
              : []),
            { name: 'Leave It Out', run: leave },
            { name: 'Go to It in the Script', separate: true, run: goThere },
          ]}
        />
      )}
    </li>
  );
}

/** What a scene mentions that isn't tagged yet, ready to click. */
export function FoundInScene({ app, session, scene }: PartProps & { scene: Scene }) {
  const here = useThings(session).filter(({ places }) => places.some((place) => place.scene === scene.id));
  if (here.length === 0) return null;
  // One or two more take no more room than saying there are more.
  const shown = here.length > most + 2 ? here.slice(0, most) : here;
  return (
    <div className="chips" role="group" aria-label="Not tagged yet">
      {shown.map(({ key, name, places }) => (
        <button
          key={key}
          className="chip faint with-dot"
          aria-label={`Tag ${name}`}
          {...tip(places.length > 1 ? `Tag it, in all ${places.length} places` : 'Tag it', 'The script mentions it, and it isn’t on your list yet.')}
          onClick={() => tagFound(app, session, (thing) => thing.key === key)}
        >
          <Icon name="add" />
          {name}
        </button>
      ))}
      {shown.length < here.length && (
        <button className="link" onClick={() => app.inspect({ kind: 'auto-tag' })}>
          {here.length - shown.length} More…
        </button>
      )}
    </div>
  );
}
