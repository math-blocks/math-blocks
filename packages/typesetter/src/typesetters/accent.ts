import * as Editor from '@math-blocks/editor';
import type { Font } from '@math-blocks/opentype';
import type { Mutable } from 'utility-types';

import * as Layout from '../layout';
import { getAdvanceChange } from '../varied-measurements';

import type { Context, Glyph, HBox, VBox } from '../types';
import { RenderMode } from '../enums';

// The character drawn for each accent type.
export const AccentMap: Record<Editor.AccentType, string> = {
  [Editor.AccentType.Grave]: '\u0300',
  [Editor.AccentType.Acute]: '\u0301',
  [Editor.AccentType.Hat]: '\u0302',
  [Editor.AccentType.Tilde]: '\u0303',
  [Editor.AccentType.Bar]: '\u0305',
  [Editor.AccentType.Dot]: '\u0307',
  [Editor.AccentType.DDot]: '\u0308',
  [Editor.AccentType.Vec]: '\u20D7',
};

type VariantRecord = NonNullable<
  ReturnType<Font['math']['variants']['getHorizGlyphConstruction']>
>['mathGlyphVariantRecords'][number];

/**
 * Returns the widest of an accent's size variants that's narrower than
 * `width`, or `glyphID` if none is. Variants are measured at the font's
 * location (see `getAdvanceChange`), so that in a variable font drawn
 * heavier, where accents are wider, a variant isn't picked that's wider than
 * its base.
 */
export const chooseAccentVariant = (
  font: Font,
  glyphID: number,
  variants: readonly VariantRecord[],
  width: number,
  fontSize: number,
): number => {
  let chosen = glyphID;
  for (const { variantGlyph, advanceMeasurement } of variants) {
    const realAdvance =
      (fontSize * (advanceMeasurement + getAdvanceChange(font, variantGlyph))) /
      font.head.unitsPerEm;
    if (Math.floor(realAdvance) < Math.ceil(width)) {
      chosen = variantGlyph;
    }
  }
  return chosen;
};

export const typesetAccent = (
  typesetChild: (index: number, context: Context) => HBox | null,
  node: Editor.types.CharAccent,
  context: Context,
): VBox => {
  const inner = typesetChild(0, { ...context, renderMode: RenderMode.Static });
  if (!inner) {
    throw new Error("Delimited's content should be defined");
  }

  const fontSize = Layout.fontSizeForContext(context);

  const char = AccentMap[node.accent];
  const { font } = context.fontData;
  let glyphID = Layout.lookupGlyphID(char, context);

  let accent: Glyph;
  if (glyphID === null) {
    accent = Layout.makePlaceholderGlyph(char, context, true);
  } else {
    const construction = font.math.variants.getHorizGlyphConstruction(glyphID);

    if (node.children[0].children.length > 1 && construction) {
      glyphID = chooseAccentVariant(
        font,
        glyphID,
        construction.mathGlyphVariantRecords,
        inner.width,
        fontSize,
      );
    }
    accent = Layout.makeGlyph(char, glyphID, context, true);
  }

  const metrics = accent.placeholder ?? font.getGlyphMetrics(accent.glyphID);
  const box = Layout.makeStaticHBox([accent], context) as Mutable<HBox>;

  // TODO: Use the MathTopAccentAttachment table to determine how much to
  // shift the accent.
  if (metrics.advance === 0) {
    box.shift = inner.width;
  } else {
    // center the accent over the inner box
    box.shift = (inner.width - Layout.getWidth(accent)) / 2;
  }

  const width = Layout.getWidth(inner);

  const AccentBaseHeight = Layout.getConstantValue(
    font.math.constants.accentBaseHeight,
    context,
  );

  const kern = Layout.makeKern(
    // bottom of the accent bounding box
    ((metrics.bearingY - metrics.height) * fontSize) / font.head.unitsPerEm -
      // minus the max height of base glyphs that don't need to adjust the accent
      AccentBaseHeight,
  );

  return Layout.makeVBox(width, inner, [kern, box], [], context);
};
