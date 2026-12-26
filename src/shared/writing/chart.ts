import { addDays, addMonths, type Measure, measures, monthStart, weekStart, type WritingDays } from './days';

export const ranges = { week: 'Week', month: 'Month', half: '6 Months', year: 'Year' } as const;
export type Range = keyof typeof ranges;

/** What you've chosen for the chart to show. */
export interface ChartView {
  measure: Measure;
  range: Range;
  /** Whether it's only for the film that's open, instead of all of them. */
  isThisFilm: boolean;
}

export const isChartView = ({ measure, range, isThisFilm }: Partial<ChartView>): boolean =>
  measures.includes(measure!) && Object.hasOwn(ranges, range!) && typeof isThisFilm === 'boolean';

/** One bar of a chart: a day, a week or a month, from its first day to its last. */
export interface Bar {
  from: string;
  to: string;
  amount: number;
}

const weeksInHalf = 26;

/**
 * The bars for a stretch of time that ends today, so there's always something to look back on, even
 * on a Monday. `back` is how many stretches earlier to go.
 */
export function barsFor(range: Range, today: string, back = 0): Omit<Bar, 'amount'>[] {
  if (range === 'week' || range === 'month') {
    const last = range === 'week' ? addDays(today, -7 * back) : addMonths(today, -back);
    const first = range === 'week' ? addDays(last, -6) : addDays(addMonths(today, -back - 1), 1);
    const bars = [];
    for (let day = first; day <= last; day = addDays(day, 1)) bars.push({ from: day, to: day });
    return bars;
  }
  if (range === 'half') {
    const first = addDays(weekStart(today), -7 * (weeksInHalf * (back + 1) - 1));
    return Array.from({ length: weeksInHalf }, (_, index) => ({ from: addDays(first, index * 7), to: addDays(first, index * 7 + 6) }));
  }
  return Array.from({ length: 12 }, (_, index) => {
    const from = monthStart(today, index - 11 - 12 * back);
    return { from, to: addDays(monthStart(from, 1), -1) };
  });
}

/** How much was written in each bar. Null for `film` means all of them. */
export function fillBars(bars: Omit<Bar, 'amount'>[], days: WritingDays, measure: Measure, film: string | null): Bar[] {
  const filled = bars.map((bar) => ({ ...bar, amount: 0 }));
  for (const [day, films] of Object.entries(days)) {
    const bar = filled.find(({ from, to }) => day >= from && day <= to);
    if (!bar) continue;
    for (const [id, written] of Object.entries(films)) if (film === null || id === film) bar.amount += written[measure];
  }
  return filled;
}

/** How many days something was written on. */
export function daysWritten(bars: Bar[], days: WritingDays, measure: Measure, film: string | null): number {
  const [first, last] = [bars[0]!.from, bars.at(-1)!.to];
  return Object.entries(days).filter(
    ([day, films]) =>
      day >= first && day <= last && Object.entries(films).some(([id, written]) => (film === null || id === film) && written[measure] > 0),
  ).length;
}

/** Whether there's any writing from before the bars that are showing. */
export const hasEarlier = (bars: Omit<Bar, 'amount'>[], days: WritingDays): boolean =>
  Object.keys(days).some((day) => day < bars[0]!.from);

/** How far apart the lines of a chart are, so its numbers are easy ones to read. */
const steps: Record<Measure, number[]> = {
  words: [1, 2, 5],
  pages: [1, 2, 5],
  // Quarters of an hour, then hours.
  minutes: [5, 10, 15, 30, 60, 120, 180, 240, 360, 480, 720],
};

/** Where to draw the lines behind a chart, from the first one above nothing to the top. There are two or three. */
export function linesFor(most: number, measure: Measure): number[] {
  const wanted = Math.max(most, { words: 10, pages: 1, minutes: 10 }[measure]);
  let step = 0;
  if (measure === 'minutes') {
    step = steps.minutes.find((one) => one * 3 >= wanted) ?? 1440 * Math.ceil(wanted / 1440 / 3);
  } else {
    // 0.5, 1, 2, 5, 10, 20 and so on.
    for (let size = measure === 'pages' ? 0.1 : 1; !step; size *= 10) {
      const fits = steps[measure].find((one) => one * size * 3 >= wanted);
      if (fits) step = Math.round(fits * size * 10) / 10;
    }
  }
  const count = Math.max(1, Math.ceil(wanted / step - 1e-9));
  return Array.from({ length: count }, (_, index) => Math.round(step * (index + 1) * 10) / 10);
}
