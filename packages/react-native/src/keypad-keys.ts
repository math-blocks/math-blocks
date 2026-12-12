import type * as Editor from '@math-blocks/editor';

import type { MathEditorHandle } from './math-editor';

/** A key on the keypad. */
export type KeypadKey = {
  /** What screen readers call the key. */
  readonly name: string;
  /**
   * What the key shows. `tex` is typeset in the math font and drawn with
   * Skia; empty rows, as in `\frac{}{}`, are drawn as placeholders. `text` is
   * drawn as plain text in the system font, for keys such as arrows.
   */
  readonly label: { readonly tex: string } | { readonly text: string };
  /** What pressing the key does to the editor that has the focus. */
  readonly press: (editor: MathEditorHandle) => void;
};

/** A tab of the keypad: a palette of keys. */
export type KeypadPalette = {
  readonly id: string;
  /** What the tab shows, in the system font. */
  readonly tab: string;
  /** What screen readers call the tab. */
  readonly name: string;
  readonly keys: readonly KeypadKey[];
  /** How many keys in a row. Defaults to `PALETTE_COLUMNS`. */
  readonly columns?: number;
};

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

/**
 * The keypad's tabs. The first, numbers and arithmetic, is the one shown
 * first. Each palette fills at most `PALETTE_ROWS` rows of `columns` keys,
 * so that every tab is the same height.
 */
export const PALETTES: readonly KeypadPalette[] = [
  {
    id: 'numbers',
    tab: '123',
    name: 'Numbers',
    // Laid out like a calculator: digits in the middle, operators on the
    // right.
    keys: [
      insert('x', 'x'),
      insert('y', 'y'),
      insert('7', '7'),
      insert('8', '8'),
      insert('9', '9'),
      insert('÷', 'Divide'),

      delimiters('(', ')', 'Parentheses'),
      insert('π', 'Pi', '\\pi'),
      insert('4', '4'),
      insert('5', '5'),
      insert('6', '6'),
      insert('×', 'Times'),

      command('insertFraction', 'Fraction', '\\frac{}{}'),
      command('insertSuperscript', 'Superscript', 'a^{}'),
      insert('1', '1'),
      insert('2', '2'),
      insert('3', '3'),
      insert('−', 'Minus'),

      command('insertSqrt', 'Square root', '\\sqrt{}'),
      insert('=', 'Equals'),
      insert('0', '0'),
      insert('.', 'Decimal point'),
      insert(',', 'Comma'),
      insert('+', 'Plus'),
    ],
  },
  {
    id: 'letters',
    tab: 'abc',
    name: 'Letters',
    // 26 letters in 4 rows: 7 to a row, with narrower keys.
    columns: 7,
    keys: [...'abcdefghijklmnopqrstuvwxyz'].map((letter) =>
      insert(letter, letter),
    ),
  },
  {
    id: 'operators',
    tab: '≤ ≠',
    name: 'Operators',
    keys: [
      insert('<', 'Less than'),
      insert('≤', 'Less than or equal', '\\le'),
      insert('>', 'Greater than'),
      insert('≥', 'Greater than or equal', '\\ge'),
      insert('≠', 'Not equal', '\\ne'),
      insert('≈', 'Approximately equal', '\\approx'),
      insert('±', 'Plus or minus', '\\pm'),
      insert('∓', 'Minus or plus', '\\mp'),
      insert('⋅', 'Dot', '\\cdot'),
      insert('!', 'Factorial'),
      insert('%', 'Percent', '\\%'),
      insert('°', 'Degrees'),
    ],
  },
  {
    id: 'structures',
    tab: 'x² √',
    name: 'Structures',
    keys: [
      command('insertFraction', 'Fraction', '\\frac{}{}'),
      command('insertSqrt', 'Square root', '\\sqrt{}'),
      action({ type: 'Root', index: true }, 'Nth root', {
        tex: '\\sqrt[]{}',
      }),
      command('insertSuperscript', 'Superscript', 'a^{}'),
      command('insertSubscript', 'Subscript', 'a_{}'),
      insert('′', 'Prime', 'f′'),
      delimiters('(', ')', 'Parentheses'),
      delimiters('[', ']', 'Brackets'),
      delimiters('{', '}', 'Braces'),
      delimiters('|', '|', 'Absolute value'),
    ],
  },
  {
    id: 'greek',
    tab: 'αβγ',
    name: 'Greek letters',
    keys: [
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
    ],
  },
  {
    id: 'calculus',
    tab: '∫ ∑',
    name: 'Functions and calculus',
    keys: [
      insert('\\sin ', 'sine', '\\sin'),
      insert('\\cos ', 'cosine', '\\cos'),
      insert('\\tan ', 'tangent', '\\tan'),
      insert('\\log ', 'log', '\\log'),
      insert('\\ln ', 'natural log', '\\ln'),
      // lim with the cursor in its lower limit, as typing `\lim ` does.
      insert('\\lim ', 'Limit', '\\lim'),
      insert('∑', 'Sum', '\\sum'),
      insert('∏', 'Product', '\\prod'),
      insert('∫', 'Integral', '\\int'),
      insert('∬', 'Double integral', '\\iint'),
      insert('∮', 'Contour integral'),
      insert('∂', 'Partial derivative', '\\partial'),
      insert('∇', 'Nabla', '\\nabla'),
      insert('∞', 'Infinity', '\\infty'),
      insert('′', 'Prime', 'f′'),
      insert('″', 'Double prime', 'f″'),
    ],
  },
  {
    id: 'matrices',
    tab: '[ ⋮ ]',
    name: 'Matrices',
    keys: [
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
    ],
  },
];

export const PALETTE_COLUMNS = 6;
export const PALETTE_ROWS = 4;

const run = (
  editorCommand: Editor.EditorCommand,
  name: string,
  text: string,
): KeypadKey => ({
  name,
  label: { text },
  press: (editor) => editor.run(editorCommand),
});

/**
 * The keys right of every palette, top to bottom: delete, the previous and
 * next slot, and a key that hides the keypad, which the keypad handles
 * itself.
 */
export const SIDE_KEYS: readonly KeypadKey[] = [
  run('deleteBackward', 'Delete', '⌫'),
  // Visit each row in turn, like moving by word in a text field: to the
  // start (or end) of the row the cursor is in, then of the row before (or
  // after) it, such as a fraction's numerator or a matrix's next cell.
  run('moveByRowBackward', 'Previous slot', '⇤'),
  run('moveByRowForward', 'Next slot', '⇥'),
];

/**
 * The navigation keys under every palette: out of the
 * current row backward, the arrows, and out of the current row forward.
 * Phones have no arrow keys, and React Native's TextInput doesn't report a
 * hardware keyboard's, so these are the way to move the cursor other than
 * tapping the math.
 */
export const NAVIGATION_KEYS: readonly KeypadKey[] = [
  // Out of the fraction, superscript or matrix cell the cursor is in, to
  // just before it.
  run('exitRowBackward', 'Move out, backward', '‹ out'),
  run('moveLeft', 'Move left', '←'),
  // Between a numerator and its denominator, and between matrix rows.
  run('moveUp', 'Move up', '↑'),
  run('moveDown', 'Move down', '↓'),
  run('moveRight', 'Move right', '→'),
  // Out of the fraction, superscript or matrix cell the cursor is in, to
  // just after it.
  run('exitRowForward', 'Move out, forward', 'out ›'),
];
