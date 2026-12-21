// Touch smoke tests on phones, run only in the mobile projects in
// playwright.config.ts (Pixel 7 on Chromium, iPhone 15 on WebKit). They use
// the two editors on the demo's /narrow-editor page. WebKit's emulation isn't
// iOS Safari, so these don't replace a check on a real phone.
import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';

type Box = { x: number; y: number; width: number; height: number };

const box = async (locator: Locator): Promise<Box> => {
  const result = await locator.boundingBox();
  if (!result) {
    throw new Error('No bounding box');
  }
  return result;
};

// The editor is a textbox with the math drawn in an SVG inside it.
const editorIn = (page: Page, name: string): Locator =>
  page
    .getByTestId(name)
    .getByRole('textbox')
    .filter({ has: page.locator('svg') });

// The SVG's parent is the editor's scroll container.
const scrollerOf = (editor: Locator): Locator =>
  editor.locator('svg >> xpath=..');

// The blinking caret, which the editor only draws while it has focus.
const caretOf = (editor: Locator): Locator => editor.locator('rect.blink');

const centreX = (b: Box): number => b.x + b.width / 2;

/**
 * Drags a finger from one point to another. Playwright's touchscreen only
 * taps, so this sends the touches through the Chrome DevTools Protocol, which
 * only Chromium has. The browser treats them as a real finger, so a drag over
 * something that scrolls scrolls it.
 */
const swipe = async (
  page: Page,
  from: { x: number; y: number },
  to: { x: number; y: number },
): Promise<void> => {
  const cdp = await page.context().newCDPSession(page);
  const steps = 10;
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [from],
  });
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
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchEnd',
    touchPoints: [],
  });
  await cdp.detach();
};

let first: Locator;

test.beforeEach(async ({ page }) => {
  await page.goto('#/narrow-editor');
  first = editorIn(page, 'scroll');
  await expect(first.locator('svg use').first()).toBeAttached();
});

test('the editors fit the width of a phone', async ({ page }) => {
  const width = page.viewportSize()?.width ?? 0;
  expect(width).toBeLessThan(500);
  // The page doesn't scroll sideways.
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(width);
  for (const name of ['scroll', 'grow']) {
    const editor = await box(editorIn(page, name));
    expect(editor.x).toBeGreaterThanOrEqual(0);
    expect(editor.x + editor.width).toBeLessThanOrEqual(width);
  }
});

test('tapping an editor focuses it and puts the cursor near the tap', async ({
  page,
}) => {
  await expect(first.locator('input')).not.toBeFocused();
  const editor = await box(first);
  for (const x of [
    editor.x + editor.width * 0.25,
    editor.x + editor.width * 0.6,
  ]) {
    await page.touchscreen.tap(x, editor.y + editor.height / 2);
    await expect(first.locator('input')).toBeFocused();
    await expect(caretOf(first)).toBeAttached();
    // Cursor positions are a glyph apart, and the glyphs are drawn at 48px,
    // so the nearest one is well within this.
    expect(Math.abs(centreX(await box(caretOf(first))) - x)).toBeLessThan(30);
  }
});

test('swiping scrolls math that overflows without moving the cursor', async ({
  page,
  browserName,
}) => {
  test.skip(
    browserName !== 'chromium',
    'Only Chromium can send a touch drag, through the DevTools Protocol.',
  );
  const scroller = scrollerOf(first);
  const svg = first.locator('svg');
  const editor = await box(first);
  const y = editor.y + editor.height / 2;

  // Put the cursor near the start, then note where it is in the math.
  await page.touchscreen.tap(editor.x + 40, y);
  await expect(caretOf(first)).toBeAttached();
  const caretInMath = async (): Promise<number> =>
    (await box(caretOf(first))).x - (await box(svg)).x;
  const before = await caretInMath();
  expect(await scroller.evaluate((el) => el.scrollLeft)).toBe(0);

  // Swipe left to see more of the math.
  await swipe(
    page,
    { x: editor.x + editor.width * 0.8, y },
    { x: editor.x + editor.width * 0.2, y },
  );

  await expect
    .poll(() => scroller.evaluate((el) => el.scrollLeft))
    .toBeGreaterThan(50);
  // The swipe can still be scrolling the math, so the caret and the math are
  // measured at slightly different moments. Wait for it to stop.
  await expect.poll(caretInMath).toBeCloseTo(before, 0);
});
