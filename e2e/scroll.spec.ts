// MathEditor scrolls math that's wider than the editor and keeps the cursor in
// view. See https://github.com/math-blocks/math-blocks/issues/904 and the
// demo's /narrow-editor page.
import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';

type Box = { x: number; y: number; width: number; height: number };

const box = async (locator: Locator): Promise<Box> => {
  const result = await locator.boundingBox();
  if (!result) {
    throw new Error('No bounding box');
  }
  return result;
};

const section = (page: Page, name: string): Locator => page.getByTestId(name);

// The editor is a textbox with the math drawn in an SVG inside it.
const editorIn = (container: Locator): Locator =>
  container
    .getByRole('textbox')
    .filter({ has: container.page().locator('svg') });

// The SVG's parent is the scroll container in overflow: 'scroll' mode.
const scrollerOf = (editor: Locator): Locator =>
  editor.locator('svg >> xpath=..');

// The blinking caret the typesetter draws. Only the tests look at it; the
// editor finds the cursor from the typesetter's scene.
const caretOf = (editor: Locator): Locator => editor.locator('rect.blink');

// Mod is Cmd when the browser says it's on a Mac. See demo.spec.ts.
const isMac = (page: Page): Promise<boolean> =>
  page.evaluate(() => /mac/i.test(navigator.platform + navigator.userAgent));

const moveToEnd = async (page: Page): Promise<void> =>
  page.keyboard.press((await isMac(page)) ? 'Meta+ArrowRight' : 'Control+End');

const moveToStart = async (page: Page): Promise<void> =>
  page.keyboard.press((await isMac(page)) ? 'Meta+ArrowLeft' : 'Control+Home');

// Checks that the caret shows inside the scroller (or the given box).
const expectCaretInside = async (
  editor: Locator,
  container: Locator = scrollerOf(editor),
): Promise<void> => {
  await expect(caretOf(editor)).toBeAttached();
  const caret = await box(caretOf(editor));
  const view = await box(container);
  expect(caret.x).toBeGreaterThanOrEqual(view.x - 0.5);
  expect(caret.x + caret.width).toBeLessThanOrEqual(view.x + view.width + 0.5);
};

const scrollLeft = (locator: Locator): Promise<number> =>
  locator.evaluate((element) => element.scrollLeft);

test.beforeEach(async ({ page }) => {
  await page.goto('#/narrow-editor');
  await expect(page.locator('svg use').first()).toBeAttached();
});

