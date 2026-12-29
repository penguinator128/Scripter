import { useMemo } from 'react';
import type { Sight } from '../../shared/film/film';
import { type SightGroup, sightGroups, sightKey } from '../../shared/film/sights';
import type { App } from '../app';
import type { Session } from '../session';
import { useStore } from '../store';
import { tip } from './controls';
import { Icon } from './Icon';

/** Everything that can be read beside the script. */
export function useSights({ app, session }: { app: App; session: Session }): SightGroup[] {
  const index = useStore(session.index);
  const home = useStore(app.home);
  return useMemo(() => sightGroups(index, home?.films ?? []), [index, home]);
}

/** Chooses something to read, sorted into groups, or brings in a file from another app to read. */
export function SightMenu(props: {
  app: App;
  label: string;
  groups: SightGroup[];
  sight: Sight | null;
  onChoose: (sight: Sight) => void;
}) {
  const { app, label, groups, sight, onChoose } = props;
  const all = groups.flatMap(({ choices }) => choices);
  const chosen = sight ? sightKey(sight) : '';
  const isThere = all.some((choice) => sightKey(choice.sight) === chosen);
  return (
    <span className="sight-menu">
      <select
        aria-label={label}
        value={chosen}
        onChange={(event) => {
          const choice = all.find((one) => sightKey(one.sight) === event.target.value);
          if (choice) onChoose(choice.sight);
        }}
      >
        {!isThere && <option value={chosen}>{sight ? 'Not here any more' : 'Choose…'}</option>}
        {groups.map(({ name, choices }) => (
          <optgroup key={name} label={name}>
            {choices.map((choice) => (
              <option key={sightKey(choice.sight)} value={sightKey(choice.sight)}>
                {choice.name}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
      <button
        type="button"
        className="tiny"
        aria-label="Import a file to read"
        onClick={() => void app.importScript('reference', onChoose)}
        {...tip('Import a file to read', 'A PDF, a Word document, plain text, Final Draft or Fountain. It’s kept with this film.')}
      >
        <Icon name="import" />
      </button>
    </span>
  );
}
