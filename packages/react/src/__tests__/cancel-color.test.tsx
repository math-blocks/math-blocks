/**
 * @vitest-environment jsdom
 */
// The cancelColor prop, which sets the colour of every cancel strike, whatever
// the colour of the math it crosses.
import fs from 'fs';
import path from 'path';
import React from 'react';
import { render } from '@testing-library/react';
// In the jsdom environment, Vitest resolves 'buffer' to the npm polyfill, which
// has no Blob, so ask for Node's module.
import { Blob } from 'node:buffer';

import * as Tex from '@math-blocks/tex';
import { getFontData, parse } from '@math-blocks/opentype';
import type { FontData } from '@math-blocks/opentype';

import MathEditor from '../math-editor';
import MathInput from '../math-input';
import MathRenderer from '../math-renderer';
import { FontDataContext } from '../font-data-context';

let fontData: FontData;

beforeAll(async () => {
  const font = await parse(
    new Blob([
      fs.readFileSync(path.join(__dirname, '../../../../assets/STIX2Math.otf')),
    ]),
  );
  fontData = getFontData(font, 'STIX2');
});

// A red x with a cancel strike, then an uncoloured x.
const ROW = Tex.parse('\\textcolor{red}{\\cancel{x}}+x');

// The stroke of each line drawn, which here is only the cancel strike.
const strokes = (container: HTMLElement): (string | null)[] =>
  [...container.querySelectorAll('line')].map((line) =>
    line.getAttribute('stroke'),
  );

const renderWith = (element: React.ReactElement): HTMLElement =>
  render(
    <FontDataContext.Provider value={fontData}>
      {element}
    </FontDataContext.Provider>,
  ).container;

describe('cancelColor', () => {
  test.each([
    [
      'MathRenderer',
      (cancelColor?: string) => (
        <MathRenderer row={ROW} cancelColor={cancelColor} />
      ),
    ],
    [
      'MathEditor',
      (cancelColor?: string) => (
        <MathEditor row={ROW} readonly={false} cancelColor={cancelColor} />
      ),
    ],
    [
      'MathInput',
      (cancelColor?: string) => (
        <MathInput row={ROW} cancelColor={cancelColor} />
      ),
    ],
  ])('%s draws the strike in cancelColor', (_, element) => {
    expect(strokes(renderWith(element('green')))).toEqual(['green']);
  });

  test('without it, the strike takes the colour of the math it crosses', () => {
    const container = renderWith(<MathRenderer row={ROW} />);
    expect(strokes(container)).toEqual(['red']);
  });
});
