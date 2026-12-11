// The React Native demo's own wiring, on its web export: the editor page's
// on-screen keypad and the font picker. The keypad and the font list live in
// the app (apps/native-demo), not in @math-blocks/react-native, so nothing
// else tests them.
import fs from 'fs';

import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';

// Fails the test on any uncaught error, such as a font failing to load.
const collectErrors = (page: Page): string[] => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  return errors;
};

// Waits until `locator` draws something other than `before`. Skia draws on
// the next frame, so only the screenshot is retried.
const expectRedrawn = async (
  locator: Locator,
  before: Buffer,
): Promise<void> => {
  await expect(async () => {
    expect((await locator.screenshot()).equals(before)).toBe(false);
  }).toPass({ timeout: 10_000 });
};

// The fonts the demo bundles, in the order its font picker lists them.
const FONTS: readonly { readonly name: string }[] = (
  JSON.parse(
    fs.readFileSync(
      new URL('../../packages/fonts/src/fonts.json', import.meta.url),
      'utf8',
    ),
  ) as { fonts: { name: string }[] }
).fonts;

test.describe('the keypad', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/#editor');
    await expect(page.getByTestId('editor').locator('canvas')).toBeVisible({
      timeout: 30_000,
    });
  });

  test('inserts math and gives the focus back to the editor', async ({
    page,
  }) => {
    const errors = collectErrors(page);
    const tex = page.getByTestId('editor-tex');
    await expect(tex).toHaveText('2x+\\frac{1}{3}=\\sqrt{y}');

    // A click at the right end of the math puts the cursor after it.
    const editor = page.getByTestId('editor');
    const box = await editor.boundingBox();
    await editor.click({
      position: { x: box!.width - 4, y: box!.height / 2 },
    });

    // A key with text inserts it.
    await page
      .getByRole('button', { name: 'plus or minus', exact: true })
      .click();
    await expect(tex).toHaveText('2x+\\frac{1}{3}=\\sqrt{y}\\pm');

    // A key with a command runs it. The key hands the focus back to the
    // editor, so typing goes into the new fraction's numerator.
    await page.getByRole('button', { name: 'fraction', exact: true }).click();
    await page.keyboard.type('1');
    await expect(tex).toHaveText('2x+\\frac{1}{3}=\\sqrt{y}\\pm\\frac{1}{}');

    expect(errors).toEqual([]);
  });

  test('draws its labels again in a new theme', async ({ page }) => {
    const errors = collectErrors(page);
    const keypad = page.getByTestId('keypad');
    // The page says how long the labels took once they're drawn.
    await expect(page.getByText(/^Labels drawn in/)).toBeVisible();
    const light = await keypad.screenshot();

    await page.getByRole('button', { name: 'Dark', exact: true }).click();
    await expectRedrawn(keypad, light);

    expect(errors).toEqual([]);
  });
});

test('the font picker loads and draws every font', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('/#renderer');
  const math = page.getByTestId('renderer-math');
  await expect(math.locator('canvas')).toBeVisible({ timeout: 30_000 });

  // STIX Two Math is the first font and the one the demo starts with. Each
  // font after it draws the same math with different glyphs.
  expect(FONTS.length).toBeGreaterThan(1);
  for (const font of FONTS.slice(1)) {
    const before = await math.screenshot();
    // The math keeps the last font until the new one has loaded, so a
    // redraw means it loaded. A font that fails to load throws, which
    // collectErrors catches.
    await page.getByRole('button', { name: font.name, exact: true }).click();
    await expectRedrawn(math, before);
  }

  expect(errors).toEqual([]);
});
