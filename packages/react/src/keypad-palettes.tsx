// The keys and palettes of MathKeypad: the types an app uses to give the
// keypad keys of its own, helpers that make keys, and the ready-made palettes.
import * as React from 'react';

import * as Editor from '@math-blocks/editor';
import * as Typesetter from '@math-blocks/typesetter';
import { FontDataContext } from '@math-blocks/react-common';

import styles from './keypad.module.css';

import type { MathEditorHandle } from './editor-handle';
import MathView from './math-view';
import * as Icons from './keypad-icons';

/**
 * A key on `MathKeypad`. Make one with the helpers in `KeypadKeys`, or
 * write your own.
 */
export type KeypadKey = {
  /** The key's accessible name, also shown as its tooltip. */
  readonly name: string;
  /**
   * What the key shows. A string is drawn in the math font from
   * `FontDataContext`, like the math in the editor. An element, such as an
   * icon, is drawn as it is.
   */
  readonly label: string | React.ReactElement;
  /** What pressing the key does to the editor it types into. */
  readonly press: (editor: MathEditorHandle) => void;
};

/** A group of keys in a palette, drawn as a grid. */
export type KeypadSection = {
  /** Shown above the section's keys when a palette has more than one. */
  readonly label?: string;
  readonly keys: readonly KeypadKey[];
  /** How many keys in a row. Defaults to 5. */
  readonly columns?: number;
  /** Whether the section ends with a picker for any color. */
  readonly colorPicker?: boolean;
};

/** A tab of `MathKeypad`: a palette of keys. */
export type KeypadPalette = {
  readonly id: string;
  /** The tab's accessible name and tooltip, and the palette's title. */
  readonly name: string;
  /** Shown beside the title. */
  readonly hint?: string;
  /** What the tab shows: a string in the math font, or an element. */
  readonly icon: string | React.ReactElement;
  readonly sections: readonly KeypadSection[];
};

/**
 * Draws `text` in the math font from FontDataContext, so that the keys match
 * the math in the editor. Without a font, it falls back to text in a math font
 * the system may have.
 */
export const MathLabel = ({
  text,
}: {
  readonly text: string;
}): React.ReactElement => {
  const fontData = React.useContext(FontDataContext);
  const row = React.useMemo(
    () => Editor.builders.row([...text].map((c) => Editor.builders.char(c))),
    [text],
  );
  // A character whose glyph group isn't loaded would be drawn as a
  // placeholder box, so the label falls back to text instead.
  const [missing, setMissing] = React.useState(false);
  const onMissingGlyph = React.useCallback(() => setMissing(true), []);
  if (!fontData.font || missing) {
    return <span className={styles.glyph}>{text}</span>;
  }
  return (
    <MathView
      math={row}
      fontSize={26}
      mathStyle={Typesetter.MathStyle.Text}
      selectable={false}
      aria-hidden={true}
      onMissingGlyph={onMissingGlyph}
    />
  );
};

// An 𝑥 in the math font, crossed out for cancel or uncancel.
const CancelLabel = ({
  undo,
}: {
  readonly undo?: boolean;
}): React.ReactElement => (
  <span className={styles.cancel}>
    <MathLabel text="x" />
    <Icons.CancelOverlay undo={undo} />
  </span>
);

// A key that inserts `char`, showing `label` (`char` by default).
const symbol = (
  char: string,
  name: string,
  label: string = char,
): KeypadKey => ({
  name,
  label,
  press: (editor) => editor.insert(char),
});

// A key for a pair of delimiters, shown around an empty slot.
const delimiters = (open: string, close: string, name: string): KeypadKey => ({
  name,
  label: (
    <span className={styles.delimiters}>
      <MathLabel text={open} />
      <span className={styles.slot} />
      <MathLabel text={close} />
    </span>
  ),
  press: (editor) => editor.insert(open),
});

const icon = (
  name: string,
  label: React.ReactElement,
  press: KeypadKey['press'],
): KeypadKey => ({ name, label, press });

// A key that colors the selection, or removes its color for `null`.
const swatch = (name: string, color: string | null): KeypadKey => ({
  name,
  label: (
    <span
      className={styles.swatch}
      style={color === null ? undefined : { background: color }}
    />
  ),
  press: (editor) => editor.apply({ type: 'Color', color }),
});

const insertMatrix = (
  size: 2 | 3,
  delims: 'brackets' | 'parens',
  name: string,
): KeypadKey =>
  icon(name, <Icons.InsertMatrixIcon size={size} delimiters={delims} />, (e) =>
    e.apply({
      type: 'InsertMatrix',
      delimiters: delims,
      rows: size,
      columns: size,
    }),
  );

