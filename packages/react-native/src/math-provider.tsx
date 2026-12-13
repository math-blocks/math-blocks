import * as React from 'react';
import { Animated, Easing, Platform, StyleSheet, View } from 'react-native';
import type { LayoutChangeEvent, StyleProp, ViewStyle } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import type { KeypadKey } from './keypad-keys';
import {
  getKeypadOrientation,
  Keypad,
  MATH_KEYPAD_STYLES,
} from './math-keypad';
import type { MathKeypadStyle } from './math-keypad';
import { MathProviderContext } from './math-provider-context';
import type {
  MathProviderContextValue,
  FocusedEditor,
  Insets,
  OverlayHost,
  ViewRef,
} from './math-provider-context';

// The entries of a MathProvider's overlay, which OverlayLayer subscribes to.
type OverlayStore = {
  readonly set: (key: string, content: React.ReactNode) => void;
  readonly remove: (key: string) => void;
  readonly subscribe: (listener: () => void) => () => void;
  readonly getEntries: () => ReadonlyMap<string, React.ReactNode>;
};

/**
 * Makes an overlay store with no entries.
 *
 * @returns The store. `getEntries` returns a new map after each change, and
 *   the same one until then.
 */
const makeOverlayStore = (): OverlayStore => {
  let entries: ReadonlyMap<string, React.ReactNode> = new Map();
  const listeners = new Set<() => void>();
  const update = (next: ReadonlyMap<string, React.ReactNode>): void => {
    entries = next;
    for (const listener of listeners) {
      listener();
    }
  };
  return {
    set: (key, content) => update(new Map(entries).set(key, content)),
    remove: (key) => {
      if (entries.has(key)) {
        const next = new Map(entries);
        next.delete(key);
        update(next);
      }
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    getEntries: () => entries,
  };
};

// Draws the overlay's entries, and renders again on its own when they change.
const OverlayLayer = ({
  store,
}: {
  readonly store: OverlayStore;
}): React.ReactElement => {
  const entries = React.useSyncExternalStore(
    store.subscribe,
    store.getEntries,
    store.getEntries,
  );
  return (
    <>
      {[...entries].map(([key, content]) => (
        <React.Fragment key={key}>{content}</React.Fragment>
      ))}
    </>
  );
};

/** The props of {@link MathProvider}. */
export type MathProviderProps = {
  readonly children?: React.ReactNode;
  /** Changes the keypad's look. Defaults to `MATH_KEYPAD_STYLES.light`. */
  readonly keypadStyle?: Partial<MathKeypadStyle>;
  /**
   * Space to leave at the edges of the screen, such as the safe area insets
   * from `useSafeAreaInsets()`, which can be passed as they are. The keys
   * stay clear of the bottom, left and right ones, for the home indicator and
   * for a notch when the phone is turned sideways. The loupe stays clear of
   * the top, left and right ones, for the status bar and the notch. Any left
   * out is 0.
   */
  readonly insets?: Partial<Insets>;
  readonly style?: StyleProp<ViewStyle>;
  /**
   * Finds the keypad in tests: its view gets the ID with `-keypad` added.
   */
  readonly testID?: string;
};

// How long the keypad takes to slide in or out.
const SLIDE_MS = 250;

// How long to wait after an editor loses the focus before the keypad slides
// out. Focus moving from one editor to another blurs the first before it
// focuses the second, and the keypad stays up for that.
const BLUR_DELAY_MS = 50;

/**
 * Goes around the app, or a screen, to give the `MathEditor`s and
 * `MathInput`s inside it what a phone needs around them. For now that's an
 * on-screen keypad for math, shown in place of the system keyboard while one
 * of them has the focus. Put one around the app rather than one per input:
 *
 * ```tsx
 * <FontDataContext.Provider value={fontData}>
 *   <MathProvider insets={useSafeAreaInsets()}>
 *     <MathScrollView>
 *       <MathInput />
 *     </MathScrollView>
 *   </MathProvider>
 * </FontDataContext.Provider>
 * ```
 *
 * The keypad slides up from the bottom when an editor gets the focus, and
 * down when no editor has it. Its keys type into the editor with the focus.
 * Tabs switch between palettes of keys: numbers and arithmetic first, then
 * letters, operators, structures such as fractions and roots, Greek
 * letters, trigonometry, calculus, and matrices. The system keyboard never
 * shows: it has characters that make no sense in math, and that math fonts
 * have no glyphs for. Beside every palette are keys that move the cursor,
 * into and out of fractions, superscripts and matrix cells and between
 * them, delete, and undo and redo. On a phone turned sideways, the keypad
 * switches to a layout with three rows of keys, which leaves more of the
 * screen for the app.
 *
 * The keypad takes space from the bottom of the provider's children, as the
 * system keyboard takes space from the screen. To keep the focused editor in
 * sight above it, put the editors in a `MathScrollView`.
 *
 * Above the children and below the keypad, it draws a layer for what an
 * editor shows outside its own bounds, such as selection handles, which a
 * `ScrollView` around the editor would otherwise clip, and the loupe that
 * magnifies the math while a finger moves the cursor. The keypad covers it,
 * as the system keyboard covers a text field's handles and loupe.
 *
 * An editor that sets `showSoftInputOnFocus` doesn't use the keypad, nor does
 * a read-only or disabled one. It reads the font for its labels from
 * `FontDataContext`.
 */
export const MathProvider = (props: MathProviderProps): React.ReactElement => {
  const keypadStyle = { ...MATH_KEYPAD_STYLES.light, ...props.keypadStyle };
  const { testID } = props;
  const {
    top: topInset = 0,
    right: rightInset = 0,
    bottom: bottomInset = 0,
    left: leftInset = 0,
  } = props.insets ?? {};

  const [target, setTarget] = React.useState<FocusedEditor | null>(null);
  const targetRef = React.useRef(target);
  targetRef.current = target;
  const blurTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  const cancelBlur = (): void => {
    if (blurTimer.current !== null) {
      clearTimeout(blurTimer.current);
      blurTimer.current = null;
    }
  };
  React.useEffect(() => cancelBlur, []);

  // What the editors show above the app, by key, in the order they were
  // first set. It's kept outside React's state, and only OverlayLayer
  // renders it, so that an editor's loupe or handles, which change with each
  // move of a finger, don't render the whole provider, and the keypad, again.
  const [overlayStore] = React.useState(makeOverlayStore);
  const overlayRef = React.useRef<ViewRef>(null);
  const overlay = React.useMemo(
    (): OverlayHost => ({
      set: overlayStore.set,
      remove: overlayStore.remove,
      measure: (view, callback) => {
        // The layer is there from the provider's first render on, before an
        // editor inside it can ask.
        overlayRef.current?.measureInWindow(
          (layerX, layerY, layerWidth, layerHeight) => {
            view.measureInWindow((x, y, width, height) => {
              callback(
                { x: x - layerX, y: y - layerY, width, height },
                { width: layerWidth, height: layerHeight },
              );
            });
          },
        );
      },
      insets: {
        top: topInset,
        right: rightInset,
        bottom: bottomInset,
        left: leftInset,
      },
    }),
    [overlayStore, topInset, rightInset, bottomInset, leftInset],
  );

  const context = React.useMemo(
    (): MathProviderContextValue => ({
      focused: target,
      focus: (next) => {
        cancelBlur();
        setTarget(next);
      },
      blur: (handle) => {
        cancelBlur();
        blurTimer.current = setTimeout(() => {
          blurTimer.current = null;
          if (targetRef.current?.handle === handle) {
            setTarget(null);
          }
        }, BLUR_DELAY_MS);
      },
      overlay,
    }),
    [target, overlay],
  );

  const visible = target !== null;

  // The keypad's height once laid out, and whether the children leave room
  // for it at the bottom. They make room only while the keypad covers it:
  // once it has slid in, and until it starts to slide out. Room made any
  // sooner, or kept any longer, would show what's behind the children
  // (often black or white) between them and the moving keypad.
  const [keypadHeight, setKeypadHeight] = React.useState(0);
  const [reserved, setReserved] = React.useState(false);
  const slide = React.useRef(new Animated.Value(0)).current;
  React.useEffect(() => {
    if (!visible) {
      setReserved(false);
    }
    const animation = Animated.timing(slide, {
      toValue: visible ? 1 : 0,
      duration: SLIDE_MS,
      easing: Easing.out((t) => Easing.cubic(t)),
      useNativeDriver: Platform.OS !== 'web',
    });
    animation.start(({ finished }) => {
      if (finished && visible) {
        setReserved(true);
      }
    });
    return () => animation.stop();
  }, [visible, slide]);

  // The provider's size, which changes when the screen turns, and with it
  // the keypad's layout.
  const [{ width, height }, setSize] = React.useState({ width: 0, height: 0 });
  const handleRootLayout = (e: LayoutChangeEvent): void => {
    const layout = e.nativeEvent.layout;
    if (layout.width !== width || layout.height !== height) {
      setSize({ width: layout.width, height: layout.height });
    }
  };
  const orientation = getKeypadOrientation(
    keypadStyle,
    width,
    height,
    bottomInset,
  );

  // Once there's room for the keypad, scroll the focused editor above it,
  // and again when the screen turns, which moves the editor and the keypad.
  const rootRef = React.useRef<ViewRef>(null);
  React.useEffect(() => {
    if (!visible || !reserved || !target?.scroller || keypadHeight === 0) {
      return;
    }
    const { scroller, view } = target;
    // After the frame that lays out the room for the keypad, so that the
    // ScrollView can scroll into it.
    const frame = requestAnimationFrame(() => {
      rootRef.current?.measureInWindow((_x, y, _width, height) => {
        if (view.current) {
          scroller.reveal(view.current, y + height - keypadHeight);
        }
      });
    });
    return () => cancelAnimationFrame(frame);
  }, [visible, reserved, target, keypadHeight, width, height]);

  const handleKeypadLayout = (e: LayoutChangeEvent): void => {
    setKeypadHeight(e.nativeEvent.layout.height);
  };

  const handlePress = (key: KeypadKey): void => {
    const handle = targetRef.current?.handle;
    if (handle) {
      key.press(handle);
    }
  };

  // On the web, a press on a key would take the focus from the editor, and
  // with it the keypad. Keep the focus where it is, as the web MathKeypad
  // does.
  const keypadRef = React.useRef<ViewRef>(null);
  React.useEffect(() => {
    const node = keypadRef.current as unknown as HTMLElement | null;
    if (Platform.OS !== 'web' || !node?.addEventListener) {
      return;
    }
    const keepFocus = (e: Event): void => e.preventDefault();
    node.addEventListener('mousedown', keepFocus);
    return () => node.removeEventListener('mousedown', keepFocus);
  }, []);

  return (
    <MathProviderContext.Provider value={context}>
      <View
        ref={rootRef}
        style={[styles.root, styles.clip, props.style]}
        onLayout={handleRootLayout}
        testID={testID}
      >
        <View
          style={[styles.root, { paddingBottom: reserved ? keypadHeight : 0 }]}
        >
          {props.children}
        </View>
        {/* Above the app and below the keypad, which covers it as the
            system keyboard covers a text field's handles and loupe. Its
            own root, so that gestures work on what's drawn in it, and it
            lets touches through to what's below everywhere it draws
            nothing. */}
        <View
          ref={overlayRef}
          pointerEvents="box-none"
          style={StyleSheet.absoluteFill}
          testID={testID ? `${testID}-overlay` : undefined}
        >
          <GestureHandlerRootView pointerEvents="box-none" style={styles.root}>
            <OverlayLayer store={overlayStore} />
          </GestureHandlerRootView>
        </View>
        <Animated.View
          ref={keypadRef}
          onLayout={handleKeypadLayout}
          // Hidden from screen readers and touches while it's down.
          pointerEvents={visible ? 'auto' : 'none'}
          aria-hidden={!visible}
          importantForAccessibility={visible ? 'auto' : 'no-hide-descendants'}
          style={[
            styles.slider,
            {
              // Until it's laid out, its height is unknown, so it's kept
              // out of sight.
              opacity: keypadHeight === 0 ? 0 : 1,
              transform: [
                {
                  translateY: slide.interpolate({
                    inputRange: [0, 1],
                    outputRange: [keypadHeight, 0],
                  }),
                },
              ],
            },
          ]}
          testID={testID ? `${testID}-keypad` : undefined}
        >
          {width > 0 && (
            <Keypad
              width={width}
              orientation={orientation}
              keypadStyle={keypadStyle}
              bottomInset={bottomInset}
              leftInset={leftInset}
              rightInset={rightInset}
              onPress={handlePress}
              onHide={() => targetRef.current?.handle.blur()}
            />
          )}
        </Animated.View>
      </View>
    </MathProviderContext.Provider>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1 },
  // Hides the keypad while it's slid down below the bottom edge.
  clip: { overflow: 'hidden' },
  // The keypad sits on the bottom edge, over the room the children leave
  // for it, and slides down out of sight.
  slider: { position: 'absolute', left: 0, right: 0, bottom: 0 },
});
