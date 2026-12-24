import type { Node } from 'prosemirror-model';
import type { Transaction } from 'prosemirror-state';
import { type CSSProperties, memo, type ReactNode, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Sight } from '../../shared/film/film';
import { lastDraft, sightKey, sightName } from '../../shared/film/sights';
import { type ComparedRow, type ComparedScene, compareScripts, type Comparison, likeness } from '../../shared/script/compare';
import { bringBackable, entriesOf, type Entry } from '../../shared/script/compare-view';
import { elementChoices } from '../../shared/script/elements';
import { settingsOf } from '../../shared/script/schema';
import type { App } from '../app';
import { bringBack, bringBackScene, moveBack } from '../editor/compare-commands';
import type { Session } from '../session';
import { useSettled, useStore } from '../store';
import { CommandButton, tip } from './controls';
import { formatCount } from './format';
import { Icon } from './Icon';
import { RunWords } from './run-words';
import { SightMenu, useSights } from './SightMenu';

type Props = { app: App; session: Session };

type Draft = { kind: 'script'; doc: Node; isFromPdf: boolean } | { kind: 'problem'; message: string };

/** One of the two drafts. The script you're writing is followed, once you pause. Null while it's being read. */
function useDraft({ app, session }: Props, sight: Sight | null): Draft | null {
  const isOpen = sight?.kind === 'script' && sight.id === session.script;
  const written = useSettled(useStore(session.editor.snapshot).doc);
  const [found, setFound] = useState<{ key: string; draft: Draft } | null>(null);
  const key = sight ? sightKey(sight) : '';
  useEffect(() => {
    if (!sight || isOpen) return;
    let isWanted = true;
    void app.readAsScript(sight).then((draft) => isWanted && setFound({ key, draft }));
    return () => {
      isWanted = false;
    };
  }, [app, key, isOpen]);
  return useMemo(() => {
    if (isOpen) return { kind: 'script', doc: written, isFromPdf: false };
    return found?.key === key ? found.draft : null;
  }, [isOpen, written, found, key]);
}

/** What's new, gone, changed or moved between two drafts. */
export function ComparePanel({ app, session }: Props) {
  const index = useStore(session.index);
  const chosen = useStore(session.comparing);
  const groups = useSights({ app, session });
  const newer: Sight = chosen?.newer ?? { kind: 'script', id: session.script };
  const older = chosen ? chosen.older : lastDraft(index, session.script);
  const [before, after] = [useDraft({ app, session }, older), useDraft({ app, session }, newer)];
  const [isEverything, setIsEverything] = useState(false);
  const comparison = useMemo(
    () => (before?.kind === 'script' && after?.kind === 'script' ? compareScripts(before.doc, after.doc) : null),
    [before, after],
  );
  const pair = `${older && sightKey(older)} ${sightKey(newer)}`;
  // The commands for the next change need to know how many there are.
  useEffect(() => session.comparison.set(comparison), [session, comparison]);
  useEffect(() => session.changeShown.set(null), [session, pair]);
  useEffect(
    () => () => {
      session.comparison.set(null);
      session.editor.light([]);
    },
    [session],
  );

  const choose = (part: { older?: Sight; newer?: Sight }) => session.comparing.set({ older: older ?? newer, newer, ...part });
  const which = (
    <header className="compare-which">
      <label>
        Older
        <SightMenu app={app} label="Older draft" groups={groups} sight={older} onChoose={(sight) => choose({ older: sight })} />
      </label>
      <button
        className="tiny"
        aria-label="Swap the two drafts"
        disabled={!older}
        onClick={() => choose({ older: newer, newer: older! })}
        {...tip('Swap the two drafts', 'Lines that were added count as taken out, and the other way round')}
      >
        <Icon name="swap" />
      </button>
      <label>
        Newer
        <SightMenu app={app} label="Newer draft" groups={groups} sight={newer} onChoose={(sight) => choose({ newer: sight })} />
      </label>
    </header>
  );
  if (!older) {
    return (
      <>
        {which}
        <p className="beside-start quiet">
          Choose an older draft to see what’s changed since. Starting a revision keeps the draft you have now, so there’s always one to come back
          to. You can also import one.
        </p>
      </>
    );
  }
  const problem = [before, after].find((draft) => draft?.kind === 'problem');
  if (problem?.kind === 'problem' || before?.kind !== 'script' || after?.kind !== 'script' || !comparison) {
    return (
      <>
        {which}
        <p className="beside-start quiet" role="status">
          {problem?.kind === 'problem' ? problem.message : 'Reading the pages…'}
        </p>
      </>
    );
  }
  const isWriting = newer.kind === 'script' && newer.id === session.script;
  return (
    <>
      {which}
      <div className="compare-tools">
        <Counts comparison={comparison} />
        <span className="spring" />
        {newer.kind === 'script' && !isWriting && (
          <button
            onClick={() => app.compare(older, newer)}
            {...tip('Write in This One', 'Opens the newer one, so you can bring back lines from the older one')}
          >
            Write in This One
          </button>
        )}
        <button aria-pressed={isEverything} onClick={() => setIsEverything(!isEverything)} {...tip('Show Everything', 'The lines that are the same as well')}>
          Show Everything
        </button>
        <Steps app={app} session={session} comparison={comparison} />
      </div>
      <Advice pair={pair} older={older} newer={newer} before={before} after={after} names={[sightName(groups, older), sightName(groups, newer)]} />
      <Lines
        key={pair}
        app={app}
        session={session}
        comparison={comparison}
        older={before.doc}
        isEverything={isEverything}
        isWriting={isWriting}
        hasBoldHeadings={settingsOf(after.doc).boldHeadings}
      />
    </>
  );
}