/**
 * Keys for `MathKeypad`'s palettes. `insert` and `command` make keys of your
 * own; the rest are ready-made.
 */
export const KeypadKeys = {
  /** A key that types `text`, showing `label` (`text` by default). */
  insert: symbol,
  /** A key that runs one of the editor's commands. */
  command: (
    editorCommand: Editor.EditorCommand,
    name: string,
    label: string | React.ReactElement,
  ): KeypadKey => ({ name, label, press: (e) => e.run(editorCommand) }),
  fraction: icon('Fraction', <Icons.FractionIcon />, (e) =>
    e.run('insertFraction'),
  ),
  squareRoot: icon('Square root', <Icons.SqrtIcon />, (e) =>
    e.run('insertSqrt'),
  ),
  nthRoot: icon('Nth root', <Icons.NthRootIcon />, (e) =>
    e.apply({ type: 'Root', index: true }),
  ),
  superscript: icon('Superscript', <Icons.SuperscriptIcon />, (e) =>
    e.run('insertSuperscript'),
  ),
  subscript: icon('Subscript', <Icons.SubscriptIcon />, (e) =>
    e.run('insertSubscript'),
  ),
  parentheses: delimiters('(', ')', 'Parentheses'),
  brackets: delimiters('[', ']', 'Brackets'),
  braces: delimiters('{', '}', 'Braces'),
  absoluteValue: delimiters('|', '|', 'Absolute value'),
  backspace: icon('Backspace', <Icons.BackspaceIcon />, (e) =>
    e.run('deleteBackward'),
  ),
  left: icon('Left', <Icons.ArrowLeftIcon />, (e) => e.run('moveLeft')),
  right: icon('Right', <Icons.ArrowRightIcon />, (e) => e.run('moveRight')),
} as const;

/**
 * A palette for solving equations: digits, x and y, + − × ÷, equals,
 * fractions, exponents, parentheses, square roots, the arrow keys and
 * Backspace. Pass it alone, `palettes={[ALGEBRA_KEYPAD_PALETTE]}`, for a
 * keypad with no tabs, or with other palettes.
 */
export const ALGEBRA_KEYPAD_PALETTE: KeypadPalette = {
  id: 'algebra',
  name: 'Algebra',
  hint: 'Numbers and equations',
  icon: 'x',
  sections: [
    {
      keys: [
        symbol('7', '7'),
        symbol('8', '8'),
        symbol('9', '9'),
        symbol('÷', 'Divide'),
        KeypadKeys.fraction,
        symbol('4', '4'),
        symbol('5', '5'),
        symbol('6', '6'),
        // A cross rather than a dot, which would look like the decimal
        // point.
        symbol('×', 'Times'),
        KeypadKeys.superscript,
        symbol('1', '1'),
        symbol('2', '2'),
        symbol('3', '3'),
        symbol('−', 'Minus'),
        KeypadKeys.parentheses,
        symbol('0', '0'),
        symbol('.', 'Decimal point'),
        symbol('=', 'Equals'),
        symbol('+', 'Plus'),
        KeypadKeys.squareRoot,
        symbol('x', 'x'),
        symbol('y', 'y'),
        KeypadKeys.left,
        KeypadKeys.right,
        KeypadKeys.backspace,
      ],
    },
  ],
};

/**
 * The palettes `MathKeypad` shows by default: operators, structures such as
 * fractions and roots, Greek letters, calculus, matrices, and style (color
 * and cancel).
 */
