import type { ReactNode } from 'react';
import type { App } from '../../app';
import { useStore } from '../../store';
import { Icon } from '../Icon';

/** Part of the Inspector. It can be folded away, and stays that way until you open it again. */
export function Section({ app, name, title, children }: { app: App; name: string; title: string; children: ReactNode }) {
  const { folded } = useStore(app.preferences);
  const isFolded = folded.includes(name);
  const fold = () =>
    app.changePreferences({ folded: isFolded ? folded.filter((one) => one !== name) : [...folded, name] });
  return (
    <section className="inspector-part" aria-label={title}>
      <h4>
        <button className="fold" aria-expanded={!isFolded} onClick={fold}>
          <Icon name="collapse" />
          {title}
        </button>
      </h4>
      {!isFolded && <div className="details">{children}</div>}
    </section>
  );
}

/** Short facts, side by side. Ones with nothing to say are left out. */
export function Facts({ facts }: { facts: [string, ReactNode][] }) {
  return (
    <dl className="facts">
      {facts.map(
        ([name, value]) =>
          value !== null &&
          value !== false &&
          value !== '' && (
            <div key={name}>
              <dt>{name}</dt>
              <dd>{value}</dd>
            </div>
          ),
      )}
    </dl>
  );
}
