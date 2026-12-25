import { type RefObject, useEffect } from 'react';
import { flushSync } from 'react-dom';
import type { App } from './app';

/** Something with pages that can be scrolled, next to another one. */
interface Scroller {
  desk: HTMLElement;
  pages: number;
  /** Which page it was at when they were joined up, such as 2.5 for halfway down the third. Null while it's hidden. */
  start: number | null;
  /** Where it's been moved to match another one, so its own scroll event isn't passed back. */
  movedTo: number | null;
}

/** The script stays where it is behind another tab, so it doesn't move with the others until it's back. */
const isShown = ({ desk }: Scroller) => desk.clientHeight > 0 && !desk.closest('[hidden]');
const pageHeight = ({ desk, pages }: Scroller) => desk.scrollHeight / Math.max(1, pages);
const placeOf = (one: Scroller) => (isShown(one) ? one.desk.scrollTop / pageHeight(one) : 0);

/** Pages that scroll together, side by side. */
export class ScrollGroup {
  readonly #scrollers = new Set<Scroller>();

  /** Gives back what takes it out again. */
  add(desk: HTMLElement, pages: number, isOn: () => boolean): () => void {
    const one: Scroller = { desk, pages, start: 0, movedTo: null };
    this.#scrollers.add(one);
    this.joinUp();
    const onScroll = () => isOn() && this.#follow(one);
    desk.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      this.#scrollers.delete(one);
      desk.removeEventListener('scroll', onScroll);
    };
  }

  /** They move together from wherever each one is now, so two drafts can be lined up first. */
  joinUp(): void {
    for (const one of this.#scrollers) one.start = isShown(one) ? placeOf(one) : null;
  }

  /** Does something that moves panels around, with everything still at the same page afterwards. */
  keepPlaces(act: () => void): void {
    const places = [...this.#scrollers].filter(isShown).map((one) => ({ one, place: placeOf(one), across: one.desk.scrollLeft }));
    flushSync(act);
    for (const { one, place, across } of places) {
      one.desk.scrollTop = place * pageHeight(one);
      one.desk.scrollLeft = across;
      one.movedTo = one.desk.scrollTop;
    }
  }

  /** Does something that scrolls each of them to a place of its own. They carry on together from there. */
  lineUp(act: () => void): void {
    act();
    this.joinUp();
    for (const one of this.#scrollers) one.movedTo = one.desk.scrollTop;
  }

  /** Moves the others as far as this one's gone, in pages, whatever size each of them is. */
  #follow(moved: Scroller): void {
    if (moved.movedTo !== null && Math.abs(moved.desk.scrollTop - moved.movedTo) < 2) return void (moved.movedTo = null);
    moved.movedTo = null;
    if (moved.start === null) return this.joinUp();
    const distance = placeOf(moved) - moved.start;
    for (const one of this.#scrollers) {
      if (one === moved || !isShown(one)) continue;
      // It was behind another tab, so it joins in from where it is.
      one.start ??= placeOf(one) - distance;
      const before = one.desk.scrollTop;
      one.desk.scrollTop = (one.start + distance) * pageHeight(one);
      if (one.desk.scrollTop !== before) one.movedTo = one.desk.scrollTop;
    }
  }
}

/** The script, and whatever's beside it. */
export const beside = new ScrollGroup();

/** Makes a desk scroll with the others: while Scroll Together is on, or always in a group of its own. */
export function useScrollTogether(app: App, desk: RefObject<HTMLElement | null>, pages: number, group = beside): void {
  useEffect(() => {
    if (!desk.current || pages === 0) return;
    const isOn = () => group !== beside || app.preferences.value.scrollTogether;
    const leave = group.add(desk.current, pages, isOn);
    let wasOn = isOn();
    const unwatch = app.preferences.watch(() => {
      if (wasOn !== isOn()) group.joinUp();
      wasOn = isOn();
    });
    return () => {
      leave();
      unwatch();
    };
  }, [app, desk, pages, group]);
}

/** Does something that makes a desk's pages bigger or smaller, and stays at the same place in them. */
export function keepPlace(desk: HTMLElement, act: () => void): void {
  const place = desk.scrollTop / desk.scrollHeight;
  act();
  desk.scrollTop = place * desk.scrollHeight;
}
