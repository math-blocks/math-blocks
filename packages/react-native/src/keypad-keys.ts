import * as Editor from '@math-blocks/editor';

import type { MathEditorHandle } from './math-editor';

/** An icon drawn on a key, for actions that have no character. */
export type KeypadIcon = 'undo' | 'redo' | 'left' | 'right' | 'up' | 'down';

/** A key on the keypad. */
export type KeypadKey = {
  /** What screen readers call the key. */
  readonly name: string;
  /**
   * What the key shows. `tex` is typeset in the math font and drawn with
   * Skia; empty rows, as in `\frac{}{}`, are drawn as placeholders. `text` is
   * drawn as plain text in the system font, for keys such as "‹ out".
   * `icon` is drawn with lines, for the arrows and undo and redo, so that
   * they look alike whatever the fonts.
   */
  readonly label:
    | { readonly tex: string }
    | { readonly text: string }
    | { readonly icon: KeypadIcon };
  /** What pressing the key does to the editor that has the focus. */
  readonly press: (editor: MathEditorHandle) => void;
};

/**
 * A palette's keys in one orientation, row by row. `null` leaves a slot
 * empty, such as to keep related keys in one row.
 */
export type KeypadGrid = {
  /** How many keys in a row. */
  readonly columns: number;
  readonly keys: readonly (KeypadKey | null)[];
};

/** A tab of the keypad: a palette of keys. */
export type KeypadPalette = {
  readonly id: string;
  /** What the tab shows, in the system font. */
  readonly tab: string;
  /** What screen readers call the tab. */
  readonly name: string;
  /**
   * The keys when the screen is taller than it is wide: at most
   * `PORTRAIT_ROWS` rows, usually `PORTRAIT_COLUMNS` keys wide.
   */
  readonly portrait: KeypadGrid;
  /**
   * The same keys, and sometimes a few more, on a phone turned sideways: at
   * most `LANDSCAPE_ROWS` rows, usually about `LANDSCAPE_COLUMNS` keys wide.
   */
  readonly landscape: KeypadGrid;
};

/** The most rows of keys a palette has in each orientation. */
export const PORTRAIT_ROWS = 5;
export const LANDSCAPE_ROWS = 3;

/**
 * How many keys wide the palette part of the keypad is in each orientation:
 * a grid with this many columns has keys as wide as the navigation keys
 * beside it. A grid with more has narrower keys, and one with fewer wider.
 */
export const PORTRAIT_COLUMNS = 5;
export const LANDSCAPE_COLUMNS = 10;

// A key that inserts `text`, showing it typeset from `tex`.
const insert = (text: string, name: string, tex: string = text): KeypadKey => ({
  name,
  label: { tex },
  press: (editor) => editor.insert(text),
});

// A key that runs a command, showing `tex`.
const command = (
  editorCommand: Editor.EditorCommand,
  name: string,
  tex: string,
): KeypadKey => ({
  name,
  label: { tex },
  press: (editor) => editor.run(editorCommand),
});

// A key that applies an action, showing `label`.
const action = (
  editorAction: Editor.Action,
  name: string,
  label: KeypadKey['label'],
): KeypadKey => ({
  name,
  label,
  press: (editor) => editor.apply(editorAction),
});

// A key for a pair of delimiters, shown around an empty slot.
const delimiters = (open: string, close: string, name: string): KeypadKey =>
  insert(open, name, `\\left${open}\\right${close}`);

// A key that inserts a size × size matrix. Its label is text: a typeset
// matrix of placeholders is too tall for a key.
const matrix = (size: 2 | 3, delims: 'brackets' | 'parens'): KeypadKey => {
  const [open, close] = delims === 'brackets' ? ['[', ']'] : ['(', ')'];
  return action(
    { type: 'InsertMatrix', delimiters: delims, rows: size, columns: size },
    `${size}×${size} matrix with ${delims === 'brackets' ? 'brackets' : 'parentheses'}`,
    { text: `${open}${size}×${size}${close}` },
  );
};

// A key that types a trig or hyperbolic function's inverse, such as
// sin⁻¹: the function with a superscript of −1, which the parser reads as
// arcsin. The cursor ends up after the superscript, ready for the argument.
const inverse = (fn: string, name: string): KeypadKey => ({
  name,
  label: { tex: `\\${fn}^{-1}` },
  press: (editor) =>
    editor.apply([
      ...Editor.textToActions(`\\${fn} `),
      { type: 'Superscript' },
      ...Editor.textToActions('-1'),
      { type: 'ExitRow', direction: 'forward' },
    ]),
});

const grid = (
  columns: number,
  keys: readonly (KeypadKey | null)[],
): KeypadGrid => ({ columns, keys });

