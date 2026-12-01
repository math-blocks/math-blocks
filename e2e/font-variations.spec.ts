// End-to-end tests of CSS font-variation-settings, which MathEditor and
// MathRenderer read to choose where to draw a variable font when their
// cssFontSettings prop asks them to. The demo's editor sets it to
// 'observe', so in a real browser style-observer notices when the CSS
// changes, and the math is redrawn without anyone calling refresh().
import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';

const mathEditor = (page: Page): Locator =>
  page.getByRole('textbox').filter({ has: page.locator('svg') });

const fontSelect = (page: Page): Locator =>
  page.locator('select', {
    has: page.locator('option', { hasText: 'Latin Modern Math' }),
  });

// The ID of the first glyph definition the editor's math uses. A variable
// font away from its Regular instance is named by its location, e.g.
// "#pennstander-math-wght900-MWGT0-MLNT-7_5-12".
const firstGlyph = (page: Page): Promise<string> =>
  mathEditor(page)
    .locator('svg use')
    .first()
    .evaluate((use) => use.getAttribute('href') ?? '');

test('redraws the math when a class on an ancestor changes its font-variation-settings', async ({
  page,
}) => {
  await page.goto('#/editor');
  await fontSelect(page).selectOption({ label: 'Pennstander Math' });
  await expect.poll(() => firstGlyph(page)).toContain('pennstander');
  const regular = await firstGlyph(page);
  expect(regular).not.toContain('wght');

  await page.addStyleTag({
    content: '.heavy { font-variation-settings: "wght" 900; }',
  });
  await page.evaluate(() => document.body.classList.add('heavy'));
  await expect.poll(() => firstGlyph(page)).toContain('wght900');

  await page.evaluate(() => document.body.classList.remove('heavy'));
  await expect.poll(() => firstGlyph(page)).toBe(regular);
});

test.describe('axis sliders in the editor demo', () => {
  const slider = (page: Page, tag: string): Locator =>
    page.locator(`#font-axis-${tag}`);
  const instance = (page: Page): Locator => page.locator('#font-instance');

  test('are shown for a variable font, at its Regular instance, and not for a static one', async ({
    page,
  }) => {
    await page.goto('#/editor');
    await expect(mathEditor(page).locator('svg use').first()).toBeAttached();
    await expect(slider(page, 'wght')).toHaveCount(0);

    await fontSelect(page).selectOption({ label: 'Pennstander Math' });
    for (const tag of ['wght', 'MWGT', 'MLNT']) {
      await expect(slider(page, tag)).toBeVisible();
    }
    await expect(slider(page, 'wght')).toHaveValue('400');
    await expect(instance(page).locator('option:checked')).toHaveText(
      'Regular',
    );
  });

  test('redraw the math, which stays editable as they move', async ({
    page,
  }) => {
    await page.goto('#/editor');
    await fontSelect(page).selectOption({ label: 'Pennstander Math' });
    await expect.poll(() => firstGlyph(page)).toContain('pennstander');
    const regular = await firstGlyph(page);

    await slider(page, 'wght').fill('900');
    await expect.poll(() => firstGlyph(page)).toContain('wght900');
    // Black is Regular's location but for its weight.
    await expect(instance(page).locator('option:checked')).toHaveText('Black');

    // Typing works at the new location, and again after another axis moves.
    // (That the cursor stays put is tested in @math-blocks/react.)
    const editor = mathEditor(page);
    const before = await editor.locator('use').count();
    await editor.click();
    await page.keyboard.type('+1');
    await expect.poll(() => editor.locator('use').count()).toBe(before + 2);
    await slider(page, 'MLNT').fill('-15');
    await expect.poll(() => firstGlyph(page)).toContain('MLNT-15');
    await expect(instance(page).locator('option:checked')).toHaveText('Custom');
    await editor.click();
    await page.keyboard.type('2');
    await expect.poll(() => editor.locator('use').count()).toBe(before + 3);

    // A named instance sets every axis, and Reset goes back to Regular.
    await instance(page).selectOption({ label: 'Thin' });
    await expect(slider(page, 'wght')).toHaveValue('100');
    await page.getByRole('button', { name: 'Reset to Regular' }).click();
    await expect(slider(page, 'wght')).toHaveValue('400');
    await expect(slider(page, 'MLNT')).toHaveValue('-7.5');
    await expect.poll(() => firstGlyph(page)).toBe(regular);
  });
});
