// The imperative handle that MathEditor gives its `ref`, so apps can drive the
// editor without faking key events: an on-screen keypad, a tutorial, a test or
// autofill.
//
// The methods that run editor actions and commands come from the editor
// package's handle core. None of them needs focus or moves it, except
// `focus`.
import * as Editor from '@math-blocks/editor';
import { macros } from '@math-blocks/tex';

const reducer = Editor.getReducer(macros);

/**
 * Controls a `MathEditor` from code. Get one by passing a ref:
 *
 * ```tsx
 * const editorRef = useRef<MathEditorHandle>(null);
 * <MathEditor ref={editorRef} row={row} readonly={false} />;
 * editorRef.current?.insert('x=');
 * editorRef.current?.run('insertFraction');
 * ```
 *
 * Each method that changes the editor returns the new state. It calls
 * `onChange` once, when something changed. A change to the content is one undo
 * step, the same as a key press.
 *
 * Methods work whether or not the editor has focus, and while it's
 * `readonly`, which only stops the user from editing. Calls in a row each see
 * the state the last one left, even before the editor re-renders.
 *
 * Every method except `focus`, `blur` and `refresh` comes from
 * `EditorHandleCore` in `@math-blocks/editor`.
 */
export type MathEditorHandle = Editor.EditorHandleCore & {
  /** Focuses the editor so the user can type into it. */
  readonly focus: () => void;
  /** Takes focus away from the editor. */
  readonly blur: () => void;
  /**
   * Reads CSS `font-variation-settings` where the editor is again, and
   * re-typesets if it changed. Does nothing unless the editor's
   * `cssFontSettings` is `'read'` or `'observe'`. With `'observe'`, the
   * editor notices most changes on its own; see `refreshFontSettings`.
   */
  readonly refresh: () => void;
};

type HandleOptions = Omit<Editor.EditorHandleOptions, 'reducer'> & {
  readonly focus: () => void;
  readonly blur: () => void;
  readonly refresh: () => void;
};

/**
 * Creates the handle that MathEditor exposes through its ref: the editor
 * package's handle core, with the TeX macros, plus the methods that need the
 * DOM. It's separate from MathEditor so it can be tested without rendering.
 */
export const createEditorHandle = ({
  focus,
  blur,
  refresh,
  ...options
}: HandleOptions): MathEditorHandle => ({
  ...Editor.createEditorHandle({ ...options, reducer }),
  focus,
  blur,
  refresh,
});
