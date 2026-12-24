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

const scrollers = new Set<Scroller>();

/** The script stays where it is behind another tab, so it doesn't move with the others until it's back. */
const isShown = ({ desk }: Scroller) => desk.clientHeight > 0 && !desk.closest('[hidden]');
const pageHeight = ({ desk, pages }: Scroller) => desk.scrollHeight / Math.max(1, pages);
const placeOf = (one: Scroller) => (isShown(one) ? one.desk.scrollTop / pageHeight(one) : 0);

/** They move together from wherever each one is now, so two drafts can be lined up first. */
function joinUp(): void {
  for (const one of scrollers) one.start = isShown(one) ? placeOf(one) : null;
}

/** Does something that moves panels around, with everything still at the same page afterwards. */
export function keepPlaces(act: () => void): void {
  const places = [...scrollers].filter(isShown).map((one) => ({ one, place: placeOf(one), across: one.desk.scrollLeft }));
  flushSync(act);
  for (const { one, place, across } of places) {
    one.desk.scrollTop = place * pageHeight(one);
    one.desk.scrollLeft = across;
    one.movedTo = one.desk.scrollTop;
  }
}

/** Moves the others as far as this one's gone, in pages, whatever size each of them is. */
function follow(moved: Scroller): void {
  if (moved.movedTo !== null && Math.abs(moved.desk.scrollTop - moved.movedTo) < 2) return void (moved.movedTo = null);
  moved.movedTo = null;
  if (moved.start === null) return joinUp();
  const distance = placeOf(moved) - moved.start;
  for (const one of scrollers) {
    if (one === moved || !isShown(one)) continue;
    // It was behind another tab, so it joins in from where it is.
    one.start ??= placeOf(one) - distance;
    const before = one.desk.scrollTop;
    one.desk.scrollTop = (one.start + distance) * pageHeight(one);
    if (one.desk.scrollTop !== before) one.movedTo = one.desk.scrollTop;
  }
}

/** Makes a desk scroll with the others, while Scroll Together is on. */
export function useScrollTogether(app: App, desk: RefObject<HTMLElement | null>, pages: number): void {
  useEffect(() => {
    if (!desk.current || pages === 0) return;
    const one: Scroller = { desk: desk.current, pages, start: 0, movedTo: null };
    scrollers.add(one);
    joinUp();
    let isOn = app.preferences.value.scrollTogether;
    const unwatch = app.preferences.watch(() => {
      if (isOn !== app.preferences.value.scrollTogether) joinUp();
      isOn = app.preferences.value.scrollTogether;
    });
    const onScroll = () => isOn && follow(one);
    one.desk.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      scrollers.delete(one);
      unwatch();
      one.desk.removeEventListener('scroll', onScroll);
    };
  }, [app, desk, pages]);
}