/** How much has changed, with a sign as well as a colour. The page itself says so when nothing has. */
function Counts({ comparison: { lines, moved, changes } }: { comparison: Comparison }) {
  if (changes === 0) return null;
  return (
    <span className="counts" role="status">
      {lines.added > 0 && <span className="added">+{formatCount(lines.added, 'line')} added</span>}
      {lines.removed > 0 && <span className="removed">−{formatCount(lines.removed, 'line')} taken out</span>}
      {lines.changed > 0 && <span>{formatCount(lines.changed, 'line')} changed</span>}
      {moved > 0 && <span>{formatCount(moved, 'scene')} moved</span>}
    </span>
  );
}

function Steps({ app, session, comparison: { changes } }: Props & { comparison: Comparison }) {
  const shown = useStore(session.changeShown);
  return (
    <span className="steps">
      <CommandButton app={app} command="previous-change" isDisabled={changes === 0} />
      <span aria-live="polite">{shown && shown.at < changes ? `${shown.at + 1} of ${changes}` : formatCount(changes, 'change')}</span>
      <CommandButton app={app} command="next-change" isDisabled={changes === 0} />
    </span>
  );
}

/** Says when the two look like the same script, or don't, and what reading a PDF does. */
function Advice(props: {
  pair: string;
  older: Sight;
  newer: Sight;
  before: { doc: Node; isFromPdf: boolean };
  after: { doc: Node; isFromPdf: boolean };
  names: string[];
}) {
  const { pair, older, newer, before, after, names } = props;
  // Only worked out once for each two, because it doesn't change much as you write.
  const like = useMemo(() => likeness(before.doc, after.doc), [pair]);
  const isImported = [older, newer].some(({ kind }) => kind === 'reference' || kind === 'other');
  const fromPdf = names.filter((_name, index) => [before, after][index]!.isFromPdf).map((name) => `“${name}”`);
  const words = [
    like < 0.2
      ? 'These two don’t have much in common, so most of this is different.'
      : isImported && like >= 0.5 && 'These look like two drafts of the same script, so only what’s changed is marked.',
    fromPdf.length > 0 &&
      `${fromPdf.join(' and ')} ${fromPdf.length === 1 ? 'is a PDF' : 'are PDFs'}, so a few differences may only come from how the pages were read.`,
  ].filter(Boolean);
  return words.length > 0 && <p className="compare-advice">{words.join(' ')}</p>;
}

/** How wide a letter is at normal size, and the room for signs and scene numbers beside the lines. */
const letter = 9.6;
const besideLines = 9;

/** This many are drawn at a time, because two different scripts have thousands. */
const chunk = 200;