// Keys that are on more than one palette, or on a palette in one
// orientation and placed differently in the other.
const digit = (n: number): KeypadKey => insert(String(n), String(n));
const [d0, d1, d2, d3, d4, d5, d6, d7, d8, d9] = Array.from(
  { length: 10 },
  (_, n) => digit(n),
);
const fraction = command('insertFraction', 'Fraction', '\\frac{}{}');
const superscript = command('insertSuperscript', 'Superscript', 'a^{}');
const subscript = command('insertSubscript', 'Subscript', 'a_{}');
const sqrt = command('insertSqrt', 'Square root', '\\sqrt{}');
const nthRoot = action({ type: 'Root', index: true }, 'Nth root', {
  tex: '\\sqrt[]{}',
});
const parens = delimiters('(', ')', 'Parentheses');
const abs = delimiters('|', '|', 'Absolute value');
const plus = insert('+', 'Plus');
const minus = insert('−', 'Minus');
const times = insert('×', 'Times');
const divide = insert('÷', 'Divide');
const equals = insert('=', 'Equals');
const point = insert('.', 'Decimal point');
const comma = insert(',', 'Comma');
const x = insert('x', 'x');
const y = insert('y', 'y');
const lessThan = insert('<', 'Less than');
const greaterThan = insert('>', 'Greater than');
const factorial = insert('!', 'Factorial');

const letters = [...'abcdefghijklmnopqrstuvwxyz'].map((letter) =>
  insert(letter, letter),
);

const operators = [
  lessThan,
  insert('≤', 'Less than or equal', '\\le'),
  greaterThan,
  insert('≥', 'Greater than or equal', '\\ge'),
  insert('≠', 'Not equal', '\\ne'),
  insert('≈', 'Approximately equal', '\\approx'),
  insert('±', 'Plus or minus', '\\pm'),
  insert('∓', 'Minus or plus', '\\mp'),
  insert('⋅', 'Dot', '\\cdot'),
  factorial,
  insert('%', 'Percent', '\\%'),
  insert('°', 'Degrees'),
];

const structures = [
  fraction,
  sqrt,
  nthRoot,
  superscript,
  subscript,
  insert('′', 'Prime', 'f′'),
  parens,
  delimiters('[', ']', 'Brackets'),
  delimiters('{', '}', 'Braces'),
  abs,
];

const greek = [
  insert('α', 'alpha', '\\alpha'),
  insert('β', 'beta', '\\beta'),
  insert('γ', 'gamma', '\\gamma'),
  insert('δ', 'delta', '\\delta'),
  insert('ε', 'epsilon', '\\varepsilon'),
  insert('θ', 'theta', '\\theta'),
  insert('λ', 'lambda', '\\lambda'),
  insert('μ', 'mu', '\\mu'),
  insert('π', 'pi', '\\pi'),
  insert('ρ', 'rho', '\\rho'),
  insert('σ', 'sigma', '\\sigma'),
  insert('τ', 'tau', '\\tau'),
  insert('φ', 'phi', '\\phi'),
  insert('ω', 'omega', '\\omega'),
  insert('Γ', 'Capital gamma', '\\Gamma'),
  insert('Δ', 'Capital delta', '\\Delta'),
  insert('Θ', 'Capital theta', '\\Theta'),
  insert('Π', 'Capital pi', '\\Pi'),
  insert('Σ', 'Capital sigma', '\\Sigma'),
  insert('Ω', 'Capital omega', '\\Omega'),
];

// The trig functions, and the letters angles are named with, which would
// otherwise mean a trip to the Greek tab for every θ.
const fn = (name: string, spoken: string): KeypadKey =>
  insert(`\\${name} `, spoken, `\\${name}`);
const [sin, cos, tan, csc, sec, cot] = [
  fn('sin', 'sine'),
  fn('cos', 'cosine'),
  fn('tan', 'tangent'),
  fn('csc', 'cosecant'),
  fn('sec', 'secant'),
  fn('cot', 'cotangent'),
];
const [arcsin, arccos, arctan] = [
  inverse('sin', 'inverse sine'),
  inverse('cos', 'inverse cosine'),
  inverse('tan', 'inverse tangent'),
];
const [sinh, cosh, tanh] = [
  fn('sinh', 'hyperbolic sine'),
  fn('cosh', 'hyperbolic cosine'),
  fn('tanh', 'hyperbolic tangent'),
];
const theta = insert('θ', 'theta', '\\theta');
const pi = insert('π', 'pi', '\\pi');
const phi = insert('φ', 'phi', '\\phi');
const alpha = insert('α', 'alpha', '\\alpha');
const beta = insert('β', 'beta', '\\beta');
const degrees = insert('°', 'Degrees');

const calculus = [
  insert('\\log ', 'log', '\\log'),
  insert('\\ln ', 'natural log', '\\ln'),
  // lim with the cursor in its lower limit, as typing `\lim ` does.
  insert('\\lim ', 'Limit', '\\lim'),
  insert('e', 'e'),
  insert('∞', 'Infinity', '\\infty'),
  insert('∑', 'Sum', '\\sum'),
  insert('∏', 'Product', '\\prod'),
  insert('∫', 'Integral', '\\int'),
  insert('∬', 'Double integral', '\\iint'),
  insert('∮', 'Contour integral'),
  insert('∂', 'Partial derivative', '\\partial'),
  insert('∇', 'Nabla', '\\nabla'),
  insert('′', 'Prime', 'f′'),
  insert('″', 'Double prime', 'f″'),
];

