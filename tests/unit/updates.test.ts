import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { homepage } from '../../package.json' with { type: 'json' };
import { setsToRemove } from '../../src/shared/updates/keep';
import { type NoteBlock, readNotes, type Words } from '../../src/shared/updates/notes';
import { readReleases } from '../../src/shared/updates/releases';
import type { BackupSet } from '../../src/shared/updates/state';
import { isNewer } from '../../src/shared/updates/versions';

test('knows which version is newer', () => {
  expect(isNewer('0.3.1', '0.3.0')).toBe(true);
  // By number, not by letter.
  expect(isNewer('0.3.10', '0.3.9')).toBe(true);
  expect(isNewer('v1.0.0', '0.99.99')).toBe(true);
  expect(isNewer('0.3.0', '0.3.0')).toBe(false);
  expect(isNewer('0.2.9', '0.3.0')).toBe(false);
  // Anything that isn't a plain version is never newer.
  for (const odd of ['', 'latest', '0.4', '0.4.0-beta', '0.4.0.1', '99999999.0.0']) expect(isNewer(odd, '0.3.0')).toBe(false);
});

describe('GitHub’s list of releases', () => {
  const sum = 'a'.repeat(64);
  const file = (version: string, ending: string, change = {}) => {
    const name = `Scripter-${version}-${ending}`;
    return { name, size: 1000, digest: `sha256:${sum}`, browser_download_url: `${homepage}/releases/download/v${version}/${name}`, ...change };
  };
  const release = (version: string, change = {}) => ({
    tag_name: `v${version}`, draft: false, prerelease: false, published_at: '2026-12-01T10:00:00Z', body: 'Notes',
    assets: [file(version, 'Mac-Apple-silicon.dmg'), file(version, 'Windows-Setup.exe')], ...change,
  });
  const read = (found: unknown, computer = 'win32') => readReleases(found, computer, homepage);

  test('gives the newest first, with the right file for the computer', () => {
    const found = [release('0.3.0'), release('0.3.10'), release('0.3.9')];
    expect(read(found).map(({ version }) => version)).toEqual(['0.3.10', '0.3.9', '0.3.0']);
    expect(read(found)[0]).toEqual({
      version: '0.3.10', at: Date.parse('2026-12-01T10:00:00Z'), notes: 'Notes',
      download: { name: 'Scripter-0.3.10-Windows-Setup.exe', address: `${homepage}/releases/download/v0.3.10/Scripter-0.3.10-Windows-Setup.exe`, size: 1000, sha256: sum },
    });
    expect(read(found, 'darwin')[0]!.download!.name).toBe('Scripter-0.3.10-Mac-Apple-silicon.dmg');
    // There's no download for anything else, but there's still something to say.
    expect(read(found, 'linux')[0]).toMatchObject({ version: '0.3.10', download: null });
  });

  test('leaves out tests, drafts, and ones that are still being made', () => {
    expect(read([release('0.4.0', { prerelease: true }), release('0.5.0', { draft: true }), release('0.6.0', { assets: [] })])).toEqual([]);
    const isOnlyMac = release('0.7.0', { assets: [file('0.7.0', 'Mac-Apple-silicon.dmg')] });
    expect(read([isOnlyMac])).toEqual([]);
    expect(read([isOnlyMac], 'darwin')).toHaveLength(1);
  });

  test('never downloads anything that isn’t from the project, or can’t be checked', () => {
    const with_ = (change: object) => read([release('0.4.0', { assets: [file('0.4.0', 'Windows-Setup.exe', change)] })])[0]!.download;
    expect(with_({})).not.toBeNull();
    expect(with_({ browser_download_url: 'https://example.com/Scripter-0.4.0-Windows-Setup.exe' })).toBeNull();
    expect(with_({ browser_download_url: `${homepage}.example.com/releases/download/v0.4.0/Scripter-0.4.0-Windows-Setup.exe` })).toBeNull();
    expect(with_({ digest: null })).toBeNull();
    expect(with_({ digest: 'md5:abc' })).toBeNull();
    expect(with_({ size: 0 })).toBeNull();
    expect(with_({ size: 5 * 2 ** 30 })).toBeNull();
    expect(with_({ name: '../Scripter-0.4.0-Windows-Setup.exe' })).toBeNull();
  });

  test('copes with an answer that isn’t a list', () => {
    for (const odd of [null, 'Hello', { message: 'Not found' }, [null], [3], [{}], [{ tag_name: 4 }]]) expect(read(odd)).toEqual([]);
  });
});

