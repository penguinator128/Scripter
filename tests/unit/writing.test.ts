import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { WritingFile } from '../../src/main/storage/writing';
import { barsFor, daysWritten, fillBars, hasEarlier, linesFor, type Range } from '../../src/shared/writing/chart';
import {
  addDays, addMonths, addWriting, dayOf, mergeWriting, monthStart, readDays, weekStart, type WritingDays, type Written, writtenBetween,
} from '../../src/shared/writing/days';
import { type Goal, isGoal, progressOf, withGoal } from '../../src/shared/writing/goals';
import { amountText, axisText, barName, progressText, reachedText, restText, stretchName, tickText } from '../../src/shared/writing/words';

const wrote = (words: number, pages = 0, minutes = 0): Written => ({ words, pages, minutes });

describe('days', () => {
  const zone = process.env.TZ;
  afterEach(() => {
    if (zone === undefined) delete process.env.TZ;
    else process.env.TZ = zone;
  });

  test('a late night counts as one day', () => {
    for (const TZ of ['UTC', 'Australia/Sydney', 'America/Los_Angeles', 'Asia/Kolkata']) {
      process.env.TZ = TZ;
      expect(dayOf(new Date(2026, 11, 26, 23, 59).getTime()), TZ).toBe('2026-12-26');
      expect(dayOf(new Date(2026, 11, 27, 3, 59).getTime()), TZ).toBe('2026-12-26');
      expect(dayOf(new Date(2026, 11, 27, 4, 0).getTime()), TZ).toBe('2026-12-27');
      expect(dayOf(new Date(2027, 0, 1, 1, 30).getTime()), TZ).toBe('2026-12-31');
    }
    // The nights the clocks change in Sydney.
    process.env.TZ = 'Australia/Sydney';
    for (const [month, date] of [[9, 4], [3, 5]] as const) {
      const day = `2026-${String(month + 1).padStart(2, '0')}-0${date}`;
      expect(dayOf(new Date(2026, month, date, 4, 30).getTime())).toBe(day);
      expect(dayOf(new Date(2026, month, date, 3, 30).getTime())).toBe(addDays(day, -1));
    }
  });

  test('counts through months, years and leap years', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2028-03-01', -1)).toBe('2028-02-29');
    expect(monthStart('2026-12-26')).toBe('2026-12-01');
    expect(monthStart('2026-12-26', 1)).toBe('2027-01-01');
    expect(monthStart('2026-01-26', -13)).toBe('2024-12-01');
    expect(addMonths('2026-03-31', -1)).toBe('2026-02-28');
    expect(addMonths('2026-12-26', -1)).toBe('2026-11-26');
    expect(['2026-12-21', '2026-12-26', '2026-12-27', '2026-12-28'].map(weekStart)).toEqual(['2026-12-21', '2026-12-21', '2026-12-21', '2026-12-28']);
  });

  test('adds up what’s new, and puts copies together without counting anything twice', () => {
    const days: WritingDays = { '2026-12-25': { boat: wrote(100, 0.5, 10) } };
    const more: WritingDays = { '2026-12-25': { boat: wrote(20, 0.1, 2), kettle: wrote(5) }, '2026-12-26': { boat: wrote(7) } };
    const both = addWriting(days, more);
    expect(both).toEqual({ '2026-12-25': { boat: wrote(120, 0.6, 12), kettle: wrote(5) }, '2026-12-26': { boat: wrote(7) } });
    expect(days).toEqual({ '2026-12-25': { boat: wrote(100, 0.5, 10) } });
    expect(mergeWriting(both, days)).toEqual(both);
    expect(mergeWriting(days, both)).toEqual(both);
    expect(writtenBetween(both, '2026-12-25', '2026-12-26')).toEqual(wrote(132, 0.6, 12));
    expect(writtenBetween(both, '2026-12-25', '2026-12-26', 'boat')).toEqual(wrote(127, 0.6, 12));
    expect(writtenBetween(both, '2026-12-26', '2026-12-26')).toEqual(wrote(7));
  });

  test('leaves out anything that doesn’t make sense', () => {
    for (const saved of [null, undefined, 'days', 4, []]) expect(readDays(saved)).toEqual({});
    const good = { '2026-12-26': { boat: wrote(4) } };
    const odd = {
      ...good, '2026-02-30': { boat: wrote(4) }, yesterday: { boat: wrote(4) }, '2026-12-25': null,
      '2026-12-24': { boat: { words: -4, pages: 0, minutes: 0 }, kettle: { words: '4', pages: 0, minutes: 0 }, lamp: null, raft: { words: 4 } },
    };
    expect(readDays(JSON.parse(JSON.stringify(odd)))).toEqual(good);
  });
});

