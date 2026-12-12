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

// A mouse down on the math moves the browser's focus off the editor's hidden
// input until the click focuses it again, which jsdom doesn't do. The drag
// has to select anyway, from where the mouse went down.
test('a mouse drag on a focused MathEditor selects', async ({ page }) => {
  // Tall enough that the keypad, which comes up on focus, doesn't cover the
  // editor.
  await page.setViewportSize({ width: 700, height: 1100 });
  const errors = collectErrors(page);
  await page.goto('/#editor');

  const math = page.getByTestId('editor-math');
  await expect(math.locator('canvas')).toBeVisible({ timeout: 30_000 });
  const tex = page.getByTestId('editor-tex');
  await expect(tex).toHaveText('2x+\\frac{1}{3}=\\sqrt{y}');

  await math.click({ position: { x: 5, y: 40 } });
  const box = (await math.boundingBox())!;
  const y = box.y + box.height / 2;
  await page.mouse.move(box.x + 3, y);
  await page.mouse.down();
  // Past the "2", but short of the "=".
  for (let x = 10; x <= 80; x += 10) {
    await page.mouse.move(box.x + x, y);
  }
  await page.mouse.up();

  // Typing replaces the selection, from the start of the math.
  await page.keyboard.type('9');
  await expect(tex).not.toHaveText(/^92x/);
  await expect(tex).toHaveText(/^9/);

  expect(errors).toEqual([]);
});

// After a tap, a touch screen's browser sends the mouse events the tap stands
// for, which jsdom doesn't. By then the keypad has come up and scrolled the
// page, so they'd land elsewhere and take the focus back off the editor.
test.describe('on a touch screen', () => {
  test.use({ hasTouch: true, isMobile: true });

  test('a tap focuses a MathEditor, and it takes typed keys', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 400, height: 760 });
    const errors = collectErrors(page);
    await page.goto('/#editor');

    const math = page.getByTestId('editor-math');
    await expect(math.locator('canvas')).toBeVisible({ timeout: 30_000 });
    const box = (await math.boundingBox())!;
    await page.touchscreen.tap(box.x + box.width - 5, box.y + box.height / 2);

    await expect(page.getByTestId('editor-input')).toBeFocused();
    await page.keyboard.type('9');
    await expect(page.getByTestId('editor-tex')).toHaveText(/9$/);

    expect(errors).toEqual([]);
  });
});
