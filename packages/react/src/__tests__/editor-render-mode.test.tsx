/**
 * @vitest-environment jsdom
 */
// MathEditor's renderMode prop. In dynamic mode, the default, every row is at
// least as tall and deep as the cursor, so typing a letter with an ascender or
// a descender doesn't change the size of the math. In static mode, a row is
// only as tall and deep as its contents.
import fs from 'fs';
import path from 'path';
import React from 'react';
import { render } from '@testing-library/react';
// In the jsdom environment, Vitest resolves 'buffer' to the npm polyfill, which
// has no Blob, so ask for Node's module.
import { Blob } from 'node:buffer';

import * as Editor from '@math-blocks/editor';
import { getFontData, parse } from '@math-blocks/opentype';
import type { FontData } from '@math-blocks/opentype';
import * as Typesetter from '@math-blocks/typesetter';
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

/**
 * Renders an editor holding `letter` followed by "c", and returns the height
 * of its SVG, which spans the math's height and depth.
 */
const svgHeight = (
  letter: string,
  renderMode?: Typesetter.RenderMode,
): number => {
  const { container, unmount } = render(
    <FontDataContext.Provider value={fontData}>
      <MathEditor
        math={row([char(letter), char('c')])}
        readonly={false}
        renderMode={renderMode}
      />
    </FontDataContext.Provider>,
  );
  const svg = container.querySelector('svg');
  if (!svg) {
    throw new Error('No <svg>');
  }
  const height = Number(svg.getAttribute('height'));
  unmount();
  return height;
};

describe('MathEditor renderMode', () => {
  test('defaults to dynamic', () => {
    for (const letter of ['a', 'd', 'g']) {
      expect(svgHeight(letter)).toEqual(
        svgHeight(letter, Typesetter.RenderMode.Dynamic),
      );
    }
  });

  test('in dynamic mode, an ascender or a descender keeps the size', () => {
    const plain = svgHeight('a', Typesetter.RenderMode.Dynamic);
    expect(svgHeight('d', Typesetter.RenderMode.Dynamic)).toEqual(plain);
    expect(svgHeight('g', Typesetter.RenderMode.Dynamic)).toEqual(plain);
  });

  test('in static mode, an ascender or a descender makes the math bigger', () => {
    const plain = svgHeight('a', Typesetter.RenderMode.Static);
    expect(svgHeight('d', Typesetter.RenderMode.Static)).toBeGreaterThan(plain);
    expect(svgHeight('g', Typesetter.RenderMode.Static)).toBeGreaterThan(plain);
  });

  test('static mode is no bigger than dynamic mode', () => {
    for (const letter of ['a', 'd', 'g']) {
      expect(
        svgHeight(letter, Typesetter.RenderMode.Static),
      ).toBeLessThanOrEqual(svgHeight(letter, Typesetter.RenderMode.Dynamic));
    }
  });
});
