import * as React from 'react';

import type * as Editor from '@math-blocks/editor';

import styles from './keypad.module.css';

import type { MathEditorHandle } from './editor-handle';
import { getFocusedEditor } from './focused-editor';

type CharButton = {
  readonly char: string;
  readonly name: string;
};

// The matrix buttons' editor actions.
type MatrixAction = Extract<
  Editor.Action,
  {
    readonly type:
      | 'InsertMatrix'
      | 'AddRow'
      | 'AddColumn'
      | 'DeleteRow'
      | 'DeleteColumn';
  }
>;

const SQRT = '\u221A';

const buttons: readonly CharButton[] = [
  { name: 'pm', char: '\u00B1' },
  { name: 'infinity', char: '\u221E' },
  { name: 'sqrt', char: SQRT },
  { name: 'neq', char: '\u2260' },
  { name: 'le', char: '<' },
  { name: 'lte', char: '\u2264' },
  { name: 'ge', char: '>' },
  { name: 'gte', char: '\u2265' },
  { name: 'theta', char: '\u03B8' },
  { name: 'pi', char: '\u03C0' },
  { name: 'prod', char: '\u220F' },
  { name: 'sum', char: '\u2211' },
  { name: 'Delta', char: '\u0394' },
  { name: 'int', char: '\u222B' },
  { name: 'prime', char: '\u2032' },
  { name: 'partial', char: '\u2202' },
];

type Props = {
  /**
   * The editor the keys type into: the ref passed to its `MathEditor`. With
   * it, the keypad only changes that editor, and the editor doesn't need
   * focus. Leave it out to type into whichever editor has focus.
   */
  readonly editor?: React.RefObject<MathEditorHandle | null>;
};

/**
 * Buttons for symbols that aren't on a keyboard, and for building matrices.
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
 */
const MathKeypad = ({ editor }: Props): React.ReactNode => {
  // Looked up on each click, since focus moves between editors.
  const target = (): MathEditorHandle | null =>
    editor ? editor.current : getFocusedEditor();

  const handleClick = (button: CharButton): void => {
    if (button.char === SQRT) {
      target()?.run('insertSqrt');
    } else {
      target()?.insert(button.char);
    }
  };

  const handleMatrixClick = (action: MatrixAction): void => {
    target()?.apply(action);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column' }}>
      <div className={styles.container}>
        {buttons.map((button) => (
          <div
            className={styles.item}
            key={button.name}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => handleClick(button)}
          >
            {button.char}
          </div>
        ))}
      </div>
      <div className={styles.container2}>
        <div
          className={styles.item2}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() =>
            handleMatrixClick({
              type: 'InsertMatrix',
              delimiters: 'brackets',
            })
          }
        >
          + bmatrix
        </div>
        <div
          className={styles.item2}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() =>
            handleMatrixClick({
              type: 'InsertMatrix',
              delimiters: 'parens',
            })
          }
        >
          + pmatrix
        </div>
        <div
          className={styles.item2}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => handleMatrixClick({ type: 'AddRow', side: 'above' })}
        >
          + row above
        </div>
        <div
          className={styles.item2}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => handleMatrixClick({ type: 'AddColumn', side: 'left' })}
        >
          + col left
        </div>
        <div
          className={styles.item2}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => handleMatrixClick({ type: 'AddRow', side: 'below' })}
        >
          + row below
        </div>
        <div
          className={styles.item2}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() =>
            handleMatrixClick({ type: 'AddColumn', side: 'right' })
          }
        >
          + col right
        </div>
        <div
          className={styles.item2}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => handleMatrixClick({ type: 'DeleteRow' })}
        >
          - row
        </div>
        <div
          className={styles.item2}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => handleMatrixClick({ type: 'DeleteColumn' })}
        >
          - col
        </div>
      </div>
    </div>
  );
};

export default MathKeypad;
