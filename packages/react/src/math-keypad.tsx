import * as React from 'react';

import * as Editor from '@math-blocks/editor';
import * as Typesetter from '@math-blocks/typesetter';

import styles from './keypad.module.css';

import type { MathEditorHandle } from './editor-handle';
import { FontDataContext } from './font-data-context';
import { getFocusedEditor } from './focused-editor';
import MathRenderer from './math-renderer';
import * as Icons from './keypad-icons';

type Key = {
  // The key's accessible name, also shown as its tooltip.
  readonly name: string;
  readonly content: React.ReactNode;
  readonly press: (editor: MathEditorHandle) => void;
};

type Section = {
  // Shown above the section's keys when a palette has more than one section.
  readonly label?: string;
  readonly keys: readonly Key[];
  // Whether the section ends with a picker for any color.
  readonly colorPicker?: boolean;
};

type Palette = {
  readonly id: string;
  readonly name: string;
  readonly hint: string;
  readonly icon: React.ReactNode;
  readonly sections: readonly Section[];
};

/**
 * Draws `text` in the math font from FontDataContext, so that the keys match
 * the math in the editor. Without a font, it falls back to text in a math font
 * the system may have.
 */
const MathLabel = ({ text }: { readonly text: string }): React.ReactElement => {
  const fontData = React.useContext(FontDataContext);
  const row = React.useMemo(
    () => Editor.builders.row([...text].map((c) => Editor.builders.char(c))),
    [text],
  );
  if (!fontData.font) {
    return <span className={styles.glyph}>{text}</span>;
  }
  return (
    <MathRenderer
      row={row}
      fontSize={26}
      mathStyle={Typesetter.MathStyle.Text}
      selectable={false}
      aria-hidden={true}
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
const symbol = (char: string, name: string, label: string = char): Key => ({
  name,
  content: <MathLabel text={label} />,
  press: (editor) => editor.insert(char),
});

// A key for a pair of delimiters, shown around an empty slot.
const delimiters = (open: string, close: string, name: string): Key => ({
  name,
  content: (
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
  content: React.ReactNode,
  press: Key['press'],
): Key => ({ name, content, press });

// A key that colors the selection, or removes its color for `null`.
const swatch = (name: string, color: string | null): Key => ({
  name,
  content: (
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
): Key =>
  icon(name, <Icons.InsertMatrixIcon size={size} delimiters={delims} />, (e) =>
    e.apply({
      type: 'InsertMatrix',
      delimiters: delims,
      rows: size,
      columns: size,
    }),
  );

const PALETTES: readonly Palette[] = [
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
          icon('Fraction', <Icons.FractionIcon />, (e) =>
            e.run('insertFraction'),
          ),
          icon('Square root', <Icons.SqrtIcon />, (e) => e.run('insertSqrt')),
          icon('Nth root', <Icons.NthRootIcon />, (e) =>
            e.apply({ type: 'Root', index: true }),
          ),
          icon('Superscript', <Icons.SuperscriptIcon />, (e) =>
            e.run('insertSuperscript'),
          ),
          icon('Subscript', <Icons.SubscriptIcon />, (e) =>
            e.run('insertSubscript'),
          ),
          delimiters('(', ')', 'Parentheses'),
          delimiters('[', ']', 'Brackets'),
          delimiters('{', '}', 'Braces'),
          delimiters('|', '|', 'Absolute value'),
          symbol('′', 'Prime', 'f′'),
        ],
      },
    ],
  },
  {
    id: 'greek',
    name: 'Greek letters',
    hint: 'Lowercase and capitals',
    icon: <MathLabel text={'α'} />,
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
    icon: <MathLabel text={'∫'} />,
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
            content: <MathLabel text="lim" />,
            // "lim" followed by an empty subscript, as one undo step.
            press: (e) =>
              e.apply([...Editor.textToActions('lim'), { type: 'Subscript' }]),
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

// Keeps focus in the editor when a key is clicked.
const keepFocus = (e: React.MouseEvent): void => e.preventDefault();

type Props = {
  /**
   * The editor the keys type into: the ref passed to its `MathEditor`. With
   * it, the keypad only changes that editor, and the editor doesn't need
   * focus. Leave it out to type into whichever editor has focus.
   */
  readonly editor?: React.RefObject<MathEditorHandle | null>;
};

/**
 * An on-screen keypad for math that isn't on a keyboard. Tabs switch between
 * palettes: operators, structures such as fractions and roots, Greek letters,
 * calculus, matrices, and style (color and cancel). The symbols are drawn in
 * the font from `FontDataContext`, the same font as the editor.
 *
 * By default the keys type into whichever `MathEditor` has focus, so one
 * keypad serves every editor on the page:
 *
 * ```tsx
 * <MathKeypad />
 * ```
 *
 * Clicking a key doesn't take focus from the editor. To tie the keypad to one
 * editor instead, pass it the same ref as that `MathEditor`:
 *
 * ```tsx
 * const editorRef = useRef<MathEditorHandle>(null);
 * <MathEditor ref={editorRef} row={row} readonly={false} />
 * <MathKeypad editor={editorRef} />
 * ```
 *
 * The keypad follows the system's light or dark setting. To override it, set
 * `data-theme="light"` or `data-theme="dark"` on an element that contains it.
 */
const MathKeypad = ({ editor }: Props): React.ReactNode => {
  const [selected, setSelected] = React.useState(0);
  const tabRefs = React.useRef<(HTMLButtonElement | null)[]>([]);
  const id = React.useId();
  const palette = PALETTES[selected];

  // Looked up on each click, since focus moves between editors.
  const target = (): MathEditorHandle | null =>
    editor ? editor.current : getFocusedEditor();

  const press = (key: Key): void => {
    const handle = target();
    if (handle) {
      key.press(handle);
    }
  };

  // The color picker colors the editor that was the target when the user
  // opened it, since the picker can take focus from that editor. It applies
  // the color once, when the user has picked it, rather than on each change
  // while they drag in the picker, which would add an undo step for each.
  const pickerTarget = React.useRef<MathEditorHandle | null>(null);
  const latestTarget = React.useRef(target);
  latestTarget.current = target;
  const colorInputRef = React.useCallback(
    (input: HTMLInputElement | null): void => {
      // React's onChange fires on every input event, so listen for the
      // native change event, which fires once the color is picked.
      input?.addEventListener('change', () => {
        const handle = pickerTarget.current ?? latestTarget.current();
        pickerTarget.current = null;
        handle?.apply({ type: 'Color', color: input.value });
      });
    },
    [],
  );

  // The arrow keys, Home and End move between tabs, as in other tab lists.
  const onTabKeyDown = (e: React.KeyboardEvent): void => {
    const last = PALETTES.length - 1;
    const next =
      e.key === 'ArrowRight'
        ? selected === last
          ? 0
          : selected + 1
        : e.key === 'ArrowLeft'
          ? selected === 0
            ? last
            : selected - 1
          : e.key === 'Home'
            ? 0
            : e.key === 'End'
              ? last
              : null;
    if (next !== null) {
      e.preventDefault();
      setSelected(next);
      tabRefs.current[next]?.focus();
    }
  };

  return (
    <div className={styles.keypad}>
      <div
        role="tablist"
        aria-label="Keypad palettes"
        className={styles.tabs}
        onKeyDown={onTabKeyDown}
      >
        {PALETTES.map((p, index) => (
          <button
            key={p.id}
            ref={(button) => {
              tabRefs.current[index] = button;
            }}
            type="button"
            role="tab"
            id={`${id}-tab-${p.id}`}
            aria-selected={index === selected}
            aria-controls={`${id}-panel`}
            aria-label={p.name}
            title={p.name}
            tabIndex={index === selected ? 0 : -1}
            className={styles.tab}
            onMouseDown={keepFocus}
            onClick={() => setSelected(index)}
          >
            {p.icon}
          </button>
        ))}
      </div>
      <div
        role="tabpanel"
        id={`${id}-panel`}
        aria-labelledby={`${id}-tab-${palette.id}`}
        className={styles.panel}
      >
        <div className={styles.header}>
          <span className={styles.title}>{palette.name}</span>
          <span className={styles.hint}>{palette.hint}</span>
        </div>
        {palette.sections.map((section, index) => (
          <div key={section.label ?? index} className={styles.section}>
            {section.label && palette.sections.length > 1 && (
              <span className={styles.sectionLabel}>{section.label}</span>
            )}
            <div className={styles.grid}>
              {section.keys.map((key) => (
                <button
                  key={key.name}
                  type="button"
                  aria-label={key.name}
                  title={key.name}
                  className={styles.key}
                  onMouseDown={keepFocus}
                  onClick={() => press(key)}
                >
                  {key.content}
                </button>
              ))}
              {section.colorPicker && (
                <label
                  className={`${styles.key} ${styles.customColor}`}
                  title="Custom color"
                  onMouseDown={(e) => {
                    keepFocus(e);
                    pickerTarget.current = target();
                  }}
                >
                  <Icons.PlusIcon />
                  <input
                    ref={colorInputRef}
                    type="color"
                    aria-label="Custom color"
                  />
                </label>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

export default MathKeypad;
