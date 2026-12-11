import * as React from 'react';
import {
  Canvas,
  Group,
  Image,
  RoundedRect,
  Skia,
  drawAsPicture,
} from '@shopify/react-native-skia';
import type { SkImage, SkSize } from '@shopify/react-native-skia';
import { PixelRatio, Pressable, StyleSheet, View } from 'react-native';

import * as Typesetter from '@math-blocks/typesetter';
import type { FontData } from '@math-blocks/opentype';
import * as Tex from '@math-blocks/tex';
import { macros } from '@math-blocks/tex';

import { drawScene } from '@math-blocks/react-native';

// An on-screen keypad whose key labels are math, typeset once and drawn off
// screen into images. Each frame then draws one image per key, rather than
// typesetting the label and drawing every glyph outline again.

// Records `element` and plays it back into an image, off screen. It's
// drawAsImage from Skia, except that it draws on the CPU, with a raster
// surface. On the web, drawAsImage's Surface.MakeOffscreen makes a new WebGL
// context for every image: drawing 16 labels took about 2 seconds, and past
// the browser's limit of about 16 contexts it starts losing old ones. Labels
// are small, so drawing them on the CPU costs little, on any platform.
const drawAsRasterImage = async (
  element: React.ReactElement,
  size: SkSize,
): Promise<SkImage | null> => {
  const picture = await drawAsPicture(element);
  const surface = Skia.Surface.Make(size.width, size.height);
  if (!surface) {
    picture.dispose();
    return null;
  }
  surface.getCanvas().drawPicture(picture);
  surface.flush();
  const image = surface.makeImageSnapshot();
  surface.dispose();
  picture.dispose();
  return image;
};

const operators = Object.keys(macros).filter((key) => key === macros[key]);

export type Key = {
  // What the key shows, as TeX. Empty rows, as in `\frac{}{}`, are drawn as
  // placeholders.
  readonly label: string;
  // What screen readers call the key.
  readonly name: string;
};

export type KeyImage = {
  readonly image: SkImage;
  // The label's size in points (density-independent pixels). The image is
  // this size times the pixel ratio it was drawn at.
  readonly width: number;
  readonly height: number;
};

// The images are drawn at the screen's density, so that they're as sharp as
// math drawn straight onto the screen. They're cached per font, size, color
// and density: if any of them changes, the labels are drawn again.
const cache = new WeakMap<FontData, Map<string, Promise<KeyImage | null>>>();

/**
 * Typesets `tex` and draws it into an image, off screen, at `pixelRatio`
 * pixels per point. Returns null when the TeX doesn't parse or Skia can't
 * make a surface.
 */
export const renderKeyImage = (
  tex: string,
  fontData: FontData,
  fontSize: number,
  colors: LabelColors,
  pixelRatio: number,
): Promise<KeyImage | null> => {
  let images = cache.get(fontData);
  if (!images) {
    images = new Map();
    cache.set(fontData, images);
  }
  const cacheKey = `${fontSize}|${colors.label}|${colors.placeholder}|${pixelRatio}|${tex}`;
  let result = images.get(cacheKey);
  if (!result) {
    result = (async (): Promise<KeyImage | null> => {
      let row;
      try {
        row = Tex.parse(tex);
      } catch {
        return null;
      }
      const scene = Typesetter.typeset(
        row,
        {
          fontData,
          baseFontSize: fontSize,
          mathStyle: Typesetter.MathStyle.Text,
          cramped: false,
          renderMode: Typesetter.RenderMode.Static,
          emptyRowPlaceholders: true,
          operators,
        },
        {},
      );
      const { width, height } = Typesetter.SceneGraph.getSceneSize(scene);
      const image = await drawAsRasterImage(
        <Group transform={[{ scale: pixelRatio }]}>
          {drawScene(scene, {
            color: colors.label,
            placeholders: 'solid',
            placeholderColors: {
              solidBackground: colors.placeholder,
            },
          })}
        </Group>,
        {
          width: Math.ceil(width * pixelRatio),
          height: Math.ceil(height * pixelRatio),
        },
      );
      return image ? { image, width, height } : null;
    })().catch((error: unknown) => {
      // Forget the failure, so the next render draws the label again.
      images.delete(cacheKey);
      throw error;
    });
    images.set(cacheKey, result);
  }
  return result;
};

type LabelColors = {
  readonly label: string;
  // The fill of the placeholders in empty rows, as in `\frac{}{}`.
  readonly placeholder: string;
};

