// The matrix environments the parser reads and the printer writes, with the
// delimiters around each one, or null for `matrix`, which has none.  Each one
// prints and parses back to the same delimiters.  Vmatrix's are double bars,
// U+2016.
export const MATRIX_ENVIRONMENTS: ReadonlyMap<
  string,
  readonly [string, string] | null
> = new Map<string, readonly [string, string] | null>([
  ['matrix', null],
  ['pmatrix', ['(', ')']],
  ['bmatrix', ['[', ']']],
  ['Bmatrix', ['{', '}']],
  ['vmatrix', ['|', '|']],
  ['Vmatrix', ['\u2016', '\u2016']],
  // A `{` before the table and no delimiter after it.
  ['cases', ['{', '']],
]);
