import { productName } from '../../../package.json';
import type { App } from '../app';
import { useStore } from '../store';
import { formatDay } from './format';

export function HomeScreen({ app }: { app: App }) {
  const home = useStore(app.home);
  const { version, advice } = app.info;
  if (!home) return null;
  return (
    <main className="home">
      <h1>{productName}</h1>
      {advice && <p className="advice">{advice}</p>}

      {home.recoverable.length > 0 && (
        <section className="advice" aria-label="Unsaved work">
          <h2>Unsaved work was found</h2>
          <p>The app closed before this was saved as a file. Open it to carry on.</p>
          {home.recoverable.map((copy) => (
            <button key={copy.key} onClick={() => void app.open({ from: 'recovery', key: copy.key })}>
              Recover “{copy.projectName}” from {formatDay(copy.savedAt)}
            </button>
          ))}
        </section>
      )}

      <div className="buttons">
        <button className="main" onClick={() => app.run('new', 'button')} title="Start a new script">
          New Script
        </button>
        <button onClick={() => app.run('open', 'button')} title="Open a project from your computer">
          Open…
        </button>
        <button onClick={() => app.run('import', 'button')} title="Bring in a script from Final Draft or a Fountain app">
          Import…
        </button>
      </div>

      <section>
        <h2>Recent</h2>
        {home.recent.length === 0 && <p>Projects you open or save will be listed here.</p>}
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
      <p className="version">Version {version}</p>
    </main>
  );
}
