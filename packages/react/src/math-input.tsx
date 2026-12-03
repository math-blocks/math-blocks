import * as React from 'react';
import cx from 'classnames';

import * as Editor from '@math-blocks/editor';

import MathEditor from './math-editor';
import type { MathEditorHandle } from './editor-handle';
import styles from './math-input.module.css';
import { EditorFrameContext } from './editor-frame';
import type { EditorFrame } from './editor-frame';

export type MathInputSize = 'small' | 'medium' | 'large';
export type MathInputVariant = 'outlined' | 'filled' | 'underlined';

/**
 * Class names for MathInput's parts, added to the built-in ones (or used on
 * their own with `unstyled`). Each part also has a `data-part` attribute.
 */
export type MathInputClassNames = {
  // The box: the element with the data attributes for the state.
  readonly root?: string;
  // The element around the editor, which also holds the placeholder.
  readonly math?: string;
  // The placeholder, shown while the row is empty.
  readonly placeholder?: string;
  // The element around `suffix`.
  readonly suffix?: string;
};

export type MathInputProps = {
  // The math the input starts with. Defaults to an empty row. A new `row`
  // replaces the math and starts a new undo history, as with MathEditor.
  readonly row?: Editor.types.CharRow;
  // Shown, in the page's font, where the cursor sits while the row is empty.
  // A string is also set as the textbox's `aria-placeholder`. For any other
  // node, pass `aria-placeholder` to give screen readers its text.
  readonly placeholder?: React.ReactNode;
  // Sets the padding, the minimum height, the corner radius and the math's
  // font size. Defaults to 'medium'.
  readonly size?: MathInputSize;
  // 'outlined' (the default) draws a border all round, 'filled' a shaded box
  // with a bottom border, and 'underlined' only a bottom border.
  readonly variant?: MathInputVariant;
  // A small input that sits on a line of text, e.g. a blank in a sentence. It
  // ignores `size`.
  readonly inline?: boolean;
  // The math can't be changed or focused, and is drawn muted.
  readonly disabled?: boolean;
  // The math can be selected and copied, but not changed.
  readonly readOnly?: boolean;
  // Marks the math as wrong, e.g. after a check. Sets `aria-invalid`. Point
  // `aria-describedby` at the text that says what's wrong.
  readonly invalid?: boolean;
  // Leaves out the built-in look (the box, its colours, the sizes and the
  // placeholder's position) but keeps the behaviour, the data attributes and
  // the parts, for apps that style the input themselves.
  readonly unstyled?: boolean;
  // The math's font size in pixels. Defaults to 16, 22 or 30 for the small,
  // medium and large sizes, and 18 for an inline input.
  readonly fontSize?: number;
  // Shown inside the box after the math, e.g. a "Correct" badge or a unit.
  readonly suffix?: React.ReactNode;

  // Called after every change, including when only the cursor moves.
  readonly onChange?: (state: Editor.State) => unknown;
  // Called when Enter is pressed in the input.
  readonly onSubmit?: (state: Editor.State) => unknown;
  // Called when the input gains or loses focus.
  readonly onFocus?: (e: React.FocusEvent<HTMLDivElement>) => void;
  readonly onBlur?: (e: React.FocusEvent<HTMLDivElement>) => void;

  // Name the textbox with `aria-label`, or with `aria-labelledby` and the id
  // of a visible label. `aria-describedby` points at help or error text.
  readonly 'aria-label'?: string;
  readonly 'aria-labelledby'?: string;
  readonly 'aria-describedby'?: string;
  readonly 'aria-placeholder'?: string;

  readonly id?: string;
  readonly className?: string;
  readonly style?: React.CSSProperties;
  readonly classNames?: MathInputClassNames;
};

const FONT_SIZES: Record<MathInputSize, number> = {
  small: 16,
  medium: 22,
  large: 30,
};
const INLINE_FONT_SIZE = 18;

// The attribute for a true state, so that `[data-invalid]` matches it, and
// none for a false one.
const flag = (value: boolean): '' | undefined => (value ? '' : undefined);

// Elements that handle their own mouse down, e.g. a button in `suffix`.
const INTERACTIVE =
  'a[href], button, input, select, textarea, label, [tabindex], [contenteditable]';

