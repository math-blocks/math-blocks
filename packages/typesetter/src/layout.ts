import { UnreachableCaseError } from '@math-blocks/core';
import {
  GlyphGroupNotLoadedError,
  GlyphNotFoundError,
} from '@math-blocks/opentype';
import type { Command, Font, GlyphMetrics } from '@math-blocks/opentype';

import { MathStyle } from './enums';
import { layoutVariedAssembly } from './varied-measurements';
import type { GlyphAssembly } from './glyph-assembly';
import type {
  Context,
  Dim,
  Content,
  HBox,
  VBox,
  Kern,
  Dist,
  Glyph,
  InterpolatedGlyph,
  Node,
  HRule,
} from './types';

const makeHBox = (dim: Dim, content: Content, context: Context): HBox => {
  return {
    type: 'HBox',
    ...dim,
    shift: 0,
    content,
    fontSize: fontSizeForContext(context),
    style: {},
  };
};

export const rebox = (box: HBox, before: Kern, after: Kern): HBox => {
  if (box.content.type === 'static') {
    return {
      ...box,
      width: before.size + box.width + after.size,
      content: {
        ...box.content,
        nodes: [before, ...box.content.nodes, after],
      },
    };
  } else {
    return {
      ...box,
      width: before.size + box.width + after.size,
      content: {
        ...box.content,
        left: [before, ...box.content.left],
        right: [...box.content.right, after],
      },
    };
  }
};

export const makeKern = (size: Dist, flag?: 'start' | 'end'): Kern => ({
  type: 'Kern',
  size,
  flag,
  style: {},
});

export const makeHRule = (thickness: number, width: number): HRule => ({
  type: 'HRule',
  thickness,
  width,
  style: {},
});

// The glyph's `strokeWidth`, which is only set when there's a stroke, so that
// glyphs without one stay exactly as they were.
const strokeWidthProp = (context: Context): { readonly strokeWidth?: number } =>
  context.glyphStrokeWidth ? { strokeWidth: context.glyphStrokeWidth } : {};

export const makeGlyph = (
  char: string,
  glyphID: number,
  context: Context,
  isDelimiter = false,
): Glyph => {
  return {
    type: 'Glyph',
    char,
    glyphID,
    size: fontSizeForContext(context),
    fontData: context.fontData,
    style: {},
    isDelimiter,
    ...strokeWidthProp(context),
  };
};

/**
 * Returns the glyph ID for `char`, or null if the font can't draw it (for
 * example because its glyph group isn't loaded). Missing characters are
 * reported to `context.recordMissingGlyph`.
 */
export const lookupGlyphID = (
  char: string,
  context: Context,
): number | null => {
  try {
    return context.fontData.font.getGlyphID(char);
  } catch (e) {
    if (!(e instanceof GlyphNotFoundError)) {
      throw e;
    }
    context.recordMissingGlyph?.(
      char,
      e instanceof GlyphGroupNotLoadedError ? e.group : undefined,
    );
    return null;
  }
};

/**
 * Returns a glyph that's drawn as a placeholder box with a "?" in it, for a
 * character the font can't draw. The box is about the size of a capital
 * letter, centred on the math axis. The "?" comes from the base glyph group,
 * which is always loaded.
 */
// The placeholder's size and "?" depend only on the font, so they're worked
// out once per font.
const placeholderCache = new WeakMap<
  Font,
  { readonly metrics: GlyphMetrics; readonly markID: number }
>();

const getPlaceholder = (
  font: Font,
): { readonly metrics: GlyphMetrics; readonly markID: number } => {
  let placeholder = placeholderCache.get(font);
  if (!placeholder) {
    const unitsPerEm = font.head.unitsPerEm;
    const capHeight = font.getGlyphMetrics(font.getGlyphID('H')).bearingY;
    const gap = Math.round(0.05 * unitsPerEm);
    const width = Math.round(0.75 * capHeight);
    // The box is centred on the math axis, as operators and delimiters are,
    // rather than sitting on the baseline like a letter.
    const axis = font.math.constants.axisHeight * unitsPerEm;
    placeholder = {
      metrics: {
        advance: width + 2 * gap,
        bearingX: gap,
        bearingY: Math.round(axis + capHeight / 2),
        width,
        height: capHeight,
      },
      markID: font.getGlyphID('?'),
    };
    placeholderCache.set(font, placeholder);
  }
  return placeholder;
};

