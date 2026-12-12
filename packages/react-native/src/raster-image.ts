import { Skia } from '@shopify/react-native-skia';
import type { SkImage, SkPicture } from '@shopify/react-native-skia';

/**
 * Plays `picture` back into an image on the CPU, with a raster surface. On
 * the web, Skia's own off-screen drawing (`drawAsImage` and
 * `Surface.MakeOffscreen`) makes a new WebGL context for every image, and
 * browsers keep only about 16 of them on a page. A raster surface takes none.
 * The keypad's key images and, on the web, all math are drawn this way.
 *
 * @param picture The picture to draw, with its top-left corner at (0, 0).
 * @param width The width of the image, in pixels.
 * @param height The height of the image, in pixels.
 * @param scale How many pixels a unit of the picture is drawn as.
 * @returns The image, which the caller disposes of; or null when Skia can't
 *   make a surface that size, such as an empty one.
 */
export const drawPictureToImage = (
  picture: SkPicture,
  width: number,
  height: number,
  scale = 1,
): SkImage | null => {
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
  surface.dispose();
  return image;
};
