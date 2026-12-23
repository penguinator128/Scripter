import { history, undo } from 'prosemirror-history';
import type { Node } from 'prosemirror-model';
import { type Command, EditorState, TextSelection, type Transaction } from 'prosemirror-state';
import type { EditorView } from 'prosemirror-view';
import { describe, expect, test } from 'vitest';
import { acceptOffer, offerIn, offers, refuseOffer } from '../../src/renderer/editor/plugins/offers';
import {
  changeWithTab,
  elementFromTyping,
  enter,
  enterWith,
  removeVoiceoverMark,
  setElement,
  toggleDual,
  toggleExtension,
} from '../../src/renderer/editor/typing';
import { lineTexts, script } from '../helpers/script';

/** Puts the cursor in a line. By default it goes at the end of the last line. */
function open(doc: Node, line = -1, offset?: number): EditorState {
  const positions: { pos: number; size: number }[] = [];
  doc.descendants((node, pos) => {
    if (node.type.name === 'line') positions.push({ pos, size: node.content.size });
  });
  const { pos, size } = positions.at(line)!;
  return EditorState.create({ doc, selection: TextSelection.create(doc, pos + 1 + (offset ?? size)) });
}

function run(state: EditorState, command: Command): EditorState {
  let next = state;
  command(state, (tr) => (next = state.apply(tr)));
  return next;
}

/** Types the way the real editor does, one character at a time. */
function type(state: EditorState, text: string): EditorState {
  for (const character of text) {
    if (character === '\n') state = run(state, enter);
    else if (character === '\t') state = run(state, changeWithTab(1));
    else {
      const { from, to } = state.selection;
      const smart: Transaction | null = elementFromTyping(state, from, to, character);
      state = state.apply(smart ?? state.tr.insertText(character, from, to));
    }
  }
  return state;
}

test('writes a scene using only Enter and Tab', () => {
  const typed = type(
    open(script([['scene', '']])),
    'INT. ROOM - NIGHT\nRain on the window.\n\tSam\n(quietly)\nYou came back.\n\tCUT TO:',
  );
  expect(lineTexts(typed.doc)).toEqual([
    ['scene', 'INT. ROOM - NIGHT'],
    ['action', 'Rain on the window.'],
    ['character', 'Sam'],
    ['parenthetical', '(quietly)'],
    ['dialogue', 'You came back.'],
    ['character', 'CUT TO:'],
  ]);
});

describe('noticing the element while typing', () => {
  test('INT. and EXT. become scene headings', () => {
    const doc = type(open(script([['action', '']])), 'ext. park').doc;
    expect(lineTexts(doc)).toEqual([['scene', 'ext. park']]);
  });
  test('a word that only starts with int stays as action', () => {
    expect(lineTexts(type(open(script([['action', '']])), 'Into the dark. Int').doc)).toEqual([
      ['action', 'Into the dark. Int'],
    ]);
  });
  test('CUT TO: becomes a transition, and a scene heading follows', () => {
    const doc = type(open(script([['action', '']])), 'CUT TO:\nINT. CAR').doc;
    expect(lineTexts(doc)).toEqual([['transition', 'CUT TO:'], ['scene', 'INT. CAR']]);
  });
  test.each(['(V.O.)', '(vo)', '(voiceover)'])('%s becomes the V.O. marker', (mark) => {
    const state = type(open(script([['character', '']])), `Narrator ${mark}`);
    expect(state.doc.child(0).attrs.vo).toBe(true);
    expect(lineTexts(state.doc)).toEqual([['character', 'Narrator']]);
    expect(run(state, removeVoiceoverMark).doc.child(0).attrs.vo).toBe(false);
  });
});

