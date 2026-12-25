import { useEffect, useMemo, useRef, useState } from 'react';
import { placeWords } from '../../shared/drive/words';
import type { Changed, LookResult } from '../../shared/drive/state';
import { type Difference, filmDifferences, scriptDifferences, scriptsInEither } from '../../shared/film/differences';
import { scriptIn } from '../../shared/film/film';
import { isWebsite } from '../../shared/platform';
import { type ComparedRow, compareScripts, type Comparison } from '../../shared/script/compare';
import { placesOf } from '../../shared/script/compare-view';
import type { App } from '../app';
import { thisDevice, whenWords } from '../drive';
import type { LineMark } from '../editor/script-reader';
import { addPictures, forgetPictures } from '../pictures';
import { ScrollGroup } from '../scroll-together';
import { useStore } from '../store';
import { tip } from './controls';
import { Dialog } from './Dialog';
import { formatCount } from './format';
import { Icon } from './Icon';
import { ReadingPage } from './ReadingPage';

type Both = LookResult & { kind: 'read' };
type Side = 'here' | 'there';

const sideNames: Record<Side, string> = { here: isWebsite ? 'In this browser' : 'On this computer', there: 'In Google Drive' };

/** A film that was changed in two places. It shows both, so you can choose which one to carry on with. */
export function VersionsDialog({ app, film: id, onClose }: { app: App; film: string; onClose: () => void }) {
  const drive = app.drive!;
  const film = useStore(drive.state).films.find((one) => one.id === id);
  const trouble = film?.trouble?.kind === 'conflict' ? film.trouble : null;
  const [both, setBoth] = useState<Both | null>(null);
  const [message, setMessage] = useState('');
  const [isSettling, setIsSettling] = useState(false);

  // They're read again if either of them changes while this is open, so you always choose from what's really there.
  const versions = trouble && `${trouble.version} ${trouble.here.at}`;
  useEffect(() => {
    if (!versions) return;
    let isWanted = true;
    void drive.bridge.look(id).then((next) => {
      if (!isWanted) return;
      if (next.kind === 'problem') return setMessage(next.message);
      addPictures(next.here);
      addPictures(next.there);
      setBoth(next);
    });
    return () => {
      isWanted = false;
    };
  }, [drive, id, versions]);
  // It might have been sorted out on another device meanwhile.
  useEffect(() => {
    if (!trouble && !isSettling) onClose();
  }, [trouble, isSettling]);
  useEffect(
    () => () => {
      if (!app.session.value) forgetPictures();
    },
    [app],
  );
  if (!film || !trouble) return null;

  const settle = async (answer: Side | 'both') => {
    if (!both) return;
    setIsSettling(true);
    setMessage((await drive.settle(film, answer, both.version)) ?? '');
    setIsSettling(false);
  };
  return (
    <Dialog title={`“${film.name}” was changed in two places`} className="versions" onClose={onClose}>
      <p>Both are safe in Backups, so nothing’s lost whichever you choose.</p>
      {message && (
        <p className="warning" role="alert">
          {message}
        </p>
      )}
      <Choices trouble={trouble} isOff={!both || isSettling} onChoose={(side) => void settle(side)} />
      {both ? <Versions key={both.version} app={app} both={both} /> : <p className="quiet versions-wait">{message ? '' : 'Reading both versions…'}</p>}
      <footer>
        <button onClick={onClose}>Decide Later</button>
        <button
          disabled={!both || isSettling}
          onClick={() => void settle('both')}
          {...tip('Keep Both', 'The one from Google Drive becomes a film of its own, next to this one')}
        >
          Keep Both
        </button>
      </footer>
    </Dialog>
  );
}

/** Where and when each one was changed, with a button to carry on with it. */
function Choices({ trouble, isOff, onChoose }: { trouble: { here: Changed; there: Changed }; isOff: boolean; onChoose: (side: Side) => void }) {
  const { here, there } = trouble;
  return (
    <div className="versions-choices">
      {(['here', 'there'] as const).map((side) => {
        const { at, on } = trouble[side];
        const isNewer = here.at !== there.at && at === Math.max(here.at, there.at);
        return (
          <div key={side}>
            <span>
              <b>{sideNames[side]}</b>
              {isNewer && <span className="tag">Newer</span>}
              <small>
                {at > 0 && `Changed ${whenWords(at)}`}
                {at > 0 && side === 'there' && on && ` ${placeWords({ on })}`}
              </small>
            </span>
            <button disabled={isOff} aria-label={`Use the one ${side === 'here' ? `from ${thisDevice}` : 'from Google Drive'}`} onClick={() => onChoose(side)}>
              Use This One
            </button>
          </div>
        );
      })}
    </div>
  );
}

