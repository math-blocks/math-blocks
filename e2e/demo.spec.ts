// End-to-end tests of the demo pages. See playwright.config.ts.
import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';

// Errors that are already known and tracked, so they don't fail every test.
const KNOWN_ERRORS = [
  // MathmlRenderer doesn't give its children keys yet; see the TODOs in
  // packages/react/src/mathml-renderer.tsx.
  /Each child in a list should have a unique "key" prop[\s\S]*MathmlRenderer/,
];

/**
 * Collects uncaught exceptions and console errors on the page, so a test can
 * check that there were none.
 */
const watchErrors = (page: Page): string[] => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.stack ?? error.message));
  page.on('console', (message) => {
    const text = message.text();
    if (
      message.type() === 'error' &&
      !KNOWN_ERRORS.some((pattern) => pattern.test(text))
    ) {
      errors.push(text);
    }
  });
  return errors;
};

/** Records the paths of the font files (.otf or .woff) the page requests. */
const watchFonts = (page: Page): string[] => {
  const fonts: string[] = [];
  page.on('request', (request) => {
    const { pathname } = new URL(request.url());
    if (/\.(otf|woff)$/.test(pathname)) {
      fonts.push(pathname);
    }
  });
  return fonts;
};

// A built file's name is its source name plus a hash, e.g. base-BW9-VWCI.woff.
// This drops the hash and keeps the extension, e.g. base.woff.
const builtName = (path: string): string =>
  (path.split('/').pop() ?? '').replace(/-[\w-]{8}(\.\w+)$/, '$1');

// The demo loads the WOFF subsets. watchFonts also records .otf requests, so
// loading a full font would still show up.
const GROUPS = [
  'base',
  'calculus',
  'linear-algebra',
  'sets-logic',
  'trig-geometry',
].map((group) => `${group}.woff`);

const PAGES = [
  {
    path: '/',
    heading: 'Interactive math for the web',
    drawsMath: true,
  },
  { path: '/editor', heading: 'Editor playground', drawsMath: true },
  {
    path: '/editor-api',
    heading: 'Driving the editor from code',
    drawsMath: false,
  },
  { path: '/parser', heading: 'Parser', drawsMath: true },
  { path: '/solver', heading: 'Solver', drawsMath: true },
  { path: '/baseline', heading: 'Baseline Alignment Demo', drawsMath: true },
  { path: '/narrow-editor', heading: 'Narrow editors', drawsMath: true },
  { path: '/worksheet', heading: 'Worksheet', drawsMath: true },
  { path: '/math-fields', heading: 'Math fields', drawsMath: true },
  { path: '/math-renderer', heading: 'Math renderer', drawsMath: true },
  { path: '/fonts', heading: 'Fonts and typography', drawsMath: true },
];

for (const { path, heading, drawsMath } of PAGES) {
  test(`${path} renders without errors`, async ({ page }) => {
    const errors = watchErrors(page);
    await page.goto(`#${path}`);

    if (heading) {
      await expect(
        page.getByRole('heading', { name: heading, level: 1 }),
      ).toBeVisible();
    }
    if (drawsMath) {
      // Glyphs are drawn as paths, once the page's font has loaded.
      await expect(page.locator('svg path').first()).toBeAttached();
    }
    expect(errors).toEqual([]);
  });
}

test('pages that draw math load the STIX subsets, not the full font', async ({
  page,
}) => {
  const fonts = watchFonts(page);
  await page.goto('#/baseline');
  await expect(page.locator('svg use').first()).toBeAttached();

  expect(fonts.map(builtName).sort()).toEqual(GROUPS);
});