describe('working out what a line is only when asked to', () => {
  /** An editor that's set to Automatic, Ask Me or Off, with a way to type into it. */
  function editor(detection: 'automatic' | 'ask' | 'off') {
    const state = EditorState.create({ doc: script([['action', '']]), plugins: [offers(() => detection)] });
    const view = { state, dispatch: (tr: Transaction) => void (view.state = view.state.apply(tr)) } as EditorView;
    const write = (text: string) => {
      for (const character of text) {
        const { from, to } = view.state.selection;
        if (character === '\n') enterWith(() => detection === 'automatic')(view.state, view.dispatch);
        else {
          const smart = elementFromTyping(view.state, from, to, character, detection === 'automatic');
          view.dispatch(smart ?? view.state.tr.insertText(character, from, to));
        }
      }
    };
    return { view, write, lines: () => lineTexts(view.state.doc) };
  }

  test('Off leaves every line the way you typed it', () => {
    const { view, write, lines } = editor('off');
    write('INT. CAR\nCUT TO:\nHello');
    expect(lines()).toEqual([['action', 'INT. CAR'], ['action', 'CUT TO:'], ['action', 'Hello']]);
    expect(offerIn(view.state)).toBeNull();
  });
  test('Ask Me offers, and only changes the line when you say yes', () => {
    const { view, write, lines } = editor('ask');
    write('INT. CAR');
    expect(offerIn(view.state)).toMatchObject({ type: 'scene', name: 'Scene Heading' });
    expect(lines()).toEqual([['action', 'INT. CAR']]);
    expect(acceptOffer(view)).toBe(true);
    expect(lines()).toEqual([['scene', 'INT. CAR']]);
    expect(offerIn(view.state)).toBeNull();
  });
  test('Automatic changes it for you', () => {
    const { write, lines } = editor('automatic');
    write('INT. CAR\nThey wait.');
    expect(lines()).toEqual([['scene', 'INT. CAR'], ['action', 'They wait.']]);
  });
});

describe('Enter', () => {
  test('in the middle of a line splits it without losing a character', () => {
    const state = run(open(script([['dialogue', 'You came back.']]), 0, 4), enter);
    expect(lineTexts(state.doc)).toEqual([['dialogue', 'You '], ['dialogue', 'came back.']]);
    expect(state.doc.child(0).attrs.id).not.toBe(state.doc.child(1).attrs.id);
  });
  test('at the start of a line makes room above it', () => {
    const doc = script([['scene', 'INT. CAR']]);
    const state = run(open(doc, 0, 0), enter);
    expect(lineTexts(state.doc)).toEqual([['action', ''], ['scene', 'INT. CAR']]);
    expect(state.doc.child(1).attrs.id).toBe(doc.child(0).attrs.id);
  });
  test('on an empty line changes the element instead of piling up blank lines', () => {
    const state = run(open(script([['dialogue', 'Hi.'], ['character', '']])), enter);
    expect(lineTexts(state.doc)).toEqual([['dialogue', 'Hi.'], ['action', '']]);
  });
});

test('changing the element and back leaves the words and the scene details alone', () => {
  const doc = script([['scene', 'INT. CAR']]);
  const info = { synopsis: 'They leave.', notes: '', label: null, status: null };
  let state = open(doc);
  state = state.apply(state.tr.setNodeAttribute(0, 'scene', info));
  for (const choice of ['parenthetical', 'voiceover', 'shot', 'scene'] as const) {
    state = run(state, setElement(choice));
  }
  expect(lineTexts(state.doc)).toEqual([['scene', 'INT. CAR']]);
  expect(state.doc.child(0).attrs.scene).toEqual(info);
});

test('dual dialogue puts two speeches side by side, and splits them again', () => {
  const doc = script([
    ['character', 'SAM'], ['dialogue', 'Stop.'],
    ['character', 'ALEX'], ['parenthetical', '(over)'], ['dialogue', 'Go.'],
    ['action', 'Silence.'],
  ]);
  const dual = run(open(doc, 1), toggleDual);
  expect(dual.doc.child(0).type.name).toBe('dual');
  expect(lineTexts(dual.doc)).toEqual(lineTexts(doc));
  dual.doc.check();
  expect(run(dual, toggleDual).doc.eq(doc)).toBe(true);
  // From the second speech it finds the one before it.
  expect(run(open(doc, 4), toggleDual).doc.child(0).type.name).toBe('dual');
  // There's nothing to pair a lone line of action with.
  expect(toggleDual(open(doc, 5))).toBe(false);
});

test('FADE IN: and INTERCUT are noticed, and a scene heading follows FADE IN:', () => {
  const doc = type(open(script([['action', '']])), 'FADE IN:\nINT. CAR\nINTERCUT - PHONE CALL\n').doc;
  expect(lineTexts(doc)).toEqual([
    ['fade', 'FADE IN:'], ['scene', 'INT. CAR'], ['intercut', 'INTERCUT - PHONE CALL'], ['action', ''],
  ]);
  expect(lineTexts(type(open(script([['action', '']])), 'Intercut with her.\n').doc)[0]![0]).toBe('action');
});

