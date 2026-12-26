import { type CSSProperties, type KeyboardEvent, type PointerEvent, useMemo, useState } from 'react';
import { barsFor, type ChartView, daysWritten, fillBars, hasEarlier, linesFor, type Range, ranges } from '../../../shared/writing/chart';
import { amountText, axisText, barName, measureNames, restText, stretchName, tickText } from '../../../shared/writing/words';
import type { App } from '../../app';
import type { Session } from '../../session';
import { useStore } from '../../store';
import { tip } from '../controls';
import { formatCount } from '../format';
import { Icon } from '../Icon';
import { Segments } from '../people-parts';
import { CountingIsOff } from './Goals';
import { useToday } from './use-writing';

const barNames: Record<Range, string> = { week: 'each day', month: 'each day', half: 'each week', year: 'each month' };

/** What you've written over a week, a month, 6 months or a year. Days off are simply left blank. */
export function WritingChart({ app, session }: { app: App; session: Session }) {
  const { writingChart, keepWriting } = useStore(app.preferences);
  const { measure, range, isThisFilm } = writingChart;
  const days = useStore(app.diary.days);
  const { id } = useStore(session.index);
  const today = useToday();
  const [back, setBack] = useState(0);
  const [pointed, setPointed] = useState<number | null>(null);
  const [focused, setFocused] = useState<number | null>(null);
  const film = isThisFilm ? id : null;
  const bars = useMemo(() => fillBars(barsFor(range, today, back), days, measure, film), [range, today, back, days, measure, film]);

  const when = stretchName(bars, range, today);
  const total = bars.reduce((sum, { amount }) => sum + amount, 0);
  const lines = linesFor(Math.max(...bars.map(({ amount }) => amount)), measure);
  const top = lines.at(-1)!;
  const labels = Math.max(...lines.map((line) => axisText(line, measure).length));
  const isNow = back === 0;
  const change = (next: Partial<ChartView>) => {
    setPointed(null);
    if (next.range) setBack(0);
    app.changePreferences({ writingChart: { ...writingChart, ...next } });
  };
  const step = (by: 1 | -1) => {
    setPointed(null);
    setBack(back + by);
  };

  const point = ({ currentTarget, clientX }: PointerEvent) => {
    const { left, width } = currentTarget.getBoundingClientRect();
    setPointed(Math.max(0, Math.min(bars.length - 1, Math.floor(((clientX - left) / width) * bars.length))));
  };
  /** One stop for the Tab key, then the arrows go from bar to bar. */
  const stop = focused ?? bars.length - 1;
  const press = (event: KeyboardEvent<HTMLElement>) => {
    const to = { ArrowLeft: stop - 1, ArrowRight: stop + 1, Home: 0, End: bars.length - 1 }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    (event.currentTarget.children[Math.max(0, Math.min(bars.length - 1, to))] as HTMLElement).focus();
  };

  const isRest = (index: number) => bars[index]!.amount === 0;
  const said = (index: number) => (isRest(index) ? restText(range, isNow && index === bars.length - 1) : amountText(bars[index]!.amount, measure));
  const shown = pointed ?? focused;
  const hasAny = Object.keys(days).length > 0;
  if (!keepWriting && !hasAny) return <CountingIsOff app={app} />;

  return (
    <div className="writing-chart">
      <Segments label="What to count" value={measure} choices={measureNames} onChange={(measure) => change({ measure })} />
      <p className="chart-said">
        <b>{shown !== null ? said(shown) : total > 0 ? amountText(total, measure) : isNow ? 'A fresh page' : 'Time off'}</b>
        <span className="quiet">
          {shown !== null
            ? barName(bars[shown]!, range)
            : total > 0
              ? `on ${formatCount(daysWritten(bars, days, measure, film), 'day')}`
              : isNow && 'What you write shows up here'}
        </span>
      </p>
      <div className="chart" style={{ '--labels': `${labels}ch` } as CSSProperties}>
        <div className="chart-lines" aria-hidden="true">
          {lines.map((line) => (
            <span key={line} style={{ top: `${(1 - line / top) * 100}%` }}>
              <small>{axisText(line, measure)}</small>
            </span>
          ))}
        </div>
        <div
          className="chart-bars"
          role="group"
          aria-label={`${measureNames[measure]} ${barNames[range]}, ${when}`}
          onPointerDown={point}
          onPointerMove={point}
          onPointerLeave={({ pointerType }) => pointerType === 'mouse' && setPointed(null)}
          onKeyDown={press}
        >
          {bars.map((bar, index) => (
            <span
              key={bar.from}
              role="img"
              aria-label={`${barName(bar, range)}: ${said(index)}`}
              tabIndex={index === stop ? 0 : -1}
              data-faded={(shown !== null && shown !== index) || undefined}
              onFocus={() => setFocused(index)}
              onBlur={() => setFocused(null)}
            >
              {bar.amount > 0 && <span style={{ height: `${(bar.amount / top) * 100}%` }} />}
            </span>
          ))}
        </div>
        <div className="chart-ticks" aria-hidden="true">
          {bars.map((bar, index) => (
            <small key={bar.from}>{tickText(bars, index, range)}</small>
          ))}
        </div>
      </div>
      <div className="chart-when">
        <button className="tool" aria-label="Earlier" disabled={!hasEarlier(bars, days)} onClick={() => step(1)} {...tip('Earlier')}>
          <Icon name="back" />
        </button>
        <span className="quiet" role="status">
          {when}
        </span>
        <button className="tool" aria-label="Later" disabled={isNow} onClick={() => step(-1)} {...tip('Later')}>
          <Icon name="forward" />
        </button>
      </div>
      <Segments label="How far back" value={range} choices={ranges} onChange={(range) => change({ range })} />
      <label className="tick">
        <input type="checkbox" checked={isThisFilm} onChange={({ target }) => change({ isThisFilm: target.checked })} />
        Only this film
      </label>
      {total > 0 && (
        <details className="chart-numbers">
          <summary>See it as a list</summary>
          <table>
            <tbody>
              {bars.toReversed().map(
                (bar) =>
                  bar.amount > 0 && (
                    <tr key={bar.from}>
                      <th scope="row">{barName(bar, range)}</th>
                      <td>{amountText(bar.amount, measure)}</td>
                    </tr>
                  ),
              )}
            </tbody>
          </table>
        </details>
      )}
    </div>
  );
}