describe('goals', () => {
  // It's a Saturday, so the week started on the 21st.
  const today = '2026-12-26';
  const days: WritingDays = {
    '2026-12-20': { boat: wrote(9000, 40, 900) },
    '2026-12-21': { boat: wrote(700, 3, 60) },
    [today]: { boat: wrote(300, 1.24, 25), kettle: wrote(20, 0.1, 5) },
  };
  const text = (goal: Goal) => progressText(progressOf([goal], days, today)[0]!);

  test('count every film, today or since Monday', () => {
    expect(text({ measure: 'words', period: 'day', amount: 500 })).toBe('320 of 500 words today');
    expect(text({ measure: 'words', period: 'week', amount: 2000 })).toBe('1,020 of 2,000 words this week');
    expect(text({ measure: 'pages', period: 'day', amount: 2 })).toBe('1.3 of 2 pages today');
    expect(text({ measure: 'minutes', period: 'week', amount: 120 })).toBe('1 h 30 min of 2 h this week');
  });

  test('say how much you’ve written once they’re reached, and only what they are before you start', () => {
    expect(text({ measure: 'words', period: 'day', amount: 320 })).toBe('320 words today');
    expect(text({ measure: 'words', period: 'day', amount: 100 })).toBe('320 words today');
    expect(progressText(progressOf([{ measure: 'words', period: 'day', amount: 500 }], {}, today)[0]!)).toBe('Goal: 500 words today');
    expect(progressText(progressOf([{ measure: 'minutes', period: 'week', amount: 90 }], {}, today)[0]!)).toBe('Goal: 1 h 30 min this week');
    expect(reachedText({ measure: 'words', period: 'day', amount: 500 })).toBe('That’s your 500 words for today. Nicely done.');
    expect(reachedText({ measure: 'pages', period: 'week', amount: 1 })).toBe('That’s your 1 page for the week. Nicely done.');
  });

  test('aren’t reached a hair early, or missed by one', () => {
    const page = (pages: number) => progressOf([{ measure: 'pages', period: 'day', amount: 2 }], { [today]: { boat: wrote(0, pages) } }, today)[0]!;
    expect(page(1.99)).toMatchObject({ isReached: false });
    expect(progressText(page(1.99))).toBe('1.9 of 2 pages today');
    // A page is 58 rows, and each one's added by itself.
    const rows = Array.from({ length: 116 }, () => ({ [today]: { boat: wrote(0, 1 / 58) } }));
    const { boat } = rows.reduce<WritingDays>(addWriting, {})[today]!;
    expect(page(boat!.pages)).toMatchObject({ isReached: true });
  });

  test('can be set, changed and taken away, one of each kind', () => {
    let goals = withGoal([], 'minutes', 'week', 90);
    goals = withGoal(goals, 'words', 'day', 500);
    goals = withGoal(goals, 'words', 'day', 750);
    goals = withGoal(goals, 'pages', 'day', 0.5);
    expect(goals.map(({ measure, period, amount }) => `${amount} ${measure} ${period}`)).toEqual(['750 words day', '0.5 pages day', '90 minutes week']);
    expect(withGoal(goals, 'words', 'day', null)).toHaveLength(2);
    expect(goals.every(isGoal)).toBe(true);
    for (const odd of [{}, { measure: 'words', period: 'day', amount: 0 }, { measure: 'letters', period: 'day', amount: 5 }, { measure: 'words', period: 'year', amount: 5 }]) {
      expect(isGoal(odd as Partial<Goal>)).toBe(false);
    }
  });
});

