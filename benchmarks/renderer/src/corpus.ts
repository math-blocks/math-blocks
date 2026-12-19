// The expressions every renderer is timed on. Change them only together with
// the results they're compared against: results from different expressions
// can't be compared.

const POLYNOMIAL = Array.from({ length: 23 }, (_, i) => `x^{${23 - i}}`)
  .concat('1')
  .join('+');

/** [name, TeX] pairs, from small to large. */
export const CORPUS: readonly (readonly [string, string])[] = [
  ['simple', 'x^2+1'],
  ['quadratic', 'x=\\frac{-b\\pm\\sqrt{b^2-4ac}}{2a}'],
  ['nested-frac', '\\frac{1}{1+\\frac{1}{1+\\frac{1}{1+\\frac{1}{x}}}}'],
  [
    'tall-delims',
    '\\left(\\frac{\\frac{a+b}{c}}{d}\\right)+\\left[\\frac{x}{y}\\right]',
  ],
  ['radical-index', '\\sqrt[3]{x+1}+\\sqrt[n]{\\frac{a}{b}}'],
  ['matrix', '\\begin{pmatrix}a&b\\\\c&d\\end{pmatrix}'],
  [
    'matrix-frac',
    '\\begin{bmatrix}\\frac{1}{2}&0\\\\0&\\frac{3}{4}\\end{bmatrix}',
  ],
  ['sum-limits', '\\sum_{i=0}^{n}i^2'],
  ['integral', '\\int_0^1x^2dx'],
  ['accents', '\\hat{a}+\\bar{b}+\\tilde{c}+\\vec{v}+\\dot{x}+\\ddot{y}'],
  ['long (24 terms)', POLYNOMIAL],
];

/** A page of 100 expressions, cycling through the corpus. */
export const PAGE: readonly string[] = Array.from(
  { length: 100 },
  (_, i) => CORPUS[i % CORPUS.length][1],
);

/** The single expression timed on a fresh page. */
export const SINGLE: string = CORPUS[1][1];

/** The edit test changes i^2 to i^3 in this expression, and back. */
export const EDIT: readonly [string, string] = [
  '\\sum_{i=0}^{n}i^2+\\frac{n(n+1)}{2}',
  '\\sum_{i=0}^{n}i^3+\\frac{n(n+1)}{2}',
];
