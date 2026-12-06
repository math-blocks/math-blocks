import * as Editor from '@math-blocks/editor';
import type { Mutable } from 'utility-types';

import * as Layout from '../layout';
import { MathStyle } from '../enums';

import type { Context, HBox, VBox } from '../types';

const DEFAULT_GUTTER_WIDTH = 50;

// Every row is at least as tall and as deep as a strut, so that rows of short
// cells, like x-height letters, are spaced one baseline skip apart instead of
// touching. These are plain TeX's \strut, 8.5pt and 3.5pt at 10pt, in ems.
// The OpenType MATH table has no constants for spacing table rows, and the
// spec leaves it to the layout engine, so these and LINE_SKIP come from TeX.
// See https://learn.microsoft.com/en-us/typography/opentype/spec/math.
// They don't depend on the render mode, so a table has the same rows in
// `MathRenderer` as in `MathEditor`.
const STRUT_HEIGHT = 0.85;
const STRUT_DEPTH = 0.35;

// The gap TeX puts between rows that are taller or deeper than the strut,
// \lineskip, 1pt at 10pt, in ems. Without it their ink could touch.
const LINE_SKIP = 0.1;

const childContextForTable = (context: Context): Context => {
  const { mathStyle } = context;

  const childMathStyle =
    mathStyle === MathStyle.Display ? MathStyle.Text : context.mathStyle;

  const childContext: Context = {
    ...context,
    mathStyle: childMathStyle,
  };

  return childContext;
};