export const makePlaceholderGlyph = (
  char: string,
  context: Context,
  isDelimiter = false,
): Glyph => {
  const { metrics, markID } = getPlaceholder(context.fontData.font);
  return {
    ...makeGlyph(char, markID, context, isDelimiter),
    placeholder: metrics,
  };
};

/**
 * Returns a glyph for `char`, or a placeholder glyph if the font can't draw
 * it.
 */
export const makeGlyphForChar = (
  char: string,
  context: Context,
  isDelimiter = false,
): Glyph => {
  const glyphID = lookupGlyphID(char, context);
  return glyphID === null
    ? makePlaceholderGlyph(char, context, isDelimiter)
    : makeGlyph(char, glyphID, context, isDelimiter);
};

export const makeInterpolatedGlyph = (
  char: string,
  glyphID1: number,
  glyphID2: number,
  amount: number,
  context: Context,
  isDelimiter = false,
): InterpolatedGlyph => {
  return {
    type: 'InterpolatedGlyph',
    char,
    glyphID1,
    glyphID2,
    amount,
    size: fontSizeForContext(context),
    fontData: context.fontData,
    style: {},
    isDelimiter,
    ...strokeWidthProp(context),
  };
};

/**
 * The width of the stroke around a glyph's outline, in the same units as its
 * size. The stroke adds half of this to every side of the glyph's ink, so the
 * glyph's advance and ink width grow by all of it and its height and depth
 * grow by half of it each. The renderer draws the outline half the stroke to
 * the right of the glyph's position, so the ink starts as far from the
 * glyph's position as it would without the stroke, and its bearing doesn't
 * change.
 */
export const getGlyphStroke = (glyph: Glyph | InterpolatedGlyph): number =>
  (glyph.strokeWidth ?? 0) * glyph.size;

// A placeholder glyph has its own metrics; every other glyph uses the font's.
const getMetrics = (glyph: Glyph): GlyphMetrics =>
  glyph.placeholder ?? glyph.fontData.font.getGlyphMetrics(glyph.glyphID);

export const getCharAdvance = (glyph: Glyph): number => {
  const { font } = glyph.fontData;
  const metrics = getMetrics(glyph);
  const unitsPerEm = font.head.unitsPerEm;
  if (!metrics) {
    throw new Error(`metrics do not exist for "${glyph.char}"`);
  }
  return (metrics.advance * glyph.size) / unitsPerEm + getGlyphStroke(glyph);
};

const lerp = (a: number, b: number, amount: number): number => {
  return amount * b + (1 - amount) * a;
};

export const getInterpolatedCharAdvance = (
  glyph: InterpolatedGlyph,
): number => {
  const { font } = glyph.fontData;
  const metrics1 = font.getGlyphMetrics(glyph.glyphID1);
  const metrics2 = font.getGlyphMetrics(glyph.glyphID2);
  const unitsPerEm = font.head.unitsPerEm;
  if (!metrics1) {
    throw new Error(`metrics do not exist for "${glyph.char}"`);
  }
  const interpolatedAdvance = lerp(
    metrics1.advance,
    metrics2.advance,
    glyph.amount,
  );
  return (
    (interpolatedAdvance * glyph.size) / unitsPerEm + getGlyphStroke(glyph)
  );
};

export const getCharBearingX = (glyph: Glyph): number => {
  const { font } = glyph.fontData;
  const metrics = getMetrics(glyph);
  const unitsPerEm = font.head.unitsPerEm;
  if (!metrics) {
    throw new Error(`metrics do not exist for "${glyph.char}"`);
  }
  return (metrics.bearingX * glyph.size) / unitsPerEm;
};

export const getCharWidth = (glyph: Glyph): number => {
  const { font } = glyph.fontData;
  const metrics = getMetrics(glyph);
  const unitsPerEm = font.head.unitsPerEm;
  if (!metrics) {
    throw new Error(`metrics do not exist for "${glyph.char}"`);
  }
  return (metrics.width * glyph.size) / unitsPerEm + getGlyphStroke(glyph);
};

export const getCharHeight = (glyph: Glyph): number => {
  const { font } = glyph.fontData;
  const metrics = getMetrics(glyph);
  const unitsPerEm = font.head.unitsPerEm;
  if (!metrics) {
    throw new Error(`metrics do not exist for "${glyph.char}"`);
  }
  return (
    (metrics.bearingY * glyph.size) / unitsPerEm + getGlyphStroke(glyph) / 2
  );
};

