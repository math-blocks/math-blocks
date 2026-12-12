/**
 * @vitest-environment jsdom
 */
// The color MathEditor highlights a selection with: the page's ::selection
// color, where it sets one, like selected text and text in inputs, unless the
// selectionColor prop sets one of its own.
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
import { FontDataContext } from '@math-blocks/react-common';

import MathEditor from '../math-editor';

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

afterEach(() => {
  vi.restoreAllMocks();
});

const PAGE_COLOR = 'rgba(255, 170, 0, 0.45)';

// Stubs the page's ::selection background for every element.
const stubPageSelectionColor = (color: string): void => {
  const getComputedStyle = window.getComputedStyle.bind(window);
  vi.spyOn(window, 'getComputedStyle').mockImplementation(
    (element, pseudoElement) => {
      if (pseudoElement === '::selection') {
        const style = document.createElement('div').style;
        style.backgroundColor = color;
        return style;
      }
      return getComputedStyle(element, pseudoElement);
    },
  );
};

/**
 * Renders an editor, selects all of its math with Mod+A, and returns the fill
 * of the selection's highlight, or null if there's none.
 */
const selectAllAndGetFill = (selectionColor?: string): string | null => {
  const { container } = render(
    <FontDataContext.Provider value={fontData}>
      <MathEditor
        math={row([char('x'), char('+'), char('1')])}
        readonly={false}
        selectionColor={selectionColor}
      />
    </FontDataContext.Provider>,
  );
  const input = container.querySelector('input');
  if (!input) {
    throw new Error('No <input>');
  }
  act(() => input.focus());
  act(() => {
    fireEvent.keyDown(input, { key: 'a', ctrlKey: true });
    fireEvent.keyUp(input, { key: 'a', ctrlKey: true });
  });
  // The selection's highlight is the selection layer's only rect without a
  // class; the cursor's is 'blink'.
  const rect = Array.from(container.querySelectorAll('svg rect')).find(
    (r) => !r.getAttribute('class'),
  );
  return rect?.getAttribute('fill') ?? null;
};

describe('the highlight of a selection in MathEditor', () => {
  test('is the system’s Highlight color by default', () => {
    expect(selectAllAndGetFill()).toBe('Highlight');
  });

  test('is the page’s own ::selection color, where it sets one', () => {
    stubPageSelectionColor(PAGE_COLOR);
    expect(selectAllAndGetFill()).toBe(PAGE_COLOR);
  });

  test('is the selectionColor prop, where it’s given', () => {
    stubPageSelectionColor(PAGE_COLOR);
    expect(selectAllAndGetFill('rebeccapurple')).toBe('rebeccapurple');
  });
});
