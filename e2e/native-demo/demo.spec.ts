// The React Native demo on its web export: the on-screen keypad, which needs
// a real browser to lay out, slide in and scroll the page, the demo's own
// font picker, and math in a line of text, which needs real text layout.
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

  test('draws its labels again in a dark color scheme', async ({ page }) => {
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

    await page.getByRole('button', { name: 'Hide keypad' }).click();
    await expect(keypad).toHaveAttribute('aria-hidden', 'true');
    // The demo, and the keypad with it, follows the system's color scheme.
    await page.emulateMedia({ colorScheme: 'dark' });
    const dark = await showKeypad();
    expect(dark.equals(light)).toBe(false);

    expect(errors).toEqual([]);
  });
});

test('the font picker loads and draws every font', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('/#view');
  const math = page.getByTestId('view-math');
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

// The colors of the pixels in a screenshot, as [r, g, b, a] each, by row. The
// page decodes it, so that the test doesn't need a PNG decoder of its own.
const pixelRows = (page: Page, png: Buffer): Promise<number[][][]> =>
  page.evaluate(async (base64) => {
    const image = new Image();
    image.src = `data:image/png;base64,${base64}`;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = image.height;
    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error('no 2D canvas');
    }
    context.drawImage(image, 0, 0);
    const { data } = context.getImageData(0, 0, image.width, image.height);
    const rows: number[][][] = [];
    for (let y = 0; y < image.height; y++) {
      const row: number[][] = [];
      for (let x = 0; x < image.width; x++) {
        const i = (y * image.width + x) * 4;
        row.push(Array.from(data.slice(i, i + 4)));
      }
      rows.push(row);
    }
    return rows;
  }, png.toString('base64'));

test('math in a sentence sits on the baseline of the text', async ({
  page,
}) => {
  const errors = collectErrors(page);
  await page.goto('/#view');
  // "x = (-b ± ...) / 2a", whose "x" sits on the baseline.
  const math = page.getByTestId('view-inline-math');
  await expect(math.locator('canvas')).toBeVisible({ timeout: 30_000 });
  await math.scrollIntoViewIfNeeded();

  // The text's baseline: the bottom of an empty inline block put next to the
  // math sits on it.
  const textBaseline = await math.evaluate((element) => {
    const probe = document.createElement('span');
    probe.style.cssText = 'display: inline-block; width: 0; height: 0';
    element.after(probe);
    const { bottom } = probe.getBoundingClientRect();
    probe.remove();
    return bottom;
  });

  // The bottom of the "x", the lowest dark pixel in the math's first few
  // columns. The math is moved down by its depth once it has been laid out,
  // so this is retried until it has.
  await expect(async () => {
    const box = await math.boundingBox();
    if (!box) {
      throw new Error('the math has no bounding box');
    }
    const rows = await pixelRows(
      page,
      await page.screenshot({
        clip: { x: box.x, y: box.y, width: 9, height: box.height },
      }),
    );
    const dark = rows
      .map((row, y) => (row.some(([r, g, b]) => r + g + b < 300) ? y : -1))
      .filter((y) => y >= 0);
    expect(dark.length).toBeGreaterThan(0);
    const bottomOfX = box.y + Math.max(...dark) + 1;
    expect(Math.abs(bottomOfX - textBaseline)).toBeLessThanOrEqual(1.5);
  }).toPass({ timeout: 10_000 });

  expect(errors).toEqual([]);
});