export const getInterpolatedCharHeight = (glyph: InterpolatedGlyph): number => {
  const { font } = glyph.fontData;
  const metrics1 = font.getGlyphMetrics(glyph.glyphID1);
  const metrics2 = font.getGlyphMetrics(glyph.glyphID2);
  const unitsPerEm = font.head.unitsPerEm;
  if (!metrics1 || !metrics2) {
    throw new Error(`metrics do not exist for "${glyph.char}"`);
  }
  const interpolatedHeight = lerp(
    metrics1.bearingY,
    metrics2.bearingY,
    glyph.amount,
  );
  return (
    (interpolatedHeight * glyph.size) / unitsPerEm + getGlyphStroke(glyph) / 2
  );
};

export const getCharDepth = (glyph: Glyph): number => {
  const { font } = glyph.fontData;
  const metrics = getMetrics(glyph);
  const unitsPerEm = font.head.unitsPerEm;
  if (!metrics) {
    throw new Error(`metrics do not exist for "${glyph.char}"`);
  }
  return (
    ((metrics.height - metrics.bearingY) * glyph.size) / unitsPerEm +
    getGlyphStroke(glyph) / 2
  );
};

export const getInterpolatedCharDepth = (glyph: InterpolatedGlyph): number => {
  const { font } = glyph.fontData;
  const metrics1 = font.getGlyphMetrics(glyph.glyphID1);
  const metrics2 = font.getGlyphMetrics(glyph.glyphID2);
  const unitsPerEm = font.head.unitsPerEm;
  if (!metrics1 || !metrics2) {
    throw new Error(`metrics do not exist for "${glyph.char}"`);
  }
  const interpolatedDepth = lerp(
    metrics1.height - metrics1.bearingY,
    metrics2.height - metrics2.bearingY,
    glyph.amount,
  );
  return (
    (interpolatedDepth * glyph.size) / unitsPerEm + getGlyphStroke(glyph) / 2
  );
};

export const getWidth = (node: Node): number => {
  switch (node.type) {
    case 'HBox':
      return node.width;
    case 'VBox':
      return node.width;
    case 'Glyph':
      return getCharAdvance(node);
    case 'InterpolatedGlyph':
      return getInterpolatedCharAdvance(node);
    case 'Kern':
      return node.size;
    case 'HRule':
      return node.width;
    default:
      throw new UnreachableCaseError(node);
  }
};

export const getHeight = (node: Node): number => {
  switch (node.type) {
    case 'HBox':
      return node.height - node.shift;
    case 'VBox':
      return node.height - node.shift;
    case 'Glyph':
      return getCharHeight(node);
    case 'InterpolatedGlyph':
      return getInterpolatedCharHeight(node);
    case 'Kern':
      return 0;
    case 'HRule':
      return node.thickness / 2;
    default:
      throw new UnreachableCaseError(node);
  }
};

export const getDepth = (node: Node): number => {
  switch (node.type) {
    case 'HBox':
      return node.depth + node.shift;
    case 'VBox':
      return node.depth + node.shift;
    case 'Glyph':
      return getCharDepth(node);
    case 'InterpolatedGlyph':
      return getInterpolatedCharDepth(node);
    case 'Kern':
      return 0;
    case 'HRule':
      return node.thickness / 2;
    default:
      throw new UnreachableCaseError(node);
  }
};

export const vsize = (node: Node): number => {
  switch (node.type) {
    case 'HBox':
      return node.height + node.depth;
    case 'VBox':
      return node.height + node.depth;
    case 'Glyph':
      return getCharHeight(node) + getCharDepth(node);
    case 'InterpolatedGlyph':
      return getInterpolatedCharHeight(node) + getInterpolatedCharDepth(node);
    case 'Kern':
      return node.size;
    case 'HRule':
      return node.thickness;
    default:
      throw new UnreachableCaseError(node);
  }
};

const add = (a: number, b: number): number => a + b;
const zero = 0;
const sum = (values: readonly number[]): number => values.reduce(add, zero);
const max = (values: readonly number[]): number => Math.max(...values);

export const hlistWidth = (nodes: readonly Node[]): number =>
  sum(nodes.map(getWidth));
