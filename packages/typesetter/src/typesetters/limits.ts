import * as Editor from '@math-blocks/editor';
import type { Mutable } from 'utility-types';

import * as Layout from '../layout';
import { MathStyle, RenderMode } from '../enums';
import { typesetSubsup } from './subsup';

import type { Path } from '@math-blocks/editor';
import type { Context, Glyph, HBox, VBox, Node } from '../types';

const childContextForLimits = (context: Context): Context => {
  const { mathStyle } = context;

  const childMathStyle = {
    [MathStyle.Display]: MathStyle.Script,
    [MathStyle.Text]: MathStyle.Script,
    [MathStyle.Script]: MathStyle.ScriptScript,
    [MathStyle.ScriptScript]: MathStyle.ScriptScript,
  }[mathStyle];

  const childContext: Context = {
    ...context,
    mathStyle: childMathStyle,
    cramped: true,
  };

  return childContext;
};

/**
 * The glyph for a large operator, such as ∑ or ∫, in display style. It's the
 * smallest of the operator's size variants that's at least the font's
 * DisplayOperatorMinHeight tall, or its largest variant if none is, as the
 * OpenType MATH spec says. A character without size variants keeps its base
 * glyph.
 */
const makeDisplayOperator = (
  atom: Editor.types.CharAtom,
  context: Context,
): Mutable<Glyph> => {
  const char = atom.value;
  const glyphID = Layout.lookupGlyphID(char, context);
  let glyph: Mutable<Glyph>;
  if (glyphID === null) {
    glyph = Layout.makePlaceholderGlyph(char, context, true);
  } else {
    const { font } = context.fontData;
    const records =
      font.math.variants.getVertGlyphConstruction(glyphID)
        ?.mathGlyphVariantRecords ?? [];
    const minHeight =
      font.math.constants.displayOperatorMinHeight * font.head.unitsPerEm;
    const record =
      records.find((r) => r.advanceMeasurement >= minHeight) ??
      records[records.length - 1];
    glyph = Layout.makeGlyph(
      char,
      record?.variantGlyph ?? glyphID,
      context,
      true,
    );
  }
  glyph.id = atom.id;
  glyph.style = atom.style;
  glyph.pending = atom.pending;
  return glyph;
};