describe('charts', () => {
  const today = '2026-12-26';

  test('go back over a week, a month, 6 months or a year, up to today', () => {
    const ends = (range: Range, back = 0) => {
      const bars = barsFor(range, today, back);
      return [bars.length, bars[0]!.from, bars.at(-1)!.to];
    };
    expect(ends('week')).toEqual([7, '2026-12-20', '2026-12-26']);
    expect(ends('week', 1)).toEqual([7, '2026-12-13', '2026-12-19']);
    expect(ends('month')).toEqual([30, '2026-11-27', '2026-12-26']);
    expect(ends('month', 1)).toEqual([31, '2026-10-27', '2026-11-26']);
    expect(ends('half')).toEqual([26, '2026-06-29', '2026-12-27']);
    expect(ends('half', 1)).toEqual([26, '2025-12-29', '2026-06-28']);
    expect(ends('year')).toEqual([12, '2026-01-01', '2026-12-31']);
    expect(ends('year', 1)).toEqual([12, '2025-01-01', '2025-12-31']);
  });

  test('have no gaps and no days twice, whatever day it is', () => {
    for (let day = '2027-12-01'; day < '2028-04-02'; day = addDays(day, 1)) {
      for (const range of ['week', 'month', 'half', 'year'] as const) {
        const bars = [...barsFor(range, day, 1), ...barsFor(range, day)];
        expect(day >= bars.at(-1)!.from && day <= bars.at(-1)!.to, `${range} on ${day}`).toBe(true);
        for (const [index, { from }] of bars.slice(1).entries()) expect(from, `${range} on ${day}`).toBe(addDays(bars[index]!.to, 1));
      }
    }
  });

  test('add up what belongs in each bar', () => {
    const days: WritingDays = {
      '2026-11-26': { boat: wrote(1) },
      '2026-12-14': { boat: wrote(10) },
      '2026-12-20': { boat: wrote(100), kettle: wrote(1000) },
      [today]: { kettle: wrote(0, 0, 4) },
    };
    const amounts = (range: Range, film: string | null) => fillBars(barsFor(range, today), days, 'words', film).map(({ amount }) => amount);
    expect(amounts('week', null)).toEqual([1100, 0, 0, 0, 0, 0, 0]);
    expect(amounts('week', 'boat')).toEqual([100, 0, 0, 0, 0, 0, 0]);
    expect(amounts('half', null).slice(-3)).toEqual([0, 1110, 0]);
    expect(amounts('year', null).slice(-2)).toEqual([1, 1110]);
    const bars = fillBars(barsFor('month', today), days, 'words', null);
    expect(daysWritten(bars, days, 'words', null)).toBe(2);
    expect(daysWritten(bars, days, 'minutes', null)).toBe(1);
    expect(daysWritten(bars, days, 'words', 'kettle')).toBe(1);
    expect(hasEarlier(bars, days)).toBe(true);
    expect(hasEarlier(barsFor('half', today), days)).toBe(false);
  });

  test('have easy numbers up the side, and always room for the tallest bar', () => {
    expect(linesFor(0, 'words')).toEqual([5, 10]);
    expect(linesFor(1240, 'words')).toEqual([500, 1000, 1500]);
    expect(linesFor(4900, 'words')).toEqual([2000, 4000, 6000]);
    expect(linesFor(0.4, 'pages')).toEqual([0.5, 1]);
    expect(linesFor(11.5, 'pages')).toEqual([5, 10, 15]);
    expect(linesFor(65, 'minutes')).toEqual([30, 60, 90]);
    expect(linesFor(1000, 'minutes').map((line) => axisText(line, 'minutes'))).toEqual(['6 h', '12 h', '18 h']);
    for (const measure of ['words', 'pages', 'minutes'] as const) {
      for (let most = 0; most < 20_000; most += 37.7) {
        const lines = linesFor(most, measure);
        expect(lines.at(-1), `${most} ${measure}`).toBeGreaterThanOrEqual(most);
        expect(lines.length).toBeLessThanOrEqual(3);
      }
    }
  });

  test('are easy to read out loud', () => {
    const name = (range: Range, on = today, back = 0) => stretchName(barsFor(range, on, back), range, on);
    expect(name('week')).toBe('20 – 26 Dec');
    expect(name('week', '2027-01-03')).toBe('28 Dec – 3 Jan');
    expect(name('week', '2027-01-03', 1)).toBe('21 – 27 Dec 2026');
    expect(name('month')).toBe('27 Nov – 26 Dec');
    expect(name('month', '2027-01-26', 1)).toBe('27 Nov – 26 Dec 2026');
    expect(name('half', today, 1)).toBe('29 Dec – 28 June');
    expect(name('half', '2027-02-01', 1)).toBe('9 Feb – 9 Aug 2026');
    expect(name('year')).toBe('Jan – Dec 2026');
    expect(name('year', '2027-03-01')).toBe('Apr 2026 – Mar 2027');
    expect(barName({ from: today }, 'week')).toBe('Saturday 26 December');
    expect(barName({ from: '2026-12-21' }, 'half')).toBe('Week of 21 December');
    expect(barName({ from: '2026-12-01' }, 'year')).toBe('December 2026');
    const ticks = (range: Range) => barsFor(range, today).map((_, index, bars) => tickText(bars, index, range)).filter(Boolean).join(' ');
    expect(ticks('week')).toBe('S M T W T F S');
    expect(ticks('month')).toBe('28 5 12 19 26');
    expect(ticks('half')).toBe('Jul Aug Sep Oct Nov Dec');
    expect(ticks('year')).toBe('J F M A M J J A S O N D');
    expect(restText('week', false)).toBe('A day off');
    expect(restText('week', true)).toBe('A fresh page');
    expect([amountText(1, 'words'), amountText(1240, 'words'), amountText(2.59, 'pages'), amountText(65.9, 'minutes'), amountText(120, 'minutes'), amountText(0.5, 'minutes')])
      .toEqual(['1 word', '1,240 words', '2.5 pages', '1 h 5 min', '2 h', '0 min']);
  });
});