/** The pages of both, scrolling together, with whatever isn't the same pointed out. */
function Versions({ app, both: { here, there } }: { app: App; both: Both }) {
  const scripts = useMemo(() => scriptsInEither(here, there), [here, there]);
  const about = useMemo(() => filmDifferences(here, there), [here, there]);
  const [chosen, setChosen] = useState(() => (scripts.find(({ isDifferent }) => isDifferent) ?? scripts[0]!).id);
  const { isIn, name } = scripts.find(({ id }) => id === chosen)!;
  const docs = useMemo(
    () => ({ here: isIn === 'there' ? null : scriptIn(here, chosen), there: isIn === 'here' ? null : scriptIn(there, chosen) }),
    [here, there, chosen, isIn],
  );
  const comparison = useMemo(() => docs.here && docs.there && compareScripts(docs.here, docs.there), [docs]);
  const inScript = useMemo(() => (docs.here && docs.there ? scriptDifferences(docs.here, docs.there) : []), [docs]);
  const [at, setAt] = useState<number | null>(null);
  const [group] = useState(() => new ScrollGroup());
  const pages = useRef<HTMLDivElement>(null);
  const count = comparison?.changes ?? 0;

  // It starts at the first difference, and both sides go to each one together.
  useEffect(() => setAt(count > 0 ? 0 : null), [comparison]);
  const place = useMemo(() => (comparison && at !== null && at < count ? placesOf(comparison, at) : null), [comparison, at]);
  useEffect(() => {
    if (!place) return;
    const [left, right] = pages.current!.querySelectorAll<HTMLElement>('.desk');
    group.lineUp(() => {
      if (left) goTo(left, place.older[0]);
      if (right) goTo(right, place.newer[0]);
    });
  }, [place, group]);
  const marks = useMemo(() => (comparison ? marksIn(comparison, at) : null), [comparison, at]);

  const step = (by: 1 | -1) => setAt(at === null ? 0 : (at + by + count) % count);
  return (
    <>
      <div className="versions-tools">
        {scripts.length > 1 && (
          <select aria-label="Script" value={chosen} onChange={(event) => setChosen(event.target.value)}>
            {scripts.map((script) => (
              <option key={script.id} value={script.id}>
                {script.name}
                {{ both: script.isDifferent ? '' : ' (the same in both)', here: ` (only ${sideNames.here.toLowerCase()})`, there: ' (only in Google Drive)' }[script.isIn]}
              </option>
            ))}
          </select>
        )}
        {count > 0 ? (
          <span className="steps">
            <button className="tiny" aria-label="Previous difference" onClick={() => step(-1)} {...tip('Previous difference')}>
              <Icon name="back" />
            </button>
            <span role="status">{at === null ? formatCount(count, 'difference') : `Difference ${at + 1} of ${count}`}</span>
            <button className="tiny" aria-label="Next difference" onClick={() => step(1)} {...tip('Next difference')}>
              <Icon name="forward" />
            </button>
          </span>
        ) : (
          comparison && <span className="quiet">The words are the same in both.</span>
        )}
        <Others script={inScript} film={about} />
      </div>
      <div className="versions-pages" ref={pages}>
        {(['here', 'there'] as const).map((side) => (
          <section key={side} aria-label={sideNames[side]}>
            {docs[side] ? (
              <ReadingPage key={chosen} app={app} doc={docs[side]} label={`${name}, ${sideNames[side].toLowerCase()}`} marks={marks?.[side]} group={group} />
            ) : (
              <p className="beside-start quiet">This script isn’t in this version.</p>
            )}
          </section>
        ))}
      </div>
    </>
  );
}

/** What else isn't the same, such as the shot list. */
function Others({ script, film }: { script: Difference[]; film: Difference[] }) {
  const all = [...script, ...film];
  if (all.length === 0) return null;
  return (
    <p className="versions-others">
      Also different:{' '}
      {all.map(({ name, counts }, index) => (
        <span key={name}>
          <b>{name}</b>
          {counts && ` (${counts[0]} here, ${counts[1]} in Google Drive)`}
          {index < all.length - 1 && ', '}
        </span>
      ))}
    </p>
  );
}

/** Scrolls a line to near the top, with enough above it to see where it is. */
function goTo(desk: HTMLElement, line: string | undefined): void {
  const element = line === undefined ? null : desk.querySelector(`[data-id="${CSS.escape(line)}"]`);
  if (element) desk.scrollTop += element.getBoundingClientRect().top - desk.getBoundingClientRect().top - desk.clientHeight * 0.3;
}

/** The lines to point out on each side, with the words that aren't the same. */
function marksIn({ scenes }: Comparison, current: number | null): Record<Side, LineMark[]> {
  const marks: Record<Side, LineMark[]> = { here: [], there: [] };
  const add = (side: Side, pos: number, change: number | null, words: LineMark['words']) =>
    marks[side].push({ pos, className: change !== null && change === current ? 'differs current' : 'differs', words });
  for (const { rows, change, older, newer } of scenes) {
    if (change !== null && older && newer) {
      add('here', older.from, change, []);
      add('there', newer.from, change, []);
    }
    for (const row of rows) if (row.kind !== 'same') add(row.kind === 'removed' ? 'here' : 'there', row.line.pos, row.change, changedWords(row));
  }
  return marks;
}

function changedWords({ partner, pieces }: ComparedRow): LineMark['words'] {
  // All of it is new, which the line itself says.
  if (!partner) return [];
  let from = 0;
  return pieces.flatMap(({ text, isChanged }) => {
    const words = { from, to: from + text.length };
    from = words.to;
    return isChanged ? [words] : [];
  });
}
