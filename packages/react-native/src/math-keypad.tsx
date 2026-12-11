import * as React from 'react';
import { Canvas, Image, RoundedRect } from '@shopify/react-native-skia';
import { Pressable, StyleSheet, Text, View } from 'react-native';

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
  // A keyboard, with a down arrow. U+FE0E asks for the text form of the
  // keyboard, not the emoji.
  label: { text: '⌨\uFE0E↓' },
  hide: true,
} as const;

// A palette of PALETTE_ROWS rows, with a column right of it with delete, the
// slot keys and hide, and a row under both with the navigation keys. The
// side column's and the navigation keys are as wide as a palette's keys
// when it has PALETTE_COLUMNS columns. A palette with more, such as the
// letters, has narrower keys.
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
    // As wide as the side column's keys, from the left: the bottom row has
    // one key fewer than there are columns, so its right end stays empty.
    ...NAVIGATION_KEYS.map((key, i) => ({
      key,
      x: i * (unit + gap),
      y: top(PALETTE_ROWS),
      width: unit,
      action: true,
    })),
  ];
};

export type KeypadProps = {
  readonly width: number;
  readonly keypadStyle: MathKeypadStyle;
  readonly bottomInset: number;
  readonly onPress: (key: KeypadKey) => void;
  readonly onHide: () => void;
};

// The keys: a row of tabs, then a grid that one Canvas draws, so that the
// keypad needs one Skia surface rather than one per key. Transparent
// Pressables on top of it handle the presses.
export const Keypad = (props: KeypadProps): React.ReactElement => {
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

const styles = StyleSheet.create({
  keypad: { alignItems: 'center' },
  tabs: { flexDirection: 'row', height: 34 },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  key: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
