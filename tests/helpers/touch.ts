import type { BrowserContext, Locator, Page } from '@playwright/test';

/** Screens you use with your fingers, held each way. */
export const touchScreens = {
  iPad: { width: 1180, height: 820 },
  'iPad upright': { width: 820, height: 1180 },
  phone: { width: 390, height: 844 },
  'phone on its side': { width: 844, height: 390 },
} as const;
export type TouchScreen = keyof typeof touchScreens;

interface FakeKeyboard extends EventTarget {
  covered: number;
}

/** What a test's browser can't do by itself: have an on-screen keyboard, several fingers, and an Apple name. */
export async function pretendToBeTouched(context: BrowserContext, isApple: boolean): Promise<void> {
  await context.addInitScript((isApple) => {
    const real = window.visualViewport!;
    const fake: FakeKeyboard = Object.assign(new EventTarget(), { covered: 0 });
    for (const name of ['width', 'scale', 'offsetTop', 'offsetLeft', 'pageTop', 'pageLeft'] as const) {
      Object.defineProperty(fake, name, { get: () => real[name] });
    }
    Object.defineProperty(fake, 'height', { get: () => real.height - fake.covered });
    Object.defineProperty(window, 'visualViewport', { value: fake });
    // A browser won't let anything hold on to a finger that it hasn't seen itself.
    const hold = Element.prototype.setPointerCapture;
    Element.prototype.setPointerCapture = function (pointer) {
      if (pointer < 50) hold.call(this, pointer);
    };
    // An iPad says it's a Mac. No Mac has a touch screen.
    if (isApple) Object.defineProperties(navigator, { platform: { value: 'MacIntel' }, maxTouchPoints: { value: 5 } });
  }, isApple);
}

/** Brings the on-screen keyboard up over this much of the bottom of the screen. Zero puts it away. */
export async function showKeyboard(page: Page, height: number): Promise<void> {
  // A real one slides up, which gives the cursor time to get to where you tapped.
  await page.waitForTimeout(150);
  await page.evaluate((height) => {
    const viewport = window.visualViewport as unknown as FakeKeyboard;
    viewport.covered = height;
    viewport.dispatchEvent(new Event('resize'));
  }, height);
  // The app has two frames to settle in.
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
}

type Spot = readonly [x: number, y: number];

/** Moves some fingers from one place to another together, the way a pinch or a one-finger drag does. */
export async function moveFingers(on: Locator, from: readonly Spot[], to: readonly Spot[]): Promise<void> {
  await on.evaluate(
    async (element, { from, to }) => {
      const send = (kind: string, fingers: readonly (readonly [number, number])[]) => {
        const touches = fingers.map(([clientX, clientY], identifier) => ({ identifier, clientX, clientY, target: element }));
        element.dispatchEvent(Object.assign(new Event(kind, { bubbles: true, cancelable: true }), { touches, targetTouches: touches }));
      };
      // Browsers say everything twice: once for each finger as a pointer, and once for all of them as touches.
      const point = (kind: string, fingers: readonly (readonly [number, number])[]) => {
        for (const [index, [clientX, clientY]] of fingers.entries()) {
          element.dispatchEvent(
            new PointerEvent(kind, {
              bubbles: true, cancelable: true, pointerId: 50 + index, pointerType: 'touch', isPrimary: index === 0, clientX, clientY,
              button: kind === 'pointermove' ? -1 : 0,
            }),
          );
        }
      };
      const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));
      point('pointerdown', from);
      send('touchstart', from);
      await frame();
      for (let step = 1; step <= 4; step++) {
        const now = from.map(([x, y], index) => [x + ((to[index]![0] - x) * step) / 4, y + ((to[index]![1] - y) * step) / 4] as const);
        point('pointermove', now);
        send('touchmove', now);
        await frame();
      }
      point('pointerup', to);
      send('touchend', []);
      await frame();
    },
    { from, to },
  );
}

/** Holds a finger down on something for long enough to open its menu. */
export async function longPress(on: Locator): Promise<void> {
  await on.evaluate(async (element) => {
    const { left, top, width, height } = element.getBoundingClientRect();
    const [clientX, clientY] = [left + width / 2, top + height / 2];
    const target = document.elementFromPoint(clientX, clientY)!;
    const send = (kind: string) =>
      target.dispatchEvent(new PointerEvent(kind, { bubbles: true, cancelable: true, pointerId: 60, pointerType: 'touch', isPrimary: true, clientX, clientY }));
    send('pointerdown');
    await new Promise((resolve) => setTimeout(resolve, 700));
    send('pointerup');
    target.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX, clientY }));
  });
}