const matrices = [
  matrix(2, 'brackets'),
  matrix(2, 'parens'),
  matrix(3, 'brackets'),
  matrix(3, 'parens'),
  action({ type: 'AddRow', side: 'above' }, 'Add row above', {
    text: '+row↑',
  }),
  action({ type: 'AddRow', side: 'below' }, 'Add row below', {
    text: '+row↓',
  }),
  action({ type: 'AddColumn', side: 'left' }, 'Add column left', {
    text: '+col←',
  }),
  action({ type: 'AddColumn', side: 'right' }, 'Add column right', {
    text: '+col→',
  }),
  action({ type: 'DeleteRow' }, 'Delete row', { text: '−row' }),
  action({ type: 'DeleteColumn' }, 'Delete column', { text: '−col' }),
];

/**
 * The keypad's tabs. The first, numbers and arithmetic, is the one shown
 * first.
 */
export const PALETTES: readonly KeypadPalette[] = [
  {
    id: 'numbers',
    tab: '123',
    name: 'Numbers',
    // Laid out like a calculator: letters on the left, digits in the
    // middle, operators on the right, and structures along the bottom.
    // prettier-ignore
    portrait: grid(5, [
      x, d7, d8, d9, divide,
      y, d4, d5, d6, times,
      pi, d1, d2, d3, minus,
      parens, d0, point, comma, plus,
      fraction, superscript, sqrt, abs, equals,
    ]),
    // The digits in one row, as on a laptop's keyboard, which leaves room
    // for a few keys from the other tabs.
    // prettier-ignore
    landscape: grid(10, [
      d1, d2, d3, d4, d5, d6, d7, d8, d9, d0,
      x, y, pi, parens, abs, fraction, superscript, subscript, sqrt, nthRoot,
      plus, minus, times, divide, equals, lessThan, greaterThan, point, comma, factorial,
    ]),
  },
  {
    id: 'letters',
    tab: 'abc',
    name: 'Letters',
    // More to a row than other palettes, with narrower keys.
    portrait: grid(6, letters),
    landscape: grid(9, letters),
  },
  {
    id: 'operators',
    tab: '≤ ≠',
    name: 'Operators',
    portrait: grid(5, operators),
    landscape: grid(6, operators),
  },
  {
    id: 'structures',
    tab: 'x² √',
    name: 'Structures',
    portrait: grid(5, structures),
    landscape: grid(5, structures),
  },
  {
    id: 'greek',
    tab: 'αβγ',
    name: 'Greek letters',
    portrait: grid(5, greek),
    landscape: grid(10, greek),
  },
  {
    id: 'trig',
    tab: 'sin θ',
    name: 'Trigonometry',
    // With the structures trig needs most, for sin²θ or √3/2.
    // prettier-ignore
    portrait: grid(5, [
      sin, cos, tan, theta, pi,
      csc, sec, cot, phi, degrees,
      arcsin, arccos, arctan, alpha, beta,
      sinh, cosh, tanh, null, null,
      superscript, fraction, parens, sqrt, null,
    ]),
    // prettier-ignore
    landscape: grid(8, [
      sin, cos, tan, csc, sec, cot, theta, pi,
      arcsin, arccos, arctan, sinh, cosh, tanh, phi, degrees,
      superscript, fraction, parens, sqrt, alpha, beta,
    ]),
  },
  {
    id: 'calculus',
    tab: '∫ ∑',
    name: 'Calculus',
    portrait: grid(5, calculus),
    landscape: grid(7, calculus),
  },
  {
    id: 'matrices',
    tab: '[ ⋮ ]',
    name: 'Matrices',
    portrait: grid(5, matrices),
    landscape: grid(5, matrices),
  },
];

const run = (
  editorCommand: Editor.EditorCommand,
  name: string,
  label: KeypadKey['label'],
): KeypadKey => ({
  name,
  label,
  press: (editor) => editor.run(editorCommand),
});

/**
 * The keys beside every palette, which edit and move the cursor rather than
 * type math. Phones have no arrow keys, and React Native's TextInput
 * doesn't report a hardware keyboard's, so these are the way to move the
 * cursor other than tapping the math. The keypad places them, and adds a
 * key that hides it.
 */
export const NAVIGATION_KEYS = {
  delete: run('deleteBackward', 'Delete', { text: '⌫' }),
  undo: run('undo', 'Undo', { icon: 'undo' }),
  redo: run('redo', 'Redo', { icon: 'redo' }),
  // Out of the fraction, superscript or matrix cell the cursor is in, to
  // just before it.
  exitBackward: run('exitRowBackward', 'Move out, backward', {
    text: '‹ out',
  }),
  // To just after it.
  exitForward: run('exitRowForward', 'Move out, forward', { text: 'out ›' }),
  left: run('moveLeft', 'Move left', { icon: 'left' }),
  right: run('moveRight', 'Move right', { icon: 'right' }),
  // Between a numerator and its denominator, and between matrix rows.
  up: run('moveUp', 'Move up', { icon: 'up' }),
  down: run('moveDown', 'Move down', { icon: 'down' }),
} as const satisfies Record<string, KeypadKey>;
