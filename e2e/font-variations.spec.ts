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