describe('the file they’re kept in', () => {
  let folder: string;
  const path = () => join(folder, 'writing.json');
  beforeEach(async () => {
    folder = await mkdtemp(join(tmpdir(), 'writing-'));
  });
  afterEach(() => rm(folder, { recursive: true, force: true }));

  test('keeps adding to what’s there', async () => {
    const file = new WritingFile(path());
    expect([file.days, file.text]).toEqual([{}, null]);
    void file.add({ '2026-12-26': { boat: wrote(4) } });
    void file.add({ '2026-12-26': { boat: wrote(3) } });
    await file.finish();
    const again = new WritingFile(path());
    expect(again.days).toEqual({ '2026-12-26': { boat: wrote(7) } });
    await again.bringBack(JSON.stringify({ '2026-12-25': { boat: wrote(9) }, '2026-12-26': { boat: wrote(2) } }));
    expect(JSON.parse(await readFile(path(), 'utf8'))).toEqual({ '2026-12-25': { boat: wrote(9) }, '2026-12-26': { boat: wrote(7) } });
    await again.forget();
    expect(new WritingFile(path()).days).toEqual({});
  });

  test('starts again if it’s damaged, and never gets in the way when it can’t be written', async () => {
    await writeFile(path(), '{"2026-12-');
    const file = new WritingFile(path());
    expect(file.days).toEqual({});
    await rm(folder, { recursive: true });
    await writeFile(folder, 'There’s a file where the folder was.');
    await file.add({ '2026-12-26': { boat: wrote(4) } });
    expect(file.days).toEqual({ '2026-12-26': { boat: wrote(4) } });
  });
});