const hlistHeight = (nodes: readonly Node[]): number =>
  max(nodes.map(getHeight));
const hlistDepth = (nodes: readonly Node[]): number => max(nodes.map(getDepth));
const vlistVsize = (nodes: readonly Node[]): number => sum(nodes.map(vsize));

export const makeStaticHBox = (
  nodes: readonly Node[],
  context: Context,
): HBox => {
  const dim = {
    width: hlistWidth(nodes),
    height: hlistHeight(nodes),
    depth: hlistDepth(nodes),
  };
  const content: Content = {
    type: 'static',
    nodes,
  };
  return makeHBox(dim, content, context);
};

export const makeCursorHBox = (
  left: readonly Node[],
  right: readonly Node[],
  context: Context,
): HBox => {
  const dim = {
    width: hlistWidth(left) + hlistWidth(right),
    height: Math.max(hlistHeight(left), hlistHeight(right)),
    depth: Math.max(hlistDepth(left), hlistDepth(right)),
  };
  const content: Content = {
    type: 'cursor',
    left,
    right,
  };
  return makeHBox(dim, content, context);
};

export const makeSelectionHBox = (
  left: readonly Node[],
  selection: readonly Node[],
  right: readonly Node[],
  context: Context,
): HBox => {
  const dim = {
    width: hlistWidth(left) + hlistWidth(selection) + hlistWidth(right),
    height: Math.max(
      hlistHeight(left),
      hlistHeight(selection),
      hlistHeight(right),
    ),
    depth: Math.max(hlistDepth(left), hlistDepth(selection), hlistDepth(right)),
  };
  const content: Content = {
    type: 'selection',
    left,
    selection,
    right,
  };
  return makeHBox(dim, content, context);
};

export const makeVBox = (
  width: Dist,
  node: Node,
  upList: readonly Node[],
  dnList: readonly Node[],
  context: Context,
): VBox => {
  const dim = {
    width,
    depth:
      dnList.length > 0 ? vlistVsize(dnList) + getDepth(node) : getDepth(node),
    height:
      upList.length > 0
        ? vlistVsize(upList) + getHeight(node)
        : getHeight(node),
  };
  const upListCopy = [...upList];
  // TODO: get rid of the need to reverse the uplist
  const nodeList = [...upListCopy.reverse(), node, ...dnList];

  return {
    type: 'VBox',
    ...dim,
    shift: 0,
    content: nodeList,
    fontSize: fontSizeForContext(context),
    style: {},
  };
};

export const getConstantValue = (
  constant: number,
  context: Context,
): number => {
  return constant * fontSizeForContext(context);
};

// TODO: return the font size instead of the multiplier
export const multiplierForContext = (context: Context): number => {
  const { constants } = context.fontData.font.math;
  const { mathStyle } = context;

  switch (mathStyle) {
    case MathStyle.Display:
    case MathStyle.Text:
      return 1.0;
    case MathStyle.Script:
      return constants.scriptPercentScaleDown / 100;
    case MathStyle.ScriptScript:
      return constants.scriptScriptPercentScaleDown / 100;
  }
};

export const fontSizeForContext = (context: Context): number => {
  const multiplier = multiplierForContext(context);
  const { baseFontSize } = context;
  const fontSize = multiplier * baseFontSize;
  return fontSize;
};

// The placeholder's width, as a fraction of the em, where the font has no "0".
const FALLBACK_DIGIT_ADVANCE = 0.5;
// How far the placeholder reaches past the cursor at the top and the bottom,
// and past the advance of a "0" at each side, as a fraction of the em.
const PLACEHOLDER_PADDING = 0.03;
// The space on either side of the placeholder, as a fraction of the em, so
// that it doesn't touch what's next to it.
const PLACEHOLDER_MARGIN = 0.04;

// The "0"'s advance, as a fraction of the em.
const getDigitAdvance = (font: Font): number => {
  let glyphID: number;
  try {
    glyphID = font.getGlyphID('0');
  } catch (e) {
    if (e instanceof GlyphNotFoundError) {
      return FALLBACK_DIGIT_ADVANCE;
    }
    throw e;
  }
  return font.getGlyphMetrics(glyphID).advance / font.head.unitsPerEm;
};

