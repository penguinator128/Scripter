import { type ReactNode, useEffect, useRef, useState } from 'react';
import { type CrewMember, crewRoles, type FilmDetails, filmStatuses } from '../../shared/film/details';
import type { Reference, ScriptEntry, Sight } from '../../shared/film/film';
import { type Draft, draftsOf, firstDraft, lastDraft, scriptsElsewhere, sightKey, sightOf } from '../../shared/film/sights';
import { pinnedFirst } from '../../shared/film/summary';
import { newId } from '../../shared/id';
import { paperColours } from '../../shared/script/paper-colours';
import type { App } from '../app';
import { device } from '../device';
import { pictureUrl } from '../pictures';
import type { Session } from '../session';
import { useStore } from '../store';
import { readPicture, unreadable } from '../title-art';
import { CommandButton, commandTip, tip } from './controls';
import { FilmDrive } from './DriveParts';
import { formatCount, formatDate, formatWhen } from './format';
import { Icon } from './Icon';
import { PhoneMenu } from './MenuBar';
import { type MenuChoice, PopupMenu } from './PopupMenu';
import { TextBox } from './TextBox';
import { BackButton, SaveState } from './TopBar';

type Props = { app: App; session: Session };

/** A film's own page: what it's about, its scripts, and everything kept with them. */
export function FilmPage({ app, session }: Props) {
  const editor = useStore(session.editing);
  const { settings } = useStore(editor.snapshot);
  const { details } = settings;
  const { isPhone } = useStore(device);
  const isBlank = editor.doc.textContent === '';
  const text = (label: string, name: 'logline' | 'synopsis' | 'description' | 'notes' | 'genre' | 'length' | 'status') => ({
    label,
    value: details[name],
    session,
    onChange: (value: string) => session.changeDetails({ [name]: value }),
  });

  return (
    <div className="film-page">
      <header className="title-row">
        <BackButton app={app} label="Home" command="home" />
        <SaveState app={app} session={session} />
        <FilmDrive app={app} session={session} />
        <span className="spring" />
        <CommandButton app={app} command="settings" />
        {isPhone && <PhoneMenu app={app} />}
      </header>
      <main>
        <div className="film-top">
          <Picture app={app} session={session} details={details} />
          <div>
            <Title app={app} session={session} />
            <TextBox {...text('Logline', 'logline')} rows={2} placeholder="The film in a sentence or two" />
            <div className="film-start">
              <button className="main" id="start-writing" onClick={() => app.showScript()}>
                <Icon name="pencil" />
                {isBlank ? 'Start Writing' : 'Continue Writing'}
              </button>
              <CommandButton app={app} command="panel-shots">
                Shot List
              </CommandButton>
              <CommandButton app={app} command="panel-storyboard">
                Storyboard
              </CommandButton>
              <CommandButton app={app} command="panel-characters">
                Characters
              </CommandButton>
              <CommandButton app={app} command="panel-elements">
                Elements
              </CommandButton>
              <CommandButton app={app} command="panel-board">
                Node Board
              </CommandButton>
              <CommandButton app={app} command="panel-outline">
                Outline
              </CommandButton>
              <CommandButton app={app} command="side-by-side">
                Side by Side
              </CommandButton>
            </div>
          </div>
        </div>

        <div className="film-columns">
          <div>
            <Scripts app={app} session={session} />
            <Drafts app={app} session={session} />
            <References app={app} session={session} />
            <section aria-label="About the film">
              <TextBox {...text('Synopsis', 'synopsis')} rows={6} />
              <TextBox {...text('Description', 'description')} rows={4} />
              <TextBox {...text('Notes', 'notes')} rows={5} />
            </section>
          </div>
          <div>
            <section aria-label="Details">
              <h2>Details</h2>
              <TextBox {...text('Status', 'status')} isShort choices={filmStatuses} />
              <TextBox {...text('Genre', 'genre')} isShort />
              <TextBox {...text('Length', 'length')} isShort placeholder="Such as 10 minutes" />
              <label>
                Deadline
                <input
                  type="date"
                  value={details.deadline}
                  onChange={(event) => session.changeDetails({ deadline: event.target.value })}
                />
              </label>
            </section>
            <Crew session={session} crew={details.crew} />
          </div>
        </div>
      </main>
    </div>
  );
}