const MathInputWithRef = (
  props: MathInputProps,
  ref: React.ForwardedRef<MathEditorHandle>,
): React.ReactElement => {
  const {
    row,
    placeholder,
    size = 'medium',
    variant = 'outlined',
    inline = false,
    disabled = false,
    readOnly = false,
    invalid = false,
    unstyled = false,
    fontSize,
    suffix,
    onChange,
    onSubmit,
    onFocus,
    onBlur,
    id,
    className,
    style,
    classNames = {},
  } = props;

  const initial = React.useMemo(() => row ?? Editor.builders.row([]), [row]);
  // The latest row, to know whether to show the placeholder. A new `row`
  // replaces it, as it replaces the editor's math.
  const [current, setCurrent] = React.useState(initial);
  const [shown, setShown] = React.useState(initial);
  if (shown !== initial) {
    setShown(initial);
    setCurrent(initial);
  }
  const [focused, setFocused] = React.useState(false);

  // The editor's handle, for click to focus, which also goes to `ref`.
  const editor = React.useRef<MathEditorHandle | null>(null);
  const setEditor = React.useCallback(
    (handle: MathEditorHandle | null): void => {
      editor.current = handle;
      if (typeof ref === 'function') {
        ref(handle);
      } else if (ref) {
        ref.current = handle;
      }
    },
    [ref],
  );
  // Wraps the editor, so that a click on the math can be told apart from one
  // on the box around it.
  const mathRef = React.useRef<HTMLSpanElement>(null);
  const rootRef = React.useRef<HTMLDivElement>(null);

  const empty = current.children.length === 0;
  // Filled in by the editor, to start a drag from the box's padding.
  const frame = React.useMemo<EditorFrame>(() => ({ startDrag: null }), []);

  // A click on the box's padding or empty space focuses the editor with the
  // cursor at the nearer end of the math, as a click beside the text in a
  // text input does. A click on the math itself is left to the editor, which
  // puts the cursor where it was clicked.
  // A click on something interactive in the box, such as a button in
  // `suffix`, is left to it.
  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>): void => {
    const math = mathRef.current;
    const target = e.target as Element;
    const control = target.closest(INTERACTIVE);
    if (
      readOnly ||
      disabled ||
      e.button !== 0 ||
      !math ||
      math.contains(target) ||
      (control !== null && e.currentTarget.contains(control))
    ) {
      return;
    }
    // Keeps focus from leaving the editor, or going to the page, on mouse
    // down.
    e.preventDefault();
    const bounds = math.getBoundingClientRect();
    const handle = editor.current;
    handle?.focus();
    handle?.run(e.clientX < bounds.left ? 'moveToStart' : 'moveToEnd');
    // Dragging from here into the math selects from that end, as dragging
    // from beside the text in a text input does.
    frame.startDrag?.();
  };

  const ariaPlaceholder =
    props['aria-placeholder'] ??
    (typeof placeholder === 'string' ? placeholder : undefined);
  const showPlaceholder =
    empty && placeholder !== undefined && placeholder !== null;

  return (
    <div
      ref={rootRef}
      id={id}
      className={cx(!unstyled && styles.root, className, classNames.root)}
      style={style}
      data-scope="math-input"
      data-part="root"
      data-size={size}
      data-variant={variant}
      data-inline={flag(inline)}
      data-focused={flag(focused)}
      data-empty={flag(empty)}
      data-invalid={flag(invalid)}
      data-disabled={flag(disabled)}
      data-readonly={flag(readOnly)}
      onMouseDown={handleMouseDown}
      onFocus={(e) => {
        setFocused(true);
        onFocus?.(e);
      }}
      onBlur={(e) => {
        // Focus moving between elements inside the input doesn't count.
        if (rootRef.current?.contains(e.relatedTarget)) {
          return;
        }
        setFocused(false);
        onBlur?.(e);
      }}
    >
      <span
        ref={mathRef}
        className={cx(!unstyled && styles.math, classNames.math)}
        data-scope="math-input"
        data-part="math"
      >
        <EditorFrameContext.Provider value={frame}>
          <MathEditor
            ref={setEditor}
            // The box is the editor's frame, so this drops the editor's own
            // border and padding, with or without `unstyled`.
            className={styles.editor}
            row={initial}
            readonly={readOnly || disabled}
            inline={inline}
            fontSize={
              fontSize ?? (inline ? INLINE_FONT_SIZE : FONT_SIZES[size])
            }
            onChange={(state) => {
              setCurrent(state.row);
              onChange?.(state);
            }}
            onSubmit={onSubmit}
            aria-label={props['aria-label']}
            aria-labelledby={props['aria-labelledby']}
            aria-describedby={props['aria-describedby']}
            aria-placeholder={ariaPlaceholder}
            aria-invalid={invalid}
            aria-disabled={disabled}
          />
        </EditorFrameContext.Provider>
        {showPlaceholder && (
          <span
            className={cx(
              !unstyled && styles.placeholder,
              classNames.placeholder,
            )}
            data-scope="math-input"
            data-part="placeholder"
            aria-hidden="true"
          >
            {placeholder}
          </span>
        )}
      </span>
      {suffix !== undefined && suffix !== null && suffix !== false && (
        <span
          className={cx(!unstyled && styles.suffix, classNames.suffix)}
          data-scope="math-input"
          data-part="suffix"
        >
          {suffix}
        </span>
      )}
    </div>
  );
};

/**
 * A MathEditor drawn as a form input: a box with a placeholder, a focus
 * ring, sizes, variants, and disabled, read-only and invalid states. A click
 * on the box outside the math focuses the editor. Pass a `ref` to get the
 * editor's `MathEditorHandle`.
 *
 * Restyle it with the `--math-input-*` CSS variables, with its data
 * attributes and parts, or with `unstyled`. The package's README lists them.
 */
export const MathInput = React.forwardRef(MathInputWithRef);
MathInput.displayName = 'MathInput';

export default MathInput;