/**
 * Where the cursor is drawn in a row at `fontSize`, with glyphs stroked by
 * `stroke` (in the same units as the font size): it spans `ascent` above the
 * baseline and `height` in all, a full em. It's centered on the font's ")",
 * which spans about as much of the em as glyphs do. A glyph stroke makes
 * glyphs taller by half the stroke at the top and at the bottom, so the
 * cursor grows by the same amount.
 */
export const getCursorMetrics = (
  font: Font,
  fontSize: number,
  stroke: number,
): { ascent: number; height: number } => {
  const parenMetrics = font.getGlyphMetrics(font.getGlyphID(')'));
  const em = font.head.unitsPerEm;
  // This assumes that parenMetrics.height < em
  const overshoot = (em - parenMetrics.height) / 2;
  return {
    ascent: ((parenMetrics.bearingY + overshoot) * fontSize) / em + stroke / 2,
    height: fontSize + stroke,
  };
};

/**
 * How far an empty row's placeholder (see makeEmptyRowPlaceholder) reaches
 * past the cursor at the top and the bottom. In RenderMode.Dynamic, with
 * emptyRowPlaceholders on, every row is padded this much past the cursor too,
 * so that filling an empty row doesn't change the size of the math.
 */
export const getEmptyRowPlaceholderPadding = (context: Context): number =>
  PLACEHOLDER_PADDING * fontSizeForContext(context);

/**
 * The box that stands in for the content of an empty row when the row gets a
 * placeholder (see Context's emptyRowPlaceholders). It's as wide as a "0"
 * advances, in the row's font size, so that it's the width of a digit in
 * every font and at every size, e.g. narrower in a subscript. It's as tall as
 * the cursor (see getCursorMetrics), so that the cursor fits inside it and
 * doesn't change size when the first character is typed. It's padded a
 * little on every side, and the box adds a margin on the left and right.
 *
 * With a glyph stroke, it grows by the stroke as glyphs do.
 */
export const makeEmptyRowPlaceholder = (context: Context): HBox => {
  const fontSize = fontSizeForContext(context);
  const stroke = glyphStrokeForContext(context);
  const digitAdvance = getDigitAdvance(context.fontData.font);
  const margin = PLACEHOLDER_MARGIN * fontSize;
  const width = (digitAdvance + 2 * PLACEHOLDER_PADDING) * fontSize + stroke;
  const cursor = getCursorMetrics(context.fontData.font, fontSize, stroke);
  const padding = getEmptyRowPlaceholderPadding(context);
  return {
    ...makeHBox(
      {
        width: width + 2 * margin,
        height: cursor.ascent + padding,
        depth: cursor.height - cursor.ascent + padding,
      },
      { type: 'static', nodes: [] },
      context,
    ),
    emptyRowPlaceholder: { margin },
  };
};

/**
 * The width of the stroke around each glyph's outline in this context, in the
 * same units as the font size. See Context's glyphStrokeWidth.
 */
export const glyphStrokeForContext = (context: Context): number =>
  (context.glyphStrokeWidth ?? 0) * fontSizeForContext(context);

/**
 * The thickness of a rule, such as a fraction bar, whose thickness in the
 * font is `constant` (a fraction of the em). With a glyph stroke, the rule
 * thickens by the stroke's width so that it matches the stroked glyphs, whose
 * stems thicken by the same amount.
 */
export const ruleThickness = (constant: number, context: Context): number =>
  constant * fontSizeForContext(context) + glyphStrokeForContext(context);

type ThresholdOptions = {
  readonly value: 'both' | 'sum';
  readonly strict: boolean;
  // Set for a radical sign, which also has to cover the gap above the
  // radicand and the rule (`RadicalVerticalGap` and `RadicalRuleThickness`).
  // Only used with 'sum'.
  readonly radical?: boolean;
};

// How tall a 'sum' delimiter has to be to cover `height + depth`: a radical
// sign also covers the gap above the radicand and the rule.
const sumTarget = (
  height: number,
  depth: number,
  thresholdOptions: ThresholdOptions,
  context: Context,
): number => {
  if (!thresholdOptions.radical) {
    return height + depth;
  }
  const { constants } = context.fontData.font.math;
  const fontSize = fontSizeForContext(context);
  const gap = fontSize * constants.radicalVerticalGap;
  const thickness = ruleThickness(constants.radicalRuleThickness, context);
  return height + depth + gap + thickness;
};

