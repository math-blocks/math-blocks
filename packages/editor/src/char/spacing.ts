// Unicode spacing code points that a row can hold as chars, for explicit
// space between atoms, such as the thin space in `\int f(x)\,dx`. They don't
// change the meaning of the math, so the editor's parser skips them.

export const NO_BREAK_SPACE = ' ';

/**
 * The width of each fixed-width space, in em at the current font size. The
 * no-break space isn't here, because its width is the font's space.
 *
 * The typesetter and the MathML output both read this table, so the space a
 * char takes up and the width a screen reader is given stay the same.
 */
export const SPACE_WIDTHS: Readonly<Record<string, number>> = {
  ' ': 1 / 24, // hair space
  ' ': 3 / 18, // thin space, TeX's \, (3mu)
  ' ': 4 / 18, // medium mathematical space, TeX's \: (4mu)
  ' ': 1 / 3, // three-per-em space
  ' ': 1 / 4, // four-per-em space
  ' ': 1 / 6, // six-per-em space
  ' ': 1 / 2, // en space, TeX's \enspace
  ' ': 1, // em space, TeX's \quad
};

/**
 * Whether `char` is one of the spacing code points a row can hold.
 */
export const isSpace = (char: string): boolean =>
  char === NO_BREAK_SPACE || char in SPACE_WIDTHS;