/** Draws each key's label off screen, once, and returns the images. */
export const useKeyImages = (
  keys: readonly Key[],
  fontData: FontData,
  fontSize: number,
  colors: LabelColors,
): {
  readonly images: readonly (KeyImage | null)[] | null;
  // How long drawing the images took, in milliseconds. It's near zero when
  // they were already cached.
  readonly time: number;
} => {
  const pixelRatio = PixelRatio.get();
  const [state, setState] = React.useState<{
    readonly images: readonly (KeyImage | null)[];
    readonly time: number;
  } | null>(null);
  React.useEffect(() => {
    let cancelled = false;
    const start = performance.now();
    void Promise.all(
      keys.map((key) =>
        // A label that fails to draw leaves its key blank, rather than the
        // whole keypad.
        renderKeyImage(key.label, fontData, fontSize, colors, pixelRatio).catch(
          () => null,
        ),
      ),
    ).then((images) => {
      if (!cancelled) {
        setState({ images, time: performance.now() - start });
      }
    });
    return () => {
      cancelled = true;
    };
    // The colors are listed one by one, since the object is new each render.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [keys, fontData, fontSize, colors.label, colors.placeholder, pixelRatio]);
  return { images: state?.images ?? null, time: state?.time ?? 0 };
};

/**
 * How the keypad looks. Everything here can change while the app runs: a
 * change to the label's color or size draws the labels into new images, and
 * the rest only changes how the images are drawn.
 */
export type KeypadStyle = {
  readonly keyWidth: number;
  readonly keyHeight: number;
  readonly gap: number;
  readonly radius: number;
  readonly background: string;
  readonly pressedBackground: string;
  // A border around each key; 0 for none.
  readonly borderWidth: number;
  readonly borderColor: string;
  readonly labelColor: string;
  readonly placeholderColor: string;
  // The labels' font size, in points.
  readonly labelSize: number;
};

export const DEFAULT_KEYPAD_STYLE: KeypadStyle = {
  keyWidth: 72,
  keyHeight: 56,
  gap: 6,
  radius: 8,
  background: '#f3f4f6',
  pressedBackground: '#d0d7de',
  borderWidth: 0,
  borderColor: '#afb8c1',
  labelColor: '#1f2328',
  placeholderColor: '#cfcfcf',
  labelSize: 24,
};

type Props<K extends Key> = {
  readonly keys: readonly K[];
  readonly fontData: FontData;
  // The most keys in a row. There are fewer when `maxWidth` is too narrow
  // for them.
  readonly columns: number;
  readonly maxWidth?: number;
  readonly onPress: (key: K) => void;
  readonly keypadStyle?: Partial<KeypadStyle>;
  // Called once the labels are drawn, with how long that took.
  readonly onRendered?: (time: number) => void;
  readonly testID?: string;
};

/**
 * The keypad: one Canvas draws every key, so that a page with a keypad
 * needs one Skia surface rather than one per key. Transparent Pressables on
 * top of it handle the presses.
 */
export const Keypad = <K extends Key>(props: Props<K>): React.ReactElement => {
  const { keys, fontData, onPress, onRendered, maxWidth } = props;
  const {
    keyWidth,
    keyHeight,
    gap,
    radius,
    background,
    pressedBackground,
    borderWidth,
    borderColor,
    labelColor,
    placeholderColor,
    labelSize,
  } = { ...DEFAULT_KEYPAD_STYLE, ...props.keypadStyle };
  const { images, time } = useKeyImages(keys, fontData, labelSize, {
    label: labelColor,
    placeholder: placeholderColor,
  });
  const [pressed, setPressed] = React.useState<number | null>(null);

  React.useEffect(() => {
    if (images) {
      onRendered?.(time);
    }
  }, [images, time, onRendered]);

  const columns = Math.max(
    1,
    Math.min(
      props.columns,
      maxWidth === undefined
        ? props.columns
        : Math.floor((maxWidth + gap) / (keyWidth + gap)),
    ),
  );
  const rows = Math.ceil(keys.length / columns);
  const width = columns * keyWidth + (columns - 1) * gap;
  const height = rows * keyHeight + (rows - 1) * gap;
  const position = (i: number): { x: number; y: number } => ({
    x: (i % columns) * (keyWidth + gap),
    y: Math.floor(i / columns) * (keyHeight + gap),
  });

  return (
    <View style={{ width, height }} testID={props.testID}>
      <Canvas style={{ width, height }}>
        {keys.map((key, i) => {
          const { x, y } = position(i);
          const keyImage = images?.[i];
          // The label is centred in the key, and drawn at its size in points:
          // the image has more pixels than that on a dense screen.
          const imageX = x + (keyWidth - (keyImage?.width ?? 0)) / 2;
          const imageY = y + (keyHeight - (keyImage?.height ?? 0)) / 2;
          return (
            <Group key={key.label}>
              <RoundedRect
                x={x}
                y={y}
                width={keyWidth}
                height={keyHeight}
                r={radius}
                color={pressed === i ? pressedBackground : background}
              />
              {borderWidth > 0 && (
                // Inset by half the border, so that it stays inside the key.
                <RoundedRect
                  x={x + borderWidth / 2}
                  y={y + borderWidth / 2}
                  width={keyWidth - borderWidth}
                  height={keyHeight - borderWidth}
                  r={Math.max(0, radius - borderWidth / 2)}
                  color={borderColor}
                  style="stroke"
                  strokeWidth={borderWidth}
                />
              )}
              {keyImage && (
                <Image
                  image={keyImage.image}
                  x={Math.round(imageX)}
                  y={Math.round(imageY)}
                  width={keyImage.width}
                  height={keyImage.height}
                />
              )}
            </Group>
          );
        })}
      </Canvas>
      {keys.map((key, i) => {
        const { x, y } = position(i);
        return (
          <Pressable
            key={key.label}
            accessibilityRole="button"
            accessibilityLabel={key.name}
            onPressIn={() => setPressed(i)}
            onPressOut={() => setPressed(null)}
            onPress={() => onPress(key)}
            style={[
              styles.hit,
              { left: x, top: y, width: keyWidth, height: keyHeight },
            ]}
          />
        );
      })}
    </View>
  );
};

const styles = StyleSheet.create({
  hit: { position: 'absolute' },
});
