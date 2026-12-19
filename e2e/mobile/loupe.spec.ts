// The loupe a phone shows while a finger drags the editor's cursor, which it
// places from the page's real layout. The drag goes through the DevTools
// Protocol, so this runs on Chromium only. Everything else about the loupe
// and the drag is tested in packages/react/src/__tests__/loupe.test.tsx.
import { expect, test } from '@playwright/test';
import type { Locator } from '@playwright/test';

import { finger } from './touch-util';

type Box = { x: number; y: number; width: number; height: number };

const box = async (locator: Locator): Promise<Box> => {
  const result = await locator.boundingBox();
  if (!result) {
    throw new Error('No bounding box');
  }
  return result;
};

test.beforeEach(({ browserName }) => {
  test.skip(
    browserName !== 'chromium',
    'Only Chromium can send a drag, through the DevTools Protocol.',
  );
});

test('dragging the cursor shows a loupe over it', async ({ page }) => {
  await page.goto('#/narrow-editor');
  const editor = page
    .getByTestId('grow')
    .getByRole('textbox')
    .filter({ has: page.locator('svg') });
  await expect(editor.locator('svg use').first()).toBeAttached();
  const caret = editor.locator('rect.blink');
  const loupe = page.locator('[data-math-loupe]');

  // Focus the editor with the cursor at the end of the math.
  const bounds = await box(editor);
  await page.touchscreen.tap(
    bounds.x + bounds.width - 5,
    bounds.y + bounds.height / 2,
  );
  await expect(caret).toBeAttached();
  // Not a double tap.
  await page.waitForTimeout(400);

  const start = await box(caret);
  const from = { x: start.x + start.width / 2, y: start.y + start.height / 2 };
  const to = { x: from.x - 80, y: from.y };
  const f = await finger(page);
  await f.down(from);
  await f.moveTo(to);

  await expect(loupe).toBeVisible();
  // It shows the math, magnified, above the editor, around the finger.
  await expect(loupe.locator('svg use').first()).toBeAttached();
  // The card, without its pointer and shadow.
  const card = await box(loupe.locator('rect').first());
  expect(await loupe.getAttribute('data-math-loupe')).toBe('above');
  expect(card.y + card.height).toBeLessThan(bounds.y);
  expect(card.x).toBeLessThan(to.x);
  expect(card.x + card.width).toBeGreaterThan(to.x);

  await f.up();
  await expect(loupe).toHaveCount(0);
  // The cursor moved with the finger, and the page didn't scroll.
  const end = await box(caret);
  expect(end.x).toBeLessThan(start.x - 40);
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
});