// TODO: special case how we compute the delimiters for rows including "y" or
// other deep descenders so that we get the same font size as the rest of the
// glyphs on that row.
// Returns the glyph IDs of the delimiter's size variants, smallest first, and
// its glyph assembly if it has one, or null if the font can't draw the
// delimiter.
const getDelimiters = (
  char: string,
  context: Context,
): {
  readonly glyphIDs: readonly number[];
  readonly assembly: GlyphAssembly | null;
} | null => {
  const { font } = context.fontData;

  const glyphID = lookupGlyphID(char, context);
  if (glyphID === null) {
    return null;
  }
  const construction = font.math.variants.getVertGlyphConstruction(glyphID);
  const assembly = construction?.glyphAssembly ?? null;

  // A construction can have an assembly and no size variants, in which case
  // the delimiter is drawn with its base glyph until it needs the assembly.
  if (!construction || construction.mathGlyphVariantRecords.length === 0) {
    return { glyphIDs: [glyphID], assembly };
  }

  return {
    glyphIDs: construction.mathGlyphVariantRecords.map(
      (record) => record.variantGlyph,
    ),
    assembly,
  };
};

// How tall a delimiter has to be to cover `box`, and where its middle has to
// be (measured up from the baseline), when the delimiter's largest size
// variant isn't big enough. Returns null when that variant is big enough.
const getAssemblyTarget = (
  largestID: number,
  box: HBox | VBox,
  thresholdOptions: ThresholdOptions,
  context: Context,
): { readonly size: number; readonly middle: number } | null => {
  const { font } = context.fontData;
  const fontSize = fontSizeForContext(context);
  const metrics = font.getGlyphMetrics(largestID);
  const height = getGlyphHeight(metrics, font, fontSize, context);
  const depth = getGlyphDepth(metrics, font, fontSize, context);
  const boxHeight = getHeight(box);
  const boxDepth = getDepth(box);

  if (thresholdOptions.value === 'sum') {
    // The same size `computeAmount` aims for.
    const size = sumTarget(boxHeight, boxDepth, thresholdOptions, context);
    if (height + depth >= size) {
      return null;
    }
    return { size, middle: (boxHeight - boxDepth) / 2 };
  }

  const compare = thresholdOptions.strict
    ? (a: number, b: number) => a > b
    : (a: number, b: number) => a >= b;
  if (compare(height, boxHeight) && compare(depth, boxDepth)) {
    return null;
  }
  // Delimiters are centered on the math axis, so cover whichever of the
  // box's height and depth reaches furthest from it.
  const axis = fontSize * font.math.constants.axisHeight;
  return {
    size: 2 * Math.max(boxHeight - axis, boxDepth + axis),
    middle: axis,
  };
};

// Builds `assembly` at least `size` tall as a vertical box of its parts,
// shifted so that its middle is `middle` above the baseline.
const makeAssembly = (
  char: string,
  assembly: GlyphAssembly,
  size: number,
  middle: number,
  context: Context,
): VBox => {
  const { font } = context.fontData;
  const fontSize = fontSizeForContext(context);
  const scale = fontSize / font.head.unitsPerEm;

  // A glyph stroke adds half its width above the top part and below the
  // bottom one, so the parts' outlines only have to cover the rest.
  const stroke = glyphStrokeForContext(context);
  const layout = layoutVariedAssembly(assembly, font, (size - stroke) / scale);
  const glyphs = layout.glyphIDs.map((glyphID) =>
    makeGlyph(char, glyphID, context, true),
  );

  // List the parts from the top down, with kerns that put each part's
  // baseline at its offset above the bottom part's baseline.
  const content: Node[] = [];
  for (let i = glyphs.length - 1; i >= 0; i--) {
    content.push(glyphs[i]);
    if (i > 0) {
      const step = (layout.offsets[i] - layout.offsets[i - 1]) * scale;
      content.push(
        makeKern(step - getCharDepth(glyphs[i]) - getCharHeight(glyphs[i - 1])),
      );
    }
  }

  const top = glyphs.length - 1;
  const height = layout.offsets[top] * scale + getCharHeight(glyphs[top]);
  const depth = getCharDepth(glyphs[0]);

  return {
    type: 'VBox',
    width: Math.max(...glyphs.map(getCharAdvance)),
    height,
    depth,
    // Positive shifts move the box down.
    shift: (height - depth) / 2 - middle,
    content,
    fontSize,
    style: {},
  };
};

