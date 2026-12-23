import { expect, test } from 'vitest';
import { closestFirst } from '../../src/renderer/spelling/closest';

test('the likeliest correction comes first', () => {
  expect(closestFirst('agian', ['avian', 'again', 'Asian'])[0]).toBe('again');
  expect(closestFirst('begining', ['begging', 'beginning', 'begriming'])[0]).toBe('beginning');
  expect(closestFirst('teh', ['tea', 'the', 'eh'])[0]).toBe('the');
  expect(closestFirst('Harbuor', ['Harbour', 'Harbor'])[0]).toBe('Harbour');
});

test('ones that are just as likely stay in order', () => {
  expect(closestFirst('cat', ['cot', 'cut', 'cap'])).toEqual(['cot', 'cut', 'cap']);
});
