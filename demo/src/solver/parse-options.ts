import type * as Editor from '@math-blocks/editor';

/**
 * How the Solver page reads what's typed, which the Settings panel controls.
 * What a letter means depends on the problem: `f(x)` is a function in
 * `f(x) = x^2` but a product in `a(b + c)`, and `e` is Euler's number in
 * `y = e^x` but a variable in `e^2 - 5e + 6 = 0`.
 */
export type SolverSettings = {
  // The letters that are functions when parentheses follow them.
  readonly functions: readonly string[];
  // Whether `e` is Euler's number instead of a variable.
  readonly eIsConstant: boolean;
};

export const DEFAULT_SETTINGS: SolverSettings = {
  functions: ['f', 'g', 'h'],
  eIsConstant: true,
};

export const toParseOptions = (
  settings: SolverSettings,
): Editor.ParseOptions => ({
  functions: settings.functions,
  constants: settings.eIsConstant ? ['e'] : [],
});

// Whether two settings read every problem the same way.
export const sameSettings = (a: SolverSettings, b: SolverSettings): boolean =>
  a.eIsConstant === b.eIsConstant &&
  a.functions.length === b.functions.length &&
  a.functions.every((name) => b.functions.includes(name));

/**
 * The function letters typed in the Settings panel, e.g. `f, g h`: each
 * letter once, in the order typed. Anything that isn't a single letter is
 * left out.
 */
export const parseFunctionNames = (text: string): string[] => [
  ...new Set(text.split(/[\s,]+/).filter((name) => /^\p{L}$/u.test(name))),
];