export const typesetTable = (
  typesetChild: (
    index: number,
    context: Context,
    padFirstOperator?: boolean,
  ) => HBox | null,
  node: Editor.types.CharTable,
  context: Context,
): HBox | VBox => {
  type Row = {
    children: Mutable<HBox>[];
    height: number;
    depth: number;
  };
  type Col = {
    children: Mutable<HBox>[];
    width: number;
  };

  const columns: Col[] = [];
  const rows: Row[] = [];
  const childContext = childContextForTable(context);
  const gutterWidth: number = DEFAULT_GUTTER_WIDTH;
  const children = node.children;

  const MIN_WIDTH = 0; // 32; // only use this for debugging purposes.

  const childFontSize = Layout.fontSizeForContext(childContext);
  const strutHeight = STRUT_HEIGHT * childFontSize;
  const strutDepth = STRUT_DEPTH * childFontSize;

  // Group cells into rows and columns and determine the width of each
  // column and the depth/height of each row.
  for (let j = 0; j < node.rowCount; j++) {
    for (let i = 0; i < node.colCount; i++) {
      if (!columns[i]) {
        columns[i] = {
          children: [],
          width: MIN_WIDTH,
        };
      }
      if (!rows[j]) {
        rows[j] = {
          children: [],
          height: strutHeight,
          depth: strutDepth,
        };
      }

      const offset = j * node.colCount + i;
      // We want to add padding around the first operator if it's the only
      // character in the cell.
      const child = children[offset];
      const padFirstOperator =
        child?.children?.length === 1 &&
        child.children[0].type === 'char' &&
        ['+', '\u2212'].includes(child.children[0].value);

      let cell = typesetChild(offset, childContext, padFirstOperator);

      if (cell) {
        columns[i].width = Math.max(cell.width, columns[i].width);
        rows[j].height = Math.max(cell.height, rows[j].height);
        rows[j].depth = Math.max(cell.depth, rows[j].depth);
      } else {
        // Use an empty Layout.Box for children that were null
        cell = {
          type: 'HBox',
          shift: 0,
          content: {
            type: 'static',
            nodes: [],
          },
          // These values don't matter since the box is empty
          fontSize: 0,
          style: {},
          // These will get filled in later
          width: 0,
          height: 0,
          depth: 0,
        };
      }

      columns[i].children.push(cell);
      rows[j].children.push(cell);
    }
  }

  // Adjust the width of cells in the same column to be the same
  for (let i = 0; i < columns.length; i++) {
    const col = columns[i];
    for (let j = 0; j < col.children.length; j++) {
      // center the cell content
      const originalWidth = Layout.getWidth(col.children[j]);
      const baseKernSize = (col.width - originalWidth) / 2;
      const rightKernSize =
        i < columns.length - 1 ? baseKernSize + gutterWidth / 2 : baseKernSize;
      const leftKernSize =
        i > 0 ? baseKernSize + gutterWidth / 2 : baseKernSize;
      const cell = Layout.rebox(
        col.children[j],
        Layout.makeKern(leftKernSize, 'start'),
        Layout.makeKern(rightKernSize, 'end'),
      );
      col.children[j] = cell;
      // rows[] has its own references so we need to update it as well
      rows[j].children[i] = cell;
    }
  }

  // Adjust the height/depth of cells in the same row to be the same
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    for (let j = 0; j < row.children.length; j++) {
      row.children[j].height = row.height;
      row.children[j].depth = row.depth;
    }
  }

  const width =
    columns.reduce((sum, col) => sum + col.width, 0) +
    gutterWidth * (columns.length - 1);

  const { constants } = context.fontData.font.math;
  const fontSize = Layout.fontSizeForContext(context);

  const rowBoxes = rows.map((row, index) => {
    const result = Layout.makeStaticHBox(row.children, context);
    const style = node.rowStyles?.[index];
    if (style?.border === 'top') {
      const thickness = Layout.ruleThickness(
        constants.fractionRuleThickness,
        context,
      );
      const stroke = Layout.makeStaticHBox(
        [Layout.makeHRule(thickness, width)],
        context,
      );

      const { mathStyle } = context;
      const useDisplayStyle = mathStyle === MathStyle.Display;

      const minDenGap = useDisplayStyle
        ? fontSize * constants.fractionDenomDisplayStyleGapMin
        : fontSize * constants.fractionDenominatorGapMin;

      const minNumGap = useDisplayStyle
        ? fontSize * constants.fractionNumDisplayStyleGapMin
        : fontSize * constants.fractionNumeratorGapMin;

      return Layout.makeVBox(
        width,
        stroke,
        [Layout.makeKern(minNumGap)],
        [Layout.makeKern(minDenGap), result],
        context,
      );
    }
    return result;
  });

  // Rows of struts sit one baseline skip apart, with nothing between them. As
  // in TeX, a row that's taller than the strut, or that follows a row deeper
  // than it, gets \lineskip between it and the row above, so they don't
  // touch. A row with a top border already has gaps around its border.
  const lineSkip = LINE_SKIP * childFontSize;
  const belowFirstRow = rowBoxes.slice(1).flatMap((rowBox, index) => {
    const above = rows[index];
    const below = rows[index + 1];
    const hasBorder = node.rowStyles?.[index + 1]?.border === 'top';
    const needsLineSkip =
      !hasBorder && (above.depth > strutDepth || below.height > strutHeight);
    return needsLineSkip ? [Layout.makeKern(lineSkip), rowBox] : [rowBox];
  });

  const inner = Layout.makeVBox(
    width,
    rowBoxes[0],
    [],
    belowFirstRow,
    context,
  ) as Mutable<VBox>;

  const shift = fontSize * constants.axisHeight;
  // Equalize the depth and height and then shift up so the center of the
  // table aligns with the central axis.
  const vsize = Layout.vsize(inner);
  inner.height = vsize / 2 + shift;
  inner.depth = vsize / 2 - shift;

  const thresholdOptions = {
    value: 'sum' as const,
    strict: true,
  };

  if (!node.delimiters) {
    inner.id = node.id;
    inner.style = node.style;

    return inner;
  }

  const open = Layout.makeOptionalDelimiter(
    node.delimiters.left.value,
    inner,
    thresholdOptions,
    context,
  );
  const close = Layout.makeOptionalDelimiter(
    node.delimiters.right.value,
    inner,
    thresholdOptions,
    context,
  );

  const table = Layout.makeStaticHBox(
    [open, inner, close],
    context,
  ) as Mutable<HBox>;

  table.id = node.id;
  table.style = node.style;

  return table;
};