/** The title is the film's name everywhere, and its file's name too. */
function Title({ app, session }: Props) {
  const name = useStore(session.name);
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => {
    field.current!.value = name;
  }, [name]);
  // A film you've just made is ready for its title.
  useEffect(() => {
    if (session.isEmpty && /^Untitled( \d+)?$/.test(name)) field.current!.select();
  }, []);
  return (
    <input
      ref={field}
      type="text"
      className="film-title"
      aria-label="Title"
      defaultValue={name}
      onBlur={(event) => {
        const typed = event.target.value.trim();
        if (!typed) event.target.value = session.name.value;
        else void app.rename(typed).then(() => field.current && (field.current.value = session.name.value));
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') event.currentTarget.value = session.name.value;
        else if (event.key !== 'Enter') return;
        event.preventDefault();
        // On to the next thing you'd do, so Enter twice starts writing.
        document.getElementById('start-writing')?.focus();
      }}
    />
  );
}

/** How wide a film's picture is kept: once for its own page, and once for the first screen. */
const pictureWidths = { full: 1600, small: 480 };

function Picture({ app, session, details }: Props & { details: FilmDetails }) {
  const file = useRef<HTMLInputElement>(null);
  const [isOver, setIsOver] = useState(false);
  const use = async (chosen: File | undefined) => {
    if (!chosen) return;
    const [picture, smallPicture] = await Promise.all([
      readPicture(chosen, pictureWidths.full),
      readPicture(chosen, pictureWidths.small),
    ]);
    if (picture && smallPicture) session.changeDetails({ picture, smallPicture });
    else app.say(unreadable);
  };
  return (
    <div className={isOver ? 'film-picture over' : 'film-picture'}>
      <button
        aria-label={details.picture ? 'Change the picture' : 'Add a picture'}
        onClick={() => file.current!.click()}
        onDragOver={(event) => {
          event.preventDefault();
          setIsOver(true);
        }}
        onDragLeave={() => setIsOver(false)}
        onDrop={(event) => {
          event.preventDefault();
          setIsOver(false);
          void use(event.dataTransfer.files[0]);
        }}
        {...tip(details.picture ? 'Change the picture' : 'Add a picture', 'Choose one, or drop it here')}
      >
        {details.picture ? (
          <img src={pictureUrl(details.picture)} alt="" draggable={false} />
        ) : (
          <>
            <Icon name="picture" />
            Add a Picture
          </>
        )}
      </button>
      {details.picture && (
        <button
          className="tiny"
          aria-label="Take out the picture"
          onClick={() => session.changeDetails({ picture: null, smallPicture: null })}
          {...tip('Take out the picture')}
        >
          <Icon name="close" />
        </button>
      )}
      <input
        ref={file}
        type="file"
        accept="image/*"
        aria-label="Picture"
        hidden
        onChange={(event) => {
          void use(event.target.files?.[0]);
          event.target.value = '';
        }}
      />
    </div>
  );
}

/** One line in a list, with a menu of what you can do with it. */
function Row(props: { name: string; onOpen?: () => void; choices: MenuChoice[]; children: ReactNode }) {
  const { name, onOpen, choices, children } = props;
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  return (
    <li
      onContextMenu={(event) => {
        event.preventDefault();
        if (choices.length > 0) setMenu({ x: event.clientX, y: event.clientY });
      }}
    >
      {onOpen ? (
        <button className="film-row" onClick={onOpen}>
          {children}
        </button>
      ) : (
        <div className="film-row">{children}</div>
      )}
      {choices.length > 0 && (
        <button
          className="tiny"
          aria-label={`More for ${name}`}
          aria-haspopup="menu"
          aria-expanded={menu !== null}
          onClick={(event) => {
            const { left, bottom } = event.currentTarget.getBoundingClientRect();
            setMenu({ x: left, y: bottom + 2 });
          }}
        >
          <Icon name="more" />
        </button>
      )}
      {menu && <PopupMenu label={name} {...menu} choices={choices} onClose={() => setMenu(null)} />}
    </li>
  );
}

