import type { Bar, Range } from './chart';
import { hair, type Measure } from './days';
import type { Goal, Progress } from './goals';

const units: Record<Exclude<Measure, 'minutes'>, [one: string, several: string]> = {
  words: ['word', 'words'],
  pages: ['page', 'pages'],
};

const plain = (amount: number) => amount.toLocaleString('en-AU', { maximumFractionDigits: 1 });

/** To the tenth of a page. It's never rounded up, so nothing says it's there before it is. */
const roundDown = (amount: number, measure: Measure) =>
  measure === 'pages' ? Math.floor((amount + hair) * 10) / 10 : Math.floor(amount + hair);

function timeText(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return [hours > 0 && `${plain(hours)} h`, (rest > 0 || hours === 0) && `${plain(rest)} min`].filter(Boolean).join(' ');
}

/** An amount in words, such as "1,240 words", "2.5 pages" or "1 h 5 min". */
export function amountText(amount: number, measure: Measure): string {
  const rounded = roundDown(amount, measure);
  if (measure === 'minutes') return timeText(rounded);
  const [one, several] = units[measure];
  return `${plain(rounded)} ${rounded === 1 ? one : several}`;
}

/** The same, short enough for the side of a chart. */
export const axisText = (amount: number, measure: Measure): string => (measure === 'minutes' ? timeText(amount) : plain(amount));

const periodNames = { day: 'today', week: 'this week' };

/** How a goal's going, such as "320 of 500 words today". It never says what's left to do. */
export function progressText({ measure, period, amount, done, isReached }: Progress): string {
  const when = periodNames[period];
  const soFar = roundDown(done, measure);
  if (isReached) return `${amountText(done, measure)} ${when}`;
  if (soFar === 0) return `Goal: ${amountText(amount, measure)} ${when}`;
  return `${measure === 'minutes' ? timeText(soFar) : plain(soFar)} of ${amountText(amount, measure)} ${when}`;
}

export const measureNames: Record<Measure, string> = { words: 'Words', pages: 'Pages', minutes: 'Minutes' };

export const reachedText = ({ measure, period, amount }: Goal): string =>
  `That’s your ${amountText(amount, measure)} for ${period === 'day' ? 'today' : 'the week'}. Nicely done.`;

// Days are written as dates with no time, so they're read in the same time zone everywhere.
const format = (options: Intl.DateTimeFormatOptions) => {
  const formatter = new Intl.DateTimeFormat('en-AU', { ...options, timeZone: 'UTC' });
  return (day: string) => formatter.format(new Date(`${day}T00:00:00Z`));
};
const longDay = format({ weekday: 'long', day: 'numeric', month: 'long' });
const dayAndMonth = format({ day: 'numeric', month: 'long' });
const shortDay = format({ day: 'numeric', month: 'short' });
const shortDayAndYear = format({ day: 'numeric', month: 'short', year: 'numeric' });
const monthAndYear = format({ month: 'long', year: 'numeric' });
const shortMonth = format({ month: 'short' });
const shortMonthAndYear = format({ month: 'short', year: 'numeric' });
const weekday = format({ weekday: 'narrow' });
const date = format({ day: 'numeric' });

/** What to say about a stretch with nothing in it. Time off is part of writing too. */
export function restText(range: Range, isNow: boolean): string {
  if (isNow) return 'A fresh page';
  return { week: 'A day off', month: 'A day off', half: 'A week off', year: 'A month off' }[range];
}

/** What a bar stands for: "Tuesday 22 December", "Week of 14 December" or "December 2026". */
export function barName({ from }: Pick<Bar, 'from'>, range: Range): string {
  if (range === 'year') return monthAndYear(from);
  return range === 'half' ? `Week of ${dayAndMonth(from)}` : longDay(from).replace(',', '');
}

const yearOf = (day: string) => day.slice(0, 4);
const monthOf = (day: string) => day.slice(0, 7);

/** The stretch of time a chart shows, such as "20 – 26 Dec". The year's only there when it isn't this one. */
export function stretchName(bars: Pick<Bar, 'from' | 'to'>[], range: Range, today: string): string {
  const { from } = bars[0]!;
  const { to } = bars.at(-1)!;
  const isSameYear = yearOf(from) === yearOf(to);
  if (range === 'year') return `${(isSameYear ? shortMonth : shortMonthAndYear)(from)} – ${shortMonthAndYear(to)}`;
  const isThisYear = yearOf(to) >= yearOf(today);
  const first = monthOf(from) === monthOf(to) ? date : isSameYear || isThisYear ? shortDay : shortDayAndYear;
  return `${first(from)} – ${(isThisYear ? shortDay : shortDayAndYear)(to)}`;
}

/** The few words along the bottom of a chart. Null where there isn't one, because there's only room for some. */
export function tickText(bars: Pick<Bar, 'from'>[], index: number, range: Range): string | null {
  const { from } = bars[index]!;
  if (range === 'week') return weekday(from);
  if (range === 'year') return shortMonth(from).slice(0, 1);
  // Every seventh day, counting back from the last one.
  if (range === 'month') return (bars.length - 1 - index) % 7 === 0 ? date(from) : null;
  // The first week that starts in each month.
  const before = bars[index - 1]?.from;
  return before && monthOf(before) !== monthOf(from) ? shortMonth(from).slice(0, 3) : null;
}
