import * as React from 'react';
import type { View } from 'react-native';

import type { MathEditorHandle } from './math-editor';

/** A view, as its `ref` gives it. */
export type ViewRef = React.ComponentRef<typeof View>;

/**
 * Scrolls a view above the keypad. `MathScrollView` provides one to the
 * editors inside it.
 */
export type EditorScroller = {
  /**
   * Scrolls so that `view`'s bottom, plus a margin, is above `limit`, a y in
   * the window, such as the top of the keypad.
   */
  readonly reveal: (view: ViewRef, limit: number) => void;
};

/** The editor with the focus, as it tells `MathProvider`. */
export type FocusedEditor = {
  readonly handle: MathEditorHandle;
  /** The editor's view, to scroll above the keypad. */
  readonly view: React.RefObject<ViewRef | null>;
  /** What to scroll it with: the nearest `MathScrollView`, if any. */
  readonly scroller: EditorScroller | null;
};

/**
 * What `MathProvider` gives the editors inside it. Editors report focus and
 * blur here, since React Native has no `document.activeElement`, and
 * whatever the provider shows for the focused editor, the keypad today,
 * reads `focused`.
 */
export type MathProviderContextValue = {
  /** The editor with the focus, if any. */
  readonly focused: FocusedEditor | null;
  /**
   * Whether the user asked for the system keyboard, with the "ABC" key, in
   * place of the keypad.
   */
  readonly systemKeyboard: boolean;
  /** Called when an editor gets the focus. */
  readonly focus: (target: FocusedEditor) => void;
  /** Called when an editor loses the focus. */
  readonly blur: (handle: MathEditorHandle) => void;
};

export const MathProviderContext =
  React.createContext<MathProviderContextValue | null>(null);

export const ScrollerContext = React.createContext<EditorScroller | null>(null);
