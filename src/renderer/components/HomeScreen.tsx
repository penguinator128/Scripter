import { productName } from '../../../package.json';
import { isWebsite } from '../../shared/platform';
import type { App } from '../app';
import { useStore } from '../store';
import { CommandButton, commandTip } from './controls';
import { formatDay } from './format';

export function HomeScreen({ app }: { app: App }) {
  const home = useStore(app.home);
  const interrupted = useStore(app.interrupted);
  const { version, advice } = app.info;
  if (!home) return null;
  return (
    <main className="home">
      <header>
        <h1>{productName}</h1>
        <CommandButton app={app} command="settings">
          Settings
        </CommandButton>
      </header>
      {advice && <p className="advice">{advice}</p>}

      {interrupted && (
        <section className="advice" aria-label="Where you were">
          <h2>{productName} stopped suddenly</h2>
          <p>“{interrupted}” was open at the time. Your words were kept safe as you typed.</p>
          <button onClick={() => void app.open({ from: 'interrupted' })}>Open “{interrupted}”</button>
        </section>
      )}

      {home.recoverable.length > 0 && !interrupted && (
        <section className="advice" aria-label="Kept safe">
          <h2>Some work was kept safe for you</h2>
          <p>It didn’t reach its own file, so here it is. Open it to carry on.</p>
          {home.recoverable.map((copy) => (
            <button key={copy.key} onClick={() => void app.open({ from: 'recovery', key: copy.key })}>
              Open “{copy.projectName}” from {formatDay(copy.savedAt)}
            </button>
          ))}
        </section>
      )}

      <div className="buttons">
        <button className="main" onClick={() => app.run('new', 'button')} {...commandTip(app, 'new')}>
          New Script
        </button>
        <button onClick={() => app.run('open', 'button')} {...commandTip(app, 'open')}>
          Open…
        </button>
        <button onClick={() => app.run('import', 'button')} {...commandTip(app, 'import')}>
          Import…
        </button>
      </div>

      {isWebsite && (
        <p>
          Your films are saved in this browser, on this device only. Clearing your browser’s data would delete them, and
          some browsers do that by themselves if you don’t visit for a while. Download a copy now and then to keep them
          safe.
        </p>
      )}

      <section>
        <h2>Recent</h2>
        {home.recent.length === 0 && <p>Your projects will be listed here.</p>}
        <ul className="recent">
          {home.recent.map(({ name, folder }, index) => (
            <li key={`${folder}/${name}/${index}`}>
              <button onClick={() => void app.open({ from: 'recent', index })}>
                <span>{name}</span>
                <small>{folder}</small>
              </button>
            </li>
          ))}
        </ul>
      </section>
      <p className="version">
        Version {version} ·{' '}
        <button className="link" onClick={() => app.run('restore-backup', 'button')}>
          Backups of your films
        </button>
      </p>
    </main>
  );
}
