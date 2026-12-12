import * as React from 'react';
import {
  AlphaType,
  Canvas,
  ColorType,
  Picture,
} from '@shopify/react-native-skia';
import type { SkPicture } from '@shopify/react-native-skia';
import { PixelRatio } from 'react-native';

import { drawsOnCpu } from './draws-on-cpu';
import { drawPictureToImage } from './raster-image';

/**
 * Plays `picture` back on the CPU, with a raster surface (see
 * `drawPictureToImage`), and reads its pixels.
 *
 * @param picture The picture to draw, with its top-left corner at (0, 0).
 * @param width The width of the image, in pixels.
 * @param height The height of the image, in pixels.
 * @param scale How many pixels a unit of the picture is drawn as.
 * @returns The image's pixels, four bytes (red, green, blue and alpha, not
 *   premultiplied) a pixel, row by row, as `ImageData` holds them; or null
 *   when Skia can't make a surface that size, such as an empty one.
 */
export const rasterizePicture = (
  picture: SkPicture,
  width: number,
  height: number,
  scale: number,
): Uint8Array | null => {
  const image = drawPictureToImage(picture, width, height, scale);
  if (!image) {
    return null;
  }
  const pixels = image.readPixels(0, 0, {
    width,
    height,
    colorType: ColorType.RGBA_8888,
    alphaType: AlphaType.Unpremul,
  });
  image.dispose();
  return pixels instanceof Uint8Array ? pixels : null;
};

// The largest <canvas> that every browser draws: Safari's limits are 16384
// pixels a side and 16,777,216 pixels in all, the smallest of the major
// browsers'. A bigger one draws nothing.
const MAX_CANVAS_SIDE = 16384;
const MAX_CANVAS_AREA = 16_777_216;

/** The size of a canvas, and how many of its pixels a point is drawn as. */
export type CanvasSize = {
  readonly pixelWidth: number;
  readonly pixelHeight: number;
  readonly ratio: number;
};

/**
 * The size of the canvas to draw math `width` by `height` points in size
 * into: at the screen's density, or less, if that would make a canvas bigger
 * than a browser draws. Long math is then a little blurry rather than blank.
 * The ratio is then the largest within each limit, made a little smaller
 * until the rounded-up size fits too.
 *
 * @param width The math's width, in points.
 * @param height The math's height, in points.
 * @param pixelRatio The screen's pixels per point.
 * @returns The canvas's size in pixels, and the pixels per point it's drawn
 *   at.
 */
export const getCanvasSize = (
  width: number,
  height: number,
  pixelRatio: number,
): CanvasSize => {
  const sizeAt = (ratio: number): CanvasSize => ({
    pixelWidth: Math.ceil(width * ratio),
    pixelHeight: Math.ceil(height * ratio),
    ratio,
  });
  const fits = ({ pixelWidth, pixelHeight }: CanvasSize): boolean =>
    pixelWidth <= MAX_CANVAS_SIDE &&
    pixelHeight <= MAX_CANVAS_SIDE &&
    pixelWidth * pixelHeight <= MAX_CANVAS_AREA;
  let size = sizeAt(pixelRatio);
  if (fits(size)) {
    return size;
  }
  let ratio = Math.min(
    MAX_CANVAS_SIDE / width,
    MAX_CANVAS_SIDE / height,
    Math.sqrt(MAX_CANVAS_AREA / (width * height)),
  );
  size = sizeAt(ratio);
  while (!fits(size)) {
    ratio *= 0.999;
    size = sizeAt(ratio);
  }
  return size;
};

type Props = {
  readonly picture: SkPicture;
  readonly width: number;
  readonly height: number;
};

// A <canvas> with a 2D context, which the picture is drawn into on the CPU.
// It takes no WebGL context, so a page can have any number of them. It's
// drawn at the screen's density, so that it's as sharp as a Skia Canvas,
// unless that would be bigger than a browser draws (see getCanvasSize). It's
// drawn in a layout effect, before the browser paints, so that a new picture,
// such as the editor's after a key press, never shows a frame of the old one.
// ImageData gets a view of the pixels, not a copy: readPixels makes a new
// ArrayBuffer, never a SharedArrayBuffer, so the cast is safe.
//
// The comments are up here rather than in the function: Jest, whose tests
// never take this path, counts comment lines in an uncovered function as
// missed, and Codecov merges that with Vitest's coverage.
const CpuCanvas = ({ picture, width, height }: Props): React.ReactElement => {
  const ref = React.useRef<HTMLCanvasElement>(null);
  const { pixelWidth, pixelHeight, ratio } = getCanvasSize(
    width,
    height,
    PixelRatio.get(),
  );
  React.useLayoutEffect(() => {
    const context = ref.current?.getContext('2d');
    if (!context) {
      return;
    }
    const pixels = rasterizePicture(picture, pixelWidth, pixelHeight, ratio);
    if (!pixels) {
      context.clearRect(0, 0, pixelWidth, pixelHeight);
      return;
    }
    context.putImageData(
      new ImageData(
        new Uint8ClampedArray(
          pixels.buffer as ArrayBuffer,
          pixels.byteOffset,
          pixels.length,
        ),
        pixelWidth,
        pixelHeight,
      ),
      0,
      0,
    );
  }, [picture, pixelWidth, pixelHeight, ratio]);
  return React.createElement('canvas', {
    ref,
    width: pixelWidth,
    height: pixelHeight,
    style: { display: 'block', width, height },
  });
};

/**
 * Draws a recorded picture in a view `width` by `height` in size: in a Skia
 * `Canvas` on iOS and Android, and on the CPU into a plain `<canvas>` on the
 * web, so that each piece of math on a page doesn't take one of the few
 * WebGL contexts a browser allows (see `drawsOnCpu`).
 */
export const PictureCanvas = (props: Props): React.ReactElement => {
  const { picture, width, height } = props;
  if (drawsOnCpu()) {
    return <CpuCanvas picture={picture} width={width} height={height} />;
  }
  return (
    // Skia's web Canvas puts its style straight on a <div>, so it must be
    // one plain object, not an array or a StyleSheet ID.
    <Canvas style={{ width, height }}>
      <Picture picture={picture} />
    </Canvas>
  );
};
