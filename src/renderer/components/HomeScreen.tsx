import { type MouseEvent, useEffect, useMemo, useRef, useState } from 'react';
import { productName } from '../../../package.json';
import type { FilmCard } from '../../shared/bridge';
import { type FilmOrder, filmOrders, pagesOf, sortFilms } from '../../shared/film/summary';
import { isWebsite } from '../../shared/platform';
import type { App } from '../app';
import { device } from '../device';
import { useStore } from '../store';
import { CommandButton, commandTip, tip } from './controls';
import { CardDrive, FilmsElsewhere, FilmsToSort, HomeDrive, keepChoice, useDrive } from './DriveParts';
import { formatCount, formatDay, formatDeadline, formatWhen } from './format';
import { Icon } from './Icon';
import { PhoneMenu } from './MenuBar';
import { type MenuChoice, PopupMenu } from './PopupMenu';

type Point = { x: number; y: number };

/** The first screen: every film you've made, and the ways to start another. */
export function HomeScreen({ app }: { app: App }) {
  const home = useStore(app.home);
  const { filmOrder, filmView, pinnedFilms, archivedFilms } = useStore(app.preferences);
  const [search, setSearch] = useState('');
  const { version, advice, isNewVersion } = app.info;
  const { isPhone } = useStore(device);
  const isInDrive = Boolean(useDrive(app)?.account);

  const { pinned, others, archived, latest } = useMemo(() => {
    const films = home?.films ?? [];
    const found = sortFilms(films, search, filmOrder);
    const isArchived = ({ id }: FilmCard) => archivedFilms.includes(id);
    const isPinned = ({ id }: FilmCard) => pinnedFilms.includes(id);
    const current = found.filter((film) => !isArchived(film));
    return {
      pinned: current.filter(isPinned),
      others: current.filter((film) => !isPinned(film)),
      archived: found.filter(isArchived),
      latest: sortFilms(films, '', 'edited').find((film) => !isArchived(film)),
    };
  }, [home, search, filmOrder, pinnedFilms, archivedFilms]);

  const list = (films: FilmCard[]) => (
    <ul className={filmView === 'cards' ? 'film-cards' : 'film-rows'}>
      {films.map((film) => (
        <Film key={film.key} app={app} film={film} />
      ))}
    </ul>
  );
  const isAnyFound = pinned.length + others.length > 0;

  return (
    <main className="home">
      <div className="home-page">
        <header>
          <h1>{productName}</h1>
          <span className="quiet">Version {version}</span>
          <span className="spring" />
          <HomeDrive app={app} />
          <CommandButton app={app} command="settings">
            {isPhone ? null : 'Settings'}
          </CommandButton>
          {isPhone && <PhoneMenu app={app} />}
        </header>
        {advice && <p className="advice">{advice}</p>}
        <NewVersion app={app} />
        <KeptSafe app={app} />
        <FilmsToSort app={app} />

        <div className="home-start">
          <button className="main" onClick={() => app.run('new', 'button')} {...commandTip(app, 'new')}>
            <Icon name="add" />
            New Film
          </button>
          <button onClick={() => app.run('open', 'button')} {...commandTip(app, 'open')}>
            <Icon name="folder" />
            Open…
          </button>
          <button onClick={() => app.run('import', 'button')} {...commandTip(app, 'import')}>
            <Icon name="import" />
            Import…
          </button>
          <span className="spring" />
          {latest && <ContinueWriting app={app} film={latest} />}
        </div>

        {!home && (
          <p className="quiet">{isNewVersion ? 'Backing up your films before this version starts…' : 'Finding your films…'}</p>
        )}
        {home && home.films.length === 0 && (
          <p className="home-empty">Your films will be here. Start one with New Film, or open one you already have.</p>
        )}
        {home && home.films.length > 0 && (
          <section aria-label="Your films">
            <div className="home-tools">
              <h2>Your Films</h2>
              <span className="spring" />
              <input
                type="search"
                aria-label="Search your films"
                placeholder="Search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
              <select
                aria-label="Sort by"
                value={filmOrder}
                onChange={(event) => app.changePreferences({ filmOrder: event.target.value as FilmOrder })}
              >
                {Object.entries(filmOrders).map(([order, name]) => (
                  <option key={order} value={order}>
                    {name}
                  </option>
                ))}
              </select>
              <span className="group" role="group" aria-label="Show films as">
                {(['cards', 'list'] as const).map((view) => (
                  <button
                    key={view}
                    aria-label={view === 'cards' ? 'Cards' : 'List'}
                    aria-pressed={filmView === view}
                    onClick={() => app.changePreferences({ filmView: view })}
                    {...tip(view === 'cards' ? 'Show as cards' : 'Show as a list')}
                  >
                    <Icon name={view === 'cards' ? 'grid' : 'list'} />
                  </button>
                ))}
              </span>
            </div>
            {pinned.length > 0 && list(pinned)}
            {others.length > 0 && list(others)}
            {!isAnyFound && (
              <p className="quiet">
                {search.trim() ? `Nothing here matches “${search.trim()}”.` : 'All your films are in Archived.'}
              </p>
            )}
            {archived.length > 0 && (
              // Searching looks in here too, so it opens to show what it found.
              <details className="home-archived" open={Boolean(search.trim()) || undefined}>
                <summary>Archived ({archived.length})</summary>
                {list(archived)}
              </details>
            )}
          </section>
        )}
        {home && <FilmsElsewhere app={app} />}
        {home && home.problems.length > 0 && (
          <details className="home-problems">
            <summary>{formatCount(home.problems.length, 'file')} couldn’t be read</summary>
            <ul>
              {home.problems.map(({ name, message }) => (
                <li key={name}>
                  {name}: {message}
                </li>
              ))}
            </ul>
          </details>
        )}

        <footer>
          {isWebsite && isInDrive && (
            <p>
              Your films are saved in this browser, and the ones with a cloud are in your Google Drive as well. Any others
              would go if you cleared your browser’s data, so download a copy of those now and then.
            </p>
          )}
          {isWebsite && !isInDrive && (
            <p>
              Your films are saved in this browser, on this device only. Clearing your browser’s data would delete them,
              and some browsers do that by themselves if you don’t visit for a while. Download a copy now and then to
              keep them safe.
            </p>
          )}
          <button className="link" onClick={() => app.run('restore-backup', 'button')}>
            Backups of your films
          </button>
          {!isWebsite && (
            <button className="link" onClick={() => window.bridge.showFolder('projects')}>
              Open the films folder
            </button>
          )}
          <button className="link" onClick={() => window.bridge.showGuide()}>
            How to use {productName}
          </button>
        </footer>
      </div>
    </main>
  );
}

