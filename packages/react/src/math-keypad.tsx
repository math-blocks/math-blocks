import * as React from 'react';

import styles from './keypad.module.css';

import type { MathEditorHandle } from './editor-handle';
import { getFocusedEditor } from './focused-editor';
import * as Icons from './keypad-icons';
import { DEFAULT_KEYPAD_PALETTES, MathLabel } from './keypad-palettes';
import type { KeypadKey, KeypadPalette } from './keypad-palettes';

// Keeps focus in the editor when a key is clicked.
const keepFocus = (e: React.MouseEvent): void => e.preventDefault();

type Props = {
  /**
   * The editor the keys type into: the ref passed to its `MathEditor`. With
   * it, the keypad only changes that editor, and the editor doesn't need
   * focus. Leave it out to type into whichever editor has focus.
   */
  readonly editor?: React.RefObject<MathEditorHandle | null>;
  /**
   * The palettes to show, one tab each. Defaults to
   * `DEFAULT_KEYPAD_PALETTES`. With one palette, there are no tabs.
   */
  readonly palettes?: readonly KeypadPalette[];
  /** Set on the keypad's root element. */
  readonly className?: string;
  /**
   * Set on the keypad's root element. The `--keypad-*` custom properties,
   * such as `--keypad-accent`, change its colors.
   */
  readonly style?: React.CSSProperties;
};

/**
 * An on-screen keypad for math that isn't on a keyboard. Tabs switch between
 * palettes: by default operators, structures such as fractions and roots,
 * Greek letters, calculus, matrices, and style (color and cancel). Pass
 * `palettes` for other keys, e.g. `[ALGEBRA_KEYPAD_PALETTE]`, or palettes of
 * your own made with `KeypadKeys`. The symbols are drawn in the font from
 * `FontDataContext`, the same font as the editor.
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
 * <MathEditor ref={editorRef} math={row} readonly={false} />
 * <MathKeypad editor={editorRef} />
 * ```
 *
 * The keypad follows the system's light or dark setting. To override it, set
 * `data-theme="light"` or `data-theme="dark"` on an element that contains it.
 */
const MathKeypad = ({
  editor,
  palettes = DEFAULT_KEYPAD_PALETTES,
  className,
  style,
}: Props): React.ReactNode => {
  const [chosen, setSelected] = React.useState(0);
  const tabRefs = React.useRef<(HTMLButtonElement | null)[]>([]);
  const id = React.useId();
  // Fewer palettes than before keep the last one selected.
  const selected = Math.min(chosen, palettes.length - 1);
  const palette = palettes[selected] as KeypadPalette | undefined;

  // Looked up on each click, since focus moves between editors.
  const target = (): MathEditorHandle | null =>
    editor ? editor.current : getFocusedEditor();

  const press = (key: KeypadKey): void => {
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
    const last = palettes.length - 1;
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

  if (!palette) {
    return null;
  }

  const renderLabel = (label: string | React.ReactElement): React.ReactNode =>
    typeof label === 'string' ? <MathLabel text={label} /> : label;

  const tabs = palettes.length > 1;

  return (
    <div
      className={className ? `${styles.keypad} ${className}` : styles.keypad}
      style={style}
    >
      {tabs && (
        <div
          role="tablist"
          aria-label="Keypad palettes"
          className={styles.tabs}
          style={{
            gridTemplateColumns: `repeat(${palettes.length}, minmax(0, 1fr))`,
          }}
          onKeyDown={onTabKeyDown}
        >
          {palettes.map((p, index) => (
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
              {renderLabel(p.icon)}
            </button>
          ))}
        </div>
      )}
      <div
        // With no tabs, the palette is a group named for itself.
        role={tabs ? 'tabpanel' : 'group'}
        id={`${id}-panel`}
        aria-labelledby={tabs ? `${id}-tab-${palette.id}` : undefined}
        aria-label={tabs ? undefined : palette.name}
        className={styles.panel}
      >
        <div className={styles.header}>
          <span className={styles.title}>{palette.name}</span>
          {palette.hint && <span className={styles.hint}>{palette.hint}</span>}
        </div>
        {palette.sections.map((section, index) => (
          <div key={section.label ?? index} className={styles.section}>
            {section.label && palette.sections.length > 1 && (
              <span className={styles.sectionLabel}>{section.label}</span>
            )}
            <div
              className={styles.grid}
              style={
                section.columns === undefined
                  ? undefined
                  : {
                      gridTemplateColumns: `repeat(${section.columns}, minmax(0, 1fr))`,
                    }
              }
            >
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
                  {renderLabel(key.label)}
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
