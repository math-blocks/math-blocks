import * as React from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import { flushSync } from 'react-dom';
import {
  fromBaseUrl,
  getFontData,
  glyphGroups,
  loadFontSubsets,
} from '@math-blocks/opentype';
import type { FontData } from '@math-blocks/opentype';
import type * as Editor from '@math-blocks/editor';
import * as Tex from '@math-blocks/tex';
import {
  FontDataContext,
  GlyphDefsProvider,
  MathView,
} from '@math-blocks/react';

import { expose } from './common';

// Close to KaTeX's size at a 16px body font, so every library paints a
// similar area.
const FONT_SIZE = 20;

let fontData: FontData | null = null;
let root: Root | null = null;
// The edit test re-renders rows that are already parsed, as the editor does.
const editRows = new Map<string, Editor.types.CharRow>();

const Page = ({
  font,
  rows,
}: {
  readonly font: FontData;
  readonly rows: readonly Editor.types.CharRow[];
}): React.ReactElement => (
  <FontDataContext.Provider value={font}>
    <GlyphDefsProvider>
      {rows.map((row, i) => (
        <div key={i}>
          <MathView math={row} fontSize={FONT_SIZE} />
        </div>
      ))}
    </GlyphDefsProvider>
  </FontDataContext.Provider>
);

const show = (
  container: HTMLElement,
  rows: readonly Editor.types.CharRow[],
): void => {
  if (!fontData) throw new Error('The font is not loaded');
  const font = fontData;
  const target = (root ??= createRoot(container));
  flushSync(() => target.render(<Page font={font} rows={rows} />));
};

const parsed = (tex: string): Editor.types.CharRow => {
  let row = editRows.get(tex);
  if (!row) {
    row = Tex.parse(tex);
    editRows.set(tex, row);
  }
  return row;
};

expose({
  async setup() {
    const font = await loadFontSubsets(
      glyphGroups.map((group) => group.name),
      fromBaseUrl('./fonts/stix-two-math'),
    );
    fontData = getFontData(font, 'STIX2');
  },
  render: (container, texs) =>
    show(
      container,
      texs.map((tex) => Tex.parse(tex)),
    ),
  clear() {
    const target = root;
    if (target) {
      flushSync(() => target.render(null));
    }
  },
  startEdit: (container, tex) => show(container, [parsed(tex)]),
  edit: (container, tex) => show(container, [parsed(tex)]),
});
