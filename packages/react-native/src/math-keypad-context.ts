import * as React from 'react';
import type { View } from 'react-native';

import type { MathEditorHandle } from './math-editor';

/** A view, as its `ref` gives it. */
export type ViewRef = React.ComponentRef<typeof View>;

/**
 * Scrolls a view above the keypad. `MathKeypadScrollView` provides one to the
 * editors inside it.
 */
export type KeypadScroller = {
  /**
   * Scrolls so that `view`'s bottom, plus a margin, is above `limit`, a y in
   * the window, such as the top of the keypad.
   */
  readonly reveal: (view: ViewRef, limit: number) => void;
};

/** An editor with the focus, as it tells the keypad. */
export type KeypadTarget = {
  readonly handle: MathEditorHandle;
  /** The editor's view, to scroll above the keypad. */
  readonly view: React.RefObject<ViewRef | null>;
  /** What to scroll it with: the nearest `MathKeypadScrollView`, if any. */
  readonly scroller: KeypadScroller | null;
};

/** What `MathKeypadProvider` gives the editors inside it. */
export type KeypadContextValue = {
  /**
   * Whether the user asked for the system keyboard, with the "ABC" key, in
   * place of the keypad.
   */
  readonly systemKeyboard: boolean;
  /** Called when an editor gets the focus. */
  readonly focus: (target: KeypadTarget) => void;
  /** Called when an editor loses the focus. */
  readonly blur: (handle: MathEditorHandle) => void;
};

export const KeypadContext = React.createContext<KeypadContextValue | null>(
  null,
);

export const KeypadScrollerContext = React.createContext<KeypadScroller | null>(
  null,
);