/** A newer version, until you say "Not Now" to it. */
function NewVersion({ app }: { app: App }) {
  const { newer, step } = useStore(app.updates.state);
  const { updateSeen } = useStore(app.preferences);
  if (!newer || updateSeen === newer.id) return null;
  const isReload = newer.how === 'reload';
  // On the website, there's nothing to do until it's all here.
  if (isReload && step !== 'ready' && step !== 'installing') return null;
  return (
    <section className="advice" aria-label="Update">
      <h2>Update available</h2>
      <p>
        {isReload
          ? 'A newer version is ready. It only takes a moment, and your films stay just as they are.'
          : `${productName} ${newer.version} is out, and you have ${app.info.version}. Your films are backed up before anything changes.`}
      </p>
      <div className="advice-buttons">
        {isReload && (
          <button className="main" disabled={step === 'installing'} onClick={() => void app.updates.install()}>
            Update Now
          </button>
        )}
        <button className={isReload ? undefined : 'main'} onClick={() => app.updates.show()}>
          See What’s New
        </button>
        <button onClick={() => app.changePreferences({ updateSeen: newer.id })}>Not Now</button>
      </div>
    </section>
  );
}

/** Anything that was open when the app stopped, or that never reached its own file. */
function KeptSafe({ app }: { app: App }) {
  const recoverable = useStore(app.home)?.recoverable ?? [];
  const interrupted = useStore(app.interrupted);
  if (interrupted) {
    return (
      <section className="advice" aria-label="Where you were">
        <h2>{productName} stopped suddenly</h2>
        <p>“{interrupted}” was open at the time. Your words were kept safe as you typed.</p>
        <button onClick={() => void app.open({ from: 'interrupted' })}>Open “{interrupted}”</button>
      </section>
    );
  }
  if (recoverable.length === 0) return null;
  return (
    <section className="advice" aria-label="Kept safe">
      <h2>Some work was kept safe for you</h2>
      <p>It didn’t reach its own file, so here it is. Open it to carry on.</p>
      {recoverable.map((copy) => (
        <button key={copy.key} onClick={() => void app.open({ from: 'recovery', key: copy.key })}>
          Open “{copy.projectName}” from {formatDay(copy.savedAt)}
        </button>
      ))}
    </section>
  );
}