test('adds, swaps and removes what follows a name, from anywhere in the speech', () => {
  let state = open(script([['voiceover', 'Sam'], ['parenthetical', '(low)'], ['dialogue', 'Hi.']]));
  const cue = () => [state.doc.child(0).textContent, state.doc.child(0).attrs.vo];
  state = run(state, toggleExtension("(CONT'D)"));
  expect(cue()).toEqual(["Sam (V.O.) (CONT'D)", false]);
  state = run(state, toggleExtension('(O.S.)'));
  expect(cue()).toEqual(["Sam (O.S.) (CONT'D)", false]);
  state = run(state, toggleExtension('(O.S.)'));
  state = run(state, toggleExtension("(CONT'D)"));
  expect(cue()).toEqual(['Sam', false]);
  state = run(state, toggleExtension('(V.O.)'));
  expect(cue()).toEqual(['Sam', true]);
  expect(toggleExtension('(O.S.)')(open(script([['action', 'Rain.']])))).toBe(false);
});

describe('offering a shot while you type', () => {
  const editor = (detection: 'automatic' | 'ask' | 'off' = 'automatic') => {
    let state = EditorState.create({ doc: script([['action', '']]), plugins: [offers(() => detection), history()] });
    const view = {
      get state() {
        return state;
      },
      dispatch: (tr: Transaction) => void (state = state.apply(tr)),
    } as EditorView;
    const write = (text: string) => {
      for (const character of text) view.dispatch(state.tr.insertText(character));
    };
    return { view, write };
  };

  test('says which boxes it would fill in, and only changes the line when you say yes', () => {
    const { view, write } = editor();
    write('Slow pan to the gate');
    expect(offerIn(view.state)).toMatchObject({ kind: 'shot', details: { movement: 'Slow pan', size: '' } });
    expect(lineTexts(view.state.doc)).toEqual([['action', 'Slow pan to the gate']]);
    acceptOffer(view);
    expect(lineTexts(view.state.doc)).toEqual([['shot', 'Slow pan to the gate']]);
    // One Undo takes back the change, and leaves every word you typed.
    undo(view.state, view.dispatch);
    expect(lineTexts(view.state.doc)).toEqual([['action', 'Slow pan to the gate']]);
  });
  test('asks about “Ms” once the name’s finished, and remembers that it’s a name', () => {
    const { view, write } = editor();
    write('Ms Finch');
    expect(offerIn(view.state)).toBeNull();
    write(' waits');
    expect(offerIn(view.state)).toMatchObject({ kind: 'title', title: 'Ms Finch' });
    refuseOffer(view);
    expect(offerIn(view.state)).toBeNull();
    expect(view.state.doc.attrs.ignored).toEqual(['title:MS FINCH']);
    write(' by the gate');
    expect(offerIn(view.state)).toBeNull();
  });
  test('says nothing about ordinary words, or when detection is off', () => {
    const { view, write } = editor();
    write('Edie pans for gold in the wide river');
    expect(offerIn(view.state)).toBeNull();
    const off = editor('off');
    off.write('Slow pan to the gate');
    expect(offerIn(off.view.state)).toBeNull();
  });
});

describe('brackets after somebody speaks', () => {
  const speech = (): EditorState => open(script([['character', 'EDIE'], ['dialogue', 'Forty one.']]));
  test('start a direction under the name', () => {
    const typed = type(speech(), '\n(pause)');
    expect(lineTexts(typed.doc).at(-1)).toEqual(['parenthetical', '(pause)']);
  });
  test('and pressing Enter twice moves it to the far left', () => {
    expect(lineTexts(type(speech(), '\n(pause)\n\n').doc)).toEqual([
      ['character', 'EDIE'], ['dialogue', 'Forty one.'], ['action', '(pause)'], ['action', ''],
    ]);
  });
  test('unless you keep talking', () => {
    expect(lineTexts(type(speech(), '\n(pause)\nForty two.').doc).slice(2)).toEqual([
      ['parenthetical', '(pause)'], ['dialogue', 'Forty two.'],
    ]);
  });
  test('anywhere else they’re just brackets', () => {
    expect(lineTexts(type(open(script([['action', '']])), '(pause)').doc)).toEqual([['action', '(pause)']]);
  });
});