function Lines(props: Props & {
  comparison: Comparison;
  older: Node;
  isEverything: boolean;
  /** Whether the newer one is the script you're writing, so things can be brought back into it. */
  isWriting: boolean;
  hasBoldHeadings: boolean;
}) {
  const { app, session, comparison, older, isEverything, isWriting, hasBoldHeadings } = props;
  const { zoom, darkPage } = useStore(app.preferences);
  const shown = useStore(session.changeShown);
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set());
  const [most, setMost] = useState(chunk);
  const [room, setRoom] = useState(0);
  const desk = useRef<HTMLDivElement>(null);
  const end = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const measure = () => setRoom(desk.current?.clientWidth ?? 0);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(desk.current!);
    return () => observer.disconnect();
  }, []);

  const entries = useMemo(
    () => entriesOf(comparison, isEverything).flatMap((entry) => (entry.kind === 'fold' && opened.has(entry.key) ? entry.rows : [entry])),
    [comparison, isEverything, opened],
  );
  const units = useMemo(() => new Map(isWriting ? comparison.scenes.flatMap((scene) => [...bringBackable(scene)]) : []), [comparison, isWriting]);
  const hasMore = most < entries.length;
  useEffect(() => {
    if (!hasMore) return;
    const near = new IntersectionObserver(([entry]) => entry!.isIntersecting && setMost((now) => now + chunk), { root: desk.current, rootMargin: '800px' });
    near.observe(end.current!);
    return () => near.disconnect();
  }, [hasMore, most]);

  // Goes to a change, here and in the script if it's the newer one.
  const at = shown?.at ?? null;
  const place = at === null ? -1 : entries.findIndex((entry) => changeOf(entry) === at);
  useLayoutEffect(() => {
    if (!shown) return;
    if (place >= most) return setMost(place + chunk);
    desk.current!.querySelector(`[data-change="${shown.at}"]`)?.scrollIntoView({ block: 'center' });
    if (isWriting) session.editor.light(linesOf(comparison, shown.at));
  }, [shown, place >= most]);

  const change = (made: Transaction | null, words: string) => {
    if (session.editor.applyThere(made)) app.sayWithUndo(words, session);
    else app.say('The script around it has changed, so there’s nowhere to put it now.');
  };
  // These never change, so only the lines that have are drawn again.
  const doing = useRef({ bring: (_row: ComparedRow, _scene: ComparedScene) => {}, scene: (_scene: ComparedScene) => {}, go: (_row: ComparedRow) => {} });
  doing.current = {
    bring: (row, scene) => change(bringBack(session.editor.state, older, scene.rows, units.get(row)!), row.partner ? 'Went back to the old words.' : 'Brought it back.'),
    scene: (scene) =>
      scene.kind === 'left'
        ? change(moveBack(session.editor.state, comparison, scene), 'Moved it back.')
        : change(bringBackScene(session.editor.state, older, comparison, scene), 'Brought the scene back.'),
    go: ({ line }) => app.goToLine(line.id),
  };
  const [doThis] = useState(() => ({
    bring: (row: ComparedRow, scene: ComparedScene) => doing.current.bring(row, scene),
    scene: (scene: ComparedScene) => doing.current.scene(scene),
    go: (row: ComparedRow) => doing.current.go(row),
  }));

  const scale = Math.max(0.85, Math.min(zoom, (room - 40) / ((61 + besideLines) * letter)));
  const columns = Math.max(34, Math.min(61, Math.floor((room - 40) / (letter * scale)) - besideLines));
  const look = { '--zoom': scale, '--columns': columns } as CSSProperties;
  return (
    <div className="desk comparing" ref={desk} tabIndex={0} role="document" aria-label="What’s different">
      <div className={['pages', 'compare-sheet', darkPage && 'dark', !hasBoldHeadings && 'plain-headings'].filter(Boolean).join(' ')} style={look}>
        {comparison.changes === 0 && <p>These two say exactly the same thing.</p>}
        {entries.slice(0, most).map((entry) => {
          if (entry.kind === 'fold') {
            return (
              <button key={entry.key} className="fold-row" onClick={() => setOpened(new Set([...opened, entry.key]))} {...tip('Show these lines')}>
                {entry.label}
              </button>
            );
          }
          const isCurrent = at !== null && changeOf(entry) === at;
          if (entry.kind === 'scene') {
            return <SceneBar key={entry.key} scene={entry.scene} isCurrent={isCurrent} onBring={isWriting ? doThis.scene : undefined} />;
          }
          return (
            <Line
              key={entry.key}
              row={entry.row}
              scene={entry.scene}
              isCurrent={isCurrent}
              onBring={units.has(entry.row) ? doThis.bring : undefined}
              onGo={isWriting && entry.row.kind === 'added' ? doThis.go : undefined}
            />
          );
        })}
        {hasMore && <div ref={end} />}
      </div>
    </div>
  );
}

