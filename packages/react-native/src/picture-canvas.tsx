import * as React from 'react';
import {
  AlphaType,
  Canvas,
  ColorType,
  Picture,
  Skia,
} from '@shopify/react-native-skia';
import type { SkPicture } from '@shopify/react-native-skia';
import { PixelRatio } from 'react-native';

import { drawsOnCpu } from './draws-on-cpu';

/**
 * Plays `picture` back on the CPU, with a raster surface, and reads its
 * pixels, as the keypad's key images are drawn.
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
  if (width <= 0 || height <= 0) {
    return null;
  }
  const surface = Skia.Surface.Make(width, height);
  if (!surface) {
    return null;
  }
  const canvas = surface.getCanvas();
  canvas.clear(Skia.Color('transparent'));
  canvas.scale(scale, scale);
  canvas.drawPicture(picture);
  surface.flush();
  const image = surface.makeImageSnapshot();
  const pixels = image.readPixels(0, 0, {
    width,
    height,
    colorType: ColorType.RGBA_8888,
    alphaType: AlphaType.Unpremul,
  });
  image.dispose();
  surface.dispose();
  return pixels instanceof Uint8Array ? pixels : null;
};

type Props = {
  readonly picture: SkPicture;
  readonly width: number;
  readonly height: number;
};

// A <canvas> with a 2D context, which the picture is drawn into on the CPU.
// It takes no WebGL context, so a page can have any number of them. It's
// drawn at the screen's density, so that it's as sharp as a Skia Canvas, and
// in a layout effect, before the browser paints, so that a new picture, such
// as the editor's after a key press, never shows a frame of the old one.
//
// The comments are up here rather than in the function: Jest, whose tests
// never take this path, counts comment lines in an uncovered function as
// missed, and Codecov merges that with Vitest's coverage.
const CpuCanvas = ({ picture, width, height }: Props): React.ReactElement => {
  const ref = React.useRef<HTMLCanvasElement>(null);
  const ratio = PixelRatio.get();
  const pixelWidth = Math.ceil(width * ratio);
  const pixelHeight = Math.ceil(height * ratio);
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
      new ImageData(new Uint8ClampedArray(pixels), pixelWidth, pixelHeight),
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
