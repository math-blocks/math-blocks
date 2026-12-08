import * as Editor from '@math-blocks/editor';
import type { Mutable } from 'utility-types';

import * as Layout from '../layout';

import type { Context, Glyph, HBox } from '../types';

// The width of a no-break space, in em, when the font has no space glyph.
const FALLBACK_SPACE_WIDTH = 1 / 4;

// The width of a no-break space, in em: the advance of the font's space.
const getFontSpaceWidth = (context: Context): number => {
  const { font } = context.fontData;
  try {
    const { advance } = font.getGlyphMetrics(font.getGlyphID(' '));
    return advance / font.head.unitsPerEm;
  } catch {
    return FALLBACK_SPACE_WIDTH;
  }
};

/**
 * Typesets a Unicode spacing char, such as U+2009 thin space, as a box with
 * nothing in it, of the char's width at the current font size, the way TeX
 * draws `\,`. The width doesn't come from the font, which may not have the
 * char or may give it another width. The box takes the node's id and style,
 * so the cursor can move over it and a cancel strike can cross it.
 */
export const typesetSpace = (
  node: Editor.types.CharAtom,
  context: Context,
): HBox => {
  const width =
    Editor.spacing.SPACE_WIDTHS[node.value] ?? getFontSpaceWidth(context);
  const kern = Layout.makeKern(width * Layout.fontSizeForContext(context));
  const box = Layout.makeStaticHBox([kern], context) as Mutable<HBox>;
  box.id = node.id;
  box.style = node.style;
  return box;
};

/**
 * Returns the math-italic character the typesetter draws for a Latin
 * lowercase letter a-z.
 */
export const getMathItalicChar = (char: string): string => {
  // 0x1D455 doesn't exist in the unicode standard, so we use 0x210E which
  // is the Planck constant symbol.
  // TODO: Handle other characters that are missing the from the mathematical
  // alphanumeric symbols block.  The missing symbols can be found in the
  // letter-like symbols block.  See https://www.unicode.org/charts/PDF/U2100.pdf.
  if (char === 'h') {
    return '\u210E';
  }
  const offset = char.charCodeAt(0) - 'a'.charCodeAt(0);
  return String.fromCodePoint(0x1d44e + offset);
};

export const typesetAtom = (
  node: Editor.types.CharAtom,
  context: Context,
): Glyph => {
  let glyph: Mutable<Glyph>;

  // Convert individual glyphs to italic glyphs if they exist in the
  // current font.
  if (/[a-z]/.test(node.value) && !context.operator) {
    const char = context.macro ? node.value : getMathItalicChar(node.value);
    glyph = Layout.makeGlyphForChar(char, context);
  } else {
    glyph = Layout.makeGlyphForChar(node.value, context);
  }

  glyph.id = node.id;
  glyph.style = node.style;
  glyph.pending = node.pending;
  return glyph;
};

/**
 * Typesets an operator name, such as sin, as one upright word. The box takes
 * the node's id and style, so the cursor moves over the whole word at once.
 */
export const typesetOperatorName = (
  node: Editor.types.CharOperatorName | Editor.types.CharAtom,
  context: Context,
): HBox => {
  const glyphs = [...node.value].map((letter) =>
    Layout.makeGlyphForChar(letter, context),
  );
  const box = Layout.makeStaticHBox(glyphs, context) as Mutable<HBox>;
  box.id = node.id;
  box.style = node.style;
  return box;
};
