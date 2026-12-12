// The React Native demo on its web export: the on-screen keypad, which needs
// a real browser to lay out, slide in and scroll the page, and the demo's
// own font picker.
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
  // A phone's screen, where the keypad covers the bottom half of the page.
  test.use({ viewport: { width: 390, height: 844 } });

  test.beforeEach(async ({ page }) => {
    await page.goto('/#input');
    await expect(
      page.getByTestId('input-sample').locator('canvas'),
    ).toBeVisible({ timeout: 30_000 });
  });

  test('comes up over the page, with the input above it, and types into it', async ({
    page,
  }) => {
    const errors = collectErrors(page);
    const keypad = page.getByTestId('keypad-provider-keypad');
    await expect(keypad).toHaveAttribute('aria-hidden', 'true');

    // The answer field is near the bottom of the page, where the keypad
    // comes up.
    const input = page.getByTestId('input-answer');
    await input.click();
    await expect(keypad).not.toHaveAttribute('aria-hidden', 'true');

    // Once the keypad has slid in, the page has scrolled the input above it.
    await expect(async () => {
      const inputBox = (await input.boundingBox())!;
      const keypadBox = (await keypad.boundingBox())!;
      expect(keypadBox.y + keypadBox.height).toBeCloseTo(844, 0);
      expect(inputBox.y + inputBox.height).toBeLessThanOrEqual(keypadBox.y);
    }).toPass();

    // Keys type into the focused input: the 123 tab's keys, the arrows, and
    // another tab's.
    for (const name of ['Fraction', '1', 'Move down', '2', 'Move right']) {
      await page.getByRole('button', { name, exact: true }).click();
    }
    await page.getByRole('tab', { name: 'Greek letters' }).click();
    await page.getByRole('button', { name: 'pi', exact: true }).click();
    // The focus stayed in the input, so typing goes on where the keys left
    // off.
    await page.keyboard.type('x');
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('input-result')).toHaveText(
      'Not quite. Try again.',
    );

    // The hide key puts the keypad away.
    await page.getByRole('button', { name: 'Hide keypad' }).click();
    await expect(keypad).toHaveAttribute('aria-hidden', 'true');

    expect(errors).toEqual([]);
  });

  test('draws its labels again in a new theme', async ({ page }) => {
    const errors = collectErrors(page);
    const input = page.getByTestId('input-answer');
    const keypad = page.getByTestId('keypad-provider-keypad');
    // Brings the keypad up, and waits for it to stop sliding and for its
    // labels to be drawn.
    const showKeypad = async (): Promise<Buffer> => {
      await input.click();
      await expect(keypad).not.toHaveAttribute('aria-hidden', 'true');
      let shot = await keypad.screenshot();
      await expect(async () => {
        await page.waitForTimeout(300);
        const next = await keypad.screenshot();
        const same = next.equals(shot);
        shot = next;
        expect(same).toBe(true);
      }).toPass();
      return shot;
    };
    const light = await showKeypad();

    // Pressing the theme takes the focus from the input, which hides the
    // keypad.
    await page.getByRole('button', { name: 'Dark', exact: true }).click();
    await expect(keypad).toHaveAttribute('aria-hidden', 'true');
    const dark = await showKeypad();
    expect(dark.equals(light)).toBe(false);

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
