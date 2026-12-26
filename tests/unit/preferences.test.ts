import { describe, expect, test } from 'vitest';
import { type Command, commandList } from '../../src/shared/commands';
import { differentNames, exportNameFor } from '../../src/shared/film/names';
import { defaultPreferences, readPreferences } from '../../src/shared/preferences';
import { markFromWords } from '../../src/shared/script/watermark';
import { clashWith, keysFrom, reasonNot, shortcutsWith, usualShortcut } from '../../src/shared/shortcuts';
import { builtInWorkspaces } from '../../src/shared/workspaces';

describe('reading saved settings', () => {
  test('keeps what makes sense, and goes back to normal for the rest', () => {
    const saved = {
      theme: 'light', darkness: 250, lightness: 100, accent: 'red', desk: '#123456', statusBar: ['words', 4],
      detection: 'sometimes', autosave: 30, backupCount: 'lots', words: ['Tully'], shortcuts: { bold: 'F5' },
    };
    expect(readPreferences(saved)).toEqual({
      ...defaultPreferences,
      theme: 'light', lightness: 100, desk: '#123456', autosave: 30, words: ['Tully'], shortcuts: { bold: 'F5' },
    });
  });
  test('copes with nothing, or with something else entirely', () => {
    for (const saved of [undefined, null, 'dark', [], 4]) expect(readPreferences(saved)).toEqual(defaultPreferences);
  });
  test('a watermark that’s been saved is still there', () => {
    const watermarks = [{ name: 'Draft', design: markFromWords('DRAFT')! }];
    expect(readPreferences({ watermarks, newWatermark: 'Draft' })).toMatchObject({ watermarks, newWatermark: 'Draft' });
    expect(readPreferences({ watermarks: [{ name: 'Odd', design: null }] }).watermarks).toEqual([]);
  });
  test('keeps every setting from 0.2', () => {
    const { dock } = builtInWorkspaces[1]!;
    const saved = {
      recent: ['/films/Kite.scripter'], backupLimitMB: 500, dock, workspace: 'Mine', workspaces: [{ name: 'Mine', dock }], theme: 'light',
      pageView: false, darkPage: true, typewriter: true, spellcheck: false, zoom: 1.25, words: ['gaffer'],
    };
    expect(readPreferences(saved)).toMatchObject(saved);
  });
});

describe('names for exports', () => {
  const now = new Date(2027, 2, 5);
  const name = (pattern: string, details = {}) => exportNameFor(pattern, { title: 'The Paper Boat', ...details }, now);
  test('fills in the parts you chose', () => {
    expect(name('[title]')).toBe('The Paper Boat');
    expect(name('[title] - [date]')).toBe('The Paper Boat - 2027-03-05');
    expect(name('[Draft] [title]', { draft: 'Blue' })).toBe('Blue The Paper Boat');
    expect(name('[title]', { part: 'Shot List' })).toBe('The Paper Boat - Shot List');
  });
  test('leaves out a blank part and whatever joined it on', () => {
    expect(name('[title] - [draft] - [date]')).toBe('The Paper Boat - 2027-03-05');
    expect(name('[draft] - [title]')).toBe('The Paper Boat');
    expect(name('[title] - [draft]')).toBe('The Paper Boat');
  });
  test('a long title gives way, so you can always tell the files apart', () => {
    const title = 'The Extraordinarily Long and Winding Story of a Paper Boat That Would Not Sink No Matter How Hard It Rained';
    const [one, other] = ['Shot List - Ana Ferreira', 'Shot List - Sam Okafor'].map((part) => name('[title]', { title, part }));
    expect(one).toMatch(/^The Extraordinarily Long .* - Shot List - Ana Ferreira$/);
    expect(one).not.toBe(other);
    expect(one!.length).toBeLessThanOrEqual(100);
  });
  test('files going in the same place never share a name', () => {
    expect(differentNames(['Boat', 'boat', 'Oar', 'Boat', 'Boat 2'])).toEqual(['Boat', 'boat 2', 'Oar', 'Boat 3', 'Boat 2 2']);
  });
  test('always gives a name every computer accepts', () => {
    expect(name('')).toBe('The Paper Boat');
    expect(name('[title]: 1/2?')).toBe('The Paper Boat 1 2');
    expect(exportNameFor('[title]', { title: '' }, now)).toBe('Untitled');
  });
});

describe('shortcuts', () => {
  const press = (key: string, code: string, held: Partial<KeyboardEvent> = {}) => ({
    key, code, metaKey: false, ctrlKey: false, altKey: false, shiftKey: false, ...held,
  });
  test('are written the same way on every computer', () => {
    expect(keysFrom(press('b', 'KeyB', { ctrlKey: true }), false)).toBe('CmdOrCtrl+B');
    expect(keysFrom(press('b', 'KeyB', { metaKey: true }), true)).toBe('CmdOrCtrl+B');
    // Option types a different letter on a Mac, and Shift a different sign.
    expect(keysFrom(press('∫', 'KeyB', { metaKey: true, altKey: true }), true)).toBe('CmdOrCtrl+Alt+B');
    expect(keysFrom(press('<', 'Comma', { ctrlKey: true, shiftKey: true }), false)).toBe('CmdOrCtrl+Shift+,');
    expect(keysFrom(press('!', 'Digit1', { ctrlKey: true, shiftKey: true }), false)).toBe('CmdOrCtrl+Shift+1');
    expect(keysFrom(press('ArrowUp', 'ArrowUp', { altKey: true }), false)).toBe('Alt+Up');
    expect(keysFrom(press('Shift', 'ShiftLeft', { shiftKey: true }), false)).toBeNull();
  });
  test('can’t take keys that are needed for typing, or by the computer', () => {
    for (const keys of ['CmdOrCtrl+C', 'F10', 'Shift+F10']) expect(reasonNot(keys, false)).toMatch(/computer/);
    expect(reasonNot('Shift+A', false)).toMatch(/Ctrl/);
    expect(reasonNot('A', true)).toMatch(/Command/);
    for (const keys of ['F6', 'CmdOrCtrl+Shift+9', 'CmdOrCtrl+Alt+J']) expect(reasonNot(keys, false)).toBeNull();
  });
  test('only the ones you changed are different', () => {
    const all = shortcutsWith({ bold: 'CmdOrCtrl+Alt+J', italic: '' });
    expect(all).toMatchObject({ bold: 'CmdOrCtrl+Alt+J', underline: usualShortcut('underline') });
    expect(all).not.toHaveProperty('italic');
    expect(clashWith('CmdOrCtrl+Alt+J', 'underline', all)).toBe('bold');
    expect(clashWith('CmdOrCtrl+Alt+J', 'bold', all)).toBeNull();
  });
  test('no two start out the same, and every one is allowed', () => {
    const all = shortcutsWith({});
    for (const command of Object.keys(commandList) as Command[]) {
      const keys = all[command];
      if (!keys) continue;
      expect(clashWith(keys, command, all)).toBeNull();
      // Undo, Find and a few others are fine: they're only kept from being chosen for something else.
      expect([command, reasonNot(keys, false) ?? 'fine']).toEqual([command, 'fine']);
    }
  });
});
