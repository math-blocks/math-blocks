// Draws a grid of glyph pictures as an SVG, for snapshot tests. GitHub shows
// .svg files as images, so a change to how glyphs are put together can be
// seen in a pull request's diff.
import type { Command, Path } from '@math-blocks/opentype';

/** A glyph outline placed at (x, y), in font units with y going up. */
export type PlacedPath = {
  readonly path: Path;
  readonly x: number;
  readonly y: number;
};

/**
 * One cell of the grid: outlines drawn relative to its baseline, and
 * horizontal guide lines at heights above it, e.g. where an assembly should
 * start and end.
 */
export type Picture = {
  readonly paths: readonly PlacedPath[];
  readonly guides?: readonly number[];
};

export type PictureRow = {
  /** Shown to the left of the row. */
  readonly label: string;
  readonly pictures: readonly Picture[];
};

// Space around and between cells, in font units.
const GAP = 200;

// Rounding to hundredths keeps the files readable without changing what's
// drawn; varied glyphs have long fractional coordinates.
const format = (value: number): string => {
  const rounded = Math.round(value * 100) / 100;
  return String(rounded === 0 ? 0 : rounded);
};

const ys = (command: Command): number[] =>
  command.type === 'Z'
    ? []
    : command.type === 'C'
      ? [command.y1, command.y2, command.y]
      : command.type === 'Q'
        ? [command.y1, command.y]
        : [command.y];

const xs = (command: Command): number[] =>
  command.type === 'Z'
    ? []
    : command.type === 'C'
      ? [command.x1, command.x2, command.x]
      : command.type === 'Q'
        ? [command.x1, command.x]
        : [command.x];

// The box containing a picture's points and control points, which contain
// its curves.
const extent = (
  picture: Picture,
): { left: number; right: number; bottom: number; top: number } => {
  let [left, right, bottom, top] = [0, 0, 0, 0];
  for (const guide of picture.guides ?? []) {
    bottom = Math.min(bottom, guide);
    top = Math.max(top, guide);
  }
  for (const { path, x, y } of picture.paths) {
    for (const command of path) {
      for (const value of xs(command)) {
        left = Math.min(left, value + x);
        right = Math.max(right, value + x);
      }
      for (const value of ys(command)) {
        bottom = Math.min(bottom, value + y);
        top = Math.max(top, value + y);
      }
    }
  }
  return { left, right, bottom, top };
};

const pathData = (path: Path, dx: number, baselineY: number): string => {
  const x = (value: number): string => format(value + dx);
  const y = (value: number): string => format(baselineY - value);
  return path
    .map((command) => {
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

/**
 * Returns an SVG of a grid of pictures, with a heading above each column and
 * a label to the left of each row. Each outline is filled half transparent,
 * so where two outlines overlap is darker and a gap between them shows. Guide
 * lines are red. Sizes are in font units.
 */
export const pictureGridToSvg = (
  headings: readonly string[],
  rows: readonly PictureRow[],
  { labelWidth, fontSize }: { labelWidth: number; fontSize: number },
): string => {
  const columnWidths = headings.map((_, column) =>
    Math.max(
      fontSize * 0.6 * headings[column].length,
      ...rows.map(({ pictures }) => {
        const { left, right } = extent(pictures[column] ?? { paths: [] });
        return right - left;
      }),
    ),
  );
  const parts: string[] = [];
  let x = GAP + labelWidth;
  headings.forEach((heading, column) => {
    parts.push(
      `  <text x="${format(x)}" y="${format(GAP + fontSize)}" font-size="${format(fontSize)}">${heading}</text>`,
    );
    x += columnWidths[column] + GAP;
  });
  const width = x;
  let top = GAP + fontSize + GAP;
  for (const { label, pictures } of rows) {
    const extents = pictures.map(extent);
    const ascent = Math.max(fontSize, ...extents.map((e) => e.top));
    const descent = Math.min(0, ...extents.map((e) => e.bottom));
    const baseline = top + ascent;
    parts.push(
      `  <text x="${format(GAP)}" y="${format(baseline)}" font-size="${format(fontSize)}">${label}</text>`,
    );
    let left = GAP + labelWidth;
    pictures.forEach((picture, column) => {
      const dx = left - extents[column].left;
      for (const placed of picture.paths) {
        parts.push(
          `  <path d="${pathData(placed.path, dx + placed.x, baseline - placed.y)}"/>`,
        );
      }
      for (const guide of picture.guides ?? []) {
        const y = format(baseline - guide);
        parts.push(
          `  <line x1="${format(left - GAP / 2)}" y1="${y}" x2="${format(left + columnWidths[column] + GAP / 2)}" y2="${y}"/>`,
        );
      }
      left += columnWidths[column] + GAP;
    });
    top = baseline - descent + GAP;
  }
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${format(width)} ${format(top)}" style="background:white">`,
    `  <style>text { font-family: sans-serif; fill: #666; } path { fill-opacity: 0.5; } line { stroke: red; stroke-width: 20; }</style>`,
    ...parts,
    '</svg>',
    '',
  ].join('\n');
};
