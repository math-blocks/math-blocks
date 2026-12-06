// Draws rows of glyphs as an SVG, for snapshot tests. GitHub shows .svg
// files as images, so a change to how glyphs are drawn can be seen in a
// pull request's diff.
import type { Command, Glyph, Path } from '../tables/cff-types';

export type GlyphRow = {
  /** Shown to the left of the row, e.g. "wght 700" or "glyphs 0–9". */
  readonly label: string;
  readonly glyphs: readonly Glyph[];
};

// Space around and between rows and glyphs, in font units.
const GAP = 100;

// Rounding to hundredths keeps the files readable without changing what's
// drawn; varied glyphs have long fractional coordinates.
const format = (value: number): string => {
  const rounded = Math.round(value * 100) / 100;
  return String(rounded === 0 ? 0 : rounded);
};

// Writes a path as SVG path data, moved right by dx and down to a baseline
// at baselineY, with y flipped (font units go up, SVG units go down).
const pathData = (glyphPath: Path, dx: number, baselineY: number): string => {
  const x = (value: number): string => format(value + dx);
  const y = (value: number): string => format(baselineY - value);
  return glyphPath
    .map((command: Command) => {
      switch (command.type) {
        case 'M':
        case 'L':
          return `${command.type}${x(command.x)} ${y(command.y)}`;
        case 'Q':
          return `Q${x(command.x1)} ${y(command.y1)} ${x(command.x)} ${y(command.y)}`;
        case 'C':
          return `C${x(command.x1)} ${y(command.y1)} ${x(command.x2)} ${y(command.y2)} ${x(command.x)} ${y(command.y)}`;
        case 'Z':
          return 'Z';
      }
    })
    .join('');
};

// The lowest and highest y of a path's points and control points, which
// contain the curves.
const verticalExtent = (glyphPath: Path): [number, number] => {
  let min = 0;
  let max = 0;
  for (const command of glyphPath) {
    const ys =
      command.type === 'Z'
        ? []
        : command.type === 'C'
          ? [command.y1, command.y2, command.y]
          : command.type === 'Q'
            ? [command.y1, command.y]
            : [command.y];
    for (const value of ys) {
      min = Math.min(min, value);
      max = Math.max(max, value);
    }
  }
  return [min, max];
};

type RowLayout = {
  readonly parts: readonly string[];
  // How far right the row reaches, and where the next row's top goes.
  readonly width: number;
  readonly bottom: number;
};

// Lays out a row with its top at `top` and its label at `left`.
const layoutRow = (
  { label, glyphs }: GlyphRow,
  left: number,
  top: number,
  { labelWidth, fontSize }: { labelWidth: number; fontSize: number },
): RowLayout => {
  const extents = glyphs.map((glyph) => verticalExtent(glyph.path));
  const ascent = Math.max(fontSize, ...extents.map(([, max]) => max));
  const descent = Math.min(0, ...extents.map(([min]) => min));
  const baseline = top + ascent;
  const parts = [
    `  <text x="${format(left)}" y="${format(baseline)}" font-size="${format(fontSize)}">${label}</text>`,
  ];
  let x = left + labelWidth;
  for (const glyph of glyphs) {
    parts.push(`  <path d="${pathData(glyph.path, x, baseline)}"/>`);
    x += glyph.metrics.advance + GAP;
  }
  return { parts, width: x, bottom: baseline - descent + GAP };
};

// Splits rows, in order, into at most `columns` runs of about the same
// height: a column ends before the row that would take it further past an
// even share of the height than stopping short does.
const splitIntoColumns = (
  rows: readonly GlyphRow[],
  heights: readonly number[],
  columns: number,
): GlyphRow[][] => {
  const target = heights.reduce((sum, height) => sum + height, 0) / columns;
  const result: GlyphRow[][] = [[]];
  let height = 0;
  rows.forEach((row, i) => {
    const current = result[result.length - 1];
    if (
      current.length > 0 &&
      result.length < columns &&
      height + heights[i] - target > target - height
    ) {
      result.push([row]);
      height = heights[i];
    } else {
      current.push(row);
      height += heights[i];
    }
  });
  return result;
};

/**
 * Returns an SVG with one row per entry in `rows`: its label, then its
 * glyphs side by side, each placed at the previous one's advance. Each row
 * is as tall as its tallest glyph. `labelWidth` and `fontSize`, for the
 * labels, are in font units, like everything else. `labelWidth` can be a
 * function that measures a label, and then each column makes room for its
 * own longest label rather than everyone's. With `columns`, the rows
 * are split, in order, into that many columns of about the same height,
 * side by side, which keeps a file with many rows from being too tall to
 * read when GitHub shows it. With `pixelsPerUnit`, the SVG gets a width and
 * height in pixels, that many per font unit. Without them, GitHub draws an
 * SVG at a small default size, whatever its viewBox.
 */
export const glyphRowsToSvg = (
  rows: readonly GlyphRow[],
  {
    labelWidth,
    fontSize,
    columns = 1,
    pixelsPerUnit,
  }: {
    labelWidth: number | ((label: string) => number);
    fontSize: number;
    columns?: number;
    pixelsPerUnit?: number;
  },
): string => {
  // A row's height doesn't depend on how wide its label is.
  const heights = rows.map(
    (row) => layoutRow(row, 0, 0, { labelWidth: 0, fontSize }).bottom,
  );
  const parts: string[] = [];
  let left = GAP;
  let width = 0;
  let bottom = GAP;
  for (const column of splitIntoColumns(rows, heights, columns)) {
    const options = {
      labelWidth:
        typeof labelWidth === 'number'
          ? labelWidth
          : Math.max(...column.map((row) => labelWidth(row.label))),
      fontSize,
    };
    let top = GAP;
    let right = left;
    for (const row of column) {
      const layout = layoutRow(row, left, top, options);
      parts.push(...layout.parts);
      right = Math.max(right, layout.width);
      top = layout.bottom;
    }
    width = Math.max(width, right);
    bottom = Math.max(bottom, top);
    // Columns are further apart than glyphs, so they read as separate.
    left = right + 4 * GAP;
  }
  const viewBox = `0 0 ${format(width)} ${format(bottom)}`;
  const size =
    pixelsPerUnit === undefined
      ? ''
      : ` width="${Math.ceil(width * pixelsPerUnit)}" height="${Math.ceil(bottom * pixelsPerUnit)}"`;
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}"${size} style="background:white">`,
    `  <style>text { font-family: sans-serif; fill: #666; }</style>`,
    ...parts,
    '</svg>',
    '',
  ].join('\n');
};
