// Selecting math with a finger: a long press, then a drag. A swipe without
// the long press scrolls instead (see touch.spec.ts). The touches go through
// the DevTools Protocol, so these run on Chromium only.
import { expect, test } from '@playwright/test';
import type { Locator } from '@playwright/test';

import { longPressDrag } from './touch-util';

type Box = { x: number; y: number; width: number; height: number };

const box = async (locator: Locator): Promise<Box> => {
  const result = await locator.boundingBox();
  if (!result) {
    throw new Error('No bounding box');
  }
  return result;
};

// The selection is drawn as rectangles without a class, behind the glyphs.
// The cursor is a rectangle with the blink class.
const highlightIn = (svg: Locator): Locator => svg.locator('rect:not([class])');

test.beforeEach(({ browserName }) => {
  test.skip(
    browserName !== 'chromium',
    'Only Chromium can send a long press, through the DevTools Protocol.',
  );
});

test('a long press and drag selects math in an editor', async ({ page }) => {
  await page.goto('#/narrow-editor');
  const editor = page
    .getByTestId('scroll')
    .getByRole('textbox')
    .filter({ has: page.locator('svg') });
  const svg = editor.locator('svg');
  await expect(svg.locator('use').first()).toBeAttached();
  const scroller = editor.locator('svg >> xpath=..');
  await expect(highlightIn(svg)).toHaveCount(0);

  const bounds = await box(editor);
  const y = bounds.y + bounds.height / 2;
  await longPressDrag(
    page,
    { x: bounds.x + bounds.width * 0.6, y },
    { x: bounds.x + bounds.width * 0.2, y },
  );

  await expect(highlightIn(svg).first()).toBeAttached();
  await expect(editor.locator('input')).toBeFocused();
  // The drag selected rather than scrolled.
  expect(await scroller.evaluate((el) => el.scrollLeft)).toBe(0);
  expect(await page.evaluate(() => window.scrollX)).toBe(0);
});

test('a long press and drag selects math in a MathView', async ({ page }) => {
  await page.goto('#/baseline');
  const svg = page.locator('p').nth(1).locator('svg');
  await expect(svg.locator('use').first()).toBeAttached();
  await expect(highlightIn(svg)).toHaveCount(0);

  const bounds = await box(svg);
  const y = bounds.y + bounds.height / 2;
  await longPressDrag(
    page,
    { x: bounds.x + bounds.width * 0.1, y },
    { x: bounds.x + bounds.width * 0.6, y },
  );

  await expect(highlightIn(svg).first()).toBeAttached();
  // The browser didn't select the page's text instead.
  expect(await page.evaluate(() => document.getSelection()?.toString())).toBe(
    '',
  );
});