test.describe('editor', () => {
  // The editor is a textbox with the math drawn in an SVG inside it. (The
  // page has other textboxes, such as the editor's hidden input.)
  const mathEditor = (page: Page): Locator =>
    page.getByRole('textbox').filter({ has: page.locator('svg') });

  const fontSelect = (page: Page): Locator =>
    page.locator('select', {
      has: page.locator('option', { hasText: 'Latin Modern Math' }),
    });

  test('loads only the font picked in the Font dropdown', async ({ page }) => {
    const errors = watchErrors(page);
    const fonts = watchFonts(page);
    await page.goto('#/editor');
    const svg = mathEditor(page).locator('svg');
    await expect(svg.locator('use').first()).toBeAttached();
    await expect.poll(() => fonts.length).toBe(GROUPS.length);
    const stixFiles = [...fonts];
    const stixSvg = await svg.innerHTML();

    // Picking another font loads its subsets, and only those, and redraws the
    // math with it.
    fonts.length = 0;
    await fontSelect(page).selectOption({ label: 'Latin Modern Math' });
    await expect.poll(() => svg.innerHTML()).not.toEqual(stixSvg);
    expect(fonts.map(builtName).sort()).toEqual(GROUPS);
    expect(fonts.some((font) => stixFiles.includes(font))).toBe(false);

    // Going back to a font that's already loaded fetches nothing.
    fonts.length = 0;
    await fontSelect(page).selectOption({ label: 'STIX Two Math' });
    await expect.poll(() => svg.innerHTML()).toEqual(stixSvg);
    expect(fonts).toEqual([]);
    expect(errors).toEqual([]);
  });

  test('shows an error when a font fails to load', async ({
    page,
    browserName,
  }) => {
    await page.route(/calculus-[\w-]{8}\.woff$/, (route) => route.abort());
    await page.goto('#/editor');

    await expect(page.getByText('Unexpected Application Error!')).toBeVisible();
    // loadFontSubsets names the subset, then gives the browser's own message
    // for a failed fetch().
    const fetchFailed = {
      chromium: 'Failed to fetch',
      firefox: 'NetworkError when attempting to fetch resource.',
      webkit: 'Load failed',
    }[browserName];
    await expect(
      page.getByRole('heading', {
        name: `Couldn't load the "calculus" font subset: ${fetchFailed}`,
      }),
    ).toBeVisible();
  });

  test('typing adds characters to the math', async ({ page }) => {
    const errors = watchErrors(page);
    await page.goto('#/editor');
    const editor = mathEditor(page);
    // Each glyph drawn is a <use>; a repeated glyph adds no new <path>.
    await expect(editor.locator('use').first()).toBeAttached();
    const glyphCount = await editor.locator('use').count();

    await editor.click();
    await page.keyboard.type('+1');

    await expect
      .poll(() => editor.locator('use').count())
      .toBeGreaterThan(glyphCount);
    expect(errors).toEqual([]);
  });

  test('the Render mode buttons switch the editor between dynamic and static', async ({
    page,
  }) => {
    const errors = watchErrors(page);
    await page.goto('#/editor');
    const svg = mathEditor(page).locator('svg');
    await expect(svg.locator('use').first()).toBeAttached();
    const renderMode = page.getByRole('group', { name: 'Render mode' });
    const dynamic = renderMode.getByRole('button', { name: 'Dynamic' });
    const staticMode = renderMode.getByRole('button', { name: 'Static' });
    const height = async (): Promise<number> =>
      Number(await svg.getAttribute('height'));

    await expect(dynamic).toHaveAttribute('aria-pressed', 'true');
    const dynamicHeight = await height();

    // Static mode doesn't make each row as tall and deep as the cursor, so
    // the example's math gets shorter.
    await staticMode.click();
    await expect(staticMode).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByText('static', { exact: true })).toBeVisible();
    await expect.poll(height).toBeLessThan(dynamicHeight);

    await dynamic.click();
    await expect.poll(height).toEqual(dynamicHeight);
    await expect(page.getByText('static', { exact: true })).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('a selection is highlighted in the page’s own ::selection color', async ({
    page,
  }) => {
    const errors = watchErrors(page);
    await page.goto('#/editor');
    const editor = mathEditor(page);
    await expect(editor.locator('use').first()).toBeAttached();
    // A color for selected text inside the editor, as a page would set one
    // for an input.
    await page.addStyleTag({
      content:
        '[role="textbox"] ::selection { background: rgba(255, 170, 0, 0.45); }',
    });

    await editor.click();
    // The editor's Mod is Cmd when the browser says it's on a Mac; see the
    // Mod+Z test above.
    const mod = (await page.evaluate(() =>
      /mac/i.test(navigator.platform + navigator.userAgent),
    ))
      ? 'Meta'
      : 'Control';
    await page.keyboard.press(`${mod}+a`);

    // The selection's highlight, which unlike the cursor has no class.
    const highlight = editor.locator('svg rect:not([class])').first();
    await expect(highlight).toHaveAttribute('fill', 'rgba(255, 170, 0, 0.45)');
    expect(errors).toEqual([]);
  });

  test('Mod+Z undoes typing and Mod+Shift+Z redoes it', async ({ page }) => {
    const errors = watchErrors(page);
    await page.goto('#/editor');
    const editor = mathEditor(page);
    await expect(editor.locator('use').first()).toBeAttached();
    const glyphCount = await editor.locator('use').count();

    await editor.click();
    await page.keyboard.type('+1');
    await expect
      .poll(() => editor.locator('use').count())
      .toBeGreaterThan(glyphCount);
    const typedCount = await editor.locator('use').count();

    // The editor's Mod is Cmd when the browser says it's on a Mac, and Ctrl
    // otherwise. Playwright's ControlOrMeta goes by the OS running the test
    // instead, which differs for the WebKit project: it reports Desktop
    // Safari's Mac user agent on Linux. So check what the page reports.
    const mod = (await page.evaluate(() =>
      /mac/i.test(navigator.platform + navigator.userAgent),
    ))
      ? 'Meta'
      : 'Control';

    await page.keyboard.press(`${mod}+z`);
    await page.keyboard.press(`${mod}+z`);
    await expect.poll(() => editor.locator('use').count()).toBe(glyphCount);

    await page.keyboard.press(`${mod}+Shift+z`);
    await page.keyboard.press(`${mod}+Shift+z`);
    await expect.poll(() => editor.locator('use').count()).toBe(typedCount);
    expect(errors).toEqual([]);
  });

  test('a keypad key types into the focused editor and leaves it focused', async ({
    page,
  }) => {
    const errors = watchErrors(page);
    await page.goto('#/editor');
    const editor = mathEditor(page);
    const svg = editor.locator('svg');
    await expect(svg.locator('use').first()).toBeAttached();
    const before = await svg.locator('use').count();
    const pi = page.getByRole('button', { name: 'pi', exact: true });
    await page.getByRole('tab', { name: 'Greek letters' }).click();

    // The keypad isn't given an editor, so it types into the one with focus,
    // and does nothing while no editor has focus.
    await pi.click();
    await expect(svg.locator('use')).toHaveCount(before);

    await editor.click();
    await pi.click();

    await expect(svg.locator('use')).toHaveCount(before + 1);
    await expect(editor.locator('input')).toBeFocused();
    expect(errors).toEqual([]);
  });

  test('keypad tabs and keys leave the editor focused', async ({ page }) => {
    const errors = watchErrors(page);
    await page.goto('#/editor');
    const editor = mathEditor(page);
    const input = editor.locator('input');
    // The blinking caret, which the editor only draws while it has focus.
    const caret = editor.locator('rect.blink');
    await expect(editor.locator('use').first()).toBeAttached();

    await editor.click();
    await expect(input).toBeFocused();
    await expect(caret).toBeAttached();

    // Tabs, a symbol key, a matrix key and a style key. Each one keeps focus
    // in the editor on mousedown, so the editor stays focused and keeps
    // drawing its cursor.
    const tab = (name: string): Locator => page.getByRole('tab', { name });
    // Keys on the keypad's open tab.
    const key = (name: string): Locator =>
      page.getByRole('tabpanel').getByRole('button', { name, exact: true });
    for (const button of [
      tab('Greek letters'),
      key('pi'),
      tab('Matrices'),
      key('Insert 2×2 matrix with brackets'),
      tab('Style'),
      key('Cancel'),
    ]) {
      await button.click();
      await expect(input).toBeFocused();
      await expect(caret).toBeAttached();
    }

    // Typing on the keyboard still goes into the editor.
    const before = await editor.locator('use').count();
    await page.keyboard.type('2');
    await expect(editor.locator('use')).toHaveCount(before + 1);
    expect(errors).toEqual([]);
  });

  test('a selection is highlighted by one rectangle covering it', async ({
    page,
  }) => {
    const errors = watchErrors(page);
    await page.goto('#/editor');
    const editor = mathEditor(page);
    await expect(editor.locator('use').first()).toBeAttached();

    // The initial example is x = (-b ± √(b²-4ac)) / 2a. Move to the end and
    // select all three of its nodes: 'x', '=' and the fraction.
    await editor.click();
    for (let i = 0; i < 20; i++) {
      await page.keyboard.press('ArrowRight');
    }
    await page.keyboard.down('Shift');
    for (let i = 0; i < 3; i++) {
      await page.keyboard.press('ArrowLeft');
    }
    await page.keyboard.up('Shift');

    const highlights = editor.locator('rect[fill="Highlight"]');
    await expect(highlights).toHaveCount(1);
    const highlight = await highlights.boundingBox();
    expect(highlight).not.toBeNull();

    // Every glyph, including the superscript and the fraction's numerator and
    // denominator, is inside the highlight.
    const glyphs = await editor
      .locator('use')
      .evaluateAll((uses) =>
        uses.map((use) => use.getBoundingClientRect().toJSON() as DOMRect),
      );
    expect(glyphs.length).toBeGreaterThan(0);
    for (const glyph of glyphs) {
      expect(glyph.left).toBeGreaterThanOrEqual(highlight!.x - 1);
      expect(glyph.right).toBeLessThanOrEqual(
        highlight!.x + highlight!.width + 1,
      );
      expect(glyph.top).toBeGreaterThanOrEqual(highlight!.y - 1);
      expect(glyph.bottom).toBeLessThanOrEqual(
        highlight!.y + highlight!.height + 1,
      );
    }
    expect(errors).toEqual([]);
  });

  // Adds a text area to paste into, which records the TeX a paste carries.
  // The demo page has none of its own.
  const addPasteField = async (page: Page): Promise<Locator> => {
    await page.evaluate(() => {
      const field = document.createElement('textarea');
      field.setAttribute('aria-label', 'Paste here');
      document.body.appendChild(field);
    });
    return page.getByRole('textbox', { name: 'Paste here' });
  };

  // Selects the first two nodes of the initial example, x = (-b ± …) / 2a:
  // 'x' and '='.
  const selectFirstTwo = async (editor: Locator, page: Page): Promise<void> => {
    await editor.click();
    for (let i = 0; i < 20; i++) {
      await page.keyboard.press('ArrowLeft');
    }
    await page.keyboard.press('Shift+ArrowRight');
    await page.keyboard.press('Shift+ArrowRight');
    await expect(editor.locator('rect[fill="Highlight"]')).toHaveCount(1);
  };

  test('copying a selection puts its TeX on the clipboard', async ({
    page,
  }) => {
    const errors = watchErrors(page);
    await page.goto('#/editor');
    const editor = mathEditor(page);
    await expect(editor.locator('use').first()).toBeAttached();
    const field = await addPasteField(page);
    const glyphCount = await editor.locator('use').count();

    await selectFirstTwo(editor, page);
    await page.keyboard.press('ControlOrMeta+c');

    // Paste it, through the system clipboard, into the text area.
    await field.focus();
    await page.keyboard.press('ControlOrMeta+v');
    await expect(field).toHaveValue('x=');
    // Copying leaves the math as it was.
    expect(await editor.locator('use').count()).toBe(glyphCount);
    expect(errors).toEqual([]);
  });

  test('/ after a sum only takes the summand as the numerator', async ({
    page,
  }) => {
    const errors = watchErrors(page);
    await page.goto('#/editor');
    const editor = mathEditor(page);
    await expect(editor.locator('use').first()).toBeAttached();
    const field = await addPasteField(page);
    // See 'Mod+Z undoes typing and Mod+Shift+Z redoes it' for why this isn't
    // ControlOrMeta.
    const mod = (await page.evaluate(() =>
      /mac/i.test(navigator.platform + navigator.userAgent),
    ))
      ? 'Meta'
      : 'Control';

    await editor.click();
    await page.keyboard.press(`${mod}+a`);
    await page.keyboard.press('Backspace');
    // \sum_{i=0}^{\infty}1, typed the way a user would, then / and 2.
    await page.keyboard.type('\\sum i=0');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.type('\\infty ');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.type('1/2');

    // Copy all of it as TeX and paste it into the text area.
    await page.keyboard.press(`${mod}+a`);
    await page.keyboard.press('ControlOrMeta+c');
    await field.focus();
    await page.keyboard.press('ControlOrMeta+v');
    await expect(field).toHaveValue('\\sum_{i=0}^{\\infty}\\frac{1}{2}');
    expect(errors).toEqual([]);
  });

  test('\\sum is drawn large, with its limits above and below it', async ({
    page,
  }) => {
    const errors = watchErrors(page);
    await page.goto('#/editor');
    const editor = mathEditor(page);
    await expect(editor.locator('use').first()).toBeAttached();
    const field = await addPasteField(page);
    // See 'Mod+Z undoes typing and Mod+Shift+Z redoes it' for why this isn't
    // ControlOrMeta.
    const mod = (await page.evaluate(() =>
      /mac/i.test(navigator.platform + navigator.userAgent),
    ))
      ? 'Meta'
      : 'Control';

    await editor.click();
    await page.keyboard.press(`${mod}+a`);
    await page.keyboard.press('Backspace');
    // \sum puts the cursor in the lower limit, and → goes on to the upper
    // limit and then out of the sum.
    await page.keyboard.type('\\sum i=0');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.type('n');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.type('i');

    // Each glyph is a <use>. The ∑ is the tallest, and in the editor's display
    // style the n of the upper limit is wholly above it and the glyphs of the
    // lower limit wholly below it.
    await expect(editor.locator('use')).toHaveCount(6);
    const boxes = await editor
      .locator('use')
      .evaluateAll((uses) =>
        uses.map((use) => use.getBoundingClientRect().toJSON() as DOMRect),
      );
    const sigma = boxes.reduce((a, b) => (b.height > a.height ? b : a));
    expect(boxes.filter((box) => box.bottom <= sigma.top)).toHaveLength(1);
    expect(boxes.filter((box) => box.top >= sigma.bottom)).toHaveLength(3);

    // It copies as the same TeX that \sum_{i=0}^{n} is.
    await page.keyboard.press(`${mod}+a`);
    await page.keyboard.press('ControlOrMeta+c');
    await field.focus();
    await page.keyboard.press('ControlOrMeta+v');
    await expect(field).toHaveValue('\\sum_{i=0}^{n}i');
    expect(errors).toEqual([]);
  });

  test('cutting a selection copies it and deletes it', async ({ page }) => {
    const errors = watchErrors(page);
    await page.goto('#/editor');
    const editor = mathEditor(page);
    await expect(editor.locator('use').first()).toBeAttached();
    const field = await addPasteField(page);
    const glyphCount = await editor.locator('use').count();

    await selectFirstTwo(editor, page);
    await page.keyboard.press('ControlOrMeta+x');

    await expect.poll(() => editor.locator('use').count()).toBe(glyphCount - 2);
    await expect(editor.locator('rect[fill="Highlight"]')).toHaveCount(0);
    await field.focus();
    await page.keyboard.press('ControlOrMeta+v');
    await expect(field).toHaveValue('x=');
    expect(errors).toEqual([]);
  });

  test('pasting TeX inserts its math at the cursor', async ({ page }) => {
    const errors = watchErrors(page);
    await page.goto('#/editor');
    const editor = mathEditor(page);
    await expect(editor.locator('use').first()).toBeAttached();
    const field = await addPasteField(page);
    const glyphCount = await editor.locator('use').count();

    // Copy TeX, set off by dollar signs as in a document, from a text area.
    await field.fill('$y+1$');
    await field.selectText();
    await page.keyboard.press('ControlOrMeta+c');

    // Paste it at the end of the math: 'y', '+' and '1' are three new glyphs.
    await editor.click();
    for (let i = 0; i < 20; i++) {
      await page.keyboard.press('ArrowRight');
    }
    await page.keyboard.press('ControlOrMeta+v');

    await expect.poll(() => editor.locator('use').count()).toBe(glyphCount + 3);
    expect(errors).toEqual([]);
  });

  test('math cut from the editor pastes back in', async ({ page }) => {
    const errors = watchErrors(page);
    await page.goto('#/editor');
    const editor = mathEditor(page);
    await expect(editor.locator('use').first()).toBeAttached();
    const glyphCount = await editor.locator('use').count();

    await selectFirstTwo(editor, page);
    await page.keyboard.press('ControlOrMeta+x');
    await expect.poll(() => editor.locator('use').count()).toBe(glyphCount - 2);

    await page.keyboard.press('ControlOrMeta+v');
    await expect.poll(() => editor.locator('use').count()).toBe(glyphCount);
    expect(errors).toEqual([]);
  });

  test('dragging across the math highlights a selection', async ({ page }) => {
    const errors = watchErrors(page);
    await page.goto('#/editor');
    const svg = mathEditor(page).locator('svg');
    await expect(svg.locator('use').first()).toBeAttached();
    // The selection is drawn as rectangles behind the glyphs.
    await expect(svg.locator('rect')).toHaveCount(0);

    const box = await svg.boundingBox();
    if (!box) {
      throw new Error('the math has no bounding box');
    }
    const y = box.y + box.height / 2;
    await page.mouse.move(box.x + box.width * 0.1, y);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.5, y, { steps: 5 });
    await page.mouse.up();

    await expect(svg.locator('rect').first()).toBeAttached();
    expect(errors).toEqual([]);
  });

  // Where to double-click, as fractions of the editor's width and height:
  // the 'x' at the start of the initial example, x = (-b ± √(b²-4ac)) / 2a,
  // the '2a' in the fraction's denominator, and the empty space past the end
  // of the math.
  const DOUBLE_CLICKS = [
    { name: 'a glyph', x: 0.05, y: 0.5 },
    { name: 'inside a fraction', x: 0.6, y: 0.85 },
    { name: 'past the end of the math', x: 0.99, y: 0.5 },
  ];

  for (const { name, x, y } of DOUBLE_CLICKS) {
    test(`double-clicking ${name} selects all of the math`, async ({
      page,
    }) => {
      const errors = watchErrors(page);
      await page.goto('#/editor');
      const editor = mathEditor(page);
      await expect(editor.locator('use').first()).toBeAttached();
      const field = await addPasteField(page);

      const box = await editor.boundingBox();
      if (!box) {
        throw new Error('the editor has no bounding box');
      }
      await editor.dblclick({
        position: { x: box.width * x, y: box.height * y },
      });

      await expect(editor.locator('input')).toBeFocused();
      await expect(editor.locator('rect[fill="Highlight"]')).toHaveCount(1);
      await page.keyboard.press('ControlOrMeta+c');
      await field.focus();
      await page.keyboard.press('ControlOrMeta+v');
      await expect(field).toHaveValue('x=\\frac{-b\\pm\\sqrt{b^{2}-4ac}}{2a}');
      expect(errors).toEqual([]);
    });
  }
});

