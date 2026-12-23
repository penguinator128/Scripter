import { strToU8, zipSync } from 'fflate';
import { describe, expect, test } from 'vitest';
import { type Credit, creditLines, readCredit, type RoleKey } from '../../src/shared/script/credits';
import { unpackFilm } from '../../src/shared/film/file';
import { readIndex, scriptIn } from '../../src/shared/film/film';
import { papers } from '../../src/shared/script/layout';
import { settingsOf } from '../../src/shared/script/schema';
import { titleSheet } from '../../src/shared/script/sheets';
import { emptyTitlePage, hasTitlePage, upgradeTitlePage } from '../../src/shared/script/title-page';
import { script } from '../helpers/script';

let count = 0;
const id = () => `id${count++}`;
const credit = (role: RoleKey, ...names: string[]): Credit => ({ id: id(), role, label: '', names });
const words = (...credits: Credit[]) => creditLines(credits).map(({ text }) => text);

describe('credits', () => {
  test('nothing is shown until a name is filled in', () => {
    expect(words(credit('written', ''), credit('directed', '  '))).toEqual([]);
    expect(hasTitlePage({ ...emptyTitlePage, credits: [credit('written', ' ')] })).toBe(false);
  });
  test('joins roles held by the same person', () => {
    expect(words(credit('directed', 'Josh'), credit('written', 'Josh'))).toEqual(['Written and Directed by Josh']);
    expect(words(credit('written', 'Josh'), credit('directed', 'josh '), credit('cinematography', 'Josh'))).toEqual([
      'Written, Directed and Filmed by Josh',
    ]);
  });
  test('keeps different people on their own lines, in the usual order', () => {
    expect(words(credit('cinematography', 'Sam'), credit('written', 'Josh'), credit('directed', 'Josh'))).toEqual([
      'Written and Directed by Josh',
      'Cinematography by Sam',
    ]);
  });
  test('writes several names the usual way, and knows the same group in another order', () => {
    expect(words(credit('produced', 'A', 'B', 'C'))).toEqual(['Produced by A, B and C']);
    expect(words(credit('written', 'A', 'B'), credit('directed', 'B', 'A'))).toEqual(['Written and Directed by A and B']);
    expect(words(credit('written', 'A', 'B'), credit('directed', 'A'))).toEqual(['Written by A and B', 'Directed by A']);
  });
  test('joins roles that are things, and never mixes them with ones that are actions', () => {
    expect(words(credit('sound', 'Sam'), credit('music', 'Sam'), credit('edited', 'Sam'))).toEqual([
      'Edited by Sam',
      'Music and Sound by Sam',
    ]);
    expect(words(credit('based', 'the novel by Kim'), { ...credit('custom', 'Lee'), label: 'Costumes' })).toEqual([
      'Costumes by Lee',
      'Based on the novel by Kim',
    ]);
  });
  test('your own wording is used until the names change', () => {
    const own = [{ automatic: 'Written by Josh', text: 'A film by Josh' }];
    expect(creditLines([credit('written', 'Josh')], own)[0]).toMatchObject({ text: 'A film by Josh', isOwn: true });
    expect(creditLines([credit('written', 'Sam')], own)[0]!.text).toBe('Written by Sam');
    expect(creditLines([credit('written', 'Sam')], [], true)[0]!.text).toBe('Written by\nSam');
  });
  test('reads credits written as words', () => {
    expect(readCredit('Written and directed by', 'Josh & Sam', id)).toMatchObject([
      { role: 'written', names: ['Josh', 'Sam'] },
      { role: 'directed', names: ['Josh', 'Sam'] },
    ]);
    expect(readCredit('A film by', 'Josh', id)).toMatchObject([{ role: 'custom', label: 'A film' }]);
  });
});

describe('the title page', () => {
  const rowsOf = (page: Partial<typeof emptyTitlePage>) =>
    titleSheet({ ...emptyTitlePage, ...page }, papers.a4).texts.map(({ x, y, spans }) => ({ x, y, text: spans[0]!.text }));

  test('older title pages keep every word', () => {
    const old = { title: 'My Film', credit: 'Screenplay:', author: 'Josh', source: 'From a dream', contact: 'me', date: 'May' };
    const rows = rowsOf(upgradeTitlePage(old, id)).map(({ text }) => text);
    expect(rows).toEqual(['MY FILM', 'Screenplay:', 'Josh', 'From a dream', 'me', 'May']);
    expect(rowsOf(upgradeTitlePage({ credit: 'Written by', author: 'Josh' }, id)).map(({ text }) => text)).toEqual([
      'Written by',
      'Josh',
    ]);
  });

  test('puts the title a third of the way down, and lifts the draft note clear of the corners', () => {
    const page = { title: 'My Film', contact: 'someone.with.a.long.name@mail.au\n0400 000 000', date: '23 December 2026' };
    const alone = rowsOf(page);
    expect(alone[0]!.y / papers.a4.height).toBeCloseTo(1 / 3, 1);
    const rows = rowsOf({ ...page, draftNote: 'FINAL PRODUCTION DRAFT\nincludes post-production dialogue', copyright: '© 2026 Josh' });
    const corners = rows.filter(({ text }) => /@|2026$|0400/.test(text)).map(({ y }) => y);
    const note = rows.filter(({ text }) => /DRAFT|includes|©/.test(text)).map(({ y }) => y);
    expect(note).toHaveLength(3);
    expect(Math.max(...note)).toBeLessThan(Math.min(...corners));
    for (const { x, text } of rows) expect(x + text.length * 7.2).toBeLessThanOrEqual(papers.a4.width - 71);
  });
});

test('projects saved by the first version still open, with their title page', () => {
  const doc = script([['action', 'Rain.']]).toJSON();
  const attrs = { titlePage: { title: 'My Film', credit: 'Written by', author: 'Josh', source: '', contact: 'me', date: '' }, paper: 'a4' };
  const data = { format: 'scripter-project', version: 1, id: 'one', script: { ...doc, attrs } };
  const parts = unpackFilm(zipSync({ 'project.json': strToU8(JSON.stringify(data)) }));
  const opened = scriptIn(parts, readIndex(parts).open);
  expect(opened.textContent).toBe('Rain.');
  expect(settingsOf(opened).titlePage).toMatchObject({ title: 'My Film', contact: 'me' });
  expect(creditLines(settingsOf(opened).titlePage.credits)[0]!.text).toBe('Written by Josh');
});
