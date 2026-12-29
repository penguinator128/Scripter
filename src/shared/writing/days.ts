/** What you've written in one film on one day. */
export interface Written {
  words: number;
  /** How much of a page your new lines fill, so parts of one count too. */
  pages: number;
  minutes: number;
}

export const measures = ['words', 'pages', 'minutes'] as const;
export type Measure = (typeof measures)[number];

/**
 * Everything you've written, by day and then by film. A day looks like 2026-12-26, and a film goes by
 * its own ID. It's kept on this computer only, never in a film's file.
 */
export type WritingDays = Record<string, Record<string, Written>>;

export const nothing: Written = { words: 0, pages: 0, minutes: 0 };

/** Writing until this hour still counts for the day before, so a late night isn't split in two. */
const dayStarts = 4;

const inUtc = (day: string) => new Date(`${day}T00:00:00Z`);
const asDay = (date: Date) => date.toISOString().slice(0, 10);

/** The day something was written, going by the clock on this computer. */
export function dayOf(time: number): string {
  const date = new Date(time);
  date.setHours(date.getHours() - dayStarts);
  return asDay(new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate())));
}

export function addDays(day: string, count: number): string {
  const date = inUtc(day);
  date.setUTCDate(date.getUTCDate() + count);
  return asDay(date);
}

/** The first of the month, some months later or earlier. */
export function monthStart(day: string, later = 0): string {
  const date = inUtc(day);
  return asDay(new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + later, 1)));
}

/** The same date in another month, or the month's last day when it's a shorter one. */
export function addMonths(day: string, count: number): string {
  const lastDay = addDays(monthStart(day, count + 1), -1);
  const sameDate = `${lastDay.slice(0, 8)}${day.slice(8)}`;
  return sameDate < lastDay ? sameDate : lastDay;
}

/** The Monday that starts a day's week. */
export const weekStart = (day: string): string => addDays(day, -((inUtc(day).getUTCDay() + 6) % 7));

const dayPattern = /^\d{4}-\d{2}-\d{2}$/;
const isDay = (day: string) => dayPattern.test(day) && !Number.isNaN(inUtc(day).getTime()) && asDay(inUtc(day)) === day;
const isAmount = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0;

/** Close enough, and it keeps the file short. */
const tidy = (amount: number) => Math.round(amount * 1e9) / 1e9;

/** Adding up lots of small parts of a page can end a hair short, so this much is let off. */
export const hair = 1e-4;

/** Reads what's been kept. Anything that doesn't make sense is left out. */
export function readDays(saved: unknown): WritingDays {
  const days: WritingDays = {};
  if (typeof saved !== 'object' || saved === null) return days;
  for (const [day, films] of Object.entries(saved)) {
    if (!isDay(day) || typeof films !== 'object' || films === null) continue;
    const good = Object.entries(films as Record<string, unknown>).flatMap(([film, written]) => {
      const { words, pages, minutes } = (written ?? {}) as Partial<Written>;
      return isAmount(words) && isAmount(pages) && isAmount(minutes) ? [[film, { words, pages, minutes }] as const] : [];
    });
    if (good.length > 0) days[day] = Object.fromEntries(good);
  }
  return days;
}

function combine(one: WritingDays, other: WritingDays, how: (a: number, b: number) => number): WritingDays {
  const days = { ...one };
  for (const [day, films] of Object.entries(other)) {
    const here = { ...days[day] };
    for (const [film, written] of Object.entries(films)) {
      const before = here[film] ?? nothing;
      here[film] = {
        words: how(before.words, written.words),
        pages: tidy(how(before.pages, written.pages)),
        minutes: tidy(how(before.minutes, written.minutes)),
      };
    }
    days[day] = here;
  }
  return days;
}

/** Adds what's just been written to what there was. */
export const addWriting = (days: WritingDays, more: WritingDays): WritingDays => combine(days, more, (a, b) => a + b);

/** Puts two copies of the same days together, such as one from a backup. Whichever has more of a day is right. */
export const mergeWriting = (days: WritingDays, others: WritingDays): WritingDays => combine(days, others, Math.max);

/** Everything written from one day to another, in one film or in all of them. */
export function writtenBetween(days: WritingDays, from: string, to: string, film?: string): Written {
  const total = { ...nothing };
  for (const [day, films] of Object.entries(days)) {
    if (day < from || day > to) continue;
    for (const [id, { words, pages, minutes }] of Object.entries(films)) {
      if (film !== undefined && id !== film) continue;
      total.words += words;
      total.pages += pages;
      total.minutes += minutes;
    }
  }
  return total;
}