describe('release notes', () => {
  const plain = (words: Words) => words.map(({ text, isBold }) => (isBold ? `*${text}*` : text)).join('');
  const show = (blocks: NoteBlock[], depth = 0): string[] =>
    blocks.flatMap((block) => {
      const start = '  '.repeat(depth);
      if (block.kind !== 'list') return `${start}${block.kind}: ${plain(block.words)}`;
      return block.items.flatMap(({ words, inside }) => [`${start}${block.isNumbered ? '1.' : '-'} ${plain(words)}`, ...show(inside, depth + 1)]);
    });

  test('are laid out as headings, paragraphs and lists', () => {
    const notes = [
      'Goals, and a **page** for them.', 'It\'s all in one place.', '', '## What\'s new', '', '- **Goals.** Pages or words', '  - Days off are fine',
      '    - Really', '  - So are quiet ones', '- See [the guide](https://example.com/a) and `Settings`', '  for more', '', '### Fixed ###', '1. One', '2. *Two*', '', 'The end.',
    ].join('\n');
    expect(show(readNotes(notes))).toEqual([
      'paragraph: Goals, and a *page* for them. It’s all in one place.',
      '- *Goals.* Pages or words', '  - Days off are fine', '    - Really', '  - So are quiet ones', '- See the guide and Settings for more',
      'heading: Fixed', '1. One', '1. Two', 'paragraph: The end.',
    ]);
  });

  test('leave out what only helps with downloading, and never have any HTML', () => {
    const notes = [
      '## Which file to download', '', '| Mac | file |', '|---|---|', '', '- Ignore this', '', '## What’s new', '- <b>Kept</b><script>no</script>', '![A picture](a.png)',
      '<img src=x>', '```', 'code', '```', '---', '', '## Nothing here', '', '## The first time you open it', 'Not this.', '', '## Good to know', 'This.',
    ].join('\r\n');
    expect(show(readNotes(notes))).toEqual(['- Keptno', 'heading: Good to know', 'paragraph: This.']);
  });

  test('every version’s own notes have something to show', () => {
    const files = readdirSync('release-notes').filter((name) => name.endsWith('.md'));
    expect(files.length).toBeGreaterThan(3);
    for (const name of files) {
      const shown = show(readNotes(readFileSync(`release-notes/${name}`, 'utf8')));
      expect(shown.length, name).toBeGreaterThan(2);
      // Nothing that's only there to lay out the Releases page.
      expect(shown.filter((line) => /[|`<>]|\]\(|\*\*/.test(line)), name).toEqual([]);
    }
  });
});

describe('which backups to let go', () => {
  let madeAt = 100;
  const set = (before: string | null, size = 10): BackupSet => ({ key: `${before} ${--madeAt}`, madeAt, version: null, before, films: 1, hasSettings: true, missed: [], size });
  const removed = (sets: BackupSet[], bytes = 1000) => setsToRemove(sets, bytes).map((one) => sets.indexOf(one));

  test('keeps the newest few', () => {
    const sets = [set('0.9.0'), set('0.8.0'), set(null), set('0.7.0'), set(null), set(null), set('0.6.0'), set('0.5.0')];
    expect(removed(sets)).toEqual([5, 6, 7]);
    expect(removed(sets.slice(0, 5))).toEqual([]);
  });

  test('lets older ones go sooner when they’re big, but never the newest', () => {
    expect(removed([set('0.9.0', 600), set('0.8.0', 600), set('0.7.0', 100)])).toEqual([1, 2]);
    expect(removed([set('0.9.0', 5000)])).toEqual([]);
    // Making one to undo with never costs you the one from before the update.
    expect(removed([set(null, 900), set('0.9.0', 900), set(null, 900)])).toEqual([2]);
  });
});
