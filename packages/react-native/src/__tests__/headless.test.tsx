// A placeholder for the render snapshot tests: Skia's headless mode draws with
// CanvasKit (Skia compiled to WebAssembly) in Node, so a test can draw a
// scene off screen and check its pixels. See
// https://shopify.github.io/react-native-skia/docs/getting-started/headless
import * as React from 'react';
import { LoadSkiaWeb } from '@shopify/react-native-skia/lib/module/web';

type Headless = typeof import('@shopify/react-native-skia/lib/module/headless');

let headless: Headless;

beforeAll(async () => {
  await LoadSkiaWeb();
  // The headless module reads the CanvasKit instance that LoadSkiaWeb sets up,
  // so it's imported after it.
  headless = await import('@shopify/react-native-skia/lib/module/headless');
});

test('draws off screen with CanvasKit', async () => {
  const { makeOffscreenSurface, drawOffscreen, Rect } = headless;
  const surface = makeOffscreenSurface(20, 10);
  const image = await drawOffscreen(
    surface,
    <Rect x={10} y={0} width={10} height={10} color="#ff0000" />,
  );
  const pixels = image.readPixels(0, 0, image.getImageInfo());
  expect(pixels).not.toBeNull();
  const at = (x: number, y: number): number[] => {
    const i = (y * 20 + x) * 4;
    return [...(pixels as Uint8Array).slice(i, i + 4)];
  };
  // Left half untouched (transparent), right half red.
  expect(at(2, 5)).toEqual([0, 0, 0, 0]);
  expect(at(15, 5)).toEqual([255, 0, 0, 255]);
});
