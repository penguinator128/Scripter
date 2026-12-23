import { useDeferredValue, useMemo } from 'react';
import { formatEighths } from '../../shared/script/layout';
import { count, type Scene } from '../../shared/script/scenes';
import { type Appearance, track } from '../../shared/script/tracker';
import type { App } from '../app';
import type { Session } from '../session';
import { useStore } from '../store';
import { formatCount } from './format';

/** The whole script at a glance: how long it is, who's in it, and where. */
export function TrackerPanel({ app, session }: { app: App; session: Session }) {
  const { doc, scenes, layout } = useDeferredValue(useStore(session.editor.snapshot));
  const { characters, locations } = useMemo(() => track(doc, scenes), [doc, scenes]);
  const { words } = useMemo(() => count(doc), [doc]);
  const kept = scenes.filter(({ omitted }) => !omitted);
  const longest = kept.reduce<Scene | null>((best, scene) => {
    const eighths = (one: Scene | null) => (one && layout.scenes.get(one.id)?.eighths) || 0;
    return eighths(scene) > eighths(best) ? scene : best;
  }, null);

  const list = (title: string, appearances: Appearance[], empty: string) => (
    <section>
      <h4>
        {title} <span className="quiet">{appearances.length || ''}</span>
      </h4>
      {appearances.length === 0 && <p className="quiet">{empty}</p>}
      <ul className="tracker-list">
        {appearances.map(({ name, scenes: here, mentioned, speeches }) => (
          <li key={name}>
            <span>{name}</span>
            <small className="quiet">
              {formatCount(here.length, 'scene')}
              {speeches > 0 && `, ${formatCount(speeches, 'speech', 'speeches')}`}
            </small>
            <span className="chips">
              {[...here, ...mentioned]
                .sort((a, b) => a.from - b.from)
                .map((scene) => (
                  <button
                    key={scene.id}
                    className={mentioned.includes(scene) ? 'chip faint' : 'chip'}
                    data-tip={`${scene.heading}${mentioned.includes(scene) ? ' (named in the action)' : ''}`}
                    aria-label={`Scene ${scene.number}, ${scene.heading}`}
                    onClick={() => app.goToScene(scene.id)}
                  >
                    {scene.number}
                  </button>
                ))}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );

  return (
    <div className="details tracker">
      <dl>
        <div>
          <dt>Pages</dt>
          <dd>{layout.pageCount}</dd>
        </div>
        <div>
          <dt>Scenes</dt>
          <dd>{kept.length}</dd>
        </div>
        <div>
          <dt>Words</dt>
          <dd>{words.toLocaleString('en-AU')}</dd>
        </div>
      </dl>
      {longest && kept.length > 1 && (
        <p className="quiet">
          Longest scene: {longest.number}, {formatEighths(layout.scenes.get(longest.id)!.eighths)} pages
        </p>
      )}
      {list('Characters', characters, 'Anyone who speaks is listed here, with the scenes they’re in.')}
      {list('Locations', locations, 'The places in your scene headings are listed here.')}
    </div>
  );
}