const beside = (app: App, sight: Sight): MenuChoice => ({
  name: 'Side by Side…',
  run: () => app.dialog.set({ kind: 'side-by-side', first: sight }),
});

const compare = (app: App, older: Sight, newer: Sight): MenuChoice => ({
  name: 'Compare Changes',
  run: () => app.compare(older, newer),
});

function Scripts({ app, session }: Props) {
  const { scripts } = useStore(session.index);
  const { layout } = useStore(useStore(session.editing).snapshot);
  const row = (script: ScriptEntry) => {
    const { id, name, isPinned, editedAt } = script;
    // The one that's open is counted as you write. The others were counted when they were saved.
    const pages = id === session.script ? layout.pageCount : script.pages;
    const choices: MenuChoice[] = [
      { name: 'Open', run: () => app.showScript(id) },
      { name: isPinned ? 'Unpin' : 'Pin to Top', run: () => session.changeScript(id, { isPinned: !isPinned }) },
      { name: 'Rename…', separate: true, run: () => void app.renameScript(id) },
      { name: 'Duplicate', run: () => session.duplicateScript(id) },
      beside(app, { kind: 'script', id }),
      { name: 'Export…', run: () => app.showScript(id) && app.run('export-pdf', 'button') },
      ...(scripts.length > 1 ? [{ name: 'Delete', separate: true, run: () => void app.deleteScript(id) }] : []),
    ];
    return (
      <Row key={id} name={name} onOpen={() => app.showScript(id)} choices={choices}>
        <Icon name={isPinned ? 'pin' : 'page'} />
        <b>{name}</b>
        <small>{formatCount(pages, 'page')}</small>
        <small>{editedAt > 0 && formatWhen(editedAt)}</small>
      </Row>
    );
  };
  return (
    <section aria-label="Scripts">
      <header>
        <h2>Scripts</h2>
        <span className="spring" />
        <button onClick={() => app.run('new-script', 'button')} {...commandTip(app, 'new-script')}>
          New Script
        </button>
        <button onClick={() => void app.importScript('script')} {...tip('Import a script', 'Adds one from another app to this film: a PDF, a Word document, plain text, Final Draft or Fountain')}>
          Import…
        </button>
      </header>
      <ul className="film-list">{pinnedFirst(scripts).map(row)}</ul>
    </section>
  );
}

/** Every coloured revision, with the drafts that were kept along the way. */
function Drafts({ app, session }: Props) {
  const index = useStore(session.index);
  const drafts = pinnedFirst(index.scripts).flatMap((script) => draftsOf(index, script));
  const row = (draft: Draft) => {
    const { script, revision, version, isNow } = draft;
    const name = revision?.name ?? firstDraft;
    const sight = sightOf(draft);
    const from = index.scripts.length > 1 && script.name;
    const date = revision?.date ?? (version && formatDate(new Date(version.savedAt)));
    const now: Sight = { kind: 'script', id: script.id };
    // A kept draft is compared with what you're writing now. That's compared with the last one that was kept.
    const last = lastDraft(index, script.id);
    const comparing = isNow ? last && compare(app, last, now) : sight && compare(app, sight, now);
    return (
      <Row
        key={`${script.id} ${revision?.id}`}
        name={name}
        onOpen={sight ? () => (isNow ? app.showScript(script.id) : app.openSideBySide({ kind: 'script', id: script.id }, sight)) : undefined}
        choices={[sight && beside(app, sight), comparing].filter((choice) => choice !== null)}
      >
        <svg className="paper-colour" aria-hidden="true">
          <rect width="100%" height="100%" fill={revision ? paperColours[revision.colour] : '#fff'} />
        </svg>
        <b>{name}</b>
        <small>
          {[from, isNow && 'What you’re writing now', !sight && 'From before copies were kept'].filter(Boolean).join(' · ')}
        </small>
        <small>{date}</small>
      </Row>
    );
  };
  return (
    <section aria-label="Revisions">
      <header>
        <h2>Revisions</h2>
      </header>
      {drafts.length === 0 && (
        <p className="quiet">
          Start a coloured revision in the script’s Revisions panel, and every draft is kept here to look back at.
        </p>
      )}
      <ul className="film-list">{drafts.map(row)}</ul>
    </section>
  );
}

