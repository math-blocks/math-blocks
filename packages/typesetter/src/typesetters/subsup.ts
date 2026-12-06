import * as Editor from '@math-blocks/editor';
import type { Mutable } from 'utility-types';

import * as Layout from '../layout';
import { MathStyle, RenderMode } from '../enums';

import type { Context, Node, HBox, VBox } from '../types';

const childContextForSubsup = (context: Context): Context => {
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

// N-ary operators, such as ∑, ∏, ∫ and ⋃. TeX typesets them as large
// operators, not characters, so their scripts clear their height and depth.
// They reach typesetSubsup as a plain glyph when, for example, TeX such as
// `\int_0^1` is parsed into a character followed by scripts.
const LARGE_OPERATOR =
  /^[\u220F-\u2211\u222B-\u2233\u22C0-\u22C3\u2A00-\u2A1C]$/u;

const isCharacterGlyph = (node: Node): boolean =>
  node.type === 'Glyph' && !LARGE_OPERATOR.test(node.char ?? '');

/**
 * Whether `node` is a single character's glyph, such as a letter, a digit or a
 * `)`, but not a large operator such as `∫`. An operator's glyph counts too
 * when it's padded with kerns.
 */
const isSingleCharacter = (node: Node): boolean => {
  if (isCharacterGlyph(node)) {
    return true;
  }
  if (node.type === 'HBox' && node.content.type === 'static') {
    const nonKerns = node.content.nodes.filter(
      (child) => child.type !== 'Kern',
    );
    return nonKerns.length === 1 && isCharacterGlyph(nonKerns[0]);
  }
  return false;
};

/**
 * Typesets the scripts of `node`, which attach to `prevLayoutNode`.
 *
 * Scripts clear the base: a superscript sits at least
 * `superscriptBaselineDropMax` below the top of the base, and a subscript at
 * least `subscriptBaselineDropMin` below its bottom, so an ascender pushes a
 * superscript up and a descender pushes a subscript down.
 *
 * In dynamic render mode, which the editor uses, scripts on a single character
 * sit at the font's `superscriptShiftUp` and `subscriptShiftDown` whatever the
 * glyph, as in rule 18a of The TeXbook's Appendix G. That way `a²` and `b²` put
 * the 2 at the same height, and typing a different letter doesn't move the
 * script or change the height of the math. Scripts on any other base, or on a
 * large operator such as `∫`, still clear it.
 */
export const typesetSubsup = (
  typesetChild: (index: number, context: Context) => HBox | null,
  node: Editor.types.CharSubSup,
  context: Context,
  prevLayoutNode?: Node,
  isLargeOperator = false,
): VBox => {
  const childContext = childContextForSubsup(context);
  const subBox: Mutable<HBox> | null = typesetChild(0, childContext);
  const supBox = typesetChild(1, childContext);

  if (!supBox && !subBox) {
    throw new Error('at least one of supBox and subBox must be defined');
  }

  const { font } = context.fontData;

  const width = Math.max(
    supBox ? Layout.getWidth(supBox) : 0,
    subBox ? Layout.getWidth(subBox) : 0,
  );

  if (prevLayoutNode) {
    let italicsCorrection = 0;
    // A placeholder has no italic correction of its own.
    if (prevLayoutNode.type === 'Glyph' && !prevLayoutNode.placeholder) {
      const correction = font.math.glyphInfo.getItalicCorrection(
        prevLayoutNode.glyphID,
      );

      if (correction) {
        const fontSize = Layout.fontSizeForContext(context);
        italicsCorrection =
          (correction.value * fontSize) / font.head.unitsPerEm;
      }
    }

    const upList = [];
    const dnList = [];

    // Whether the scripts sit at the same height on any character, so that
    // typing in the editor doesn't move them.
    const isCharacterBase =
      context.renderMode === RenderMode.Dynamic &&
      !isLargeOperator &&
      isSingleCharacter(prevLayoutNode);

    let supShift = 0;
    let subShift = 0;

    if (supBox) {
      const superscriptBaselineDropMax = Layout.getConstantValue(
        font.math.constants.superscriptBaselineDropMax,
        context,
      );
      const superscriptShiftUp = Layout.getConstantValue(
        font.math.constants.superscriptShiftUp,
        context,
      );

      // A character base doesn't push its superscript up in dynamic mode.
      const minShift = isCharacterBase
        ? superscriptShiftUp
        : Math.max(
            superscriptShiftUp,
            Layout.getHeight(prevLayoutNode) - superscriptBaselineDropMax,
          );
      supShift = minShift - Layout.getDepth(supBox);
    }

    if (subBox) {
      const subscriptBaselineDropMin = Layout.getConstantValue(
        font.math.constants.subscriptBaselineDropMin,
        context,
      );
      const subscriptShiftDown = Layout.getConstantValue(
        font.math.constants.subscriptShiftDown,
        context,
      );

      // A character base doesn't push its subscript down in dynamic mode.
      // Otherwise take the max so that we can satisfy subscriptBaselineDropMin.
      const minShift = isCharacterBase
        ? subscriptShiftDown
        : Math.max(
            subscriptShiftDown,
            Layout.getDepth(prevLayoutNode) + subscriptBaselineDropMin,
          );
      subShift = minShift - Layout.getHeight(subBox);
    }

    if (supBox && subBox) {
      const SubSuperscriptGapMin = Layout.getConstantValue(
        font.math.constants.subSuperscriptGapMin,
        context,
      );

      // The value of subShift is usually negative because the dnList is rendered
      // with the top of the subscript starting at the parent's baseline.
      // TODO: make the gap min less when rendering in dynamic mode.
      const gap = supShift + subShift;
      if (gap < SubSuperscriptGapMin) {
        subShift += SubSuperscriptGapMin - gap;
      }

      const SuperscriptBottomMaxWithSubscript = Layout.getConstantValue(
        font.math.constants.superscriptBottomMaxWithSubscript,
        context,
      );
      if (supShift < SuperscriptBottomMaxWithSubscript) {
        const adjustment = SuperscriptBottomMaxWithSubscript - supShift;
        supShift += adjustment;
        subShift -= adjustment;
      }
    } else if (supBox) {
      // TODO: handle the case where there's only a superscript and it's lower
      // than the SuperscriptBottomMin.
    } else if (subBox) {
      // TODO: handle the case where there's only a subscript and it's higher
      // than the SubscriptTopMax.
    }

    if (supBox) {
      // Positive measurements are from the baseline going up.
      // We subtract the depth of the superscript since the upList renders things
      // starting from their bottom.
      upList.push(Layout.makeKern(supShift));
      upList.push(supBox);
    }

    if (subBox) {
      // Positive measurements are from the baseline going down.
      // We subtract the height of the subscript since the dnList renders things
      // starting from their top.
      dnList.push(Layout.makeKern(subShift));
      subBox.shift = -italicsCorrection;
      dnList.push(subBox);
    }

    const referenceNode = Layout.makeKern(0); // empty reference node
    // The subscript is shifted left by the base's italic correction, so it
    // ends that much sooner. Without this, a subscript wider than the
    // superscript, as in ∫ with a long lower limit, would leave empty space
    // after the scripts as wide as the italic correction.
    const scriptsWidth = Math.max(
      supBox ? Layout.getWidth(supBox) : 0,
      subBox ? Layout.getWidth(subBox) - italicsCorrection : 0,
      0,
    );
    const subsupBox = Layout.makeVBox(
      scriptsWidth,
      referenceNode,
      upList,
      dnList,
      context,
    ) as Mutable<VBox>;

    subsupBox.id = node.id;
    subsupBox.style = node.style;

    return subsupBox;
  }

  // The rest of this function deals with the case when there's no prevLayoutNode.
  // TODO: Figure out how to deduplciate this code with the code above.

  const upList = [];
  const dnList = [];

  const fontSize = Layout.fontSizeForContext(context);
  const childFontSize = Layout.fontSizeForContext(childContext);
  const parenMetrics = font.getGlyphMetrics(font.getGlyphID(')'));
  const overshoot = (font.head.unitsPerEm - parenMetrics.height) / 2;

  if (supBox) {
    const xMetrics = font.getGlyphMetrics(font.getGlyphID('x'));
    const xHeight = (xMetrics.bearingY * fontSize) / font.head.unitsPerEm;

    const maxDepth =
      ((parenMetrics.height - parenMetrics.bearingY + overshoot) *
        childFontSize) /
      font.head.unitsPerEm;

    // Compute shift in baseline of superscript.
    // The baseline is at the same height as the xHeight of the parent.
    let kernSize = -supBox.depth + xHeight;
    if (supBox.depth > maxDepth) {
      // If the superscript's depth is greater that of a row without any non-atom
      // childre, then push the superscript up by whatever the difference is.
      kernSize += supBox.depth - maxDepth;
    }

    upList.push(Layout.makeKern(kernSize));
    upList.push(supBox);
  }

  if (subBox) {
    const xMetrics = font.getGlyphMetrics(font.getGlyphID('x'));
    const xHeight = (xMetrics.bearingY * childFontSize) / font.head.unitsPerEm;

    const maxHeight =
      ((parenMetrics.bearingY + overshoot) * childFontSize) /
      font.head.unitsPerEm;

    // Compute shift in baseline of subscript.
    // The x-height of the subscript is the same as baseline of the character to
    // the left of the subsup.
    let kernSize = -subBox.height + xHeight;
    if (subBox.height > maxHeight) {
      // If the subscript's height is greater that of a row without any non-atom
      // childre, then push the subscript down by whatever the difference is.
      kernSize += subBox.height - maxHeight;
    }

    dnList.push(Layout.makeKern(kernSize));
    dnList.push(subBox);
  }

  const referenceNode = Layout.makeKern(0); // empty reference node
  const subsupBox = Layout.makeVBox(
    width,
    referenceNode,
    upList,
    dnList,
    context,
  ) as Mutable<VBox>;

  subsupBox.id = node.id;
  subsupBox.style = node.style;

  return subsupBox;
};
