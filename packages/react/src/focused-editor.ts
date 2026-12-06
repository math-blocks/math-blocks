// Finds the MathEditor that has focus, so a keypad or toolbar anywhere on the
// page can drive whichever editor the user is in, without the app passing refs
// around. Each MathEditor registers its root element here, and the lookup
// starts from `document.activeElement`, so the DOM decides which editor has
// focus and there's no extra state to get out of sync.
import type { MathEditorHandle } from './editor-handle';

// Each editor's root element, and a function that returns its handle, or null
// while the editor is `readonly`.
const editors = new WeakMap<Element, () => MathEditorHandle | null>();

/** Records `element` as the root of an editor. Returns a function to undo it. */
export const registerEditor = (
  element: Element,
  getHandle: () => MathEditorHandle | null,
): (() => void) => {
  editors.set(element, getHandle);
  return () => {
    if (editors.get(element) === getHandle) {
      editors.delete(element);
    }
  };
};

/**
 * Returns the handle of the `MathEditor` that has focus, or null when focus
 * is elsewhere or the focused editor is `readonly`. `MathKeypad` uses it when
 * it isn't given an `editor`. A toolbar can use it the same way:
 *
 * ```tsx
 * <button
 *   onMouseDown={(e) => e.preventDefault()} // keep focus in the editor
 *   onClick={() => getFocusedEditor()?.apply({ type: 'Cancel' })}
 * >
 *   Cancel
 * </button>
 * ```
 */
export const getFocusedEditor = (): MathEditorHandle | null => {
  for (
    let element = document.activeElement;
    element;
    element = element.parentElement
  ) {
    const getHandle = editors.get(element);
    if (getHandle) {
      return getHandle();
    }
  }
  return null;
};