test.describe('renderer', () => {
  test('dragging across the math selects it', async ({ page }) => {
    const errors = watchErrors(page);
    await page.goto('#/baseline');
    // The first renderer on the page sits between "Hello," and "world!".
    const svg = page.locator('p svg').first();
    await expect(svg.locator('use').first()).toBeAttached();
    // The selection is drawn as rectangles behind the glyphs.
    await expect(svg.locator('rect')).toHaveCount(0);
    const mathml = await page.locator('math').first().innerHTML();

    const box = await svg.boundingBox();
    if (!box) {
      throw new Error('the math has no bounding box');
    }
    const y = box.y + box.height / 2;
    await page.mouse.move(box.x + 5, y);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.4, y, { steps: 5 });
    await page.mouse.up();

    await expect(svg.locator('rect').first()).toBeAttached();
    // The browser didn't start a text selection of its own.
    expect(await page.evaluate(() => String(window.getSelection()))).toBe('');
    // What screen readers get is unchanged.
    expect(await page.locator('math').first().innerHTML()).toEqual(mathml);

    // Clicking elsewhere clears the selection.
    await page.getByRole('heading').click();
    await expect(svg.locator('rect')).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('copying puts the selected math on the clipboard', async ({ page }) => {
    const errors = watchErrors(page);
    await page.goto('#/baseline');
    const svg = page.locator('p svg').first();
    await expect(svg.locator('use').first()).toBeAttached();

    // Record what's put on the clipboard. Reading the system clipboard needs
    // permissions that not every browser grants to tests, but a `copy`
    // listener can read what the page's own listeners put there.
    await page.evaluate(() => {
      const w = window as unknown as Record<string, unknown>;
      window.addEventListener('copy', (e) => {
        w.copied = {
          text: e.clipboardData?.getData('text/plain'),
          html: e.clipboardData?.getData('text/html'),
        };
      });
    });

    // Drag from before the math to its middle, which selects 2x+ (the
    // fraction after it is wider than it is tall, so its middle is further
    // right).
    const box = await svg.boundingBox();
    if (!box) {
      throw new Error('the math has no bounding box');
    }
    const y = box.y + box.height / 2;
    await page.mouse.move(box.x + 2, y);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.3, y, { steps: 5 });
    await page.mouse.up();
    await expect(svg.locator('rect').first()).toBeAttached();

    await page.keyboard.press('ControlOrMeta+c');

    await expect
      .poll(() =>
        page.evaluate(
          () => (window as unknown as Record<string, unknown>).copied,
        ),
      )
      .toEqual({
        text: '2x+',
        html:
          '<math xmlns="http://www.w3.org/1998/Math/MathML" display="block">' +
          '<mn>2</mn><mi>x</mi><mo>+</mo></math>',
      });
    expect(errors).toEqual([]);
  });

  test('copied math pastes as its TeX', async ({ page }) => {
    const errors = watchErrors(page);
    await page.goto('#/baseline');
    const svg = page.locator('p svg').first();
    await expect(svg.locator('use').first()).toBeAttached();

    // A text area to paste into, which records what the paste carries. The
    // demo page has none of its own.
    await page.evaluate(() => {
      const field = document.createElement('textarea');
      field.setAttribute('aria-label', 'Paste here');
      field.addEventListener('paste', (e) => {
        (window as unknown as Record<string, unknown>).pasted = {
          text: e.clipboardData?.getData('text/plain'),
          html: e.clipboardData?.getData('text/html'),
        };
      });
      document.body.appendChild(field);
    });
    const field = page.getByRole('textbox', { name: 'Paste here' });

    // Select 2x+, as in the test above, and copy it.
    const box = await svg.boundingBox();
    if (!box) {
      throw new Error('the math has no bounding box');
    }
    const y = box.y + box.height / 2;
    await page.mouse.move(box.x + 2, y);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.3, y, { steps: 5 });
    await page.mouse.up();
    await expect(svg.locator('rect').first()).toBeAttached();
    await page.keyboard.press('ControlOrMeta+c');

    // Paste it, through the system clipboard, into the text area.
    await field.focus();
    await page.keyboard.press('ControlOrMeta+v');

    await expect(field).toHaveValue('2x+');
    const pasted = await page.evaluate(
      () => (window as unknown as Record<string, unknown>).pasted,
    );
    expect(pasted).toEqual({
      text: '2x+',
      // Browsers may wrap pasted HTML, e.g. in <meta charset>, so only check
      // that the MathML is there.
      html: expect.stringContaining('<mn>2</mn><mi>x</mi><mo>+</mo></math>'),
    });
    expect(errors).toEqual([]);
  });

  // The TeX for the math on the baseline page.
  const TEX = '2x+\\frac{t_{n-j}}{b^{2}+x}=10';

  // Records what's put on the clipboard; see the test above.
  const recordCopies = (page: Page): Promise<void> =>
    page.evaluate(() => {
      window.addEventListener('copy', (e) => {
        (window as unknown as Record<string, unknown>).copied = {
          text: e.clipboardData?.getData('text/plain'),
          html: e.clipboardData?.getData('text/html'),
        };
      });
    });

  const copied = (page: Page): Promise<unknown> =>
    page.evaluate(() => (window as unknown as Record<string, unknown>).copied);

  test('a text selection across the math highlights it and copies its TeX', async ({
    page,
  }) => {
    const errors = watchErrors(page);
    await page.goto('#/baseline');
    const paragraph = page.locator('p').nth(1);
    const svg = paragraph.locator('svg');
    await expect(svg.locator('use').first()).toBeAttached();
    await recordCopies(page);

    // Drag from the start of "Hello," to past the end of "world!".
    const start = await paragraph.boundingBox();
    const math = await svg.boundingBox();
    if (!start || !math) {
      throw new Error('the paragraph has no bounding box');
    }
    const y = math.y + math.height / 2;
    await page.mouse.move(start.x + 1, y);
    await page.mouse.down();
    await page.mouse.move(math.x + math.width + 200, y, { steps: 10 });
    await page.mouse.up();

    // All of the math is highlighted.
    await expect(svg.locator('rect').first()).toBeAttached();

    await page.keyboard.press('ControlOrMeta+c');
    await expect
      .poll(() => copied(page))
      .toEqual({
        text: `Hello, $$${TEX}$$ world!`,
        html: expect.stringContaining(
          '<math xmlns="http://www.w3.org/1998/Math/MathML" display="block">',
        ),
      });

    // Clicking elsewhere clears the selection and the highlight.
    await page.getByRole('heading').click();
    await expect(svg.locator('rect')).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('dragging back off the math takes it out of the selection', async ({
    page,
  }) => {
    const errors = watchErrors(page);
    await page.goto('#/baseline');
    const paragraph = page.locator('p').nth(1);
    const svg = paragraph.locator('svg');
    await expect(svg.locator('use').first()).toBeAttached();
    await recordCopies(page);

    const start = await paragraph.boundingBox();
    const math = await svg.boundingBox();
    if (!start || !math) {
      throw new Error('the paragraph has no bounding box');
    }
    const y = math.y + math.height / 2;
    // Drag from the start of "Hello," past the math, which selects it...
    await page.mouse.move(start.x + 1, y);
    await page.mouse.down();
    await page.mouse.move(math.x + math.width + 200, y, { steps: 10 });
    await expect(svg.locator('rect').first()).toBeAttached();

    // ...then back into "Hello,", without letting go, which leaves it out.
    await page.mouse.move(start.x + 40, y, { steps: 10 });
    await expect(svg.locator('rect')).toHaveCount(0);
    await page.mouse.up();
    await expect(svg.locator('rect')).toHaveCount(0);

    // Only the text is copied, by the browser.
    await page.keyboard.press('ControlOrMeta+c');
    await expect
      .poll(() => copied(page))
      .toMatchObject({ text: expect.not.stringContaining('$') });
    expect(errors).toEqual([]);
  });

  test('a vertical drag that never touches the math selects it', async ({
    page,
  }) => {
    const errors = watchErrors(page);
    await page.goto('#/baseline');
    const paragraph = page.locator('p').nth(1);
    const svg = paragraph.locator('svg');
    await expect(svg.locator('use').first()).toBeAttached();
    await recordCopies(page);

    const before = await page.locator('p').nth(0).boundingBox();
    const after = await page.locator('p').nth(2).boundingBox();
    const math = await svg.boundingBox();
    if (!before || !after || !math) {
      throw new Error('the page has no layout');
    }
    // Drag straight down the left edge of the page, from the paragraph above
    // the math's to the one below it. The pointer stays left of the math.
    const x = 2;
    expect(x).toBeLessThan(math.x);
    await page.mouse.move(x, before.y + before.height / 2);
    await page.mouse.down();
    await page.mouse.move(x, after.y + 10, { steps: 15 });
    await page.mouse.up();

    // All of the math is highlighted and copied in place of the math.
    await expect(svg.locator('rect').first()).toBeAttached();
    await page.keyboard.press('ControlOrMeta+c');
    await expect
      .poll(() => copied(page))
      .toMatchObject({
        text: expect.stringContaining(`Hello, $$${TEX}$$ world!`),
      });
    expect(errors).toEqual([]);
  });

  test('dragging from the math into the text selects the text and all of the math', async ({
    page,
  }) => {
    const errors = watchErrors(page);
    await page.goto('#/baseline');
    const paragraph = page.locator('p').nth(1);
    const svg = paragraph.locator('svg');
    await expect(svg.locator('use').first()).toBeAttached();
    await recordCopies(page);

    const math = await svg.boundingBox();
    if (!math) {
      throw new Error('the math has no bounding box');
    }
    const y = math.y + math.height / 2;
    await page.mouse.move(math.x + math.width * 0.6, y);
    await page.mouse.down();
    await page.mouse.move(math.x + math.width + 200, y, { steps: 10 });
    await page.mouse.up();

    await expect(svg.locator('rect').first()).toBeAttached();
    await page.keyboard.press('ControlOrMeta+c');
    await expect
      .poll(() => copied(page))
      .toMatchObject({ text: `$$${TEX}$$ world!` });
    expect(errors).toEqual([]);
  });

  // WebKit used to paint the text selection that a drag from the math to the
  // right makes as if it started at the beginning of the line: over the text
  // before the math, and over the math under its own highlight. The math
  // should look as it does in any other text selection.
  test('dragging from the math into the text highlights only the math and the text after it', async ({
    page,
  }) => {
    const errors = watchErrors(page);
    await page.goto('#/baseline');
    const paragraph = page.locator('p').nth(1);
    const svg = paragraph.locator('svg');
    await expect(svg.locator('use').first()).toBeAttached();

    const line = await paragraph.boundingBox();
    const math = await svg.boundingBox();
    if (!line || !math) {
      throw new Error('the paragraph has no bounding box');
    }
    // The text before the math, "Hello, ".
    const before = {
      x: line.x,
      y: math.y,
      width: math.x - line.x - 1,
      height: math.height,
    };
    // The math, leaving out its edges, where the text selection next to it
    // can show through at a fraction of a pixel.
    const inside = {
      x: math.x + 2,
      y: math.y,
      width: math.width - 4,
      height: math.height,
    };
    const unselected = await page.screenshot({ clip: before });
    // All of the math, as a text selection that starts in "Hello," shows it.
    // The browser paints that one as usual.
    const y = math.y + math.height / 2;
    await page.mouse.move(line.x + 1, y);
    await page.mouse.down();
    await page.mouse.move(math.x + math.width + 40, y, { steps: 10 });
    await page.mouse.up();
    await expect(svg.locator('rect').first()).toBeAttached();
    const allSelected = await page.screenshot({ clip: inside });
    await page.getByRole('heading').click();
    await expect(svg.locator('rect')).toHaveCount(0);

    await page.mouse.move(math.x + math.width * 0.6, y);
    await page.mouse.down();
    await page.mouse.move(math.x + math.width + 40, y, { steps: 10 });
    await page.mouse.up();
    await expect(svg.locator('rect').first()).toBeAttached();

    expect((await page.screenshot({ clip: before })).equals(unselected)).toBe(
      true,
    );
    expect((await page.screenshot({ clip: inside })).equals(allSelected)).toBe(
      true,
    );
    expect(errors).toEqual([]);
  });

  // The colors of the pixels in a screenshot, as [r, g, b, a] each. The page
  // decodes it, so that the tests don't need a PNG decoder of their own.
  const pixels = (page: Page, png: Buffer): Promise<number[][]> =>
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
      const result: number[][] = [];
      for (let i = 0; i < data.length; i += 4) {
        result.push(Array.from(data.slice(i, i + 4)));
      }
      return result;
    }, png.toString('base64'));

  // The text the page has selected.
  const selectedText = (page: Page): Promise<string> =>
    page.evaluate(() => String(window.getSelection()));

  test('the highlight of the math meets the highlight of the text on either side', async ({
    page,
  }) => {
    const errors = watchErrors(page);
    await page.goto('#/baseline');
    const paragraph = page.locator('p').nth(1);
    const svg = paragraph.locator('svg');
    await expect(svg.locator('use').first()).toBeAttached();

    const line = await paragraph.boundingBox();
    const math = await svg.boundingBox();
    if (!line || !math) {
      throw new Error('the paragraph has no bounding box');
    }
    const y = Math.round(math.y + math.height / 2);
    // The page's background, from the end of the line, past "world!".
    const [background] = await pixels(
      page,
      await page.screenshot({
        clip: { x: line.x + line.width - 2, y, width: 1, height: 1 },
      }),
    );

    // Drag from the start of "Hello," to past the end of "world!".
    await page.mouse.move(line.x + 1, y);
    await page.mouse.down();
    await page.mouse.move(math.x + math.width + 200, y, { steps: 10 });
    await page.mouse.up();
    await expect(svg.locator('rect').first()).toBeAttached();
    // The drag reached "world!", so the space after the math is selected.
    await expect.poll(() => selectedText(page)).toContain('world');

    // A strip across each side of the SVG, from the selected space beside it
    // to the math, takes in the 1px padding beside the math. None of it shows
    // the background.
    //
    // By now the selection and the math's highlight are final, but WebKit can
    // paint the text's highlight a frame or so later, so a screenshot taken
    // straight away can still show the space beside the math unselected.
    // Polling waits for the page as it's drawn to catch up.
    for (const edge of [math.x, math.x + math.width]) {
      await expect
        .poll(async () =>
          pixels(
            page,
            await page.screenshot({
              clip: { x: edge - 2, y, width: 4, height: 1 },
            }),
          ),
        )
        .not.toContainEqual(background);
    }
    expect(errors).toEqual([]);
  });

  test('the math is highlighted in the page’s own ::selection color', async ({
    page,
  }) => {
    const errors = watchErrors(page);
    await page.goto('#/baseline');
    // The last paragraph sets a ::selection background of its own.
    const paragraph = page.locator('p').last();
    const svg = paragraph.locator('svg');
    await expect(svg.locator('use').first()).toBeAttached();
    // It's at the bottom of the page, partly out of view.
    await paragraph.scrollIntoViewIfNeeded();

    const line = await paragraph.boundingBox();
    const math = await svg.boundingBox();
    if (!line || !math) {
      throw new Error('the paragraph has no bounding box');
    }
    // A point in the math, at its top left, where there's no glyph. Before
    // anything's selected, it shows the page's background.
    const spot = { x: math.x + 3, y: math.y + 3, width: 1, height: 1 };
    const [background] = await pixels(
      page,
      await page.screenshot({ clip: spot }),
    );

    // Drag from the start of the paragraph to past the end of "world!".
    const y = Math.round(math.y + math.height / 2);
    await page.mouse.move(line.x + 1, y);
    await page.mouse.down();
    await page.mouse.move(math.x + math.width + 200, y, { steps: 10 });
    await page.mouse.up();

    // The math is highlighted in the paragraph's ::selection background, as
    // this browser computes it from the page's CSS.
    const pageColor = await paragraph.evaluate(
      (element) => getComputedStyle(element, '::selection').backgroundColor,
    );
    expect(pageColor).not.toMatch(/^rgba\(0, 0, 0, 0\)$/);
    await expect(svg.locator('rect').first()).toHaveAttribute(
      'fill',
      pageColor,
    );

    // And it's painted in that color. This only looks at the math, whose
    // highlight is drawn as soon as the DOM has it. The text's highlight
    // isn't compared: WebKit can paint it a frame or so later, and how the
    // browser paints selected text isn't this library's to test.
    //
    // The page's color is translucent, so what's painted is that color over
    // the background. The browser draws the same on a canvas, which gives the
    // pixel to expect without the test doing the blending itself.
    const expected = await page.evaluate(
      ([color, [r, g, b]]) => {
        const canvas = document.createElement('canvas');
        canvas.width = 1;
        canvas.height = 1;
        const context = canvas.getContext('2d');
        if (!context) {
          throw new Error('no 2D canvas');
        }
        context.fillStyle = `rgb(${r}, ${g}, ${b})`;
        context.fillRect(0, 0, 1, 1);
        context.fillStyle = color;
        context.fillRect(0, 0, 1, 1);
        return Array.from(context.getImageData(0, 0, 1, 1).data);
      },
      [pageColor, background] as const,
    );
    const [inMath] = await pixels(page, await page.screenshot({ clip: spot }));
    expect(inMath).toEqual(expected);
    expect(errors).toEqual([]);
  });

  test('a selection inside the math is highlighted in the page’s own ::selection color too', async ({
    page,
  }) => {
    const errors = watchErrors(page);
    await page.goto('#/baseline');
    // The last paragraph sets a ::selection background of its own.
    const paragraph = page.locator('p').last();
    const svg = paragraph.locator('svg');
    await expect(svg.locator('use').first()).toBeAttached();
    // It's at the bottom of the page, partly out of view.
    await paragraph.scrollIntoViewIfNeeded();

    const line = await paragraph.boundingBox();
    const math = await svg.boundingBox();
    if (!line || !math) {
      throw new Error('the paragraph has no bounding box');
    }
    // A point in the math, at its left and above the "2x", where there's no
    // glyph. The math's own highlight starts a little below the top of the
    // SVG, so it's a fifth of the way down.
    const spot = {
      x: math.x + 3,
      y: math.y + math.height / 5,
      width: 1,
      height: 1,
    };

    // The math's highlight in a text selection across it, which is in the
    // page's color (see the test above).
    const y = Math.round(math.y + math.height / 2);
    await page.mouse.move(line.x + 1, y);
    await page.mouse.down();
    await page.mouse.move(math.x + math.width + 200, y, { steps: 10 });
    await page.mouse.up();
    await expect(svg.locator('rect').first()).toBeAttached();
    const [inTextSelection] = await pixels(
      page,
      await page.screenshot({ clip: spot }),
    );
    // Clear it by clicking the empty end of the line, which doesn't scroll
    // the page, unlike clicking the heading would.
    await page.mouse.click(line.x + line.width - 2, y);
    await expect(svg.locator('rect')).toHaveCount(0);

    // Double-clicking selects all of the math, as its own selection.
    await svg.dblclick({ position: { x: 10, y: 10 } });
    await expect(svg.locator('rect').first()).toBeAttached();
    expect(await page.evaluate(() => String(window.getSelection()))).toBe('');
    const [inMathSelection] = await pixels(
      page,
      await page.screenshot({ clip: spot }),
    );

    expect(inMathSelection).toEqual(inTextSelection);
    expect(errors).toEqual([]);
  });

  test('double-clicking the math selects all of it for copying', async ({
    page,
  }) => {
    const errors = watchErrors(page);
    await page.goto('#/baseline');
    const svg = page.locator('p svg').first();
    await expect(svg.locator('use').first()).toBeAttached();
    await recordCopies(page);

    await svg.dblclick({ position: { x: 10, y: 10 } });

    await expect(svg.locator('rect').first()).toBeAttached();
    // The browser didn't select a word of its own.
    expect(await page.evaluate(() => String(window.getSelection()))).toBe('');
    await page.keyboard.press('ControlOrMeta+c');
    await expect.poll(() => copied(page)).toMatchObject({ text: TEX });
    expect(errors).toEqual([]);
  });
});