const changeOf = (entry: Entry) => (entry.kind === 'row' ? entry.row.change : entry.kind === 'scene' ? entry.scene.change : null);

/** The lines of a change in the newer script, or the one just above when something's gone. */
function linesOf({ scenes }: Comparison, change: number): string[] {
  for (const { rows, change: move, newer } of scenes) {
    if (move === change) return newer ? [newer.id] : [];
    const first = rows.findIndex((row) => row.change === change);
    if (first < 0) continue;
    const added = rows.filter((row) => row.change === change && row.kind === 'added');
    const above = rows.slice(0, first).findLast(({ kind }) => kind !== 'removed');
    return (added.length > 0 ? added : above ? [above] : []).map(({ line }) => line.id);
  }
  return [];
}

/** Says that a scene is new, gone or somewhere else. */
const SceneBar = memo(function SceneBar({ scene, isCurrent, onBring }: { scene: ComparedScene; isCurrent: boolean; onBring?: (scene: ComparedScene) => void }) {
  const { kind, older, newer, change } = scene;
  const [was, now] = [older && `scene ${older.number}`, newer && `scene ${newer.number}`];
  const words: Record<string, ReactNode> = {
    added: 'New scene',
    removed: was ? `Scene ${older!.number} was taken out` : 'Taken out',
    moved: `Moved from ${was}`,
    left: `Scene ${older?.number} was here. It’s ${now} now.`,
  };
  return (
    <div className={`scene-bar ${kind}`} data-change={change ?? undefined} aria-current={isCurrent || undefined}>
      <span className="sign">{{ added: '+', removed: '−', moved: '↕', left: '↕' }[kind as string]}</span>
      {words[kind]}
      <span className="spring" />
      {onBring && kind === 'removed' && <button onClick={() => onBring(scene)}>Bring Back Scene</button>}
      {onBring && kind === 'left' && <button onClick={() => onBring(scene)}>Move It Back</button>}
    </div>
  );
});

const typeNames = new Map<string, string>(elementChoices.map(({ choice, name }) => [choice, name]));

const Line = memo(function Line(props: {
  row: ComparedRow;
  scene: ComparedScene;
  isCurrent: boolean;
  onBring?: (row: ComparedRow, scene: ComparedScene) => void;
  onGo?: (row: ComparedRow) => void;
}) {
  const { row, scene, isCurrent, onBring, onGo } = props;
  const { kind, line, partner, pieces, change } = row;
  const { type, tones, half } = line;
  const number = type === 'scene' ? (kind === 'removed' ? scene.older : scene.newer)?.number : '';
  const extra = [
    // When only the kind of line is different, the words look just the same.
    partner && partner.type !== type && typeNames.get(type),
    half && type === 'character' && `Said at the same time, on the ${half}`,
  ].filter(Boolean);
  return (
    <div className={`compared ${kind}`} data-type={type} data-change={change ?? undefined} aria-current={isCurrent || undefined}>
      <span className="scene-number">{number}</span>
      <span className="sign">{kind === 'added' ? '+' : kind === 'removed' ? '−' : ''}</span>
      <div className="line" data-type={type}>
        <RunWords runs={pieces} />
        {tones.map((tone) => (
          <small key={tone}>{partner && !partner.tones.includes(tone) ? <mark>{tone}</mark> : tone}</small>
        ))}
      </div>
      {extra.length > 0 && <small className="extra">{extra.join(' · ')}</small>}
      {(onBring || onGo) && (
        <span className="row-tools">
          {onGo && (
            <button aria-label="Show it in the script" onClick={() => onGo(row)} {...tip('Show it in the script')}>
              <Icon name="forward" />
            </button>
          )}
          {onBring && (
            <button onClick={() => onBring(row, scene)} {...tip('Bring Back', partner ? 'Uses these words again, instead of the new ones' : 'Puts this back where it was')}>
              Bring Back
            </button>
          )}
        </span>
      )}
    </div>
  );
});