export const DEFAULT_KEYPAD_PALETTES: readonly KeypadPalette[] = [
  {
    id: 'operators',
    name: 'Operators',
    hint: 'Relations and arithmetic',
    icon: <Icons.OperatorsIcon />,
    sections: [
      {
        keys: [
          symbol('+', 'Plus'),
          symbol('−', 'Minus'),
          symbol('×', 'Times'),
          symbol('÷', 'Divide'),
          symbol('⋅', 'Dot'),
          symbol('±', 'Plus or minus'),
          symbol('∓', 'Minus or plus'),
          symbol('=', 'Equals'),
          symbol('≠', 'Not equal'),
          symbol('≈', 'Approximately equal'),
          symbol('<', 'Less than'),
          symbol('≤', 'Less than or equal'),
          symbol('>', 'Greater than'),
          symbol('≥', 'Greater than or equal'),
        ],
      },
    ],
  },
  {
    id: 'structures',
    name: 'Structures',
    hint: 'Templates with slots',
    icon: <Icons.StructuresIcon />,
    sections: [
      {
        keys: [
          KeypadKeys.fraction,
          KeypadKeys.squareRoot,
          KeypadKeys.nthRoot,
          KeypadKeys.superscript,
          KeypadKeys.subscript,
          KeypadKeys.parentheses,
          KeypadKeys.brackets,
          KeypadKeys.braces,
          KeypadKeys.absoluteValue,
          symbol('′', 'Prime', 'f′'),
        ],
      },
    ],
  },
  {
    id: 'greek',
    name: 'Greek letters',
    hint: 'Lowercase and capitals',
    icon: 'α',
    sections: [
      {
        keys: [
          symbol('α', 'alpha'),
          symbol('β', 'beta'),
          symbol('γ', 'gamma'),
          symbol('δ', 'delta'),
          symbol('ε', 'epsilon'),
          symbol('θ', 'theta'),
          symbol('λ', 'lambda'),
          symbol('μ', 'mu'),
          symbol('π', 'pi'),
          symbol('ρ', 'rho'),
          symbol('σ', 'sigma'),
          symbol('τ', 'tau'),
          symbol('φ', 'phi'),
          symbol('ω', 'omega'),
          symbol('Γ', 'Gamma'),
          symbol('Δ', 'Delta'),
          symbol('Θ', 'Theta'),
          symbol('Π', 'Pi'),
          symbol('Σ', 'Sigma'),
          symbol('Ω', 'Omega'),
        ],
      },
    ],
  },
  {
    id: 'calculus',
    name: 'Calculus',
    hint: 'Big operators and limits',
    icon: '∫',
    sections: [
      {
        keys: [
          symbol('∑', 'Sum'),
          symbol('∏', 'Product'),
          symbol('∫', 'Integral'),
          symbol('∬', 'Double integral'),
          symbol('∮', 'Contour integral'),
          symbol('∂', 'Partial derivative'),
          symbol('∇', 'Nabla'),
          symbol('∞', 'Infinity'),
          symbol('′', 'Prime'),
          symbol('″', 'Double prime'),
          {
            name: 'Limit',
            label: 'lim',
            // lim with the cursor in its lower limit, as typing `\lim ` does.
            press: (e) => e.apply(Editor.textToActions('\\lim ')),
          },
        ],
      },
    ],
  },
  {
    id: 'matrices',
    name: 'Matrices',
    hint: 'Next to the cursor',
    icon: <Icons.MatricesIcon />,
    sections: [
      {
        label: 'Insert',
        keys: [
          insertMatrix(2, 'brackets', 'Insert 2×2 matrix with brackets'),
          insertMatrix(2, 'parens', 'Insert 2×2 matrix with parentheses'),
          insertMatrix(3, 'brackets', 'Insert 3×3 matrix with brackets'),
          insertMatrix(3, 'parens', 'Insert 3×3 matrix with parentheses'),
        ],
      },
      {
        label: 'Rows',
        keys: [
          icon('Add row above', <Icons.AddRowAboveIcon />, (e) =>
            e.apply({ type: 'AddRow', side: 'above' }),
          ),
          icon('Add row below', <Icons.AddRowBelowIcon />, (e) =>
            e.apply({ type: 'AddRow', side: 'below' }),
          ),
          icon('Delete row', <Icons.DeleteRowIcon />, (e) =>
            e.apply({ type: 'DeleteRow' }),
          ),
        ],
      },
      {
        label: 'Columns',
        keys: [
          icon('Add column left', <Icons.AddColumnLeftIcon />, (e) =>
            e.apply({ type: 'AddColumn', side: 'left' }),
          ),
          icon('Add column right', <Icons.AddColumnRightIcon />, (e) =>
            e.apply({ type: 'AddColumn', side: 'right' }),
          ),
          icon('Delete column', <Icons.DeleteColumnIcon />, (e) =>
            e.apply({ type: 'DeleteColumn' }),
          ),
        ],
      },
    ],
  },
  {
    id: 'style',
    name: 'Style',
    hint: 'Applies to the selection',
    icon: <Icons.StyleIcon />,
    sections: [
      {
        label: 'Color',
        keys: [
          // Removes the selection's color, so that it's drawn in the editor's
          // text color again.
          swatch('Default color', null),
          swatch('Red', '#D03B2F'),
          swatch('Orange', '#D9730D'),
          swatch('Green', '#2E8B3A'),
          swatch('Teal', '#0F7C80'),
          swatch('Blue', '#2B59C3'),
          swatch('Purple', '#7A4FC4'),
          swatch('Pink', '#C2417F'),
          swatch('Gray', '#8A8A84'),
        ],
        colorPicker: true,
      },
      {
        label: 'Cancel',
        keys: [
          icon('Cancel', <CancelLabel />, (e) => e.apply({ type: 'Cancel' })),
          icon('Uncancel', <CancelLabel undo={true} />, (e) =>
            e.apply({ type: 'Uncancel' }),
          ),
        ],
      },
    ],
  },
];
