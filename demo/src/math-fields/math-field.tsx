import * as React from 'react';

import { MathEditor } from '@math-blocks/react';
import type { MathEditorHandle } from '@math-blocks/react';
import * as Editor from '@math-blocks/editor';

import styles from './math-field.module.css';

export type FieldSize = 'small' | 'medium' | 'large';
export type FieldVariant = 'outlined' | 'filled' | 'underlined';

// The math's font size for each field size.
const FONT_SIZES: Record<FieldSize, number> = {
  small: 16,
  medium: 22,
  large: 30,
};

type Props = {
  // Shown above the field. Leave it out for a field inside text, and pass
  // `aria-label` instead.
  readonly label?: string;
  readonly 'aria-label'?: string;
  // The math the field starts with. Defaults to empty.
  readonly row?: Editor.types.CharRow;
  readonly size?: FieldSize;
  readonly variant?: FieldVariant;
  // 'auto' fits the math, 'fill' takes the container's width, and a number
  // fixes the width in pixels, scrolling the math to keep the cursor in view.
  readonly width?: 'auto' | 'fill' | number;
  // Shown, in the page's font, while the field is empty.
  readonly placeholder?: string;
  // The math can be selected and copied, but not changed.
  readonly readonly?: boolean;
  // Like readonly, and drawn muted.
  readonly disabled?: boolean;
  // A small field that sits on a line of text. It has no label and shows no
  // help or error text below it: an invalid or incorrect inline field only
  // changes its border.
  readonly inline?: boolean;
  // Checks that the math reads as a complete expression, and says so below
  // the field once focus leaves it.
  readonly validate?: boolean;
  // Marks the field as checked: correct or not.
  readonly result?: 'correct' | 'incorrect';
  readonly help?: React.ReactNode;
  readonly onChange?: (state: Editor.State) => void;
};

// Whether the editor's parser can read `row` as math.
const parses = (row: Editor.types.CharRow): boolean => {
  try {
    Editor.parse(row);
    return true;
  } catch {
    return false;
  }
};

/**
 * A MathEditor drawn as a form input: a bordered box that fits its math, with
 * a label above it, a placeholder while it's empty, a focus ring, and help or
 * error text below. The page's demos use it; it isn't part of a package.
 */
const MathField: React.FunctionComponent<Props> = ({
  label,
  row,
  size = 'medium',
  variant = 'outlined',
  width = 'auto',
  placeholder,
  readonly = false,
  disabled = false,
  inline = false,
  validate = false,
  result,
  help,
  onChange,
  ...props
}) => {
  const initial = React.useMemo(() => row ?? Editor.builders.row([]), [row]);
  const [current, setCurrent] = React.useState(initial);
  const [focused, setFocused] = React.useState(false);
  const editor = React.useRef<MathEditorHandle>(null);
  const editorElement = React.useRef<HTMLSpanElement>(null);
  const labelId = React.useId();
  const messageId = React.useId();

  const empty = current.children.length === 0;
  // An error shows once focus has left the field, not while the user is
  // still typing.
  const invalid = validate && !focused && !empty && !parses(current);
  const message = invalid
    ? 'This isn’t a complete expression yet.'
    : result === 'incorrect'
      ? 'Not quite. Check your working and try again.'
      : help;

  // A click on the field's padding or empty space, or on its label, focuses
  // the editor with the cursor at the nearer end of the math, as a click
  // beside the text in a text input does. A click on the math itself is
  // left to the editor, which puts the cursor where it was clicked.
  const focusFromOutside = (e: React.MouseEvent): void => {
    const target = e.target as Node;
    if (
      readonly ||
      disabled ||
      e.button !== 0 ||
      editorElement.current?.contains(target)
    ) {
      return;
    }
    // Keeps focus from going to the box, so that it stays in the editor.
    e.preventDefault();
    const math = editorElement.current?.getBoundingClientRect();
    const before = math !== undefined && e.clientX < math.left;
    const handle = editor.current;
    handle?.focus();
    handle?.run(before ? 'moveToStart' : 'moveToEnd');
  };

  const box = (
    <div
      className={[
        styles.box,
        styles[variant],
        styles[size],
        inline && styles.inline,
        disabled && styles.disabled,
        readonly && styles.readonly,
        (invalid || result === 'incorrect') && styles.invalid,
        result === 'correct' && styles.correct,
      ]
        .filter(Boolean)
        .join(' ')}
      style={
        width === 'fill'
          ? { width: '100%' }
          : typeof width === 'number'
            ? { width }
            : undefined
      }
      role="group"
      aria-labelledby={label ? labelId : undefined}
      aria-label={label ? undefined : props['aria-label']}
      // An inline field shows no message (see below), so it has none to
      // point to.
      aria-describedby={message && !inline ? messageId : undefined}
      aria-disabled={disabled || undefined}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      onMouseDown={focusFromOutside}
    >
      {empty && placeholder && (
        <span className={styles.placeholder} aria-hidden="true">
          {placeholder}
        </span>
      )}
      {/* Wraps the editor so that a click can be told apart from one on the
          box around it. The editor's handle doesn't give its element. */}
      <span ref={editorElement} className={styles.editorWrapper}>
        <MathEditor
          ref={editor}
          className={styles.editor}
          row={initial}
          readonly={readonly || disabled}
          fontSize={inline ? 18 : FONT_SIZES[size]}
          onChange={(state) => {
            setCurrent(state.row);
            onChange?.(state);
          }}
        />
      </span>
      {result === 'correct' && (
        <span className={styles.badge}>
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M5 12.5l4.5 4.5L19 7.5" />
          </svg>
          Correct
        </span>
      )}
    </div>
  );

  if (inline) {
    return box;
  }

  return (
    <div className={styles.field}>
      {label && (
        <span
          id={labelId}
          className={styles.label}
          onMouseDown={focusFromOutside}
        >
          {label}
        </span>
      )}
      {box}
      {message && (
        <span
          id={messageId}
          className={
            invalid || result === 'incorrect' ? styles.error : styles.help
          }
        >
          {message}
        </span>
      )}
    </div>
  );
};

export default MathField;
