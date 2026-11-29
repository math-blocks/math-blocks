/**
 * @vitest-environment jsdom
 */
// Only one selection on the page is shown at a time: MathEditor's, while it
// has the focus, or else the page's text selection or a MathRenderer's. See
// https://github.com/math-blocks/math-blocks/issues/961.
import fs from 'fs';
import path from 'path';
import React from 'react';
import { act, fireEvent, render } from '@testing-library/react';
// In the jsdom environment, Vitest resolves 'buffer' to the npm polyfill, which
// has no Blob, so ask for Node's module.
import { Blob } from 'node:buffer';

import * as Editor from '@math-blocks/editor';
import { getFontData, parse } from '@math-blocks/opentype';
import type { FontData } from '@math-blocks/opentype';

import MathEditor from '../math-editor';
import MathRenderer from '../math-renderer';
import { FontDataContext } from '../font-data-context';

const { row, char } = Editor.builders;

let fontData: FontData;

beforeAll(async () => {
  const font = await parse(
    new Blob([
      fs.readFileSync(path.join(__dirname, '../../../../assets/STIX2Math.otf')),
    ]),
  );
  fontData = getFontData(font, 'STIX2');
});

beforeEach(() => {
  // jsdom has no layout. Give each element the size its width and height
  // attributes say, at the top left of the page, so that the math can be
  // hit-tested.
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(
    function (this: Element) {
      const width = Number(this.getAttribute('width') ?? 0);
      const height = Number(this.getAttribute('height') ?? 0);
      return new DOMRect(0, 0, width, height);
    },
  );
  // MathEditor logs the selection on mouse up.
  vi.spyOn(console, 'log').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
  window.getSelection()?.removeAllRanges();
});

const math = row([char('x'), char('+'), char('1')]);

type Page = {
  readonly container: HTMLElement;
  readonly input: HTMLInputElement;
  readonly editorSvg: SVGSVGElement;
  readonly onChange: ReturnType<typeof vi.fn>;
};

// A page with some text, an editor and a renderer.
const renderPage = (): Page => {
  const onChange = vi.fn();
  const { container } = render(
    <FontDataContext.Provider value={fontData}>
      <p>Some text</p>
      <MathEditor row={math} readonly={false} onChange={onChange} />
      <p>
        <MathRenderer row={math} />
      </p>
    </FontDataContext.Provider>,
  );
  const input = container.querySelector('input');
  const editorSvg = container.querySelector('[role="textbox"] svg');
  if (!input || !(editorSvg instanceof SVGSVGElement)) {
    throw new Error('No editor');
  }
  return { container, input, editorSvg, onChange };
};

// Focuses the editor and selects all of its math with Mod+A.
const selectAllInEditor = (page: Page): void => {
  act(() => page.input.focus());
  act(() => {
    fireEvent.keyDown(page.input, { key: 'a', ctrlKey: true });
    fireEvent.keyUp(page.input, { key: 'a', ctrlKey: true });
  });
};

// The selection's highlight is the selection layer's only rect without a
// class; the cursor's is 'blink'.
const highlighted = (svg: Element): boolean =>
  Array.from(svg.querySelectorAll('rect')).some(
    (rect) => !rect.getAttribute('class'),
  );

const latest = (onChange: ReturnType<typeof vi.fn>): Editor.State =>
  onChange.mock.calls[onChange.mock.calls.length - 1][0] as Editor.State;

describe('MathEditor’s selection', () => {
  test('is hidden while the editor isn’t focused, and comes back with the focus', () => {
    const page = renderPage();
    selectAllInEditor(page);
    expect(highlighted(page.editorSvg)).toBe(true);
    const selection = latest(page.onChange).selection;
    const calls = page.onChange.mock.calls.length;

    act(() => page.input.blur());

    expect(highlighted(page.editorSvg)).toBe(false);
    // The selection is kept, not changed.
    expect(page.onChange.mock.calls.length).toBe(calls);

    act(() => page.input.focus());

    expect(highlighted(page.editorSvg)).toBe(true);
    expect(latest(page.onChange).selection).toEqual(selection);
  });

  test('a mouse down on the editor clears the page’s text selection', () => {
    const page = renderPage();
    const text = page.container.querySelector('p') as HTMLElement;
    const range = document.createRange();
    range.selectNodeContents(text);
    window.getSelection()?.addRange(range);

    fireEvent.mouseDown(
      page.container.querySelector('[role="textbox"]') as Element,
      { clientX: 1, clientY: 1 },
    );

    expect(window.getSelection()?.isCollapsed ?? true).toBe(true);
  });
});

describe('a mouse down on a MathRenderer’s math', () => {
  const rendererSvg = (page: Page): Element =>
    page.container.querySelector('p svg') as Element;

  test('takes the focus from the editor, which hides its selection', () => {
    const page = renderPage();
    selectAllInEditor(page);

    act(() => {
      fireEvent.mouseDown(rendererSvg(page), { clientX: 5, clientY: 5 });
    });

    expect(document.activeElement).not.toBe(page.input);
    expect(highlighted(page.editorSvg)).toBe(false);
  });

  test('keeps the focus on an element the math is inside', () => {
    const { container } = render(
      <FontDataContext.Provider value={fontData}>
        <div tabIndex={0} data-testid="card">
          <MathRenderer row={math} />
        </div>
      </FontDataContext.Provider>,
    );
    const card = container.querySelector('[data-testid="card"]') as HTMLElement;
    act(() => card.focus());

    fireEvent.mouseDown(container.querySelector('svg') as Element, {
      clientX: 5,
      clientY: 5,
    });

    expect(document.activeElement).toBe(card);
  });
});
