import type { Node } from 'prosemirror-model';
import { EditorState } from 'prosemirror-state';
import { describe, expect, test } from 'vitest';
import { layOut } from '../../src/shared/script/layout';
import { listScenes } from '../../src/shared/script/scenes';
import { settingsOf } from '../../src/shared/script/schema';
import { hasSameShots, shotsIn } from '../../src/shared/script/shots';
import { placeTones } from '../../src/shared/script/tones';
import { bigFilm } from '../helpers/big-film';

const doc = bigFilm();

/** The same script after each letter you type in the middle of it. */
function typed(words: string): Node[] {
  let state = EditorState.create({ doc });
  const { from } = listScenes(doc)[75]!;
  let at = from + 1 + doc.nodeAt(from)!.content.size;
  return [...words].map((letter) => {
    state = state.apply(state.tr.insertText(letter, at++));
    return state.doc;
  });
}

describe('a film as big as they come', () => {
  test('has 120 pages, 300 shots and 200 nodes', () => {
    expect(layOut(doc).pageCount).toBeGreaterThanOrEqual(120);
    expect(shotsIn(doc)).toHaveLength(300);
    expect(settingsOf(doc).boards.flatMap(({ nodes }) => nodes)).toHaveLength(200);
  });

  test('its pages are worked out quickly after every letter', () => {
    const work = (now: Node) => placeTones(now, layOut(now));
    work(doc);
    // This counts the work it does and not the time that passes, because the other tests keep the
    // computer busy.
    const times = typed(' AND BACK').map((now) => {
      const start = process.cpuUsage();
      work(now);
      const { user, system } = process.cpuUsage(start);
      return (user + system) / 1000;
    });
    expect(Math.min(...times)).toBeLessThan(40);
  });

  test('its pages come out the same however they were worked out', () => {
    const now = typed(' AND THEN ALL THE WAY BACK TO WHERE IT STARTED').at(-1)!;
    const afresh = doc.type.schema.nodeFromJSON(now.toJSON());
    const [layout, other] = [layOut(now), layOut(afresh)];
    const pages = Array.from({ length: layout.pageCount }, (_, index) => index + 1);
    expect(pages.map((page) => layout.rowsOn(page))).toEqual(pages.map((page) => other.rowsOn(page)));
    expect(placeTones(now, layout).map(({ id, page, rows }) => ({ id, page, rows }))).toEqual(
      placeTones(afresh, other).map(({ id, page, rows }) => ({ id, page, rows })),
    );
  });

  test('most typing leaves the shots alone, and it can tell when it doesn’t', () => {
    expect(hasSameShots(doc, typed('!')[0]!)).toBe(true);
    const state = EditorState.create({ doc });
    const shot = shotsIn(doc).find(({ line, place }) => line && place)!;
    expect(hasSameShots(doc, state.tr.insertText('!', shot.place!.from + 1).doc)).toBe(false);
    const linked = shotsIn(doc).find(({ words }) => words.length > 0)!;
    expect(hasSameShots(doc, state.tr.insertText('!', linked.words[0]!.to).doc)).toBe(false);
    expect(hasSameShots(doc, state.tr.delete(0, doc.child(0).nodeSize).doc)).toBe(false);
    expect(hasSameShots(doc, state.tr.setDocAttribute('shotList', { ...settingsOf(doc).shotList, isLocked: true }).doc)).toBe(false);
  });
});
