import { isAppleTouch } from '../shared/platform';
import { isTextField } from './field-history';
import { Store } from './store';

/** What you're using it on right now. Turning an iPad round, or making the window smaller, can change it. */
export interface Device {
  /** You point with your fingers, so everything you press is bigger. */
  isTouch: boolean;
  /** There's only room for one panel at a time. */
  isPhone: boolean;
}

const touch = matchMedia('(pointer: coarse)');
/** One held upright, and one on its side. The on-screen keyboard makes neither of these smaller. */
const small = matchMedia('(width < 640px), (height < 500px) and (pointer: coarse)');
const read = (): Device => ({ isTouch: touch.matches, isPhone: small.matches });

/** How much bigger everything is for fingers. */
export const sizeOnTouch = (isTouch: boolean): number => (isTouch ? 1.2 : 1);

export const device = new Store<Device>(read());
/** How much of the bottom of the window the on-screen keyboard is over, in pixels. */
export const covered = new Store(0);

/** Any less than this is only the thin bar you get with a real keyboard. */
const smallestKeyboard = 140;
/** Whether the on-screen keyboard is up. */
export const isKeyboardUp = (height: number): boolean => height > smallestKeyboard;

/** The last key you pressed was on a real keyboard, such as one attached to an iPad. */
let hasKeys = false;

/** Whether putting the cursor somewhere would bring up the on-screen keyboard, over half of what you're looking at. */
export const opensKeyboard = (): boolean => device.value.isTouch && !hasKeys && !isKeyboardUp(covered.value);

/** How far you can move and still only have pressed something, in pixels. Fingers aren't as steady as a mouse. */
export const steady = (): number => (device.value.isTouch ? 9 : 3);

const root = document.documentElement;

function show(): void {
  root.toggleAttribute('data-touch', device.value.isTouch);
  root.toggleAttribute('data-phone', device.value.isPhone);
}

/** What you've just tapped to type in could be under the on-screen keyboard once that's up. */
export function showWhereYouType(): void {
  const { activeElement: box } = document;
  if (isKeyboardUp(covered.value) && isTextField(box)) box.scrollIntoView({ block: 'nearest' });
}

function fitAboveKeyboard(viewport: VisualViewport): void {
  // Pinching to look closer makes this smaller as well, and then nothing has to move.
  const missing = Math.round(root.clientHeight - viewport.height * viewport.scale);
  const hidden = missing > 40 ? missing : 0;
  const isMore = hidden > covered.value;
  root.style.setProperty('--covered', `${hidden}px`);
  root.toggleAttribute('data-covered', hidden > 0);
  if (isKeyboardUp(hidden)) hasKeys = false;
  // An iPhone also slides the page up to show what you're typing in. There's room for it without that now.
  if (hidden > 0 && viewport.scale < 1.01) scrollTo(0, 0);
  covered.set(hidden);
  if (isMore) showWhereYouType();
}

/** Starts following all of this. */
export function watchDevice(): void {
  for (const query of [touch, small]) query.addEventListener('change', () => device.set(read()));
  device.watch(show);
  show();
  const { visualViewport } = window;
  for (const name of ['resize', 'scroll']) visualViewport?.addEventListener(name, () => fitAboveKeyboard(visualViewport));
  window.addEventListener('keydown', () => (hasKeys = !isKeyboardUp(covered.value)), true);
  // Without this, an iPhone zooms in on every small box you type in. Pinching still works.
  if (isAppleTouch) document.querySelector<HTMLMetaElement>('meta[name=viewport]')!.content += ', maximum-scale=1';
}