test("nothing draws outside a narrow editor's box", async ({ page }) => {
  const container = section(page, 'scroll');
  const editor = editorIn(container);
  const scroller = scrollerOf(editor);
  const svg = editor.locator('svg');

  // The math is wider than the editor, so it scrolls.
  expect((await box(svg)).width).toBeGreaterThan((await box(editor)).width);
  expect(await scroller.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(
    true,
  );

  // The editor stops at its max-width: 480px, beside its buttons.
  expect((await box(editor)).width).toBeCloseTo(480, 0);

  // The buttons beside it aren't drawn over: a click at their centre lands on
  // them.
  for (const name of ['New', 'Reset']) {
    const button = container.getByRole('button', { name });
    const { x, y, width, height } = await box(button);
    const hit = await page.evaluate(
      ([px, py]) => document.elementFromPoint(px, py)?.textContent ?? null,
      [x + width / 2, y + height / 2],
    );
    expect(hit).toBe(name);
  }
});

test('typing at the end keeps the cursor in view', async ({ page }) => {
  const editor = editorIn(section(page, 'scroll'));
  await editor.click();
  await moveToEnd(page);
  await expectCaretInside(editor);
  expect(await scrollLeft(scrollerOf(editor))).toBeGreaterThan(0);

  for (const key of ['+', '1', '2', '3', '+', 'y']) {
    const before = await scrollLeft(scrollerOf(editor));
    await page.keyboard.press(key);
    await expect
      .poll(() => scrollLeft(scrollerOf(editor)))
      .toBeGreaterThan(before);
    await expectCaretInside(editor);
  }
});

test('arrow keys and moving to the start or end scroll to the cursor', async ({
  page,
}) => {
  const editor = editorIn(section(page, 'scroll'));
  const scroller = scrollerOf(editor);
  await editor.click();
  await moveToEnd(page);
  await expectCaretInside(editor);

  await moveToStart(page);
  await expect.poll(() => scrollLeft(scroller)).toBe(0);
  await expectCaretInside(editor);

  // Step right through the whole row; the caret never leaves the view.
  for (let i = 0; i < 30; i++) {
    await page.keyboard.press('ArrowRight');
    await expectCaretInside(editor);
  }
  expect(await scrollLeft(scroller)).toBeGreaterThan(0);

  for (let i = 0; i < 30; i++) {
    await page.keyboard.press('ArrowLeft');
    await expectCaretInside(editor);
  }
  expect(await scrollLeft(scroller)).toBe(0);
});

test('Home and End scroll to the cursor', async ({ page }) => {
  test.skip(await isMac(page), "Home and End aren't bound on macOS");
  const editor = editorIn(section(page, 'scroll'));
  const scroller = scrollerOf(editor);
  await editor.click();
  // Home and End move within the current part, and a click can land in one,
  // such as a fraction's numerator. Start in the top-level row.
  await moveToStart(page);
  await page.keyboard.press('End');
  await expect.poll(() => scrollLeft(scroller)).toBeGreaterThan(0);
  await expectCaretInside(editor);
  await page.keyboard.press('Home');
  await expect.poll(() => scrollLeft(scroller)).toBe(0);
  await expectCaretInside(editor);
});

test('getting narrower keeps the cursor in view', async ({ page }) => {
  const container = section(page, 'scroll');
  const editor = editorIn(container);
  const scroller = scrollerOf(editor);
  await editor.click();
  await moveToEnd(page);
  await expectCaretInside(editor);
  const before = await scrollLeft(scroller);

  // Make the editor's row narrower than the editor's max-width, as a narrower
  // window or flex parent would. The editor shrinks to fit beside its
  // buttons.
  await container.locator('> div').evaluate((row) => {
    (row as HTMLElement).style.width = '180px';
  });
  await expect.poll(() => scrollLeft(scroller)).toBeGreaterThan(before);
  await expectCaretInside(editor);
});

test('deleting keeps the cursor in view', async ({ page }) => {
  const editor = editorIn(section(page, 'scroll'));
  const scroller = scrollerOf(editor);
  await editor.click();
  await moveToEnd(page);
  await expectCaretInside(editor);
  const atEnd = await scrollLeft(scroller);

  // Deleting from the end: the math gets shorter and the caret moves left.
  for (let i = 0; i < 5; i++) {
    await page.keyboard.press('Backspace');
    await expectCaretInside(editor);
  }
  expect(await scrollLeft(scroller)).toBeLessThan(atEnd);

  // Deleting from the middle, with math hidden past the left edge.
  for (let i = 0; i < 8; i++) {
    await page.keyboard.press('ArrowLeft');
  }
  await expectCaretInside(editor);
  for (let i = 0; i < 6; i++) {
    await page.keyboard.press('Backspace');
    await expectCaretInside(editor);
  }
});

// The demo's scrolling editor has max-width: 480px in its style.
test.describe('a max-width the app sets', () => {
  for (const order of ['before', 'after'] as const) {
    test(`in a class wins when the app's CSS loads ${order} the editor's`, async ({
      page,
    }) => {
      const editor = editorIn(section(page, 'scroll'));
      await editor.evaluate((element, order) => {
        const style = document.createElement('style');
        style.textContent = '.app-narrow { max-width: 150px; }';
        if (order === 'before') {
          document.head.prepend(style);
        } else {
          document.head.append(style);
        }
        // Added by hand, as if the app passed it in className. The editor
        // isn't re-rendered before the check, so React doesn't remove it.
        element.classList.add('app-narrow');
        // The demo's inline max-width would beat any class, so drop it.
        (element as HTMLElement).style.maxWidth = '';
      }, order);
      expect((await box(editor)).width).toBeCloseTo(150, 0);
    });
  }

  test('lets the editor grow while typing, then scroll once it reaches it', async ({
    page,
  }) => {
    const editor = editorIn(section(page, 'scroll'));
    const scroller = scrollerOf(editor);
    await editor.click();
    // Select everything and delete it, so that typing starts from empty math.
    await page.keyboard.press((await isMac(page)) ? 'Meta+a' : 'Control+a');
    await page.keyboard.press('Backspace');

    let width = (await box(editor)).width;
    let grew = false;
    let scrolled = false;
    // Wider than 480px once it's all typed.
    for (const key of '2x+5=10+3y+7z+8w+4v') {
      await page.keyboard.press(key);
      await expectCaretInside(editor);
      const newWidth = (await box(editor)).width;
      const newScrollLeft = await scrollLeft(scroller);
      expect(newWidth).toBeGreaterThanOrEqual(width);
      expect(newWidth).toBeLessThanOrEqual(480.5);
      if (newWidth < 480) {
        // Still growing: the math fits, so nothing scrolls.
        expect(newScrollLeft).toBe(0);
        grew ||= newWidth > width;
      } else {
        scrolled ||= newScrollLeft > 0;
      }
      width = newWidth;
    }
    // It grew at first, and scrolled once it reached its max-width.
    expect(grew).toBe(true);
    expect(width).toBeCloseTo(480, 0);
    expect(scrolled).toBe(true);
  });

  test('in style keeps the cursor in view when typing', async ({ page }) => {
    const editor = editorIn(section(page, 'scroll'));
    // Overrides the demo's max-width: 480px. React only sets a style again
    // when its value changes, so this stays put.
    await editor.evaluate((element) => {
      (element as HTMLElement).style.maxWidth = '150px';
    });
    expect((await box(editor)).width).toBeCloseTo(150, 0);
    await editor.click();
    await moveToEnd(page);
    await expectCaretInside(editor);
    for (const key of ['+', '1', '2']) {
      await page.keyboard.press(key);
      await expectCaretInside(editor);
    }
    expect((await box(editor)).width).toBeCloseTo(150, 0);
  });
});

test('a new row scrolls to the cursor', async ({ page }) => {
  const container = section(page, 'scroll');
  const editor = editorIn(container);
  const scroller = scrollerOf(editor);
  await editor.click();
  await moveToEnd(page);
  await expect.poll(() => scrollLeft(scroller)).toBeGreaterThan(0);

  await container.getByRole('button', { name: 'New' }).click();
  // A new row puts the cursor at its start.
  await expect.poll(() => scrollLeft(scroller)).toBe(0);
});

test('a horizontal wheel or trackpad scroll moves the math, not the cursor', async ({
  page,
}) => {
  const editor = editorIn(section(page, 'scroll'));
  const scroller = scrollerOf(editor);
  await editor.click();
  await moveToStart(page);

  // The caret's position in the scroller's content: where it is on screen
  // plus how far the math is scrolled, read at the same moment. It only
  // changes if the cursor moves.
  const caretInContent = (): Promise<number> =>
    editor.evaluate((element) => {
      const caret = element.querySelector('rect.blink');
      const scroller = element.querySelector('svg')?.parentElement;
      if (!caret || !scroller) {
        throw new Error('No caret or scroller');
      }
      return caret.getBoundingClientRect().left + scroller.scrollLeft;
    });
  const before = await caretInContent();

  await editor.hover();
  await page.mouse.wheel(150, 0);
  await expect.poll(() => scrollLeft(scroller)).toBeGreaterThan(0);
  // Some browsers, such as WebKit, animate the scroll. Wait for it to stop.
  let last = -1;
  await expect
    .poll(async () => {
      const current = await scrollLeft(scroller);
      const settled = current === last;
      last = current;
      return settled;
    })
    .toBe(true);

  // The caret moved with the math: it's still at the start.
  expect(await caretInContent()).toBeCloseTo(before, 0);

  // Moving the cursor brings it back into view.
  await page.keyboard.press('ArrowRight');
  await expectCaretInside(editor);
});

// The demo's second editor has no max-width, and sits in a 600px container.
test.describe('with no max-width', () => {
  const CONTAINER_WIDTH = 600;

  test("the editor grows to fit its math, then stops at its container's width and scrolls", async ({
    page,
  }) => {
    const editor = editorIn(section(page, 'grow'));
    const scroller = scrollerOf(editor);
    const container = page.getByTestId('grow-container');
    const containerBox = await box(container);
    expect(containerBox.width).toBeCloseTo(CONTAINER_WIDTH, 0);
    // The app sets no max-width on the editor.
    expect(
      await editor.evaluate(
        (element) => (element as HTMLElement).style.maxWidth,
      ),
    ).toBe('');

    await editor.click();
    await moveToEnd(page);

    let width = (await box(editor)).width;
    let grew = false;
    let scrolled = false;
    // Starts as 2x+5=10, which fits, and ends wider than the container.
    for (const key of '+3y+7z+8w+4v+6u') {
      await page.keyboard.press(key);
      await expectCaretInside(editor);
      const editorBox = await box(editor);
      // Never wider than its container, and never past its right edge.
      expect(editorBox.width).toBeLessThanOrEqual(CONTAINER_WIDTH + 0.5);
      expect(editorBox.x + editorBox.width).toBeLessThanOrEqual(
        containerBox.x + containerBox.width + 0.5,
      );
      expect(editorBox.width).toBeGreaterThanOrEqual(width);
      const svgWidth = (await box(editor.locator('svg'))).width;
      const overflows = await scroller.evaluate(
        (el) => el.scrollWidth > el.clientWidth,
      );
      if (editorBox.width < CONTAINER_WIDTH - 0.5) {
        // Still growing: the editor fits its math (plus its border and
        // padding), and nothing scrolls.
        expect(overflows).toBe(false);
        expect(editorBox.width).toBeGreaterThan(svgWidth);
        expect(editorBox.width).toBeLessThan(svgWidth + 12);
        expect(await scrollLeft(scroller)).toBe(0);
        grew ||= editorBox.width > width;
      } else {
        // Full: the math is wider than the editor and scrolls inside it.
        expect(overflows).toBe(true);
        scrolled ||= (await scrollLeft(scroller)) > 0;
      }
      width = editorBox.width;
    }
    expect(grew).toBe(true);
    expect(width).toBeCloseTo(CONTAINER_WIDTH, 0);
    expect(scrolled).toBe(true);
  });
});
