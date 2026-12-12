import * as React from 'react';
import type { LayoutRectangle, View } from 'react-native';
import type { AnimatedRef } from 'react-native-reanimated';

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
 * The layer `MathProvider` draws above the app and below the keypad, for
 * what an editor shows outside its own bounds, such as selection handles and a
 * loupe. An editor's `ScrollView` clips what's inside it, and so can the
 * views an app puts around the editor, so these go here instead. React
 * Native has no portals, so `OverlayPortal` stands in for one.
 */
export type OverlayHost = {
  /**
   * Shows `content` in the overlay, as the entry `key`, or replaces what that
   * entry shows.
   */
  readonly set: (key: string, content: React.ReactNode) => void;
  /** Removes the entry `key`. */
  readonly remove: (key: string) => void;
  /**
   * Measures `view` in the overlay's coordinates, and calls `callback` with
   * its box and the overlay's size. Like `measureInWindow`, it may never call back for a view that
   * isn't mounted.
   */
  readonly measure: (
    view: ViewRef,
    callback: (rect: LayoutRectangle, layer: LayerSize) => void,
  ) => void;
  /**
   * How far from each edge of the overlay something drawn in it, such as a
   * loupe, keeps clear of: the `MathProvider`'s `insets`, with 0 for any it
   * leaves out.
   */
  readonly insets: Insets;
  /**
   * The overlay's view, which the UI thread measures, so that what's drawn
   * in it can follow an editor without lagging behind a scroll.
   */
  readonly layer: AnimatedRef<View>;
};

/** The overlay's size, which `OverlayHost.measure` also gives. */
export type LayerSize = { readonly width: number; readonly height: number };

/**
 * Space at each edge of the screen, such as the safe area insets from
 * `useSafeAreaInsets()`, which have this shape.
 */
export type Insets = {
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly left: number;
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
  /** Called when an editor gets the focus. */
  readonly focus: (target: FocusedEditor) => void;
  /** Called when an editor loses the focus. */
  readonly blur: (handle: MathEditorHandle) => void;
  /**
   * The layer above the app and below the keypad. It changes only when the
   * provider's insets do.
   */
  readonly overlay: OverlayHost;
};

export const MathProviderContext =
  React.createContext<MathProviderContextValue | null>(null);

export const ScrollerContext = React.createContext<EditorScroller | null>(null);
