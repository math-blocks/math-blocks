import * as React from 'react';
import { Group, Skia, drawAsPicture } from '@shopify/react-native-skia';
import type { SkImage, SkSize } from '@shopify/react-native-skia';
import { PixelRatio } from 'react-native';

import type { FontData } from '@math-blocks/opentype';
import * as TeX from '@math-blocks/tex';
import * as Typesetter from '@math-blocks/typesetter';

import { drawScene } from './draw-scene';

// The keypad's math labels are typeset once and drawn off screen into
// images. Each frame then draws one image per key, rather than typesetting
// the label and drawing every glyph outline again.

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

export type KeyImage = {
  readonly image: SkImage;
  // The label's size in points (density-independent pixels). The image is
  // this size times the pixel ratio it was drawn at.
  readonly width: number;
  readonly height: number;
  /**
   * How far the math axis, where a fraction's bar and the middle of `+`
   * sit, is below the image's top, in points. The keypad lines it up with
   * the middle of the key, so that labels sit at the same height whatever
   * their glyphs' ascenders and descenders, as they would in a line of math.
   */
  readonly axis: number;
};

export type LabelColors = {
  readonly label: string;
  // The fill of the placeholders in empty rows, as in `\frac{}{}`.
  readonly placeholder: string;
};

// The images are drawn at the screen's density, so that they're as sharp as
// math drawn straight onto the screen. They're cached per font, size, color
// and density: if any of them changes, the labels are drawn again.
const cache = new WeakMap<FontData, Map<string, Promise<KeyImage | null>>>();

/**
 * Typesets `tex` and draws it into an image, off screen, at `pixelRatio`
 * pixels per point. Returns null when Skia can't make a surface.
 */
const renderKeyImage = (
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
      // The labels are the keypad's own, which all parse. A label that
      // failed to would reject, and useKeyImages leaves its key blank.
      const row = TeX.parse(tex);
      const scene = Typesetter.typeset(
        row,
        {
          fontData,
          baseFontSize: fontSize,
          mathStyle: Typesetter.MathStyle.Text,
          cramped: false,
          renderMode: Typesetter.RenderMode.Static,
          emptyRowPlaceholders: true,
          operators: TeX.operators,
        },
        {},
      );
      const { width, height } = Typesetter.SceneGraph.getSceneSize(scene);
      // drawScene moves the content down by the offset's y, and the
      // content's baseline is its height below its top.
      const baseline =
        Typesetter.SceneGraph.getSceneOffset(scene).y +
        scene.content.bounds.height;
      const axis =
        baseline - fontSize * fontData.font.math.constants.axisHeight;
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
      return image ? { image, width, height, axis } : null;
    })().catch((error: unknown) => {
      // Forget the failure, so the next render draws the label again.
      images.delete(cacheKey);
      throw error;
    });
    images.set(cacheKey, result);
  }
  return result;
};

/**
 * Draws each label off screen, once, and returns the images by label, or
 * null until they're drawn. A label that fails to draw is left out, so its
 * key is blank, rather than the whole keypad. Without a font, nothing is
 * drawn.
 */
export const useKeyImages = (
  labels: readonly string[],
  fontData: FontData,
  fontSize: number,
  colors: LabelColors,
): ReadonlyMap<string, KeyImage> | null => {
  const pixelRatio = PixelRatio.get();
  const [images, setImages] = React.useState<ReadonlyMap<
    string,
    KeyImage
  > | null>(null);
  React.useEffect(() => {
    if (!fontData.font) {
      return;
    }
    let cancelled = false;
    void Promise.all(
      labels.map(async (label) => {
        const image = await renderKeyImage(
          label,
          fontData,
          fontSize,
          colors,
          pixelRatio,
        ).catch(() => null);
        return [label, image] as const;
      }),
    ).then((entries) => {
      if (!cancelled) {
        const map = new Map<string, KeyImage>();
        for (const [label, image] of entries) {
          if (image) {
            map.set(label, image);
          }
        }
        setImages(map);
      }
    });
    return () => {
      cancelled = true;
    };
    // The colors are listed one by one, since the object is new each render.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [
    labels,
    fontData,
    fontSize,
    colors.label,
    colors.placeholder,
    pixelRatio,
  ]);
  return images;
};