/** Goes straight back to the last thing you wrote. */
function ContinueWriting({ app, film }: { app: App; film: FilmCard }) {
  const script = film.scripts.find(({ id }) => id === film.open);
  const name = film.scripts.length > 1 && script ? `${film.name}, ${script.name}` : film.name;
  return (
    <button
      className="home-continue"
      aria-label={`Continue Writing ${name}`}
      onClick={() => void app.continueWriting(film)}
      {...tip('Continue Writing', 'Opens the last thing you wrote, right where you left off')}
    >
      <Icon name="pencil" />
      <span>
        Continue Writing
        <small>{name}</small>
      </span>
    </button>
  );
}

function Film({ app, film }: { app: App; film: FilmCard }) {
  const { pinnedFilms, archivedFilms, filmView } = useStore(app.preferences);
  const [menu, setMenu] = useState<Point | null>(null);
  const { key, id, name, folder, scripts, status, editedAt } = film;
  const isPinned = pinnedFilms.includes(id);
  const isArchived = archivedFilms.includes(id);
  const pages = formatCount(pagesOf(film), 'page');
  const deadline = formatDeadline(film.deadline);
  const openMenu = (event: MouseEvent, at: Point) => {
    event.preventDefault();
    setMenu(at);
  };
  const keep = keepChoice(app, film);
  const trouble = app.drive?.filmAt(key);
  const choices: MenuChoice[] = [
    { name: 'Open', run: () => void app.open({ from: 'home', key }) },
    { name: 'Continue Writing', run: () => void app.continueWriting(film) },
    ...(isArchived
      ? []
      : [{ name: isPinned ? 'Unpin' : 'Pin to Top', separate: true, run: () => app.switchFilm('pinnedFilms', film) }]),
    ...(trouble?.trouble ? [{ name: 'Choose What to Do…', separate: true, run: () => void app.drive!.choose([trouble]) }] : []),
    { name: 'Rename…', separate: isArchived, run: () => void app.renameFilm(film) },
    { name: 'Duplicate', run: () => void app.duplicateFilm(film) },
    ...(isWebsite
      ? []
      : [{ name: app.info.isMac ? 'Show in Finder' : 'Show in File Explorer', run: () => window.bridge.showFilm(key) }]),
    ...(keep ? [keep] : []),
    { name: isArchived ? 'Take Out of Archived' : 'Archive', separate: true, run: () => app.switchFilm('archivedFilms', film) },
    { name: 'Delete…', run: () => void app.deleteFilm(film) },
  ];

  return (
    <li onContextMenu={(event) => openMenu(event, { x: event.clientX, y: event.clientY })}>
      <button className="film" onClick={() => void app.open({ from: 'home', key })}>
        <Picture film={film} />
        <span className="film-words">
          <b>
            {isPinned && !isArchived && <Icon name="pin" />}
            <span>{name}</span>
          </b>
          <small>
            {[scripts.length > 1 && formatCount(scripts.length, 'script'), pages].filter(Boolean).join(' · ')}
          </small>
          <small>
            {formatWhen(editedAt)}
            <CardDrive app={app} filmKey={key} />
          </small>
          {(status || deadline || (folder && filmView === 'list')) && (
            <small>{[status, deadline, filmView === 'list' && folder].filter(Boolean).join(' · ')}</small>
          )}
        </span>
      </button>
      <button
        className="tiny film-more"
        aria-label={`More for ${name}`}
        aria-haspopup="menu"
        aria-expanded={menu !== null}
        onClick={(event) => {
          const { left, bottom } = event.currentTarget.getBoundingClientRect();
          openMenu(event, { x: left, y: bottom + 2 });
        }}
      >
        <Icon name="more" />
      </button>
      {menu && <PopupMenu label={name} {...menu} choices={choices} onClose={() => setMenu(null)} />}
    </li>
  );
}

/** A film's picture, or a plain tile until it has one. */
function Picture({ film: { picture } }: { film: FilmCard }) {
  const image = useRef<HTMLImageElement>(null);
  useEffect(() => {
    if (!picture) return;
    const address = URL.createObjectURL(new Blob([picture as Uint8Array<ArrayBuffer>], { type: 'image/jpeg' }));
    image.current!.src = address;
    return () => URL.revokeObjectURL(address);
  }, [picture]);
  return (
    <span className="film-tile">{picture ? <img ref={image} alt="" draggable={false} /> : <Icon name="film" />}</span>
  );
}
