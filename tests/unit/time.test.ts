import { expect, test } from 'vitest';
import { addTimes, readTime, timeText } from '../../src/shared/time';

test('reads a length of time however it’s written', () => {
  const minutes = (text: string) => {
    const time = readTime(text);
    return time === null ? null : time / 60;
  };
  for (const text of ['90', '90 min', '1:30', '1h30', '1 h 30 min', '1.5 hours', '1 hour and 30 minutes', '~90 mins', 'about 1 hr 30']) {
    expect(minutes(text), text).toBe(90);
  }
  expect(minutes('45 sec')).toBe(0.75);
  expect(minutes('2 min 30')).toBe(2.5);
  expect(readTime('0:01:05')).toBe(65);
  for (const text of ['', 'ask Priya', '10-15 min', '20 metres', '1:75', '5 min later']) expect(minutes(text), text).toBeNull();
});

test('adds up the ones it can read', () => {
  expect(addTimes(['20 min', '', '1 h', 'not sure'])).toBe(4800);
  expect(addTimes(['', 'not sure'])).toBeNull();
  expect([0, 45, 60, 5400, 3661].map(timeText)).toEqual(['0 min', '45 sec', '1 min', '1 h 30 min', '1 h 1 min 1 sec']);
});
