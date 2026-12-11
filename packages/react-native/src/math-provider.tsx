import * as React from 'react';
import { Canvas, Image, RoundedRect } from '@shopify/react-native-skia';
import {
  Animated,
  Easing,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import type { LayoutChangeEvent, StyleProp, ViewStyle } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import type { FontData } from '@math-blocks/opentype';
import { FontDataContext } from '@math-blocks/react-common';

import { useKeyImages } from './key-images';
import {
  NAVIGATION_KEYS,
  PALETTES,
  PALETTE_COLUMNS,
  PALETTE_ROWS,
  SIDE_KEYS,
} from './keypad-keys';
import type { KeypadKey, KeypadPalette } from './keypad-keys';
import { MathProviderContext } from './math-provider-context';
import type {
  MathProviderContextValue,
  FocusedEditor,
  OverlayHost,
  ViewRef,
} from './math-provider-context';

/**
 * How the keypad looks. Changing a label's color or size draws the math
 * labels into new images; the rest only changes how they're drawn.
 */
export type MathKeypadStyle = {
  /** Behind the keys. */
  readonly background: string;
  /** The keys that type math. */
  readonly keyBackground: string;
  /** The keys that move the cursor, delete, or switch keyboards. */
  readonly actionKeyBackground: string;
  /** A key while it's pressed. */
  readonly pressedKeyBackground: string;
  /** The tab that's shown. */
  readonly selectedTabBackground: string;
  /** The keys' and the tabs' labels. */
  readonly labelColor: string;
  /** The fill of the placeholders in labels such as a fraction's. */
  readonly placeholderColor: string;
  /** The math labels' font size, in points. */
  readonly labelSize: number;
  /** The plain text labels' font size, in points. */
  readonly textSize: number;
  readonly keyHeight: number;
  readonly gap: number;
  readonly radius: number;
  /**
   * The widest the keys get, in points, on a tablet or in a browser. Past
   * it, they're centred.
   */
  readonly maxWidth: number;
};

/** The keypad's light and dark looks. */
export const MATH_KEYPAD_STYLES: {
  readonly light: MathKeypadStyle;
  readonly dark: MathKeypadStyle;
} = {
  light: {
    background: '#d1d5db',
    keyBackground: '#ffffff',
    actionKeyBackground: '#adb3bc',
    pressedKeyBackground: '#8b929c',
    selectedTabBackground: '#ffffff',
    labelColor: '#111827',
    placeholderColor: '#c4c9d0',
    labelSize: 22,
    textSize: 17,
    keyHeight: 46,
    gap: 6,
    radius: 6,
    maxWidth: 640,
  },
  dark: {
    background: '#1f2328',
    keyBackground: '#4b5058',
    actionKeyBackground: '#33373d',
    pressedKeyBackground: '#6b717a',
    selectedTabBackground: '#4b5058',
    labelColor: '#f3f4f6',
    placeholderColor: '#6b717a',
    labelSize: 22,
    textSize: 17,
    keyHeight: 46,
    gap: 6,
    radius: 6,
    maxWidth: 640,
  },
};

/** The props of {@link MathProvider}. */
export type MathProviderProps = {
  readonly children?: React.ReactNode;
  /** Changes the keypad's look. Defaults to `MATH_KEYPAD_STYLES.light`. */
  readonly keypadStyle?: Partial<MathKeypadStyle>;
  /**
   * Space to leave under the keys, such as the bottom safe area inset from
   * `useSafeAreaInsets()`, so that they stay clear of the home indicator.
   */
  readonly bottomInset?: number;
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

// Every math label, drawn once when the keypad is first shown, so that
// switching tabs shows them at once.
const MATH_LABELS: readonly string[] = [
  ...new Set(
    PALETTES.flatMap((palette) =>
      palette.keys.flatMap((key) =>
        'tex' in key.label ? [key.label.tex] : [],
      ),
    ),
  ),
];

// A key placed on the keypad, at x and y in the grid's Canvas.
type Cell = {
  readonly key: KeypadKey | typeof HIDE_KEY;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly action: boolean;
};

// The key that hides the keypad, which the keypad handles itself.
const HIDE_KEY = {
  name: 'Hide keypad',
  label: { text: '▾' },
  hide: true,
} as const;

// A palette of PALETTE_ROWS rows, with a column right of it with delete, the
// slot keys and hide, and a row under both with the navigation keys. The
// side column's keys are as wide as a palette's keys when it has
// PALETTE_COLUMNS columns. A palette with more, such as the letters, has
// narrower keys, and the navigation keys share the bottom row evenly.
const ROWS = PALETTE_ROWS + 1;
const getCells = (
  palette: KeypadPalette,
  width: number,
  keyHeight: number,
  gap: number,
): Cell[] => {
  const unit = (width - PALETTE_COLUMNS * gap) / (PALETTE_COLUMNS + 1);
  const columns = palette.columns ?? PALETTE_COLUMNS;
  const keyWidth = (width - unit - gap - (columns - 1) * gap) / columns;
  const navWidth =
    (width - (NAVIGATION_KEYS.length - 1) * gap) / NAVIGATION_KEYS.length;
  const top = (row: number): number => row * (keyHeight + gap);
  return [
    ...palette.keys.map((key, i) => ({
      key,
      x: (i % columns) * (keyWidth + gap),
      y: top(Math.floor(i / columns)),
      width: keyWidth,
      action: false,
    })),
    ...[...SIDE_KEYS, HIDE_KEY].map((key, row) => ({
      key,
      x: width - unit,
      y: top(row),
      width: unit,
      action: true,
    })),
    ...NAVIGATION_KEYS.map((key, i) => ({
      key,
      x: i * (navWidth + gap),
      y: top(PALETTE_ROWS),
      width: navWidth,
      action: true,
    })),
  ];
};

type KeypadProps = {
  readonly width: number;
  readonly keypadStyle: MathKeypadStyle;
  readonly bottomInset: number;
  readonly onPress: (key: KeypadKey) => void;
  readonly onHide: () => void;
};

// The keys: a row of tabs, then a grid that one Canvas draws, so that the
// keypad needs one Skia surface rather than one per key. Transparent
// Pressables on top of it handle the presses.
const Keypad = (props: KeypadProps): React.ReactElement => {
  const { keypadStyle: s } = props;
  const [tab, setTab] = React.useState(0);
  const [pressed, setPressed] = React.useState<string | null>(null);
  // FontDataContext comes from @math-blocks/react-common, which is typed
  // against React 18's types; this package uses React 19's.
  const fontData = React.useContext(
    FontDataContext as unknown as React.Context<FontData>,
  );
  const images = useKeyImages(MATH_LABELS, fontData, s.labelSize, {
    label: s.labelColor,
    placeholder: s.placeholderColor,
  });

  const width = Math.min(props.width, s.maxWidth) - 2 * s.gap;
  const height = ROWS * s.keyHeight + (ROWS - 1) * s.gap;
  const cells = getCells(PALETTES[tab], width, s.keyHeight, s.gap);

  return (
    <View
      style={[
        styles.keypad,
        {
          backgroundColor: s.background,
          padding: s.gap,
          paddingBottom: s.gap + props.bottomInset,
          gap: s.gap,
        },
      ]}
    >
      <View
        style={[styles.tabs, { width, gap: s.gap }]}
        accessibilityRole="tablist"
      >
        {PALETTES.map((palette, i) => (
          <Pressable
            key={palette.id}
            accessibilityRole="tab"
            aria-label={palette.name}
            aria-selected={i === tab}
            onPress={() => setTab(i)}
            style={[
              styles.tab,
              {
                borderRadius: s.radius,
                backgroundColor:
                  i === tab ? s.selectedTabBackground : 'transparent',
              },
            ]}
          >
            <Text
              style={{ color: s.labelColor, fontSize: s.textSize - 2 }}
              numberOfLines={1}
            >
              {palette.tab}
            </Text>
          </Pressable>
        ))}
      </View>
      <View style={{ width, height }}>
        <Canvas style={{ width, height }}>
          {cells.map((cell) => {
            const { x, y, width: keyWidth } = cell;
            const image =
              'tex' in cell.key.label
                ? images?.get(cell.key.label.tex)
                : undefined;
            return (
              <React.Fragment key={cell.key.name}>
                <RoundedRect
                  x={x}
                  y={y}
                  width={keyWidth}
                  height={s.keyHeight}
                  r={s.radius}
                  color={
                    pressed === cell.key.name
                      ? s.pressedKeyBackground
                      : cell.action
                        ? s.actionKeyBackground
                        : s.keyBackground
                  }
                />
                {image && (
                  // Centred across the key, with the math axis on the key's
                  // middle, and drawn at its size in points: the image has
                  // more pixels than that on a dense screen.
                  <Image
                    image={image.image}
                    x={Math.round(x + (keyWidth - image.width) / 2)}
                    y={Math.round(y + s.keyHeight / 2 - image.axis)}
                    width={image.width}
                    height={image.height}
                  />
                )}
              </React.Fragment>
            );
          })}
        </Canvas>
        {cells.map((cell) => {
          const { key, x, y, width: keyWidth } = cell;
          return (
            <Pressable
              key={key.name}
              accessibilityRole="button"
              aria-label={key.name}
              onPressIn={() => setPressed(key.name)}
              onPressOut={() => setPressed(null)}
              onPress={() =>
                'hide' in key ? props.onHide() : props.onPress(key)
              }
              style={[
                styles.key,
                { left: x, top: y, width: keyWidth, height: s.keyHeight },
              ]}
            >
              {'text' in key.label && (
                <Text
                  style={{
                    color: s.labelColor,
                    // Smaller for labels that are words, such as "out".
                    fontSize:
                      key.label.text.length > 3 ? s.textSize * 0.8 : s.textSize,
                  }}
                  numberOfLines={1}
                >
                  {key.label.text}
                </Text>
              )}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
};

/**
 * Goes around the app, or a screen, to give the `MathEditor`s and
 * `MathInput`s inside it what a phone needs around them. For now that's an
 * on-screen keypad for math, shown in place of the system keyboard while one
 * of them has the focus. Put one around the app rather than one per input:
 *
 * ```tsx
 * <FontDataContext.Provider value={fontData}>
 *   <MathProvider bottomInset={insets.bottom}>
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
 * letters, functions and calculus, and matrices. The system keyboard never
 * shows: it has characters that make no sense in math, and that math fonts
 * have no glyphs for. Under and beside every palette are
 * keys that move the cursor, into and out of fractions, superscripts and
 * matrix cells and between them, and delete.
 *
 * The keypad takes space from the bottom of the provider's children, as the
 * system keyboard takes space from the screen. To keep the focused editor in
 * sight above it, put the editors in a `MathScrollView`.
 *
 * Above the children and the keypad, it draws a layer for what an editor
 * shows outside its own bounds, such as selection handles, which a
 * `ScrollView` around the editor would otherwise clip.
 *
 * An editor that sets `showSoftInputOnFocus` doesn't use the keypad, nor does
 * a read-only or disabled one. It reads the font for its labels from
 * `FontDataContext`.
 */
export const MathProvider = (props: MathProviderProps): React.ReactElement => {
  const keypadStyle = { ...MATH_KEYPAD_STYLES.light, ...props.keypadStyle };
  const { testID, bottomInset = 0 } = props;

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

  // What the editors show above everything else, by key, in the order they
  // were first set.
  const [overlayEntries, setOverlayEntries] = React.useState<
    ReadonlyMap<string, React.ReactNode>
  >(() => new Map());
  const overlayRef = React.useRef<ViewRef>(null);
  const overlay = React.useMemo(
    (): OverlayHost => ({
      set: (key, content) => {
        setOverlayEntries((entries) => {
          if (entries.get(key) === content) {
            return entries;
          }
          const next = new Map(entries);
          next.set(key, content);
          return next;
        });
      },
      remove: (key) => {
        setOverlayEntries((entries) => {
          if (!entries.has(key)) {
            return entries;
          }
          const next = new Map(entries);
          next.delete(key);
          return next;
        });
      },
      measure: (view, callback) => {
        const layer = overlayRef.current;
        if (!layer) {
          callback(null);
          return;
        }
        layer.measureInWindow((layerX, layerY) => {
          view.measureInWindow((x, y, width, height) => {
            callback({ x: x - layerX, y: y - layerY, width, height });
          });
        });
      },
    }),
    [],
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
  // for it at the bottom. They make room as soon as it starts to slide in,
  // and keep it until it has slid out.
  const [keypadHeight, setKeypadHeight] = React.useState(0);
  const [reserved, setReserved] = React.useState(false);
  const slide = React.useRef(new Animated.Value(0)).current;
  React.useEffect(() => {
    if (visible) {
      setReserved(true);
    }
    const animation = Animated.timing(slide, {
      toValue: visible ? 1 : 0,
      duration: SLIDE_MS,
      easing: Easing.out((t) => Easing.cubic(t)),
      useNativeDriver: Platform.OS !== 'web',
    });
    animation.start(({ finished }) => {
      if (finished && !visible) {
        setReserved(false);
      }
    });
    return () => animation.stop();
  }, [visible, slide]);

  // Once there's room for the keypad, scroll the focused editor above it.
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
  }, [visible, reserved, target, keypadHeight]);

  const [width, setWidth] = React.useState(0);
  const handleRootLayout = (e: LayoutChangeEvent): void => {
    setWidth(e.nativeEvent.layout.width);
  };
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
              keypadStyle={keypadStyle}
              bottomInset={bottomInset}
              onPress={handlePress}
              onHide={() => targetRef.current?.handle.blur()}
            />
          )}
        </Animated.View>
        {/* Above the app and the keypad. Its own root, so that gestures
            work on what's drawn in it, and it lets touches through to
            what's below everywhere it draws nothing. */}
        <View
          ref={overlayRef}
          pointerEvents="box-none"
          style={StyleSheet.absoluteFill}
          testID={testID ? `${testID}-overlay` : undefined}
        >
          <GestureHandlerRootView pointerEvents="box-none" style={styles.root}>
            {[...overlayEntries].map(([key, content]) => (
              <React.Fragment key={key}>{content}</React.Fragment>
            ))}
          </GestureHandlerRootView>
        </View>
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
  keypad: { alignItems: 'center' },
  tabs: { flexDirection: 'row', height: 34 },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  key: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