/**
 * Returns the smallest delimiter whose depth and height exceed the that of the
 * box passed in.  `thresholdOptions` controls how this comparison is made.
 *
 * @param {string} char
 * @param {Box} box layout encompassed by the delimiter
 * @param {ThresholdOptions} options
 * @param {Context} context
 * @returns {Glyph}
 */
/**
 * Makes a delimiter like makeDelimiter(), or, for an empty one, the space
 * that TeX leaves for it, `\\nulldelimiterspace`.  An empty delimiter is
 * `\\left.` or `\\right.` in TeX, e.g. the missing right side of `cases`.
 */
export const makeOptionalDelimiter = (
  char: string,
  box: HBox | VBox,
  thresholdOptions: ThresholdOptions,
  context: Context,
): Node =>
  char === ''
    ? makeKern(NULL_DELIMITER_SPACE * fontSizeForContext(context))
    : makeDelimiter(char, box, thresholdOptions, context);

// TeX's `\\nulldelimiterspace`, 1.2pt at 10pt, in ems.
const NULL_DELIMITER_SPACE = 0.12;

export const makeDelimiter = (
  char: string,
  box: HBox | VBox,
  thresholdOptions: ThresholdOptions,
  context: Context,
): Glyph | InterpolatedGlyph | VBox => {
  const delimiters = getDelimiters(char, context);

  if (delimiters === null) {
    // The font can't draw this delimiter. A placeholder doesn't stretch.
    return makePlaceholderGlyph(char, context, true);
  }

  const { glyphIDs, assembly } = delimiters;

  // When the largest size variant is too small, build the delimiter from its
  // glyph assembly instead.
  if (assembly) {
    const target = getAssemblyTarget(
      glyphIDs[glyphIDs.length - 1],
      box,
      thresholdOptions,
      context,
    );
    if (target) {
      return makeAssembly(char, assembly, target.size, target.middle, context);
    }
  }

  if (glyphIDs.length === 1) {
    return makeGlyph(char, glyphIDs[0], context, true);
  }

  const { font } = context.fontData;
  const fontSize = fontSizeForContext(context);

  if (canInterpolate(context, glyphIDs[0], glyphIDs[glyphIDs.length - 1])) {
    const amount = computeAmount(
      context,
      thresholdOptions,
      glyphIDs[0],
      glyphIDs[glyphIDs.length - 1],
      box,
    );

    return makeInterpolatedGlyph(
      char,
      glyphIDs[0],
      glyphIDs[glyphIDs.length - 1],
      amount,
      context,
      true,
    );
  }

  for (let i = 0; i < glyphIDs.length; i++) {
    const glyphID = glyphIDs[i];
    const glyphMetrics = font.getGlyphMetrics(glyphID);
    const height = getGlyphHeight(glyphMetrics, font, fontSize, context);
    const depth = getGlyphDepth(glyphMetrics, font, fontSize, context);

    const compare = thresholdOptions.strict
      ? (a: number, b: number) => a > b
      : (a: number, b: number) => a >= b;

    const isBigger =
      thresholdOptions.value === 'sum'
        ? compare(
            height + depth,
            sumTarget(box.height, box.depth, thresholdOptions, context),
          )
        : compare(height, box.height) && compare(depth, box.depth);

    if (isBigger) {
      if (i > 0 && canInterpolate(context, glyphIDs[i - 1], glyphID)) {
        const amount = computeAmount(
          context,
          thresholdOptions,
          glyphIDs[i - 1],
          glyphID,
          box,
        );
        return makeInterpolatedGlyph(
          char,
          glyphIDs[i - 1],
          glyphID,
          amount,
          context,
          true,
        );
      }

      return makeGlyph(char, glyphID, context, true);
    }
  }

  // The font has no assembly, so this is as big as the delimiter gets.
  return makeGlyph(char, glyphIDs[glyphIDs.length - 1], context, true);
};

// These include the glyph stroke, as getCharHeight and getCharDepth do, so
// that a delimiter is compared with a box the same way it's measured in one.
const getGlyphHeight = (
  glyphMetrics: GlyphMetrics,
  font: Font,
  fontSize: number,
  context: Context,
): number => {
  return (
    (glyphMetrics.bearingY * fontSize) / font.head.unitsPerEm +
    glyphStrokeForContext(context) / 2
  );
};

