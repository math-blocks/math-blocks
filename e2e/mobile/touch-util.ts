// Touch gestures for the mobile specs. Playwright's touchscreen only taps, so
// these send touches through the Chrome DevTools Protocol, which only
// Chromium has. The browser treats them as a real finger: a drag over
// something that scrolls scrolls it, and a touch held still is a long press.
import type { CDPSession, Page } from '@playwright/test';

export type Point = { readonly x: number; readonly y: number };

/**
 * A finger on the screen. Call `down`, then any number of `moveTo`s and
 * `wait`s, then `up`.
 */
export const finger = async (page: Page) => {
  const cdp: CDPSession = await page.context().newCDPSession(page);
  let at: Point = { x: 0, y: 0 };
  return {
    down: async (point: Point): Promise<void> => {
      at = point;
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchStart',
        touchPoints: [point],
      });
    },
    // Moves in steps, as a finger does.
    moveTo: async (to: Point, steps = 10): Promise<void> => {
      const from = at;
      for (let i = 1; i <= steps; i++) {
        await cdp.send('Input.dispatchTouchEvent', {
          type: 'touchMove',
          touchPoints: [
            {
              x: from.x + ((to.x - from.x) * i) / steps,
              y: from.y + ((to.y - from.y) * i) / steps,
            },
          ],
        });
      }
      at = to;
    },
    wait: (ms: number): Promise<void> => page.waitForTimeout(ms),
    up: async (): Promise<void> => {
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchEnd',
        touchPoints: [],
      });
      await cdp.detach();
    },
  };
};

/** Drags a finger from one point to another without stopping. */
export const swipe = async (page: Page, from: Point, to: Point) => {
  const f = await finger(page);
  await f.down(from);
  await f.moveTo(to);
  await f.up();
};

/**
 * Holds a finger still for a long press, then drags it to another point and
 * lets go.
 */
export const longPressDrag = async (page: Page, from: Point, to: Point) => {
  const f = await finger(page);
  await f.down(from);
  // Longer than the editor's LONG_PRESS_MS (500 ms).
  await f.wait(700);
  await f.moveTo(to);
  await f.up();
};