export const typesetLimits = (
  typesetChild: (index: number, context: Context) => HBox | null,
  node: Editor.types.CharLimits,
  path: Path,
  context: Context,
  typesetNode: (
    node: Editor.types.CharNode,
    path: Path,
    context: Context,
  ) => Node,
): VBox | HBox => {
  if (context.mathStyle !== MathStyle.Display && node.type === 'limits') {
    const subsup: Editor.types.CharSubSup = {
      type: Editor.NodeType.SubSup,
      children: node.children,
      id: node.id,
      style: node.style,
    };

    const inner = typesetNode(node.inner, path, {
      ...context,
      operator: true,
    });
    const output = [
      inner,
      typesetSubsup(typesetChild, subsup, context, inner, true),
    ];

    return Layout.makeStaticHBox(output, context);
  }

  const childContext = childContextForLimits(context);
  // Annotate rather than assert: tsgolint's no-unnecessary-type-assertion
  // ignores `readonly`, so it reports `as Mutable<HBox>` as unnecessary.
  const lowerBox: Mutable<HBox> | null = typesetChild(0, childContext);
  const upperBox: Mutable<HBox> | null = typesetChild(1, childContext);

  if (!lowerBox) {
    throw new Error('Lower limit should always be defined');
  }

  // TODO: Use subsup for integrals directly.
  let inner: Mutable<Node>;
  if (
    node.type === 'limits' &&
    node.inner.type === 'char' &&
    node.inner.value === '\u222B'
  ) {
    inner = makeDisplayOperator(node.inner, context);

    const subsup: Editor.types.CharSubSup = {
      type: Editor.NodeType.SubSup,
      children: node.children,
      id: node.id,
      style: node.style,
    };

    const output = [
      inner,
      typesetSubsup(typesetChild, subsup, context, inner, true),
    ];

    return Layout.makeStaticHBox(output, context);
  } else if (node.inner.type === 'char') {
    inner = makeDisplayOperator(node.inner, context);
  } else {
    // TODO: figure out what the path should be for `inner`
    inner = typesetNode(node.inner, path, {
      ...context,
      operator: true,
    });
  }

  inner.id = node.inner.id;
  inner.style = {
    ...inner.style,
    color: node.inner.style.color,
  };

  const innerWidth = Layout.getWidth(inner);
  const width = Math.max(innerWidth, lowerBox.width || 0, upperBox?.width || 0);

  const newInner =
    innerWidth < width
      ? (Layout.makeStaticHBox(
          [
            Layout.makeKern((width - innerWidth) / 2),
            inner,
            Layout.makeKern((width - innerWidth) / 2),
          ],
          context,
        ) as Mutable<HBox>)
      : inner;
  if (lowerBox.width < width) {
    lowerBox.shift = (width - lowerBox.width) / 2;
  }
  if (upperBox && upperBox.width < width) {
    upperBox.shift = (width - upperBox.width) / 2;
  }

  // The limits are placed with the font's limit constants, as the OpenType
  // MATH spec and MathML Core say. An upper limit's baseline is at least
  // UpperLimitBaselineRiseMin above the top of the operator, and its bottom
  // at least UpperLimitGapMin above it. A lower limit's baseline is at least
  // LowerLimitBaselineDropMin below the bottom of the operator, and its top at
  // least LowerLimitGapMin below it.
  //
  // In dynamic mode, every row is at least as tall and as deep as the cursor,
  // so the gaps are measured from the rows' ink, as typeset in static mode.
  // That way the limits are in the same place in both modes.
  const { constants } = context.fontData.font.math;
  // The height and depth of a limit's ink. `shift` centers the limits
  // horizontally here, so this uses the boxes' own height and depth, which
  // getHeight and getDepth would shift.
  const ink = (
    box: HBox,
    measure: () => HBox | null,
  ): { height: number; depth: number } => {
    const measured =
      context.renderMode === RenderMode.Dynamic ? measure() : null;
    return measured ?? box;
  };
  const staticContext = (ctx: Context): Context => ({
    ...ctx,
    renderMode: RenderMode.Static,
  });

  const innerInk =
    context.renderMode === RenderMode.Dynamic && node.inner.type !== 'char'
      ? typesetNode(node.inner, path, {
          ...staticContext(context),
          operator: true,
        })
      : inner;

  const lowerInk = ink(lowerBox, () =>
    typesetChild(0, staticContext(childContext)),
  );
  const lowerShift = Math.max(
    Layout.getConstantValue(constants.lowerLimitBaselineDropMin, context),
    Layout.getConstantValue(constants.lowerLimitGapMin, context) +
      lowerInk.height,
  );
  // From the bottom of the operator's box to the top of the lower limit's.
  const lowerGap =
    Layout.getDepth(innerInk) +
    lowerShift -
    Layout.getDepth(inner) -
    lowerBox.height;

  let upperGap = 0;
  if (upperBox) {
    const upperInk = ink(upperBox, () =>
      typesetChild(1, staticContext(childContext)),
    );
    const upperShift = Math.max(
      Layout.getConstantValue(constants.upperLimitBaselineRiseMin, context),
      Layout.getConstantValue(constants.upperLimitGapMin, context) +
        upperInk.depth,
    );
    // From the top of the operator's box to the bottom of the upper limit's.
    upperGap =
      Layout.getHeight(innerInk) +
      upperShift -
      Layout.getHeight(inner) -
      upperBox.depth;
  }

  const limits = Layout.makeVBox(
    width,
    newInner,
    upperBox ? [Layout.makeKern(upperGap), upperBox] : [],
    [Layout.makeKern(lowerGap), lowerBox],
    context,
  ) as Mutable<VBox>;

  limits.id = node.id;
  limits.style = node.style;

  return limits;
};
