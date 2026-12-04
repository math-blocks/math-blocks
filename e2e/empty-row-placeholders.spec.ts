// The placeholders the editor draws in empty rows, such as an empty numerator,
// on the demo's editor playground. Its settings panel picks their style.
import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';

// The editor is a textbox with the math drawn in an SVG inside it.
const editorOn = (page: Page): Locator =>
  page
    .getByRole('textbox')
    .filter({ has: page.locator('svg') })
    .first();

const placeholdersOf = (editor: Locator): Locator =>
  editor.locator('rect[data-placeholder]');

const activeOf = (editor: Locator): Locator =>
  editor.locator('rect[data-placeholder="active"]');

const idleOf = (editor: Locator): Locator =>
  editor.locator('rect[data-placeholder="idle"]');

// The placeholder's computed fill and stroke.
const paint = (
  rect: Locator,
): Promise<{ fill: string; stroke: string; dash: string }> =>
  rect.evaluate((element) => {
    const style = getComputedStyle(element);
    return {
      fill: style.fill,
      stroke: style.stroke,
      dash: style.strokeDasharray,
    };
  });

const chooseStyle = async (
  page: Page,
  label: 'Dashed' | 'Solid' | 'None',
): Promise<void> => {
  await page
    .getByRole('group', { name: 'Empty rows' })
    .getByRole('button', { name: label, exact: true })
    .click();
};

// The editor's Mod key: Cmd when the browser says it's on a Mac, and Ctrl
// otherwise. Playwright's ControlOrMeta goes by the OS running the test
// instead, which differs for the WebKit project: it reports Desktop Safari's
// Mac user agent on Linux. So ask the page.
const modOf = async (page: Page): Promise<'Meta' | 'Control'> =>
  (await page.evaluate(() =>
    /mac/i.test(navigator.platform + navigator.userAgent),
  ))
    ? 'Meta'
    : 'Control';

let editor: Locator;

test.beforeEach(async ({ page }) => {
  await page.goto('#/editor');
  editor = editorOn(page);
  await expect(editor.locator('svg use').first()).toBeAttached();
  // Start from an empty editor with the cursor in it.
  await editor.click();
  await page.keyboard.press(`${await modOf(page)}+A`);
  await page.keyboard.press('Backspace');
  await expect(editor.locator('svg use')).toHaveCount(0);
});

test('by default, an empty fraction draws two gray boxes and hides the active one', async ({
  page,
}) => {
  await page.keyboard.type('/');
  await expect(placeholdersOf(editor)).toHaveCount(2);

  const idle = await paint(idleOf(editor));
  expect(idle.fill).toBe('rgb(207, 207, 207)');
  expect(idle.stroke).toBe('none');

  const active = await paint(activeOf(editor));
  expect(active.fill).toBe('none');
  expect(active.stroke).toBe('none');
  // Only the cursor is left in the active row.
  await expect(editor.locator('rect.blink')).toBeAttached();
});

test('the "Dashed" style draws dashed boxes, and the active one is blue', async ({
  page,
}) => {
  await chooseStyle(page, 'Dashed');
  await editor.click();
  await page.keyboard.type('/');

  await expect(placeholdersOf(editor)).toHaveCount(2);
  await expect(activeOf(editor)).toHaveCount(1);

  const active = await paint(activeOf(editor));
  expect(active.stroke).toBe('rgb(47, 111, 223)');
  expect(active.fill).toBe('rgb(234, 241, 253)');
  expect(active.dash).not.toBe('none');

  const idle = await paint(idleOf(editor));
  expect(idle.stroke).toBe('rgb(154, 159, 168)');
  expect(idle.fill).toBe('none');
  expect(idle.dash).not.toBe('none');
});

test('the cursor is drawn inside the active placeholder', async ({ page }) => {
  await page.keyboard.type('/');
  const box = await activeOf(editor).boundingBox();
  const caret = await editor.locator('rect.blink').boundingBox();
  expect(box).not.toBeNull();
  expect(caret).not.toBeNull();
  if (box && caret) {
    expect(caret.x).toBeGreaterThan(box.x);
    expect(caret.x + caret.width).toBeLessThan(box.x + box.width / 2);
    expect(caret.y).toBeGreaterThan(box.y);
    expect(caret.y + caret.height).toBeLessThan(box.y + box.height);
  }
});

test('placeholders show without focus, but none is active', async ({
  page,
}) => {
  await page.keyboard.type('x^');
  await expect(activeOf(editor)).toHaveCount(1);

  await page.getByRole('heading', { name: 'Settings' }).click();

  await expect(placeholdersOf(editor)).toHaveCount(1);
  await expect(activeOf(editor)).toHaveCount(0);
});

test('typing in a placeholder replaces it, and the next one becomes active', async ({
  page,
}) => {
  await page.keyboard.type('/');
  await page.keyboard.type('1');
  await expect(placeholdersOf(editor)).toHaveCount(1);
  await expect(idleOf(editor)).toHaveCount(1);

  await page.keyboard.press('ArrowDown');
  await expect(activeOf(editor)).toHaveCount(1);
});

test('clicking a placeholder puts the cursor in its row', async ({ page }) => {
  await page.keyboard.type('/');
  // The cursor starts in the numerator.
  const [numerator, denominator] = await placeholdersOf(editor).all();
  await expect(numerator).toHaveAttribute('data-placeholder', 'active');

  // Click the middle of the placeholder. With the default solid style the
  // click lands on its filled box, which passes it to the editor's SVG.
  const box = await denominator.boundingBox();
  expect(box).not.toBeNull();
  if (box) {
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  }
  await expect(denominator).toHaveAttribute('data-placeholder', 'active');
  await expect(numerator).toHaveAttribute('data-placeholder', 'idle');

  // Typing goes into the denominator.
  await page.keyboard.type('2');
  await expect(placeholdersOf(editor)).toHaveCount(1);
  await expect(numerator).toHaveAttribute('data-placeholder', 'idle');
});

test('the "None" style draws no placeholders', async ({ page }) => {
  await page.keyboard.type('/');
  await expect(placeholdersOf(editor)).toHaveCount(2);

  await chooseStyle(page, 'None');

  await expect(placeholdersOf(editor)).toHaveCount(0);
});

test('apps can set the colors with CSS custom properties', async ({ page }) => {
  await chooseStyle(page, 'Dashed');
  await editor.click();
  await page.keyboard.type('/');
  await editor.evaluate((element) => {
    element.style.setProperty('--math-placeholder-active-border-color', 'red');
    element.style.setProperty('--math-placeholder-border-color', 'green');
  });
  expect((await paint(activeOf(editor))).stroke).toBe('rgb(255, 0, 0)');
  expect((await paint(idleOf(editor))).stroke).toBe('rgb(0, 128, 0)');
});

test("placeholders aren't copied", async ({ page, context, browserName }) => {
  // Only Chromium lets a test read the clipboard.
  test.skip(browserName !== 'chromium');
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.keyboard.type('/');
  // Select all is the editor's shortcut, but copy is the browser's, which
  // goes by the OS running the test.
  await page.keyboard.press(`${await modOf(page)}+A`);
  await page.keyboard.press('ControlOrMeta+C');
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toBe('\\frac{}{}');
});