test.describe('editor-api', () => {
  // What Tex.print gives for the quadratic formula the page builds. Tex.print
  // writes the minus sign as '-'.
  const QUADRATIC_TEX = 'x=\\frac{-b\\pm\\sqrt{b^{2}-4ac}}{2a}';

  const stepCount = async (page: Page): Promise<number> => {
    const status = await page.getByText(/^Step 0 of \d+$/).textContent();
    return Number(status?.split(' of ')[1]);
  };

  // The status after `n` steps, e.g. "Step 3 of 40".
  const status = (page: Page, n: number, count: number): Locator =>
    page.getByText(
      n === count ? `Done: ${count} steps` : `Step ${n} of ${count}`,
    );

  // How many steps have run, from the status.
  const stepsRun = async (page: Page, count: number): Promise<number> => {
    const text = await page
      .getByText(/^(Step \d+ of \d+|Done: \d+ steps)$/)
      .textContent();
    return text?.startsWith('Done') ? count : Number(text?.split(' ')[1]);
  };

  test('stepping through the script builds the quadratic formula', async ({
    page,
  }) => {
    const errors = watchErrors(page);
    // Without autoplay, so the script starts from its first step.
    await page.goto('#/editor-api?autoplay=0');
    const step = page.getByRole('button', { name: 'Step' });
    const lastCall = page.getByTestId('last-call');
    const count = await stepCount(page);
    expect(count).toBeGreaterThan(10);

    for (let i = 1; i <= count; i++) {
      await step.click();
      await expect(status(page, i, count)).toBeVisible();
      if (i === 1) {
        // The page shows the call that just ran. The script types one
        // character per call.
        await expect(lastCall).toContainText("editor.insert('x')");
      }
    }

    await expect(page.getByTestId('tex')).toHaveText(QUADRATIC_TEX);
    await expect(step).toBeDisabled();
    await expect(lastCall).toContainText("editor.run('moveToEnd')");
    // The editor draws the formula.
    await expect(page.locator('svg use').first()).toBeAttached();
    expect(errors).toEqual([]);
  });

  test('play runs steps until paused, and reset starts over', async ({
    page,
  }) => {
    const errors = watchErrors(page);
    // Without autoplay, so the script starts from its first step.
    await page.goto('#/editor-api?autoplay=0');
    const tex = page.getByTestId('tex');
    const count = await stepCount(page);

    await page.getByRole('button', { name: 'Play' }).click();
    await expect
      .poll(() => stepsRun(page, count), { timeout: 5000 })
      .toBeGreaterThanOrEqual(2);
    await page.getByRole('button', { name: 'Pause' }).click();
    const played = await stepsRun(page, count);
    // Nothing more runs while paused.
    await page.waitForTimeout(1500);
    expect(await stepsRun(page, count)).toBe(played);
    await expect(tex).not.toHaveText('');

    await page.getByRole('button', { name: 'Reset' }).click();
    await expect(tex).toHaveText('');
    await expect(status(page, 0, count)).toBeVisible();
    await expect(page.getByTestId('last-call')).toContainText('nothing yet');

    // After a reset, the script runs from the start again.
    await page.getByRole('button', { name: 'Step' }).click();
    await expect(tex).toHaveText('x');
    expect(errors).toEqual([]);
  });

  test('the script plays when the page opens', async ({ page }) => {
    const errors = watchErrors(page);
    await page.goto('#/editor-api');
    await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible();
    await expect(page.getByTestId('tex')).not.toHaveText('', {
      timeout: 5000,
    });
    await expect(page.getByTestId('last-call')).not.toContainText(
      'nothing yet',
    );
    expect(errors).toEqual([]);
  });

  test('the script waits for Play when the reader asks for reduced motion', async ({
    page,
  }) => {
    const errors = watchErrors(page);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('#/editor-api');
    await expect(page.getByRole('button', { name: 'Play' })).toBeVisible();
    // Long enough for a few steps to have run if it were playing.
    await page.waitForTimeout(1500);
    await expect(page.getByText(/^Step 0 of \d+$/)).toBeVisible();
    await expect(page.getByTestId('tex')).toHaveText('');
    expect(errors).toEqual([]);
  });
});

