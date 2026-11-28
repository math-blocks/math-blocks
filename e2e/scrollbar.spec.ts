// How a scrolling MathEditor's scrollbar affects its layout where scrollbars
// take up space. See https://github.com/math-blocks/math-blocks/issues/904
// and e2e/scroll.spec.ts.
import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';

// Playwright hides scrollbars in headless Chromium. Without that flag,
// Chromium draws classic scrollbars, which take up space, as on Windows and
// many Linux desktops. (Overlay scrollbars, as on macOS, iOS and Android,
// take up none.) Firefox and WebKit have no such switch, so these tests only
// run in Chromium. Launch options can only be set for a whole file, which is
// why these tests aren't in scroll.spec.ts.
test.use({ launchOptions: { ignoreDefaultArgs: ['--hide-scrollbars'] } });

test.skip(
  ({ browserName }) => browserName !== 'chromium',
  'Only Chromium can be made to show classic scrollbars',
);

// The editor in the demo's overflow: 'scroll' section, and the <div> inside
// it that scrolls the math (the SVG's parent).
const scrollingEditor = (page: Page): Locator =>
  page
    .getByTestId('scroll')
    .getByRole('textbox')
    .filter({ has: page.locator('svg') });

type Heights = {
  // The height the horizontal scrollbar takes up.
  readonly scrollbar: number;
  // The height of the scroller's visible content, above the scrollbar.
  readonly view: number;
  readonly svg: number;
  readonly editor: number;
};

const measure = (editor: Locator): Promise<Heights> =>
  editor.evaluate((element) => {
    const svg = element.querySelector('svg');
    const scroller = svg?.parentElement;
    if (!svg || !scroller) {
      throw new Error('No SVG or scroller');
    }
    return {
      scrollbar: scroller.offsetHeight - scroller.clientHeight,
      view: scroller.clientHeight,
      svg: svg.getBoundingClientRect().height,
      editor: element.getBoundingClientRect().height,
    };
  });

// Sets the editor's max-width, replacing the demo's 240px. React only sets a
// style again when its value changes, so this stays put.
const setMaxWidth = (editor: Locator, maxWidth: string): Promise<void> =>
  editor.evaluate((element, maxWidth) => {
    (element as HTMLElement).style.maxWidth = maxWidth;
  }, maxWidth);

test.beforeEach(async ({ page }) => {
  await page.goto('#/narrow-editor');
  await expect(page.locator('svg use').first()).toBeAttached();
});

test('the scrollbar goes below the math, not over it', async ({ page }) => {
  const editor = scrollingEditor(page);

  // The math fits: there's no scrollbar.
  await setMaxWidth(editor, 'none');
  const fits = await measure(editor);
  expect(fits.scrollbar).toBe(0);

  // The math overflows: the scrollbar appears and takes up space.
  await setMaxWidth(editor, '240px');
  await expect
    .poll(async () => (await measure(editor)).scrollbar)
    .toBeGreaterThan(0);
  const overflows = await measure(editor);

  // It doesn't cover the math: all of the SVG's height is still in view.
  expect(overflows.view).toBeGreaterThanOrEqual(Math.floor(overflows.svg));
  // The editor gets taller by the scrollbar's height, and no more.
  expect(overflows.editor).toBeCloseTo(fits.editor + overflows.scrollbar, 0);
});

test('typing keeps the cursor in view above the scrollbar', async ({
  page,
}) => {
  const editor = scrollingEditor(page);
  await editor.click();
  const mac = await page.evaluate(() =>
    /mac/i.test(navigator.platform + navigator.userAgent),
  );
  await page.keyboard.press(mac ? 'Meta+ArrowRight' : 'Control+End');
  for (const key of ['+', '1', '2']) {
    await page.keyboard.press(key);
    const caret = await editor.locator('rect.blink').boundingBox();
    const view = await editor.evaluate((element) => {
      const scroller = element.querySelector('svg')?.parentElement;
      if (!scroller) {
        throw new Error('No scroller');
      }
      const { left, top } = scroller.getBoundingClientRect();
      // The visible content, without the scrollbar.
      return {
        left,
        top,
        right: left + scroller.clientWidth,
        bottom: top + scroller.clientHeight,
      };
    });
    expect(caret).not.toBeNull();
    if (caret) {
      expect(caret.x).toBeGreaterThanOrEqual(view.left - 0.5);
      expect(caret.x + caret.width).toBeLessThanOrEqual(view.right + 0.5);
      // Not hidden behind the scrollbar.
      expect(caret.y + caret.height).toBeLessThanOrEqual(view.bottom + 0.5);
    }
  }
});
