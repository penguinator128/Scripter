import type { Node } from 'prosemirror-model';
import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import type { Sight } from '../../shared/film/film';
import { type SightGroup, sightGroups, sightKey } from '../../shared/film/sights';
import type { App } from '../app';
import type { Session } from '../session';
import { useStore } from '../store';
import { tip } from './controls';
import { Icon } from './Icon';
import { ReadingPage } from './ReadingPage';

type Props = { app: App; session: Session };

/** Everything that can be read beside the script. */
export function useSights({ app, session }: Props): SightGroup[] {
  const index = useStore(session.index);
  const home = useStore(app.home);
  return useMemo(() => sightGroups(index, home?.films ?? []), [index, home]);
}

/** Another script, an older draft or a reference, to read next to yours. */
export function BesidePanel({ app, session }: Props) {
  const { beside } = useStore(session.index);
  const groups = useSights({ app, session });
  if (beside.length === 0) {
    return (
      <div className="beside-start">
        <p className="quiet">Read another script, an older draft or a reference here, next to yours.</p>
        <SightMenu label="What to read" groups={groups} sight={null} onChoose={(sight) => session.showBeside([sight])} />
        <button onClick={() => void app.importScript('reference')}>Import a Reference…</button>
      </div>
    );
  }
  return (
    <div className="beside">
      {beside.map((sight, index) => (
        <Side
          key={index}
          app={app}
          session={session}
          sight={sight}
          groups={groups}
          onChoose={(next) => session.showBeside(beside.with(index, next))}
          onClose={beside.length > 1 ? () => session.showBeside(beside.toSpliced(index, 1)) : undefined}
        />
      ))}
    </div>
  );
}

function Side(props: Props & {
  sight: Sight;
  groups: SightGroup[];
  onChoose: (sight: Sight) => void;
  onClose?: () => void;
}) {
  const { app, session, sight, groups, onChoose, onClose } = props;
  const name = groups.flatMap(({ choices }) => choices).find((choice) => sightKey(choice.sight) === sightKey(sight))?.name;
  const isMine = sight.kind === 'script';
  const isOpen = isMine && sight.id === session.script;
  return (
    <section aria-label={name ?? 'Side by Side'}>
      <header>
        <SightMenu label="What to read" groups={groups} sight={sight} onChoose={onChoose} />
        <span className="quiet" {...tip('Read only', 'It can’t be changed here, so nothing happens to it by accident.')}>
          <Icon name="lock" />
          Read only
        </span>
        <span className="spring" />
        {isMine && !isOpen && (
          <button
            onClick={() => app.openSideBySide({ kind: 'script', id: session.script }, sight, sight)}
            {...tip('Write in This One', 'Swaps the two, so this is the one you can change')}
          >
            Write in This One
          </button>
        )}
        {onClose && (
          <button className="tiny" aria-label="Close this side" onClick={onClose} {...tip('Close this side')}>
            <Icon name="close" />
          </button>
        )}
      </header>
      {isOpen ? (
        <OpenScript app={app} session={session} label={name ?? ''} />
      ) : (
        <Kept key={sightKey(sight)} app={app} sight={sight} label={name ?? ''} />
      )}
    </section>
  );
}

/** The script you're writing, seen twice, so you can look back at an earlier page. */
function OpenScript({ app, session, label }: Props & { label: string }) {
  const { doc } = useStore(session.editor.snapshot);
  return <ReadingPage app={app} doc={useDeferredValue(doc)} label={label} />;
}

function Kept({ app, sight, label }: { app: App; sight: Sight; label: string }) {
  const [found, setFound] = useState<{ doc?: Node; message?: string }>({});
  useEffect(() => {
    let isWanted = true;
    void app.read(sight).then((next) => isWanted && setFound(next.kind === 'read' ? { doc: next.doc } : next));
    return () => {
      isWanted = false;
    };
  }, []);
  if (found.message) return <p className="beside-start quiet">{found.message}</p>;
  return found.doc ? <ReadingPage app={app} doc={found.doc} label={label} /> : null;
}

/** Chooses something to read, sorted into groups. */
export function SightMenu(props: {
  label: string;
  groups: SightGroup[];
  sight: Sight | null;
  onChoose: (sight: Sight) => void;
}) {
  const { label, groups, sight, onChoose } = props;
  const all = groups.flatMap(({ choices }) => choices);
  const chosen = sight ? sightKey(sight) : '';
  const isThere = all.some((choice) => sightKey(choice.sight) === chosen);
  return (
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
  );
}
