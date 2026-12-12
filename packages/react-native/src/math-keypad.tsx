import * as React from 'react';
import { Canvas, Image, Path, RoundedRect } from '@shopify/react-native-skia';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { FontData } from '@math-blocks/opentype';
import { FontDataContext } from '@math-blocks/react-common';

import { useKeyImages } from './key-images';
import {
  LANDSCAPE_COLUMNS,
  LANDSCAPE_ROWS,
  NAVIGATION_KEYS,
  PALETTES,
  PORTRAIT_COLUMNS,
  PORTRAIT_ROWS,
} from './keypad-keys';
import type { KeypadIcon, KeypadKey, KeypadPalette } from './keypad-keys';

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
  /** The keys' height when the screen is taller than it is wide. */
  readonly keyHeight: number;
  /**
   * The keys' height on a short, wide screen, such as a phone turned
   * sideways, where the keypad has three rows of keys instead of five.
   */
  readonly landscapeKeyHeight: number;
  readonly gap: number;
  readonly radius: number;
  /**
   * The widest the keys get, in points, on a tablet or in a browser. Past
   * it, they're centred.
   */
  readonly maxWidth: number;
  /** The widest the keys get on a short, wide screen. */
  readonly landscapeMaxWidth: number;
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
    landscapeKeyHeight: 40,
    gap: 6,
    radius: 6,
    maxWidth: 640,
    landscapeMaxWidth: 960,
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
    landscapeKeyHeight: 40,
    gap: 6,
    radius: 6,
    maxWidth: 640,
    landscapeMaxWidth: 960,
  },
};

