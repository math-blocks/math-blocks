// How a table's rows are spaced.
import fs from 'fs';
import path from 'path';
import { Blob } from 'buffer';

import * as Editor from '@math-blocks/editor';
import { getFontData, parse } from '@math-blocks/opentype';

import * as Layout from '../layout';
import { typeset } from '../typeset';
import { typesetTable } from '../typesetters/table';
import { getMathItalicChar } from '../typesetters/atom';
import { MathStyle, RenderMode } from '../enums';

import type { FontData } from '@math-blocks/opentype';
import type { Context, HBox, Node, VBox } from '../types';

const b = Editor.builders;

const ASSETS = path.join(__dirname, '../../../../assets');

const FONTS = [
  'STIX2Math.otf',
  'latinmodern-math.otf',
  'texgyrepagella-math.otf',
  'PennstanderMath-Regular.otf',
];

const fonts: Record<string, FontData> = {};

beforeAll(async () => {
  for (const file of FONTS) {
    fonts[file] = getFontData(
      await parse(new Blob([fs.readFileSync(path.join(ASSETS, file))])),
      file,
    );
  }
});

const FONT_SIZE = 64;

const makeContext = (
  fontData: FontData,
  renderMode: RenderMode = RenderMode.Static,
): Context => ({
  fontData,
  baseFontSize: FONT_SIZE,
  mathStyle: MathStyle.Display,
  cramped: false,
  renderMode,
  operators: [],
});

// A one-column table of `letters`, one per row, with each cell holding the
// letter's math-italic glyph, as the typesetter draws it.
const typesetColumn = (letters: string, context: Context): VBox => {
  const node = b.matrix(
    [...letters].map((letter) => b.row([b.char(letter)])),
    1,
    letters.length,
  );
  const table = typesetTable(
    (index, childContext) =>
      Layout.makeStaticHBox(
        [
          Layout.makeGlyphForChar(
            getMathItalicChar(letters[index]),
            childContext,
          ),
        ],
        childContext,
      ),
    node,
    context,
  );
  if (table.type !== 'VBox') {
    throw new Error('Expected a VBox for a table without delimiters');
  }
  return table;
};

// The table's rows, each with the distance from its baseline down to the
// next row's baseline.
const rowsAndBaselineSkips = (
  table: VBox,
): { rows: Node[]; skips: number[] } => {
  const rows: Node[] = [];
  const skips: number[] = [];
  let kerns = 0;
  for (const child of table.content) {
    if (child.type === 'Kern') {
      kerns += child.size;
      continue;
    }
    const previous = rows[rows.length - 1];
    if (previous) {
      skips.push(Layout.getDepth(previous) + kerns + Layout.getHeight(child));
    }
    rows.push(child);
    kerns = 0;
  }
  return { rows, skips };
};

// The glyph in a row of a one-column table, inside its cell.
const findGlyph = (node: Node): Node | undefined => {
  if (node.type === 'Glyph') {
    return node;
  }
  if (node.type === 'HBox' && node.content.type === 'static') {
    for (const child of node.content.nodes) {
      const glyph = findGlyph(child);
      if (glyph) {
        return glyph;
      }
    }
  }
  return undefined;
};

// The height and depth of the ink of the glyph in a row.
const inkOf = (row: Node): { height: number; depth: number } => {
  const glyph = findGlyph(row);
  if (!glyph) {
    throw new Error('Expected a glyph in the row');
  }
  return { height: Layout.getHeight(glyph), depth: Layout.getDepth(glyph) };
};

describe('table rows', () => {
  describe.each(FONTS)('%s', (file) => {
    test('rows of x-height letters are a strut apart and do not touch', () => {
      const context = makeContext(fonts[file]);
      const { rows, skips } = rowsAndBaselineSkips(
        typesetColumn('aceace', context),
      );

      expect(rows).toHaveLength(6);
      for (let i = 0; i < skips.length; i++) {
        // A strut is 0.85em high and 0.35em deep, so the baselines of rows
        // that fit inside one are 1.2em apart.
        expect(skips[i]).toBeCloseTo(1.2 * FONT_SIZE, 6);

        // The gap between the ink of one row and the ink of the next.
        const gap = skips[i] - inkOf(rows[i]).depth - inkOf(rows[i + 1]).height;
        expect(gap).toBeGreaterThan(0.5 * FONT_SIZE);
      }
    });

    test('rows of letters with ascenders and descenders do not touch', () => {
      const context = makeContext(fonts[file]);
      const { rows, skips } = rowsAndBaselineSkips(
        typesetColumn('gbgfpd', context),
      );

      for (let i = 0; i < skips.length; i++) {
        const gap = skips[i] - inkOf(rows[i]).depth - inkOf(rows[i + 1]).height;
        expect(gap).toBeGreaterThan(0);
      }
    });

    test('a matrix has the same height in static and dynamic mode', () => {
      const matrix = b.row([
        b.matrix(
          [...'abcdefghi'].map((letter) => b.row([b.char(letter)])),
          3,
          3,
          { left: b.char('('), right: b.char(')') },
        ),
      ]);
      const column = b.row([
        b.matrix(
          [...'acexzu'].map((letter) => b.row([b.char(letter)])),
          1,
          6,
          { left: b.char('('), right: b.char(')') },
        ),
      ]);

      for (const row of [matrix, column]) {
        const staticScene = typeset(row, makeContext(fonts[file]));
        const dynamicScene = typeset(
          row,
          makeContext(fonts[file], RenderMode.Dynamic),
        );
        expect(dynamicScene.height).toBeCloseTo(staticScene.height, 6);
      }
    });
  });

  test('rows of tall cells are a \\lineskip apart, not a strut apart', () => {
    const context = makeContext(fonts['STIX2Math.otf']);
    const node = b.matrix([b.row([]), b.row([]), b.row([])], 1, 3);
    // Cells as tall and deep as a fraction in each one.
    const typesetCell = (): HBox => ({
      ...Layout.makeStaticHBox([], context),
      width: 10,
      height: 1.5 * FONT_SIZE,
      depth: 0.8 * FONT_SIZE,
    });
    const table = typesetTable(typesetCell, node, context);
    if (table.type !== 'VBox') {
      throw new Error('Expected a VBox for a table without delimiters');
    }

    const { skips } = rowsAndBaselineSkips(table);
    expect(skips).toHaveLength(2);
    for (const skip of skips) {
      // The rows' own depth and height, plus \lineskip, 0.1em.
      expect(skip).toBeCloseTo((0.8 + 1.5 + 0.1) * FONT_SIZE, 6);
    }
  });
});
