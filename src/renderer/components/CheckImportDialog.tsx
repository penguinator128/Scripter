import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { textOfRuns } from '../../shared/convert/inline';
import { nameOfType, type ReadLine, scriptFrom } from '../../shared/convert/read-lines';
import { type ElementType, elementTypes } from '../../shared/script/elements';
import type { ImportPlace, ToCheck } from '../importing';
import { sureness } from './CleanupDialog';
import { Dialog } from './Dialog';
import { formatCount } from './format';
import { Segments } from './people-parts';
import { RunWords } from './run-words';

/** What a line is instead. Null leaves it out. */
type Answers = ReadonlyMap<string, ElementType | null>;

const places: Record<ImportPlace, { name: string; button: string }> = {
  script: { name: 'Another script in this film', button: 'Add the Script' },
  film: { name: 'A film of its own', button: 'Make the Film' },
  reference: { name: 'A reference to read beside yours', button: 'Add the Reference' },
};

/** This many rows are drawn at a time, because a whole script has thousands. */
const chunk = 150;

/** Shows what each line of a file turned out to be, before anything's made from it. */
export function CheckImportDialog({ name, read, pages, place, hasFilm, answer }: ToCheck & { hasFilm: boolean }) {
  const { lines } = read;
  const [answers, setAnswers] = useState<Answers>(new Map());
  const [where, setWhere] = useState(place);
  const toCheck = useMemo(() => lines.filter(({ confidence }) => confidence !== 'sure').length, [lines]);
  const [view, setView] = useState<'check' | 'all'>(toCheck > 0 ? 'check' : 'all');
  const [most, setMost] = useState(chunk);
  const end = useRef<HTMLTableRowElement>(null);

  // A line to check comes after the one before it, so it's clear where it is.
  const rows = useMemo(
    () => (view === 'all' ? lines : lines.filter((line, index) => line.confidence !== 'sure' || (lines[index + 1] && lines[index + 1]!.confidence !== 'sure'))),
    [lines, view],
  );
  const hasMore = most < rows.length;
  useEffect(() => {
    if (!hasMore) return;
    const near = new IntersectionObserver(([entry]) => entry!.isIntersecting && setMost((now) => now + chunk), { rootMargin: '600px' });
    near.observe(end.current!);
    return () => near.disconnect();
  }, [hasMore, most, view]);

  const change = useMemo(() => (id: string, type: ElementType | null) => setAnswers((now) => new Map(now).set(id, type)), []);
  const scenes = lines.filter(({ id, type }) => (answers.has(id) ? answers.get(id) : type) === 'scene').length;
  const left = lines.filter(({ id }) => answers.get(id) === null).length;
  return (
    <Dialog title={`Turn “${name}” into a Script`} className="wide cleanup" onClose={() => answer(null)}>
      <p className="quiet">
        {[pages && formatCount(pages, 'page'), formatCount(scenes, 'scene'), formatCount(lines.length, 'line')].filter(Boolean).join(' · ')}.{' '}
        {toCheck === 0
          ? 'It was clear what every line is. The words are just as they were in the file.'
          : 'The words are just as they were in the file. A few lines could be more than one thing, so they’re worth a look.'}
      </p>
      <Segments
        label="Which lines to show"
        value={view}
        choices={{ check: `Worth a look (${toCheck.toLocaleString('en-AU')})`, all: 'Every line' }}
        onChange={(next) => {
          setView(next);
          setMost(chunk);
        }}
      />
      <div className="cleanup-rows import-rows">
        {rows.length === 0 && <p className="quiet">Nothing needs a look. Every line is under Every line, if you’d like to see.</p>}
        {rows.length > 0 && (
          <table>
            <thead>
              <tr>
                <th aria-label="Use it" />
                <th>{pages ? 'Page' : ''}</th>
                <th>What it says</th>
                <th>What it is</th>
                <th>How sure</th>
              </tr>
            </thead>
            <tbody>
              {rows.slice(0, most).map((line) => (
                <LineRow
                  key={line.id}
                  line={line}
                  answer={answers.get(line.id)}
                  isBefore={view === 'check' && line.confidence === 'sure'}
                  hasPages={pages !== null}
                  onChange={change}
                />
              ))}
              {hasMore && <tr ref={end} />}
            </tbody>
          </table>
        )}
      </div>
      <footer>
        {hasFilm && (
          <label className="tick">
            Make it
            <select aria-label="Where it goes" value={where} onChange={(event) => setWhere(event.target.value as ImportPlace)}>
              {(Object.keys(places) as ImportPlace[]).map((one) => (
                <option key={one} value={one}>
                  {places[one].name}
                </option>
              ))}
            </select>
          </label>
        )}
        <span className="quiet">{left > 0 && `${formatCount(left, 'line')} left out`}</span>
        <button onClick={() => answer(null)}>Cancel</button>
        <button className="main" onClick={() => answer({ name, where, what: { kind: 'script', doc: scriptFrom(read, answers) } })}>
          {places[where].button}
        </button>
      </footer>
    </Dialog>
  );
}

const LineRow = memo(function LineRow(props: {
  line: ReadLine;
  answer: ElementType | null | undefined;
  /** Whether it's only here to show what comes before the next one. */
  isBefore: boolean;
  hasPages: boolean;
  onChange: (id: string, type: ElementType | null) => void;
}) {
  const { line, answer, isBefore, hasPages, onChange } = props;
  const { id, runs, page, confidence, why, options, half } = line;
  const type = answer === undefined ? line.type : answer;
  const text = textOfRuns(runs);
  const quick = [...new Set([line.type, ...options])].filter((one) => one !== type).slice(0, 3);
  if (isBefore) {
    return (
      <tr className="finished">
        <td />
        <td>{hasPages && page + 1}</td>
        <td className={`said ${type}`}>
          <RunWords runs={runs} />
        </td>
        <td>{type && nameOfType(type)}</td>
        <td />
      </tr>
    );
  }
  return (
    <tr className={type ? undefined : 'unused'}>
      <td>
        <input type="checkbox" aria-label={`Use “${text}”`} checked={type !== null} onChange={(event) => onChange(id, event.target.checked ? line.type : null)} />
      </td>
      <td>{hasPages && page + 1}</td>
      <td className={`said ${type}`}>
        <RunWords runs={runs} />
      </td>
      <td>
        <span className="inline">
          <select aria-label={`Type of “${text}”`} value={type ?? line.type} onChange={(event) => onChange(id, event.target.value as ElementType)}>
            {elementTypes.map((one) => (
              <option key={one} value={one}>
                {nameOfType(one)}
              </option>
            ))}
          </select>
          {confidence !== 'sure' && (
            <span className="quick">
              {quick.map((one) => (
                <button key={one} data-tip={`Make it ${nameOfType(one)}`} onClick={() => onChange(id, one)}>
                  {nameOfType(one)}
                </button>
              ))}
            </span>
          )}
        </span>
      </td>
      <td className={answer === undefined ? confidence : undefined}>
        {answer === undefined ? sureness[confidence] : answer ? 'Your choice' : 'Left out'}
        {answer === undefined && why && confidence !== 'sure' && <small className="quiet">{why}</small>}
        {half && <small className="quiet">Said at the same time, on the {half}.</small>}
      </td>
    </tr>
  );
});
