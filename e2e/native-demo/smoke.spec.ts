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
  await page.goto('/#view');

  // The app shows "Loading font…" until CanvasKit and the font have loaded.
  const math = page.getByTestId('view-math');
  await expect(math.locator('canvas')).toBeVisible({ timeout: 30_000 });

  // Different math draws different pixels: if nothing were drawn, both
  // screenshots would be blank. Only the second screenshot is retried, until
  // the canvas has drawn the new math.
  const first = await math.screenshot();
  await page.getByRole('button', { name: 'Example 2' }).click();
  await expect(page.getByTestId('view-tex')).toHaveValue(/\\sum/);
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
test('a mouse drag on a focused unstyled MathInput selects', async ({
  page,
}) => {
  // Tall enough that the keypad, which comes up on focus, doesn't cover the
  // editor.
  await page.setViewportSize({ width: 700, height: 1100 });
  const errors = collectErrors(page);
  await page.goto('/#unstyled');

  const math = page.getByTestId('unstyled-editor-math');
  await expect(math.locator('canvas')).toBeVisible({ timeout: 30_000 });
  const tex = page.getByTestId('unstyled-tex');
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

  test('a tap focuses an unstyled MathInput, and it takes typed keys', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 400, height: 760 });
    const errors = collectErrors(page);
    await page.goto('/#unstyled');

    const math = page.getByTestId('unstyled-editor-math');
    await expect(math.locator('canvas')).toBeVisible({ timeout: 30_000 });
    // A tap on the input past the math's end puts the cursor at the end.
    const box = (await page.getByTestId('unstyled').boundingBox())!;
    const mathBox = (await math.boundingBox())!;
    expect(box.width).toBeGreaterThan(mathBox.width + 10);
    await page.touchscreen.tap(box.x + box.width - 5, box.y + box.height / 2);

    await expect(page.getByTestId('unstyled-editor-input')).toBeFocused();
    await page.keyboard.type('9');
    await expect(page.getByTestId('unstyled-tex')).toHaveText(/9$/);

    expect(errors).toEqual([]);
  });

  // The loupe's place comes from where the editor really is on the page,
  // which Jest can't lay out.
  test('a drag from the cursor moves it, with the loupe above it', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 400, height: 760 });
    const errors = collectErrors(page);
    await page.goto('/#unstyled');

    const math = page.getByTestId('unstyled-editor-math');
    const canvas = math.locator('canvas');
    await expect(canvas).toBeVisible({ timeout: 30_000 });
    const before = (await math.boundingBox())!;
    await page.touchscreen.tap(
      before.x + before.width - 5,
      before.y + before.height / 2,
    );
    await expect(page.getByTestId('unstyled-editor-input')).toBeFocused();
    const tex = await page.getByTestId('unstyled-tex').textContent();

    // The keypad came up and scrolled the editor above it. Once it's still,
    // the cursor is at the end of the math, which is the canvas's right
    // edge, unless the math is wider than the editor, and scrolled to it.
    await expect(async () => {
      const a = await math.boundingBox();
      await page.waitForTimeout(100);
      expect(await math.boundingBox()).toEqual(a);
    }).toPass();
    const box = (await math.boundingBox())!;
    const drawn = (await canvas.boundingBox())!;
    const x = Math.min(drawn.x + drawn.width, box.x + box.width) - 2;
    const y = box.y + box.height / 2;
    const client = await page.context().newCDPSession(page);
    const touch = (
      type: 'touchStart' | 'touchMove' | 'touchEnd',
      at: number,
    ): Promise<unknown> =>
      client.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: type === 'touchEnd' ? [] : [{ x: at, y }],
      });
    await touch('touchStart', x);
    for (let step = 1; step <= 10; step++) {
      await touch('touchMove', x - step * 6);
    }

    const loupe = page.getByTestId('math-loupe');
    await expect(loupe).toBeVisible();
    const editor = (await page.getByTestId('unstyled').boundingBox())!;
    const shown = (await loupe.boundingBox())!;
    // Above the editor, give or take the room its canvas leaves for the
    // shadow, and over the finger.
    expect(shown.y + shown.height).toBeLessThan(editor.y + 20);
    expect(shown.x).toBeLessThan(x - 60);
    expect(shown.x + shown.width).toBeGreaterThan(x - 60);

    await touch('touchEnd', x - 60);
    await expect(loupe).toHaveCount(0);
    // The cursor moved back into the math: typing goes there, not at the
    // end.
    await page.keyboard.type('9');
    await expect(page.getByTestId('unstyled-tex')).not.toHaveText(`${tex}9`);
    await expect(page.getByTestId('unstyled-tex')).toHaveText(/9/);

    expect(errors).toEqual([]);
  });
});

// Browsers keep only about 16 WebGL contexts on a page, and Chrome loses the
// oldest past that. On the web, math is drawn on the CPU into 2D canvases, so
// a page with more math than that draws all of it.
test('a page with more math than WebGL contexts draws all of it', async ({
  page,
}) => {
  const errors = collectErrors(page);
  const warnings: string[] = [];
  page.on('console', (message) => {
    if (/WebGL/i.test(message.text())) {
      warnings.push(message.text());
    }
  });
  await page.goto('/#many');

  const canvases = page.locator(
    '[data-testid^="many-view-"] canvas, [data-testid^="many-input-"] canvas',
  );
  await expect(canvases.first()).toBeVisible({ timeout: 30_000 });
  await expect(canvases).toHaveCount(44);

  // Every canvas has something drawn in it, which needs a 2D context: a
  // WebGL one would have none to read.
  await expect(async () => {
    const drawn = await canvases.evaluateAll((elements) =>
      elements.map((element) => {
        const canvas = element as HTMLCanvasElement;
        const context = canvas.getContext('2d');
        if (!context || canvas.width === 0 || canvas.height === 0) {
          return false;
        }
        const { data } = context.getImageData(
          0,
          0,
          canvas.width,
          canvas.height,
        );
        return data.some((value, i) => i % 4 === 3 && value > 0);
      }),
    );
    expect(drawn).toEqual(Array(44).fill(true));
  }).toPass({ timeout: 10_000 });

  // An editor that's typed into draws again, on the CPU too.
  const input = page.getByTestId('many-input-0');
  const before = await input.screenshot();
  await input.click();
  await page.keyboard.type('+1');
  await expect(async () => {
    expect((await input.screenshot()).equals(before)).toBe(false);
  }).toPass({ timeout: 10_000 });

  expect(warnings).toEqual([]);
  expect(errors).toEqual([]);
});
