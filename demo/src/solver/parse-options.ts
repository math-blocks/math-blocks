import type * as Editor from '@math-blocks/editor';

/**
 * How the Solver page reads what's typed: `f`, `g` and `h` followed by
 * parentheses are functions, as in `f(x) = x^2`, and `e` is Euler's number.
 */
export const PARSE_OPTIONS: Editor.ParseOptions = {
  functions: ['f', 'g', 'h'],
  constants: ['e'],
};
