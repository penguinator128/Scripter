import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { App } from '../app';
import { useStore } from '../store';

interface Tip {
  name: string;
  hint?: string;
  keys?: string;
  around: DOMRect;
  /** Beside it instead of under it, so a label never covers the next thing in a list. */
  isBeside: boolean;
}

const wait = 130;

/** The neat labels that pop up over buttons. Anything with a `data-tip` gets one. */
export function Tooltips({ app }: { app: App }) {
  const { tooltips } = useStore(app.preferences);
  const box = useRef<HTMLDivElement>(null);
  const [tip, setTip] = useState<Tip | null>(null);

  useEffect(() => {
    let over: Element | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let hiddenAt = -1000;
    /** Where you last tapped. A browser can act as if there's a mouse waiting there afterwards. */
    let tapped: PointerEvent | null = null;

    const hide = () => {
      clearTimeout(timer);
      over = null;
      setTip((shown) => {
        if (shown) hiddenAt = performance.now();
        return null;
      });
    };
    const point = (target: Element | null, delay: number) => {
      if (target === over) return;
      hide();
      if (!target) return;
      over = target;
      // Moving along a row of icons shows each label at once.
      timer = setTimeout(
        () => {
          const { tip, keyTip, tipHint: hint, tipKeys: keys } = (target as HTMLElement).dataset;
          const name = tip ?? keyTip;
          if (!name || !target.isConnected) return;
          const isBeside = target.closest('[data-tips-beside]') !== null;
          setTip({ name, hint, keys, around: target.getBoundingClientRect(), isBeside });
        },
        performance.now() - hiddenAt < 250 ? 0 : delay,
      );
    };
    const find = (event: Event, which = '[data-tip]') => (event.target instanceof Element ? event.target.closest(which) : null);
    const move = (event: PointerEvent) => {
      if (event.pointerType === 'touch' || event.buttons !== 0) return;
      if (tapped && Math.hypot(event.clientX - tapped.clientX, event.clientY - tapped.clientY) < 2) return;
      point(find(event), wait);
    };
    const press = (event: PointerEvent) => {
      tapped = event.pointerType === 'touch' ? event : null;
      hide();
    };
    const focus = (event: FocusEvent) => {
      // Some only need explaining when you've come to them with the keyboard.
      const target = find(event, '[data-tip], [data-key-tip]');
      if (target?.matches(':focus-visible')) point(target, 500);
    };
    const leave = () => hide();
    /** Only when it's the thing with the label that's moved, or lost the keyboard. */
    const leaveIfInside = ({ target }: Event) => {
      if (over && target instanceof Node && (target.contains(over) || over.contains(target))) hide();
    };
    document.addEventListener('pointerover', move);
    document.addEventListener('focusin', focus);
    document.addEventListener('focusout', leaveIfInside);
    document.addEventListener('pointerdown', press, true);
    document.addEventListener('keydown', leave, true);
    document.addEventListener('scroll', leaveIfInside, true);
    document.documentElement.addEventListener('pointerleave', leave);
    window.addEventListener('blur', leave);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('pointerover', move);
      document.removeEventListener('focusin', focus);
      document.removeEventListener('focusout', leaveIfInside);
      document.removeEventListener('pointerdown', press, true);
      document.removeEventListener('keydown', leave, true);
      document.removeEventListener('scroll', leaveIfInside, true);
      document.documentElement.removeEventListener('pointerleave', leave);
      window.removeEventListener('blur', leave);
    };
  }, []);

  useLayoutEffect(() => {
    const element = box.current;
    if (!tip || !element) return;
    // A popover is drawn over everything, dialogs included.
    element.showPopover();
    const { width, height } = element.getBoundingClientRect();
    const { left, right, top, bottom } = tip.around;
    const gap = 6;
    const inside = (place: number, size: number, room: number) => Math.max(4, Math.min(place, room - size - 4));
    // Something that takes up a lot of the window, such as the node board, has it inside, at the top.
    if (bottom - top > innerHeight / 3 && !tip.isBeside) {
      element.style.left = `${inside((left + right - width) / 2, width, innerWidth)}px`;
      element.style.top = `${top + gap}px`;
      return;
    }
    if (tip.isBeside) {
      const fitsLeft = left - gap - width >= 4;
      element.style.left = `${fitsLeft ? left - gap - width : right + gap}px`;
      element.style.top = `${inside(top, height, innerHeight)}px`;
      return;
    }
    const fitsBelow = bottom + gap + height <= innerHeight - 4;
    element.style.left = `${inside((left + right - width) / 2, width, innerWidth)}px`;
    element.style.top = `${fitsBelow ? bottom + gap : Math.max(4, top - gap - height)}px`;
  }, [tip]);

  if (!tip || !tooltips) return null;
  const { name, hint, keys } = tip;
  return (
    <div ref={box} className="tooltip" role="tooltip" popover="manual">
      <p>
        <b>{name}</b>
        {keys && <kbd>{keys}</kbd>}
      </p>
      {hint && hint !== name && <p className="quiet">{hint}</p>}
    </div>
  );
}
