// A smoke test of the React Native demo's web export: CanvasKit (Skia's
// WebAssembly build) and the fonts load, math draws, and a MathInput takes a
// click and typed keys. What the components do is tested in
// packages/react-native; this checks that the app's bundling and wiring work
// in a real browser.
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

// Fails the test on any uncaught error, such as CanvasKit failing to load.
const collectErrors = (page: Page): string[] => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  return errors;
};

test('loads CanvasKit and the fonts, and draws math', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('/#renderer');

  // The app shows "Loading font…" until CanvasKit and the font have loaded.
  const math = page.getByTestId('renderer-math');
  await expect(math.locator('canvas')).toBeVisible({ timeout: 30_000 });

  // Different math draws different pixels: if nothing were drawn, both
  // screenshots would be blank. Only the second screenshot is retried, until
  // the canvas has drawn the new math.
  const first = await math.screenshot();
  await page.getByRole('button', { name: 'Example 2' }).click();
  await expect(page.getByTestId('renderer-tex')).toHaveValue(/\\sum/);
  await expect(async () => {
    expect((await math.screenshot()).equals(first)).toBe(false);
  }).toPass({ timeout: 10_000 });

  expect(errors).toEqual([]);
});

test('a MathInput takes a click and typed keys', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('/#input');

  const input = page.getByTestId('input-answer');
  await expect(input.locator('canvas')).toBeVisible({ timeout: 30_000 });
  const before = await input.screenshot();

  await input.click();
  await page.keyboard.type('4');
  await page.keyboard.press('Enter');

  // The page checks the answer the editor reports in onSubmit.
  await expect(page.getByTestId('input-result')).toHaveText('Correct!');
  await expect(async () => {
    expect((await input.screenshot()).equals(before)).toBe(false);
  }).toPass({ timeout: 10_000 });

  expect(errors).toEqual([]);
});