const getGlyphDepth = (
  glyphMetrics: GlyphMetrics,
  font: Font,
  fontSize: number,
  context: Context,
): number => {
  return (
    ((glyphMetrics.height - glyphMetrics.bearingY) * fontSize) /
      font.head.unitsPerEm +
    glyphStrokeForContext(context) / 2
  );
};

// The point a command ends at, or null for Z.
const endPoint = (command: Command): { x: number; y: number } | null =>
  command.type === 'Z' ? null : { x: command.x, y: command.y };

/**
 * Returns true if the two glyphs' outlines can be blended point by point:
 * they have the same commands, and each segment points roughly the same way
 * in both, within 90°, so that their points correspond.
 *
 * The same commands aren't enough. TeX Gyre Termes Math's `bracketleft`
 * starts at the bottom of the bracket and its `bracketleft.v6` at the top,
 * so the inner edge of the stem goes up in one and down in the other.
 * Blending them pairs the top of one stem with the bottom of the other, and
 * the stem hardly grows. Its `bracketleft.v3` and `bracketleft.v4` start one
 * corner apart, so where one goes left the other goes up.
 */
export const canInterpolate = (
  context: Context,
  glyphID1: number,
  glyphID2: number,
): boolean => {
  const { font } = context.fontData;

  const path1 = font.getGlyph(glyphID1).path;
  const path2 = font.getGlyph(glyphID2).path;

  if (path1.length !== path2.length) {
    return false;
  }

  let previous1: { x: number; y: number } | null = null;
  let previous2: { x: number; y: number } | null = null;
  return path1.every((cmd1, i) => {
    const cmd2 = path2[i];
    if (cmd1.type !== cmd2.type) {
      return false;
    }
    const end1 = endPoint(cmd1);
    const end2 = endPoint(cmd2);
    if (!end1 || !end2) {
      return true;
    }
    let corresponds = true;
    if (previous1 && previous2 && cmd1.type !== 'M') {
      const dx1 = end1.x - previous1.x;
      const dy1 = end1.y - previous1.y;
      const dx2 = end2.x - previous2.x;
      const dy2 = end2.y - previous2.y;
      const stays = (dx1 === 0 && dy1 === 0) || (dx2 === 0 && dy2 === 0);
      // A segment that doesn't move in one glyph can't point the wrong way.
      corresponds = stays || dx1 * dx2 + dy1 * dy2 > 0;
    }
    previous1 = end1;
    previous2 = end2;
    return corresponds;
  });
};

const computeAmount = (
  context: Context,
  thresholdOptions: ThresholdOptions,
  glyphID1: number,
  glyphID2: number,
  box: HBox | VBox,
): number => {
  const { font } = context.fontData;
  const fontSize = fontSizeForContext(context);

  const firstGlyphMetrics = font.getGlyphMetrics(glyphID1);
  const lastGlyphMetrics = font.getGlyphMetrics(glyphID2);

  let amount: number;

  if (thresholdOptions.value === 'sum') {
    const minSum =
      getGlyphHeight(firstGlyphMetrics, font, fontSize, context) +
      getGlyphDepth(firstGlyphMetrics, font, fontSize, context);
    const maxSum =
      getGlyphHeight(lastGlyphMetrics, font, fontSize, context) +
      getGlyphDepth(lastGlyphMetrics, font, fontSize, context);

    const sum = sumTarget(box.height, box.depth, thresholdOptions, context);

    if (sum > maxSum) {
      amount = 1;
    } else if (sum < minSum) {
      amount = 0;
    } else {
      amount = (sum - minSum) / (maxSum - minSum);
    }
  } else {
    const minDepth = getGlyphDepth(firstGlyphMetrics, font, fontSize, context);
    const minHeight = getGlyphHeight(
      firstGlyphMetrics,
      font,
      fontSize,
      context,
    );
    const maxDepth = getGlyphDepth(lastGlyphMetrics, font, fontSize, context);
    const maxHeight = getGlyphHeight(lastGlyphMetrics, font, fontSize, context);

    if (box.height < minHeight && box.depth < minDepth) {
      amount = 0;
    } else if (box.height > maxHeight || box.depth > maxDepth) {
      amount = 1;
    } else {
      amount = Math.max(
        (box.height - minHeight) / (maxHeight - minHeight),
        (box.depth - minDepth) / (maxDepth - minDepth),
      );
    }
  }

  return amount;
};