/** Scripts to look at while you write: ones from other apps, and your other films. */
function References({ app, session }: Props) {
  const { references } = useStore(session.index);
  const films = useStore(app.home)?.films ?? [];
  const elsewhere = scriptsElsewhere(films, session.id);
  const open = (sight: Sight) => app.openSideBySide({ kind: 'script', id: session.script }, sight);
  const rename = async ({ id, name }: Reference) => {
    const typed = await app.askFor({ title: 'Rename Reference', label: 'Name', value: name, button: 'Rename' });
    if (typed) session.renameReference(id, typed);
  };
  return (
    <details className="film-references">
      <summary>
        <h2>Reference Scripts</h2>
        <small>{references.length + elsewhere.length || ''}</small>
      </summary>
      <header>
        <h3>Imported</h3>
        <span className="spring" />
        <button onClick={() => void app.importScript('reference')}>Import a Reference…</button>
      </header>
      {references.length === 0 && (
        <p className="quiet">Import a script you love, to read beside yours. PDFs, Word documents and plain text work too. It’s kept with this film.</p>
      )}
      <ul className="film-list">
        {references.map((reference) => {
          const { id, name, addedAt, kind } = reference;
          const sight: Sight = { kind: 'reference', id };
          const remove = () => {
            app.say(`Took out “${name}”.`, { name: 'Undo', run: session.removeReference(id) });
          };
          return (
            <Row
              key={id}
              name={name}
              onOpen={() => open(sight)}
              choices={[
                beside(app, sight),
                compare(app, sight, { kind: 'script', id: session.script }),
                ...(kind === 'pdf' ? [{ name: 'Turn into a Script…', run: () => void app.turnIntoScript(id) }] : []),
                { name: 'Rename…', separate: true, run: () => void rename(reference) },
                { name: 'Take Out', run: remove },
              ]}
            >
              <Icon name="lock" />
              <b>{name}</b>
              <small>{kind === 'pdf' ? 'PDF, read only' : 'Read only'}</small>
              <small>{formatWhen(addedAt)}</small>
            </Row>
          );
        })}
      </ul>
      <header>
        <h3>Made in Scripter</h3>
      </header>
      {elsewhere.length === 0 && <p className="quiet">Scripts from your other films will be here.</p>}
      <ul className="film-list">
        {elsewhere.map(({ sight, name }) => (
          <Row key={sightKey(sight)} name={name} onOpen={() => open(sight)} choices={[beside(app, sight)]}>
            <Icon name="film" />
            <b>{name}</b>
            <small>Read only here</small>
          </Row>
        ))}
      </ul>
    </details>
  );
}

function Crew({ session, crew }: { session: Session; crew: CrewMember[] }) {
  const change = (id: string, part: Partial<CrewMember>) =>
    session.changeDetails((now) => ({ crew: now.crew.map((one) => (one.id === id ? { ...one, ...part } : one)) }));
  const box = ({ id, ...one }: CrewMember, label: string, name: 'role' | 'name' | 'contact', choices?: string[]) => (
    <TextBox
      label={label}
      isShort
      isBare
      choices={choices}
      value={one[name]}
      session={session}
      onChange={(value) => change(id, { [name]: value })}
    />
  );
  return (
    <section aria-label="Crew">
      <header>
        <h2>Crew</h2>
        <span className="spring" />
        <button
          onClick={() =>
            session.changeDetails((now) => ({ crew: [...now.crew, { id: newId(), role: '', name: '', contact: '' }] }))
          }
        >
          Add Someone
        </button>
      </header>
      {crew.length === 0 && <p className="quiet">Who’s making it with you, and how to reach them.</p>}
      <ul className="film-crew">
        {crew.map((one) => (
          <li key={one.id}>
            {box(one, 'Name', 'name')}
            {box(one, 'Job', 'role', crewRoles)}
            {box(one, 'Contact', 'contact')}
            <button
              className="tiny"
              aria-label={`Take out ${one.name || 'this person'}`}
              onClick={() => session.changeDetails((now) => ({ crew: now.crew.filter(({ id }) => id !== one.id) }))}
              {...tip('Take out')}
            >
              <Icon name="close" />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
