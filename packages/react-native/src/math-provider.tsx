import * as React from 'react';
import { Canvas, Image, RoundedRect } from '@shopify/react-native-skia';
import {
  Animated,
  Easing,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import type { LayoutChangeEvent, StyleProp, ViewStyle } from 'react-native';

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
import type { KeypadKey } from './keypad-keys';
import { MathProviderContext } from './math-provider-context';
import type {
  MathProviderContextValue,
  FocusedEditor,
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
   * Finds the keypad in tests: its view gets the ID with `-keypad` added,
   * and the bar that brings it back from the system keyboard the ID with
   * `-bar` added.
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

// A key placed on the keypad's grid.
type Cell = {
  readonly key: KeypadKey | SpecialKey;
  readonly column: number;
  readonly row: number;
  readonly action: boolean;
};

// A key the keypad handles itself, not the editor.
type SpecialKey = {
  readonly name: string;
  readonly label: { readonly text: string };
  readonly special: 'abc' | 'hide';
};

const ABC_KEY: SpecialKey = {
  name: 'Letters keyboard',
  label: { text: 'ABC' },
  special: 'abc',
};

const HIDE_KEY: SpecialKey = {
  name: 'Hide keypad',
  label: { text: '▾' },
  special: 'hide',
};

// The palette's keys and the columns right of and under it. The palette is
// PALETTE_COLUMNS × PALETTE_ROWS; the column right of it has delete, the
// slot keys and hide; the row under it has the ABC key and the navigation
// keys.
const COLUMNS = PALETTE_COLUMNS + 1;
const ROWS = PALETTE_ROWS + 1;
const getCells = (keys: readonly KeypadKey[]): Cell[] => [
  ...keys.map((key, i) => ({
    key,
    column: i % PALETTE_COLUMNS,
    row: Math.floor(i / PALETTE_COLUMNS),
    action: false,
  })),
  ...[...SIDE_KEYS, HIDE_KEY].map((key, row) => ({
    key,
    column: PALETTE_COLUMNS,
    row,
    action: true,
  })),
  ...[ABC_KEY, ...NAVIGATION_KEYS].map((key, column) => ({
    key,
    column,
    row: PALETTE_ROWS,
    action: true,
  })),
];

type KeypadProps = {
  readonly width: number;
  readonly keypadStyle: MathKeypadStyle;
  readonly bottomInset: number;
  readonly onPress: (key: KeypadKey) => void;
  readonly onSpecial: (key: SpecialKey['special']) => void;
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
  const keyWidth = (width - (COLUMNS - 1) * s.gap) / COLUMNS;
  const height = ROWS * s.keyHeight + (ROWS - 1) * s.gap;
  const cells = getCells(PALETTES[tab].keys);
  const position = (cell: Cell): { x: number; y: number } => ({
    x: cell.column * (keyWidth + s.gap),
    y: cell.row * (s.keyHeight + s.gap),
  });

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
            const { x, y } = position(cell);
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
                  // Centred in the key, and drawn at its size in points:
                  // the image has more pixels than that on a dense screen.
                  <Image
                    image={image.image}
                    x={Math.round(x + (keyWidth - image.width) / 2)}
                    y={Math.round(y + (s.keyHeight - image.height) / 2)}
                    width={image.width}
                    height={image.height}
                  />
                )}
              </React.Fragment>
            );
          })}
        </Canvas>
        {cells.map((cell) => {
          const { x, y } = position(cell);
          const { key } = cell;
          return (
            <Pressable
              key={key.name}
              accessibilityRole="button"
              aria-label={key.name}
              onPressIn={() => setPressed(key.name)}
              onPressOut={() => setPressed(null)}
              onPress={() =>
                'special' in key
                  ? props.onSpecial(key.special)
                  : props.onPress(key)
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
 * operators, structures such as fractions and roots, Greek letters,
 * functions and calculus, and matrices. Under and beside every palette are
 * keys that move the cursor, into and out of fractions, superscripts and
 * matrix cells and between them, and delete.
 *
 * The keypad takes space from the bottom of the provider's children, as the
 * system keyboard takes space from the screen. To keep the focused editor in
 * sight above it, put the editors in a `MathScrollView`.
 *
 * The "ABC" key switches to the system keyboard, for letters, and a bar above
 * it switches back. On iOS, the provider keeps its children and that bar
 * above the system keyboard with a `KeyboardAvoidingView`.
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
  const [systemKeyboard, setSystemKeyboard] = React.useState(false);
  const blurTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  const cancelBlur = (): void => {
    if (blurTimer.current !== null) {
      clearTimeout(blurTimer.current);
      blurTimer.current = null;
    }
  };
  React.useEffect(() => cancelBlur, []);

  const context = React.useMemo(
    (): MathProviderContextValue => ({
      focused: target,
      systemKeyboard,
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
            // The next editor to get the focus gets the keypad again.
            setSystemKeyboard(false);
          }
        }, BLUR_DELAY_MS);
      },
    }),
    [target, systemKeyboard],
  );

  const visible = target !== null && !systemKeyboard;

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

  // Switches between the keypad and the system keyboard. Focusing the
  // editor again shows the keyboard it now asks for: the system's only
  // reads showSoftInputOnFocus when the input gets the focus.
  const switchKeyboard = (system: boolean): void => {
    const handle = targetRef.current?.handle;
    if (!handle) {
      return;
    }
    setSystemKeyboard(system);
    // After the editor has rendered with its new showSoftInputOnFocus.
    requestAnimationFrame(() => {
      handle.blur();
      handle.focus();
    });
  };

  const handlePress = (key: KeypadKey): void => {
    const handle = targetRef.current?.handle;
    if (handle) {
      key.press(handle);
    }
  };

  const handleSpecial = (key: SpecialKey['special']): void => {
    if (key === 'abc') {
      switchKeyboard(true);
    } else {
      targetRef.current?.handle.blur();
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
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={[styles.root, props.style]}
      >
        <View
          ref={rootRef}
          style={[styles.root, styles.clip]}
          onLayout={handleRootLayout}
          testID={testID}
        >
          <View
            style={[
              styles.root,
              { paddingBottom: reserved ? keypadHeight : 0 },
            ]}
          >
            {props.children}
          </View>
          {target !== null && systemKeyboard && (
            <View
              style={[styles.bar, { backgroundColor: keypadStyle.background }]}
              testID={testID ? `${testID}-bar` : undefined}
            >
              <Pressable
                accessibilityRole="button"
                aria-label="Math keypad"
                onPress={() => switchKeyboard(false)}
                style={[
                  styles.barButton,
                  {
                    backgroundColor: keypadStyle.actionKeyBackground,
                    borderRadius: keypadStyle.radius,
                  },
                ]}
              >
                <Text
                  style={{
                    color: keypadStyle.labelColor,
                    fontSize: keypadStyle.textSize,
                  }}
                >
                  123
                </Text>
              </Pressable>
            </View>
          )}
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
                onSpecial={handleSpecial}
              />
            )}
          </Animated.View>
        </View>
      </KeyboardAvoidingView>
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
  bar: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    padding: 6,
  },
  barButton: { paddingHorizontal: 16, paddingVertical: 8 },
});
