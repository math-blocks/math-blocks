// Which key does what in an editor: the mapping that MathEditor in
// @math-blocks/react and @math-blocks/react-native share. It takes plain
// values rather than a KeyboardEvent, so it works with any source of key
// presses, such as a hardware keyboard on a phone.

import { charToAction } from './text-to-actions';

import type { Action } from './types';

/** The modifier keys held during a key press. */
export type KeyModifiers = {
  readonly alt?: boolean;
  readonly ctrl?: boolean;
  readonly meta?: boolean;
};

/**
 * The editor action for pressing `key`, a `KeyboardEvent.key` value such as
 * `'a'`, `'ArrowLeft'` or `'Backspace'`, with `modifiers` held. Returns null
 * for a key the editor doesn't handle, such as the letter of a shortcut like
 * Ctrl+C.
 */
export const keyToAction = (
  key: string,
  modifiers: KeyModifiers = {},
): Action | null => {
  const { alt = false, ctrl = false, meta = false } = modifiers;
  // Don't type the letter of a shortcut such as Ctrl+C or Cmd+R. Alt is left
  // out of this check because it's used to type characters:
  // - On macOS, Option (Alt) types special characters, such as Option+P for
  //   π and Option+= for ≠. The event's `key` is that character.
  // - On Windows, Alt codes compose characters, such as Alt+0177 for ±.
  // - AltGr, which types characters such as '{' on some layouts, sets both
  //   ctrlKey and altKey on Windows. So Ctrl only blocks a key when Alt isn't
  //   also held.
  if (key.length === 1 && (meta || (ctrl && !alt))) {
    return null;
  }
  // An arrow key with Alt, Ctrl or Cmd held is either a shortcut, which the
  // component's shortcuts handle, or not one of the editor's, such as
  // Alt+Left (the browser's Back) on Windows. Don't move the cursor one step
  // for it.
  if (key.startsWith('Arrow') && (alt || ctrl || meta)) {
    return null;
  }
  switch (key) {
    case 'ArrowLeft':
      return { type: 'ArrowLeft' };
    case 'ArrowRight':
      return { type: 'ArrowRight' };
    case 'ArrowUp':
      return { type: 'ArrowUp' };
    case 'ArrowDown':
      return { type: 'ArrowDown' };
    case 'Backspace':
      return { type: 'Backspace' };
    case '_':
      return { type: 'Subscript' };
    case '^':
      return { type: 'Superscript' };
    case '/':
      return { type: 'Fraction' };
    case '√':
      return { type: 'Root' };
    case 'Shift':
      return { type: 'StartSelecting' };
    default: {
      // Any other character, including \ and space, is typed the way
      // textToActions types it: brackets pair up, '-' becomes a minus sign,
      // '*' a centered dot, and \ and space start and finish a command.
      if (key.length === 1 && key.charCodeAt(0) >= 32) {
        return charToAction(key);
      }
    }
  }
  return null;
};

/**
 * The editor action for releasing `key`, or null when releasing it does
 * nothing. Releasing Shift stops extending the selection.
 */
export const keyUpToAction = (key: string): Action | null => {
  switch (key) {
    case 'Shift':
      return { type: 'StopSelecting' };
    default:
      return null;
  }
};
