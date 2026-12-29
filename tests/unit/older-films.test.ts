import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { packFilm, unpackFilm } from '../../src/shared/film/file';
import { fileVersion, filmWith, readIndex, readPart, scriptIn } from '../../src/shared/film/film';
import { isPicture, type Parts, versionPart } from '../../src/shared/film/parts';
import { listScenes } from '../../src/shared/script/scenes';
import { settingsOf } from '../../src/shared/script/schema';
import { gatherShots } from '../../src/shared/script/shots';
import { markWords } from '../../src/shared/script/watermark';
import { lineTexts } from '../helpers/script';

// These were written by the real 0.1, 0.2 and 0.3, with something in every part of them.
const open = (version: string): Parts => unpackFilm(readFileSync(`tests/files/made-in-${version}.scripter`));
const scriptOf = (parts: Parts) => scriptIn(parts, readIndex(parts).open);

describe.each([
  ['0.1', 'film00000001'],
  ['0.2', 'film00000002'],
])('a project from %s', (version, id) => {
  const parts = open(version);
  const doc = scriptOf(parts);
  const settings = settingsOf(doc);

  test('becomes a film with one script, and keeps its ID', () => {
    const index = readIndex(parts);
    expect(index).toMatchObject({ id, scripts: [{ name: 'Script 1' }] });
    expect(index.scripts).toHaveLength(1);
  });

  test('has every line it had, each as what it was', () => {
    const lines = lineTexts(doc);
    const expected: [string, string][] = [
      ['scene', 'EXT. CANAL - DAWN'],
      ['action', 'A paper boat floats past.'],
      ['character', 'INES'],
      ['parenthetical', '(kneeling)'],
      ['dialogue', 'Who folded you?'],
      ['character', 'NARRATOR'],
      ['dialogue', 'Nobody ever asked it that.'],
      ['character', 'INES'],
      ['dialogue', 'Wait.'],
      ['character', 'TOMAS'],
      ['dialogue', 'Leave it.'],
      ['transition', 'CUT TO:'],
      ['scene', 'INT. BOAT SHED - NIGHT'],
      ['action', 'Tools on every wall.'],
      ['note', 'Ask about the shed key.'],
      ['shot', 'Close up on the boat'],
      ['omitted', ''],
    ];
    const extra = version === '0.1' ? [] : ['fade', 'quote', 'audio', 'text', 'shot'];
    const found = lines.map(([type, text]) => [type, text.replace(/past\..+$/s, 'past.')]);
    for (const line of expected) expect(found).toContainEqual(line);
    expect(lines).toHaveLength(expected.length + extra.length);
    for (const type of extra) expect(lines.map(([type]) => type)).toContain(type);
  });

  test('keeps its scene details, bold words, voiceover, dual dialogue and omitted scene', () => {
    const scenes = listScenes(doc);
    expect(scenes.map(({ number, omitted }) => [number, omitted])).toMatchObject([['1', false], ['2', false], ['3', true]]);
    expect(scenes[0]!.info).toMatchObject({ synopsis: 'Ines finds the boat.', notes: 'Shoot this one early.', label: 'teal', status: 'Draft' });
    let bold = '';
    let voiceovers = 0;
    doc.descendants((node) => {
      if (node.marks.some(({ type }) => type.name === 'bold')) bold += node.text;
      if (node.attrs.vo) voiceovers++;
    });
    expect(bold).toBe('floats');
    expect(voiceovers).toBe(1);
    expect(doc.content.content.map(({ type }) => type.name)).toEqual(expect.arrayContaining(['dual', 'omitted']));
  });

  test('keeps its page setup and title page', () => {
    expect(settings).toMatchObject({
      paper: 'letter', printNotes: true, sceneNumbers: false, header: 'Boat', footer: 'Draft', labelNames: { teal: 'Water' },
    });
    expect(settings.titlePage).toMatchObject({ title: 'The Paper Boat', contact: 'test@example.com', date: '1 June 2026' });
    expect(settings.titlePage.credits[0]).toMatchObject({ role: 'written', names: ['Test Writer'] });
  });

  test('is just the same after it’s saved in the new format', () => {
    const again = unpackFilm(packFilm(parts));
    expect(Object.keys(again).sort()).toEqual(Object.keys(parts).sort());
    expect(scriptOf(again).eq(doc)).toBe(true);
  });
});

