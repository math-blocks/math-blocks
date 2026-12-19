// math-blocks in Node: typesetting alone, and the full server render with
// MathView.
import fs from 'fs';
import path from 'path';
import React from 'react';
import ReactDOMServer from 'react-dom/server';
import {
  getFontData,
  glyphGroups,
  loadFontSubsets,
} from '@math-blocks/opentype';
import type { FontData } from '@math-blocks/opentype';
import * as Tex from '@math-blocks/tex';
import { FontDataContext, typesetMath } from '@math-blocks/react-common';
import { MathView } from '@math-blocks/react';

import type { CreateRenderer } from './renderer';

// Close to KaTeX's size at a 16px body font, as in the browser benchmark.
const FONT_SIZE = 20;

const typeset = (fontData: FontData, texs: readonly string[]): number => {
  let width = 0;
  for (const tex of texs) {
    width += typesetMath(Tex.parse(tex), {
      fontData,
      fontSize: FONT_SIZE,
    }).width;
  }
  return width;
};

const render = (fontData: FontData, texs: readonly string[]): string =>
  ReactDOMServer.renderToStaticMarkup(
    <FontDataContext.Provider value={fontData}>
      {texs.map((tex, i) => (
        <MathView key={i} math={Tex.parse(tex)} fontSize={FONT_SIZE} />
      ))}
    </FontDataContext.Provider>,
  );

export const create: CreateRenderer = async (fontDir) => {
  const font = await loadFontSubsets(
    glyphGroups.map((group) => group.name),
    (group) => {
      const file = fs.readFileSync(path.join(fontDir, `${group}.woff`));
      const buffer = new ArrayBuffer(file.byteLength);
      new Uint8Array(buffer).set(file);
      return Promise.resolve(buffer);
    },
  );
  const fontData = getFontData(font, 'STIX2');
  return {
    typeset: (texs) => typeset(fontData, texs),
    render: (texs) => render(fontData, texs),
  };
};
