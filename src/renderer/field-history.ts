// Undo and Redo for boxes that aren't part of the film, such as a search. The browser keeps a single list
// for the whole window, so its own Undo could reach out of a box and take something out of the script.

export type TextField = HTMLInputElement | HTMLTextAreaElement;

const notText = new Set(['checkbox', 'radio', 'range', 'color', 'file', 'button', 'submit', 'reset', 'image', 'hidden']);

/** A box you type in. Ticks and sliders are inputs too. */
export const isTextField = (element: unknown): element is TextField =>
  element instanceof HTMLTextAreaElement || (element instanceof HTMLInputElement && !notText.has(element.type));

interface Moment {
  text: string;
  from: number | null;
  to: number | null;
}

/** Letters typed one after the other are one step, up to a pause. */
const pause = 700;

/** The box you typed in last, and what it's said since. Going to another one starts again. */
let box: TextField | null = null;
let now = '';
let past: Moment[] = [];
let future: Moment[] = [];
let last = { kind: '', at: 0 };
let before: Moment | null = null;
let isStepping = false;

const momentOf = ({ value, selectionStart, selectionEnd }: TextField): Moment => ({ text: value, from: selectionStart, to: selectionEnd });

/** Keeps track of what's typed in every box. */
export function watchFields(): void {
  document.addEventListener('beforeinput', ({ target }) => {
    if (isTextField(target)) before = momentOf(target);
  }, true);
  document.addEventListener('input', (event) => {
    const { target, timeStamp } = event;
    if (!isTextField(target) || isStepping) return;
    if (target !== box || before?.text !== now) [box, past, last] = [target, [], { kind: '', at: 0 }];
    const kind = (event as InputEvent).inputType ?? '';
    const goesOn = kind === last.kind && /^(insertText|insertCompositionText|deleteContent\w+)$/.test(kind) && timeStamp - last.at < pause;
    if (before && !(goesOn && past.length > 0)) past.push(before);
    [before, future, last, now] = [null, [], { kind, at: timeStamp }, target.value];
  }, true);
}

/** Takes back the last thing you typed in a box, or puts it back. False when there's nothing left to do in it. */
export function stepField(field: TextField, command: 'undo' | 'redo'): boolean {
  const [from, to] = command === 'undo' ? [past, future] : [future, past];
  // Something else has changed what it says since, so those steps don't fit any more.
  if (field !== box || field.value !== now || from.length === 0) return false;
  to.push(momentOf(field));
  const moment = from.pop()!;
  // Set the way the browser does it, so whatever's listening to the box hears about it.
  const kind = field instanceof HTMLTextAreaElement ? HTMLTextAreaElement : HTMLInputElement;
  Object.getOwnPropertyDescriptor(kind.prototype, 'value')!.set!.call(field, moment.text);
  if (moment.from !== null) field.setSelectionRange(moment.from, moment.to);
  now = field.value;
  last = { kind: '', at: 0 };
  isStepping = true;
  field.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: command === 'undo' ? 'historyUndo' : 'historyRedo' }));
  isStepping = false;
  return true;
}
