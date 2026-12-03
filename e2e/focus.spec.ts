// Focus and blur with more than one MathEditor on the page, using the two
// editors on the demo's /narrow-editor page. An editor has focus while its
// hidden <input> does. Only then does it draw its cursor and take key presses.
import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';

// The editor is a textbox with the math drawn in an SVG inside it.
const editorIn = (page: Page, name: string): Locator =>
  page
    .getByTestId(name)
    .getByRole('textbox')
    .filter({ has: page.locator('svg') });

// The hidden <input> that has focus while the editor does.
const inputOf = (editor: Locator): Locator => editor.locator('input');

// The blinking caret, which the editor only draws while it has focus.
const caretOf = (editor: Locator): Locator => editor.locator('rect.blink');

// Each glyph drawn is a <use>, so this goes up as characters are typed.
const glyphCount = (editor: Locator): Promise<number> =>
  editor.locator('svg use').count();

const expectFocused = async (editor: Locator): Promise<void> => {
  await expect(inputOf(editor)).toBeFocused();
  await expect(caretOf(editor)).toBeAttached();
};

const expectNotFocused = async (editor: Locator): Promise<void> => {
  await expect(inputOf(editor)).not.toBeFocused();
  await expect(caretOf(editor)).toHaveCount(0);
};

let first: Locator;
let second: Locator;

test.beforeEach(async ({ page }) => {
  await page.goto('#/narrow-editor');
  first = editorIn(page, 'scroll');
  second = editorIn(page, 'grow');
  await expect(first.locator('svg use').first()).toBeAttached();
  await expect(second.locator('svg use').first()).toBeAttached();
});

test('no editor has focus when the page loads', async () => {
  await expectNotFocused(first);
  await expectNotFocused(second);
});

test('clicking an editor focuses it, and typing changes only it', async ({
  page,
}) => {
  const secondBefore = await glyphCount(second);
  const firstBefore = await glyphCount(first);

  await first.click();
  await expectFocused(first);
  await expectNotFocused(second);

  await page.keyboard.type('+1');

  await expect.poll(() => glyphCount(first)).toBe(firstBefore + 2);
  expect(await glyphCount(second)).toBe(secondBefore);
});

test('clicking another editor moves focus to it', async ({ page }) => {
  await first.click();
  await expectFocused(first);
  const firstBefore = await glyphCount(first);
  const secondBefore = await glyphCount(second);

  await second.click();
  await expectFocused(second);
  await expectNotFocused(first);

  await page.keyboard.type('+1');

  await expect.poll(() => glyphCount(second)).toBe(secondBefore + 2);
  expect(await glyphCount(first)).toBe(firstBefore);

  // And back again.
  await first.click();
  await expectFocused(first);
  await expectNotFocused(second);
});

// The press collapses the selection, which takes away the highlight under the
// pointer. Chromium then fires no click, so focusing has to happen on the
// press, not the click.
test('clicking highlighted math focuses the editor', async ({ page }) => {
  await first.click();
  await page.keyboard.press('Home');
  await page.keyboard.press('Shift+ArrowRight');
  await page.keyboard.press('Shift+ArrowRight');
  // The highlight behind the selected glyphs.
  const highlight = first.locator('svg rect:not([class])').first();
  await expect(highlight).toBeAttached();

  await second.click();
  await expectFocused(second);
  await expect(highlight).toBeAttached();

  // The glyphs are drawn over the highlight, and they're still there after
  // the press, so a click on one of them does fire. Press on a bit of the
  // highlight that no glyph covers.
  const point = await highlight.evaluate((rect) => {
    const box = rect.getBoundingClientRect();
    for (let y = box.top + 1; y < box.bottom; y += 2) {
      for (let x = box.left + 1; x < box.right; x += 2) {
        if (document.elementFromPoint(x, y) === rect) {
          return { x, y };
        }
      }
    }
    return null;
  });
  if (!point) {
    throw new Error('the glyphs cover the whole highlight');
  }
  await page.mouse.click(point.x, point.y);
  await expectFocused(first);
  await expectNotFocused(second);

  const firstBefore = await glyphCount(first);
  const secondBefore = await glyphCount(second);
  await page.keyboard.type('+1');

  await expect.poll(() => glyphCount(first)).toBe(firstBefore + 2);
  expect(await glyphCount(second)).toBe(secondBefore);
});

test('clicking outside the editors blurs them, and typing changes neither', async ({
  page,
}) => {
  await second.click();
  await expectFocused(second);
  const firstBefore = await glyphCount(first);
  const secondBefore = await glyphCount(second);

  await page.getByRole('heading', { name: 'Narrow editors' }).click();
  await expectNotFocused(first);
  await expectNotFocused(second);

  await page.keyboard.type('+1');

  expect(await glyphCount(first)).toBe(firstBefore);
  expect(await glyphCount(second)).toBe(secondBefore);
});

test('a button next to an editor takes focus from it', async ({ page }) => {
  await first.click();
  await expectFocused(first);

  // Reset puts the first editor's math back; it doesn't keep focus in it.
  await page.getByRole('button', { name: 'Reset' }).click();

  await expectNotFocused(first);
  await expectNotFocused(second);
});