// Every math label, drawn once when the keypad is first shown, so that
// switching tabs shows them at once.
const MATH_LABELS: readonly string[] = [
  ...new Set(
    PALETTES.flatMap((palette) =>
      [...palette.portrait.keys, ...palette.landscape.keys].flatMap((key) =>
        key && 'tex' in key.label ? [key.label.tex] : [],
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

/** Which of its two layouts the keypad uses. */
export type KeypadOrientation = 'portrait' | 'landscape';

// The row of tabs above the keys.
const TAB_HEIGHT = 34;

// A navigation key's place right of the palette: its column and row, and
// how many columns it spans.
type Place = readonly [
  key: KeypadKey | typeof HIDE_KEY,
  column: number,
  row: number,
  span?: number,
];

const N = NAVIGATION_KEYS;

// Each orientation's grid: the palette on the left, `paletteColumns` keys
// wide, and the navigation keys right of it, `navigationColumns` wide.
const LAYOUTS: Record<
  KeypadOrientation,
  {
    readonly rows: number;
    readonly paletteColumns: number;
    readonly navigationColumns: number;
    readonly navigation: readonly Place[];
  }
> = {
  // Two columns, in pairs.
  portrait: {
    rows: PORTRAIT_ROWS,
    paletteColumns: PORTRAIT_COLUMNS,
    navigationColumns: 2,
    navigation: [
      [HIDE_KEY, 0, 0],
      [N.delete, 1, 0],
      [N.undo, 0, 1],
      [N.redo, 1, 1],
      [N.exitBackward, 0, 2],
      [N.exitForward, 1, 2],
      [N.up, 0, 3],
      [N.down, 1, 3],
      [N.left, 0, 4],
      [N.right, 1, 4],
    ],
  },
  // The arrows in an inverted T, with undo and redo either side of ↑, and
  // the out keys twice as wide under them.
  landscape: {
    rows: LANDSCAPE_ROWS,
    paletteColumns: LANDSCAPE_COLUMNS,
    navigationColumns: 4,
    navigation: [
      [N.undo, 0, 0],
      [N.up, 1, 0],
      [N.redo, 2, 0],
      [N.delete, 3, 0],
      [N.left, 0, 1],
      [N.down, 1, 1],
      [N.right, 2, 1],
      [HIDE_KEY, 3, 1],
      [N.exitBackward, 0, 2, 2],
      [N.exitForward, 2, 2, 2],
    ],
  },
};

/** The height of the keys, without the tabs, padding or inset. */
const keysHeight = (
  style: MathKeypadStyle,
  orientation: KeypadOrientation,
): number => {
  const { rows } = LAYOUTS[orientation];
  const keyHeight =
    orientation === 'portrait' ? style.keyHeight : style.landscapeKeyHeight;
  return rows * keyHeight + (rows - 1) * style.gap;
};

// The most of the provider's height the portrait keypad takes before the
// keypad switches to its landscape layout.
const MAX_PORTRAIT_FRACTION = 0.4;

/**
 * Which layout the keypad uses in a provider of the given size: landscape,
 * with three rows of keys, when the provider is wider than it is tall and
 * the portrait keypad would take more than MAX_PORTRAIT_FRACTION of its
 * height, as on a phone turned sideways. A tablet or a browser window
 * that's wide but tall enough keeps the portrait layout.
 */
export const getKeypadOrientation = (
  style: MathKeypadStyle,
  width: number,
  height: number,
  bottomInset: number,
): KeypadOrientation => {
  const portraitHeight =
    TAB_HEIGHT + keysHeight(style, 'portrait') + 3 * style.gap + bottomInset;
  return width > height && portraitHeight > height * MAX_PORTRAIT_FRACTION
    ? 'landscape'
    : 'portrait';
};

const getCells = (
  palette: KeypadPalette,
  orientation: KeypadOrientation,
  width: number,
  keyHeight: number,
  gap: number,
): Cell[] => {
  const layout = LAYOUTS[orientation];
  const grid = palette[orientation];
  // The width of one column of the whole grid, which the navigation keys
  // and a palette of paletteColumns keys have.
  const units = layout.paletteColumns + layout.navigationColumns;
  const unit = (width - (units - 1) * gap) / units;
  const paletteWidth =
    layout.paletteColumns * unit + (layout.paletteColumns - 1) * gap;
  const keyWidth = (paletteWidth - (grid.columns - 1) * gap) / grid.columns;
  const top = (row: number): number => row * (keyHeight + gap);
  const left = paletteWidth + gap;
  return [
    ...grid.keys.flatMap((key, i) =>
      key
        ? [
            {
              key,
              x: (i % grid.columns) * (keyWidth + gap),
              y: top(Math.floor(i / grid.columns)),
              width: keyWidth,
              action: false,
            },
          ]
        : [],
    ),
    ...layout.navigation.map(([key, column, row, span = 1]) => ({
      key,
      x: left + column * (unit + gap),
      y: top(row),
      width: span * unit + (span - 1) * gap,
      action: true,
    })),
  ];
};

// The icons, as SVG paths in a 24 by 24 box, drawn with the same stroke
// so that they weigh the same: arrows, and U-turn arrows back to the left
// for undo and on to the right for redo.
const ICON_PATHS: Record<KeypadIcon, string> = {
  left: 'M19 12H5M11 6L5 12L11 18',
  right: 'M5 12H19M13 6L19 12L13 18',
  up: 'M12 19V5M6 11L12 5L18 11',
  down: 'M12 5V19M6 13L12 19L18 13',
  undo: 'M9 13L4 8L9 3M4 8H14.5A5.5 5.5 0 0 1 14.5 19H10',
  redo: 'M15 13L20 8L15 3M20 8H9.5A5.5 5.5 0 0 0 9.5 19H14',
};

// The least space between a math label and its key's sides.
const LABEL_MARGIN = 3;

// An icon's size and stroke, in points, for a text size of 17, the size
// the other navigation keys' labels are drawn at.
const ICON_SIZE = 20 / 17;
const ICON_STROKE = 1.3 / 17;

export type KeypadProps = {
  /** The width of the provider, from edge to edge. */
  readonly width: number;
  readonly orientation: KeypadOrientation;
  readonly keypadStyle: MathKeypadStyle;
  readonly bottomInset: number;
  /** Space to keep the keys clear of on each side, such as a notch. */
  readonly leftInset: number;
  readonly rightInset: number;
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

  const { orientation, leftInset, rightInset } = props;
  const landscape = orientation === 'landscape';
  const keyHeight = landscape ? s.landscapeKeyHeight : s.keyHeight;
  const width =
    Math.min(
      props.width - leftInset - rightInset,
      landscape ? s.landscapeMaxWidth : s.maxWidth,
    ) -
    2 * s.gap;
  const height = keysHeight(s, orientation);
  const cells = getCells(PALETTES[tab], orientation, width, keyHeight, s.gap);
  const iconSize = Math.round(s.textSize * ICON_SIZE);

  return (
    <View
      style={[
        styles.keypad,
        {
          backgroundColor: s.background,
          padding: s.gap,
          paddingLeft: s.gap + leftInset,
          paddingRight: s.gap + rightInset,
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
            // A label wider than its key, such as sin⁻¹ on a narrow
            // phone, is drawn smaller, to leave a margin either side.
            const scale = image
              ? Math.min(1, (keyWidth - 2 * LABEL_MARGIN) / image.width)
              : 1;
            return (
              <React.Fragment key={cell.key.name}>
                <RoundedRect
                  x={x}
                  y={y}
                  width={keyWidth}
                  height={keyHeight}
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
                    x={Math.round(x + (keyWidth - image.width * scale) / 2)}
                    y={Math.round(y + keyHeight / 2 - image.axis * scale)}
                    width={image.width * scale}
                    height={image.height * scale}
                  />
                )}
                {'icon' in cell.key.label && (
                  // Centred on the key, scaled from its 24 by 24 box.
                  <Path
                    path={ICON_PATHS[cell.key.label.icon]}
                    style="stroke"
                    strokeWidth={(s.textSize * ICON_STROKE * 24) / iconSize}
                    strokeCap="round"
                    strokeJoin="round"
                    color={s.labelColor}
                    transform={[
                      { translateX: x + (keyWidth - iconSize) / 2 },
                      { translateY: y + (keyHeight - iconSize) / 2 },
                      { scale: iconSize / 24 },
                    ]}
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
                { left: x, top: y, width: keyWidth, height: keyHeight },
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
  tabs: { flexDirection: 'row', height: TAB_HEIGHT },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  key: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
