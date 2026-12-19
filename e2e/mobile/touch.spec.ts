// Touch smoke tests on phones, run only in the mobile projects in
// playwright.config.ts (Pixel 7 on Chromium, iPhone 15 on WebKit). They use
// the two editors on the demo's /narrow-editor page. WebKit's emulation isn't
// iOS Safari, so these don't replace a check on a real phone.
import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';

import { swipe } from './touch-util';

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

test('a tap a little off a small exponent puts the cursor in it', async ({
  page,
}) => {
  const editor = editorIn(page, 'grow');
  const caret = caretOf(editor);
  // 2x+5=10: type an exponent at the end, 10^2, to learn where the cursor
  // goes at the start of it.
  const bounds = await box(editor);
  await page.touchscreen.tap(
    bounds.x + bounds.width - 5,
    bounds.y + bounds.height / 2,
  );
  await expect(caret).toBeAttached();
  await page.keyboard.type('^2');
  await page.keyboard.press('ArrowLeft');
  const start = await box(caret);
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  const after = await box(caret);
  // The exponent's cursor is smaller than the one on the baseline.
  expect(start.height).toBeLessThan(after.height * 0.8);

  // A tap level with the exponent, a little left of it, over the top of the
  // 0, where a finger meaning the start of the exponent might land. A mouse
  // click there would put the cursor after the 0.
  await page.waitForTimeout(400);
  await page.touchscreen.tap(start.x - 3, start.y + start.height / 2);

  await expect
    .poll(async () => (await box(caret)).height)
    .toBeCloseTo(start.height, 0);
  expect((await box(caret)).x).toBeCloseTo(start.x, 0);
});

test('a double tap selects all of the math rather than zooming', async ({
  page,
}) => {
  // The editor asks for this so that a phone doesn't zoom on a double tap.
  // Emulated Chromium doesn't zoom either way, so check the style too.
  expect(await first.evaluate((el) => getComputedStyle(el).touchAction)).toBe(
    'manipulation',
  );
  const editor = await box(first);
  const x = editor.x + editor.width * 0.3;
  const y = editor.y + editor.height / 2;
  // Focus the editor first, with a tap of its own, so that the double tap's
  // two taps aren't slowed down by the editor drawing its cursor for the
  // first time.
  await page.touchscreen.tap(x, y);
  await expect(caretOf(first)).toBeAttached();
  // The two taps have to come within the editor's DOUBLE_TAP_MS (300 ms) of
  // each other, which a slow CI runner can miss, so try again if they
  // didn't. The times the taps lifted show in the message if it fails.
  await page.evaluate(() => {
    const ups: number[] = [];
    (window as unknown as { ups: number[] }).ups = ups;
    document.addEventListener('pointerup', (e) => ups.push(e.timeStamp));
  });
  const highlight = first.locator('svg rect:not([class])').first();
  await expect(async () => {
    // Long enough after any earlier tap not to pair with it.
    await page.waitForTimeout(400);
    await page.touchscreen.tap(x, y);
    await page.touchscreen.tap(x, y);
    const ups = await page.evaluate(() =>
      (window as unknown as { ups: number[] }).ups.map(Math.round),
    );
    // The selection is drawn as rectangles without a class.
    await expect(highlight, `taps lifted at ${ups.join(', ')} ms`).toBeAttached(
      { timeout: 1000 },
    );
  }).toPass({ timeout: 20_000 });
  expect(await page.evaluate(() => window.visualViewport?.scale)).toBe(1);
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
