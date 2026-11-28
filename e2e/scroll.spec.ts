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

  // The editor fits in its 240px row, beside its buttons.
  const row = await box(container.locator('> div'));
  const editorBox = await box(editor);
  expect(editorBox.x + editorBox.width).toBeLessThanOrEqual(row.x + row.width);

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

  // With overflow: 'visible' the editor grows past its container instead.
  const visible = editorIn(section(page, 'visible'));
  const visibleRow = await box(section(page, 'visible').locator('> div'));
  const visibleBox = await box(visible);
  expect(visibleBox.x + visibleBox.width).toBeGreaterThan(
    visibleRow.x + visibleRow.width,
  );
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

  // Narrow the editor's row, as a narrower window or flex parent would.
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

test.describe('a max-width the app sets', () => {
  // Gives the editor's row room, so that the editor's own max-width: 100%
  // wouldn't stop it at 150px.
  test.beforeEach(async ({ page }) => {
    await section(page, 'scroll')
      .locator('> div')
      .evaluate((row) => {
        (row as HTMLElement).style.width = '800px';
      });
  });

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
      }, order);
      expect((await box(editor)).width).toBeCloseTo(150, 0);
    });
  }

  test('lets the editor grow while typing, then scroll once it reaches it', async ({
    page,
  }) => {
    const editor = editorIn(section(page, 'scroll'));
    const scroller = scrollerOf(editor);
    await editor.evaluate((element) => {
      (element as HTMLElement).style.maxWidth = '300px';
    });
    await editor.click();
    // Select everything and delete it, so that typing starts from empty math.
    await page.keyboard.press((await isMac(page)) ? 'Meta+a' : 'Control+a');
    await page.keyboard.press('Backspace');

    let width = (await box(editor)).width;
    let grew = false;
    let scrolled = false;
    for (const key of '2x+5=10+3y+7z') {
      await page.keyboard.press(key);
      await expectCaretInside(editor);
      const newWidth = (await box(editor)).width;
      const newScrollLeft = await scrollLeft(scroller);
      expect(newWidth).toBeGreaterThanOrEqual(width);
      expect(newWidth).toBeLessThanOrEqual(300.5);
      if (newWidth < 300) {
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
    expect(width).toBeCloseTo(300, 0);
    expect(scrolled).toBe(true);
  });

  test('in style keeps the cursor in view when typing', async ({ page }) => {
    const editor = editorIn(section(page, 'scroll'));
    // React doesn't manage the demo editor's style, so this stays put.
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

test('onCursorMove lets an app scroll its own box to the cursor', async ({
  page,
}) => {
  const container = section(page, 'app-scroll');
  const editor = editorIn(container);
  const appBox = container.locator('> div');
  await editor.click();
  await moveToEnd(page);
  await expect.poll(() => scrollLeft(appBox)).toBeGreaterThan(0);
  await expectCaretInside(editor, appBox);
});
