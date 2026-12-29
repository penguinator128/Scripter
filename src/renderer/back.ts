import { useEffect, useLayoutEffect, useRef } from 'react';
import { flushSync } from 'react-dom';
import type { App } from './app';
import { device } from './device';
import { Store } from './store';

/** What's open over everything else, with the newest last. Back closes these before it goes anywhere. */
const over = new Store<readonly (() => void)[]>([]);

/** Makes the browser's Back close this while it's open. Null for something Back should leave alone. */
export function useCloseWithBack(close: (() => void) | null): void {
  const latest = useRef(close);
  useEffect(() => void (latest.current = close));
  const isOn = close !== null;
  useLayoutEffect(() => {
    if (!isOn) return;
    const closeIt = () => latest.current?.();
    over.set([...over.value, closeIt]);
    return () => over.set(over.value.filter((one) => one !== closeIt));
  }, [isOn]);
}

/** How many times you could go back in here. On the first screen, with nothing open over it, there's nowhere. */
function stepsBack(app: App): number {
  const { value: path } = app.phonePath;
  const pages = !app.session.value ? 0 : app.view.value === 'film' ? 1 : device.value.isPhone ? 1 + path.length : 2;
  return pages + over.value.length;
}

/** Where the page is in the browser's own list of steps. It remembers this even when the page is opened again. */
const placeInList = (): number => (history.state as { place?: number } | null)?.place ?? 0;

/**
 * Makes the browser's Back button, or a swipe from the side of a phone, go back one step in here
 * instead of leaving the website. The browser only says Back's been pressed when it has something to
 * go back to, so whenever you go further in than ever before, this adds one more to its list. They
 * aren't taken away when you come back by yourself: there are just a few to spare.
 */
export function followBack(app: App, hasStarted: Promise<void>): void {
  let place = placeInList();
  let isLeaving = false;
  let leaving: ReturnType<typeof setTimeout> | undefined;
  // Pressing it twice quickly waits for the first one, which could be saving. Pressing it before the
  // film you were in has opened again waits for that.
  let work = hasStarted;

  const makeRoom = () => {
    while (place < stepsBack(app)) history.pushState({ place: ++place }, '');
  };

  /** Goes to whatever was open before Scripter. If nothing was, the next press closes the tab or the app, where Back does that. */
  const leave = () => {
    isLeaving = true;
    history.go(-place - 1);
    leaving = setTimeout(() => {
      if (place > 0) history.go(-place);
      else isLeaving = false;
    }, 500);
  };

  const goBack = async (steps: number) => {
    if (steps > 0 && stepsBack(app) === 0) return leave();
    for (let more = steps; more > 0 && stepsBack(app) > 0; more--) {
      const close = over.value.at(-1);
      if (close) flushSync(close);
      else await app.goBack();
    }
    makeRoom();
  };

  window.addEventListener('popstate', () => {
    const steps = place - placeInList();
    place = placeInList();
    if (isLeaving) isLeaving = false;
    else work = work.then(() => goBack(steps));
  });
  // Coming back from another website can show this one just as it was left.
  window.addEventListener('pagehide', () => clearTimeout(leaving));
  window.addEventListener('pageshow', () => {
    place = placeInList();
    isLeaving = false;
  });
  void hasStarted.then(() => {
    for (const store of [app.session, app.view, app.phonePath, device, over]) store.watch(makeRoom);
    makeRoom();
  });
}
