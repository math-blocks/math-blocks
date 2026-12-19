// Dragging a selection handle on a phone, which hit-tests the math at real
// coordinates. The touches go through the DevTools Protocol, so this runs on
// Chromium only. Everything else about the handles is tested in
// packages/react/src/__tests__/selection-handles.test.tsx.
import { expect, test } from '@playwright/test';
import type { Locator } from '@playwright/test';

import { finger, longPressDrag } from './touch-util';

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
    'Only Chromium can send a long press or a drag, through the DevTools Protocol.',
  );
});

test('dragging a selection handle moves that end of the selection', async ({
  page,
}) => {
  await page.goto('#/narrow-editor');
  const editor = page
    .getByTestId('grow')
    .getByRole('textbox')
    .filter({ has: page.locator('svg') });
  await expect(editor.locator('svg use').first()).toBeAttached();
  // The selection is drawn as rectangles without a class, behind the glyphs.
  const highlight = editor.locator('svg rect:not([class])').first();

  const bounds = await box(editor);
  const y = bounds.y + bounds.height / 2;
  await longPressDrag(
    page,
    { x: bounds.x + bounds.width * 0.15, y },
    { x: bounds.x + bounds.width * 0.5, y },
  );
  const end = page.locator('[data-selection-handle="end"]');
  await expect(end).toBeVisible();
  const before = await box(highlight);

  // Drag the end handle to the end of the math.
  const handle = await box(end);
  const from = {
    x: handle.x + handle.width / 2,
    y: handle.y + handle.height / 2,
  };
  const f = await finger(page);
  await f.down(from);
  await f.moveTo({ x: bounds.x + bounds.width - 2, y: from.y });
  await f.up();

  await expect
    .poll(async () => (await box(highlight)).width)
    .toBeGreaterThan(before.width + 40);
  // The start stayed where it was, and the handles are still there.
  expect((await box(highlight)).x).toBeCloseTo(before.x, 0);
  await expect(end).toBeVisible();
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
});