// A math field's textbox, which its label names, and its box: the MathInput
// around the textbox.
const mathField = (
  page: Page,
  name: string,
): { textbox: Locator; box: Locator } => {
  const textbox = page.getByRole('textbox', { name, exact: true });
  return {
    textbox,
    box: page
      .locator('[data-scope="math-input"][data-part="root"]')
      .filter({ has: textbox }),
  };
};

test.describe('math fields', () => {
  test('checking answers marks each field correct or not', async ({ page }) => {
    const errors = watchErrors(page);
    await page.goto('#/math-fields');
    const roots = mathField(page, 'Roots');
    await expect(roots.textbox).toBeVisible();

    await roots.textbox.click();
    await page.keyboard.type('x=3,2');
    await page.getByRole('button', { name: 'Check answers' }).click();

    // The roots are right; the formula, left empty, isn't.
    await expect(roots.box.getByText('Correct')).toBeVisible();
    await expect(page.getByText('Not quite.')).toBeVisible();

    // Moving the cursor in a checked field keeps its mark; only an edit
    // clears it.
    await roots.textbox.click();
    await page.keyboard.press('ArrowLeft');
    await expect(roots.box.getByText('Correct')).toBeVisible();
    await page.keyboard.type('4');
    await expect(roots.box.getByText('Correct')).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('clicking a field outside its math focuses it', async ({ page }) => {
    const errors = watchErrors(page);
    await page.goto('#/math-fields');
    const field = mathField(page, 'Roots').box;
    const box = await field.boundingBox();
    expect(box).not.toBeNull();

    // Near the field's right edge, well away from its (empty) math.
    await field.click({ position: { x: box!.width - 12, y: box!.height / 2 } });
    await expect(field.locator('input')).toBeFocused();
    await page.keyboard.type('x=3,2');
    await page.getByRole('button', { name: 'Check answers' }).click();

    await expect(field.getByText('Correct')).toBeVisible();
    expect(errors).toEqual([]);
  });

  test("clicking a field's label focuses it", async ({ page }) => {
    const errors = watchErrors(page);
    await page.goto('#/math-fields');
    const field = mathField(page, 'Formula').box;

    await page.getByText('Formula', { exact: true }).click();
    await expect(field.locator('input')).toBeFocused();
    expect(errors).toEqual([]);
  });

  test('an invalid expression is flagged once focus leaves the field', async ({
    page,
  }) => {
    const errors = watchErrors(page);
    await page.goto('#/math-fields');
    const formula = mathField(page, 'Formula').textbox;

    const message = page.getByText('isn’t a complete expression');
    // Only the reference's Invalid example shows it at first.
    await expect(message).toHaveCount(1);

    await formula.click();
    // An equation with nothing after the equals sign. (A bracket can't be
    // left open here: typing '(' inserts a pair.)
    await page.keyboard.type('x=');
    // Not while typing, but once focus moves on.
    await expect(message).toHaveCount(1);
    await page.getByRole('heading', { name: 'Field reference' }).click();
    await expect(message).toHaveCount(2);
    expect(errors).toEqual([]);
  });
});

test.describe('dragging to select in a math field', () => {
  // Types math into the Roots field and returns where its math is drawn. A
  // drag that selects all of it is checked by deleting the selection, which
  // leaves the field empty.
  const fillRoots = async (
    page: Page,
  ): Promise<{
    field: ReturnType<typeof mathField>;
    math: { x: number; y: number; width: number; height: number };
    box: { x: number; y: number; width: number; height: number };
  }> => {
    await page.goto('#/math-fields');
    const field = mathField(page, 'Roots');
    await field.textbox.click();
    await page.keyboard.type('123456');
    const math = await field.textbox.locator('svg').first().boundingBox();
    const box = await field.box.boundingBox();
    expect(math).not.toBeNull();
    expect(box).not.toBeNull();
    return { field, math: math!, box: box! };
  };

  test('letting go outside the field ends the drag', async ({ page }) => {
    const errors = watchErrors(page);
    const { field, math, box } = await fillRoots(page);
    const y = math.y + math.height / 2;

    // From the start of the math to well past the field's right edge, where
    // the button comes up.
    await page.mouse.move(math.x + 2, y);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width + 80, y, { steps: 8 });
    await page.mouse.up();
    // Coming back over the math with the button up leaves the selection be.
    await page.mouse.move(math.x + math.width / 2, y, { steps: 8 });

    await page.keyboard.press('Backspace');
    await expect(field.box).toHaveAttribute('data-empty', '');
    expect(errors).toEqual([]);
  });

  test('a right-click keeps the selection', async ({ page }) => {
    const errors = watchErrors(page);
    const { field, math } = await fillRoots(page);

    // The editor's Mod is Cmd when the browser says it's on a Mac, as the
    // WebKit project's Desktop Safari user agent does on Linux. See the undo
    // test above.
    const mod = (await page.evaluate(() =>
      /mac/i.test(navigator.platform + navigator.userAgent),
    ))
      ? 'Meta'
      : 'Control';
    await page.keyboard.press(`${mod}+a`);
    // On the math, where a left click would move the cursor.
    await page.mouse.click(math.x + math.width / 2, math.y + math.height / 2, {
      button: 'right',
    });
    await page.keyboard.press('Escape');

    await page.keyboard.press('Backspace');
    await expect(field.box).toHaveAttribute('data-empty', '');
    expect(errors).toEqual([]);
  });

  test('dragging from the padding into the math selects', async ({ page }) => {
    const errors = watchErrors(page);
    const { field, math, box } = await fillRoots(page);
    const y = math.y + math.height / 2;

    // From the padding at the field's right end, across all of the math.
    await page.mouse.move(box.x + box.width - 6, y);
    await page.mouse.down();
    await page.mouse.move(math.x + 1, y, { steps: 8 });
    await page.mouse.up();

    await page.keyboard.press('Backspace');
    await expect(field.box).toHaveAttribute('data-empty', '');
    expect(errors).toEqual([]);
  });
});

test.describe('the mouse cursor over math fields', () => {
  // The cursor CSS gives the element under the middle of `locator`.
  const cursorOver = async (locator: Locator): Promise<string> => {
    await locator.scrollIntoViewIfNeeded();
    return locator.evaluate((element) => {
      const bounds = element.getBoundingClientRect();
      const under = document.elementFromPoint(
        bounds.left + bounds.width / 2,
        bounds.top + bounds.height / 2,
      );
      return under ? getComputedStyle(under).cursor : 'none';
    });
  };

  test('is a text cursor over an editor', async ({ page }) => {
    await page.goto('#/editor');
    const editor = page
      .getByRole('textbox')
      .filter({ has: page.locator('svg') })
      .first();
    expect(await cursorOver(editor.locator('svg').first())).toBe('text');
  });

  test("follows a math field's state", async ({ page }) => {
    await page.goto('#/math-fields');
    const math = (name: string): Locator =>
      mathField(page, name).textbox.locator('svg').first();
    expect(await cursorOver(math('Filled'))).toBe('text');
    // Its math can still be selected and copied.
    expect(await cursorOver(math('Read-only'))).toBe('text');
    expect(await cursorOver(math('Disabled'))).toBe('not-allowed');
  });
});

test('the theme picked on one demo page is kept on the others', async ({
  page,
}) => {
  const errors = watchErrors(page);
  await page.goto('#/math-fields');
  await page.getByRole('button', { name: 'Dark', exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('data-demo-theme', 'dark');

  await page
    .getByRole('navigation', { name: 'Demos' })
    .getByRole('link', { name: 'Math renderer' })
    .click();
  await expect(
    page.getByRole('heading', { name: 'Math renderer', level: 1 }),
  ).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-demo-theme', 'dark');
  expect(errors).toEqual([]);
});

test("the solver's old route goes to its new one", async ({ page }) => {
  await page.goto('#/auto-solver');
  await expect(
    page.getByRole('heading', { name: 'Solver', level: 1 }),
  ).toBeVisible();
  await expect(page).toHaveURL(/#\/solver$/);
});

test.describe('navigation', () => {
  const DEMO_TITLES = [
    'Math fields',
    'Math renderer',
    'Fonts and typography',
    'Driving the editor from code',
    'Parser',
    'Solver',
  ];

  test('the home page links to each demo, and opens the editor and the docs in a new tab', async ({
    page,
  }) => {
    const errors = watchErrors(page);
    await page.goto('#/');
    const demos = page.getByRole('region', { name: 'Demos' });
    for (const title of DEMO_TITLES) {
      await expect(demos.getByRole('link', { name: title })).toBeVisible();
    }

    for (const name of ['Open the playground', 'API documentation']) {
      const link = page.getByRole('link', { name });
      await expect(link).toHaveAttribute('target', '_blank');
      await expect(link).toContainText('(opens in a new tab)');
    }

    await demos.getByRole('link', { name: 'Parser' }).click();
    await expect(
      page.getByRole('heading', { name: 'Parser', level: 1 }),
    ).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('the side table of contents marks the current page and goes to the others', async ({
    page,
  }) => {
    const errors = watchErrors(page);
    await page.goto('#/parser');
    const toc = page.getByRole('navigation', { name: 'Demos' });
    for (const title of DEMO_TITLES) {
      await expect(toc.getByRole('link', { name: title })).toBeVisible();
    }
    await expect(toc.getByRole('link', { name: 'Parser' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await expect(
      toc.getByRole('link', {
        name: 'Editor playground (opens in a new tab)',
      }),
    ).toHaveAttribute('target', '_blank');

    await toc.getByRole('link', { name: 'Solver' }).click();
    await expect(
      page.getByRole('heading', { name: 'Solver', level: 1 }),
    ).toBeVisible();
    await expect(toc.getByRole('link', { name: 'Solver' })).toHaveAttribute(
      'aria-current',
      'page',
    );

    // The MathBlocks logo and name go home.
    await page.getByRole('link', { name: 'MathBlocks', exact: true }).click();
    await expect(
      page.getByRole('heading', {
        level: 1,
        name: 'Interactive math for the web',
      }),
    ).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('every demo page links to the repository on GitHub', async ({
    page,
  }) => {
    for (const path of ['/', '/editor', '/parser']) {
      await page.goto(`#${path}`);
      const link = page.getByRole('link', {
        name: 'MathBlocks on GitHub (opens in a new tab)',
      });
      await expect(link).toHaveAttribute(
        'href',
        'https://github.com/math-blocks/math-blocks',
      );
      await expect(link).toHaveAttribute('target', '_blank');
    }
  });

  test('the editor playground has no table of contents', async ({ page }) => {
    await page.goto('#/editor');
    await expect(
      page.getByRole('heading', { name: 'Editor playground', level: 1 }),
    ).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Demos' })).toHaveCount(
      0,
    );
  });

  test('on a narrow window, the table of contents is a menu', async ({
    page,
  }) => {
    const errors = watchErrors(page);
    await page.setViewportSize({ width: 600, height: 800 });
    await page.goto('#/fonts');
    const toc = page.getByRole('navigation', { name: 'Demos' });
    const menu = page.getByRole('button', { name: 'Demos' });
    await expect(toc).toBeHidden();
    await expect(menu).toHaveAttribute('aria-expanded', 'false');

    await menu.click();
    await expect(menu).toHaveAttribute('aria-expanded', 'true');
    await expect(
      toc.getByRole('link', { name: 'Fonts and typography' }),
    ).toHaveAttribute('aria-current', 'page');
    await page.keyboard.press('Escape');
    await expect(toc).toBeHidden();
    await expect(menu).toBeFocused();

    await menu.click();
    await toc.getByRole('link', { name: 'Math renderer' }).click();
    await expect(
      page.getByRole('heading', { name: 'Math renderer', level: 1 }),
    ).toBeVisible();
    await expect(toc).toBeHidden();
    expect(errors).toEqual([]);
  });
});