test('a project from 0.2 keeps its revisions, shots, boards, watermark and pictures', () => {
  const parts = open('0.2');
  const doc = scriptOf(parts);
  const settings = settingsOf(doc);
  expect(settings).toMatchObject({ markChanges: true, colourPages: false });
  // A watermark was only words then. It's a design now, and still looks the way it did.
  expect(markWords(settings.watermark!)).toBe('TEST COPY');
  expect(settings.watermark).toMatchObject({ lines: [{ font: 'courier', weight: 'bold' }], colour: '#000000', opacity: 0.13, isRepeated: false });
  expect(settings.revisions.map(({ name }) => name)).toEqual(['Blue Revision', 'Pink Revision']);
  expect(settings.lockedPages).not.toBeNull();
  expect(settings.titlePage).toMatchObject({ draftNote: 'Second draft', copyright: '© 2026', style: 'logo' });
  expect(settings.titlePage.credits).toHaveLength(2);
  expect(listScenes(doc)[0]!.info.tags).toEqual(['Water', 'Night shoot']);
  const marked = new Map<string, Record<string, unknown>>();
  doc.descendants((node) => void (node.attrs.id && marked.set(node.attrs.id as string, node.attrs)));
  expect(marked.get('line0005')).toMatchObject({ revision: 'rev1' });
  expect(marked.get('line0007')).toMatchObject({ original: { id: 'row1', text: 'VO - Nobody ever asked it that.' } });

  const shots = gatherShots(doc, listScenes(doc), settings.shotList);
  expect(shots).toHaveLength(3);
  const closeUp = shots.find(({ id }) => id === 'line0012')!;
  expect(closeUp.cells.lens).toBe('50mm');
  expect(shots.find(({ id }) => id === 'shotown1')!.cells.description).toBe('The key on its hook');
  expect(shots.filter(({ isDone }) => isDone).map(({ id }) => id)).toEqual(['line0018']);
  expect(settings.shotList.columns.find(({ key }) => key === 'lens')).toMatchObject({ isShown: true, width: 140 });

  const [scenes, ideas] = settings.boards;
  expect(scenes!.nodes.map(({ id, kind, text }) => [id, kind, text])).toEqual([
    ['n1', 'scene', ''], ['n2', 'idea', 'What if it sinks?'], ['n3', 'image', 'Folding'], ['n4', 'shot', ''],
  ]);
  expect(scenes!.links.map(({ label, direction }) => [label, direction])).toEqual([['then', 'forward'], ['', 'both']]);
  expect(scenes!.frames[0]).toMatchObject({ name: 'Opening', colour: 'green' });
  expect(ideas).toMatchObject({ name: 'Ideas', nodes: [{ text: 'Ask Ines about the ending' }] });

  // The same picture was in three places. It's kept once now, and all three point to it.
  const names = [settings.titlePage.logo!.data, closeUp.cells.image, scenes!.nodes[2]!.image];
  expect(new Set(names).size).toBe(1);
  expect(isPicture(names[0]!)).toBe(true);
  expect(Buffer.from(parts[names[0]!]!.slice(0, 4)).toString('latin1')).toBe('\x89PNG');
});

test('a film from 0.3 has everything in it, and is just the same when it’s saved again', () => {
  const parts = open('0.3');
  const index = readIndex(parts);
  expect(index).toMatchObject({ title: 'The Last Tram Home', scripts: [{ name: 'Script 1', pages: 1, scenes: 2 }] });
  // The draft before each revision was kept as it was.
  expect(index.versions.map(({ revision }) => revision)).toEqual([null, index.scripts[0]!.revisions[0]!.id]);
  for (const { id } of index.versions) expect(readPart(parts, versionPart(id)).childCount).toBeGreaterThan(10);

  const doc = scriptOf(parts);
  const settings = settingsOf(doc);
  expect(listScenes(doc).map(({ heading }) => heading)).toEqual(['INT TRAM DEPOT - NIGHT', 'EXT. DEPOT GATES - DAWN']);
  expect(settings.revisions.map(({ colour }) => colour)).toEqual(['blue', 'goldenrod']);
  expect(settings.items.map(({ name, category }) => [name, category])).toEqual([['brass bell', 'props'], ['paper lantern', 'props']]);
  expect(settings.stickies.map(({ text, arrows }) => [text, arrows.map(({ kind }) => kind)])).toEqual([
    ['Say it like it is a secret', ['words']], ['All one breath', ['lines']],
  ]);
  expect(settings.watermark?.lines.map(({ text }) => text)).toEqual(['PAPER LANTERN', 'PICTURES']);
  const board = settings.boards.find(({ id }) => id === index.scripts[0]!.board);
  expect(board).toMatchObject({ name: 'Where it goes', frames: [{ name: 'The end' }] });
  expect([board!.nodes.length, board!.links.length]).toEqual([5, 4]);

  const shots = gatherShots(doc, listScenes(doc), settings.shotList);
  expect(shots.map(({ cells }) => cells.description)).toEqual([
    'mid shot of Nora at the last tram', 'slow pan along the empty track', 'Over her shoulder, the gate and the light',
  ]);
  const sketch = shots[2]!.cells.frame;
  expect(isPicture(sketch) && Buffer.from(parts[sketch]!.slice(0, 4)).toString('latin1')).toBe('\x89PNG');

  const again = unpackFilm(packFilm(parts));
  expect(again).toEqual(parts);
  expect(scriptOf(again).toJSON()).toEqual(doc.toJSON());
});

test('a film made now says it’s the newest kind', () => {
  const parts = filmWith(scriptOf(open('0.1')));
  expect(JSON.parse(new TextDecoder().decode(parts['project.json']))).toMatchObject({ version: fileVersion });
});
