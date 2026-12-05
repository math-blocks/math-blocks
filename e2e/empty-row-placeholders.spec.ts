// The placeholders the editor draws in empty rows, such as an empty numerator,
// on the demo's editor playground. Its settings panel picks their style.
//
// Only what needs a real browser is tested here: the colours the stylesheet
// gives the placeholders, the playground's setting, and a real click on one.
// Which rows get one, their sizes, the active state and the cursor are
// covered by the typesetter's and the React tests.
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

test('the Empty rows setting picks the style, with colours from the CSS variables', async ({
  page,
}) => {
  await page.keyboard.type('/');
  await expect(placeholdersOf(editor)).toHaveCount(2);

  // Solid, the default: a gray box, and nothing but the cursor in the active
  // row.
  const solid = await paint(idleOf(editor));
  expect(solid.fill).toBe('rgb(207, 207, 207)');
  expect(solid.stroke).toBe('none');
  const active = await paint(activeOf(editor));
  expect(active.fill).toBe('none');
  expect(active.stroke).toBe('none');

  // Dashed: a gray outline. Picking it takes focus from the editor, so both
  // placeholders are idle.
  await chooseStyle(page, 'Dashed');
  await expect(activeOf(editor)).toHaveCount(0);
  const dashed = await paint(idleOf(editor).first());
  expect(dashed.stroke).toBe('rgb(154, 159, 168)');
  expect(dashed.fill).toBe('none');
  expect(dashed.dash).not.toBe('none');

  // An app can set the colours with the CSS variables.
  await editor.evaluate((element) => {
    element.style.setProperty('--math-placeholder-border-color', 'green');
  });
  expect((await paint(idleOf(editor).first())).stroke).toBe('rgb(0, 128, 0)');

  await chooseStyle(page, 'None');
  await expect(placeholdersOf(editor)).toHaveCount(0);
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
