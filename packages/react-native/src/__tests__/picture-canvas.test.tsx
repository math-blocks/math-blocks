/**
 * @vitest-environment jsdom
 */
// Drawing math on the CPU, as MathView and the editor do on the web.
import * as React from 'react';
import { render } from '@testing-library/react';
import { LoadSkiaWeb } from '@shopify/react-native-skia/lib/module/web';
import type { SkPicture } from '@shopify/react-native-skia';

import type * as PictureCanvasModule from '../picture-canvas';

// vitest-setup.ts turns drawing on the CPU off for the other tests.
vi.unmock('../draws-on-cpu');

let Skia: typeof import('@shopify/react-native-skia').Skia;
let rasterizePicture: typeof PictureCanvasModule.rasterizePicture;
let PictureCanvas: typeof PictureCanvasModule.PictureCanvas;

beforeAll(async () => {
  await LoadSkiaWeb();
  // Imported after LoadSkiaWeb, which sets up the CanvasKit they draw with.
  ({ Skia } = await import('@shopify/react-native-skia'));
  ({ rasterizePicture, PictureCanvas } = await import('../picture-canvas'));
});

// A picture of a red square, 4 by 4, at (2, 2).
const square = (color = 'red'): SkPicture => {
  const recorder = Skia.PictureRecorder();
  const canvas = recorder.beginRecording();
  const paint = Skia.Paint();
  paint.setColor(Skia.Color(color));
  canvas.drawRect(Skia.XYWHRect(2, 2, 4, 4), paint);
  const picture = recorder.finishRecordingAsPicture();
  recorder.dispose();
  return picture;
};

// The red, green, blue and alpha of the pixel at (x, y).
const pixelAt = (
  pixels: Uint8Array,
  width: number,
  x: number,
  y: number,
): number[] =>
  Array.from(pixels.slice((y * width + x) * 4, (y * width + x) * 4 + 4));

describe('rasterizePicture', () => {
  test('draws the picture at the scale, onto a transparent image', () => {
    // Scaled by 2, the square covers (4, 4) to (12, 12) of a 16 by 16 image.
    const pixels = rasterizePicture(square(), 16, 16, 2);
    expect(pixels).toHaveLength(16 * 16 * 4);
    expect(pixelAt(pixels!, 16, 4, 4)).toEqual([255, 0, 0, 255]);
    expect(pixelAt(pixels!, 16, 11, 11)).toEqual([255, 0, 0, 255]);
    expect(pixelAt(pixels!, 16, 3, 3)).toEqual([0, 0, 0, 0]);
    expect(pixelAt(pixels!, 16, 12, 12)).toEqual([0, 0, 0, 0]);
  });

  test('leaves the color unpremultiplied, as ImageData has it', () => {
    const pixels = rasterizePicture(square('rgba(255, 0, 0, 0.5)'), 8, 8, 1);
    const [r, g, b, a] = pixelAt(pixels!, 8, 3, 3);
    expect([r, g, b]).toEqual([255, 0, 0]);
    expect(a).toBeCloseTo(128, -1);
  });

  test('returns null for an empty image', () => {
    expect(rasterizePicture(square(), 0, 10, 1)).toBeNull();
    expect(rasterizePicture(square(), 10, 0, 1)).toBeNull();
  });

  test('returns null when Skia can’t make a surface', () => {
    const make = vi.spyOn(Skia.Surface, 'Make').mockReturnValue(null);
    expect(rasterizePicture(square(), 8, 8, 1)).toBeNull();
    make.mockRestore();
  });
});

describe('PictureCanvas on the web', () => {
  let putImageData: ReturnType<typeof vi.fn>;
  let clearRect: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    putImageData = vi.fn();
    clearRect = vi.fn();
    // jsdom has no 2D context or ImageData.
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      putImageData,
      clearRect,
    } as never);
    vi.stubGlobal(
      'ImageData',
      class {
        constructor(
          readonly data: Uint8ClampedArray,
          readonly width: number,
          readonly height: number,
        ) {}
      },
    );
    vi.stubGlobal('devicePixelRatio', 2);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  test('draws into a plain <canvas> at the screen’s density', () => {
    const { container } = render(
      <PictureCanvas picture={square()} width={8} height={7.5} />,
    );
    const canvas = container.querySelector('canvas')!;
    // No Skia Canvas, and so no WebGL context.
    expect(canvas).not.toBeNull();
    expect(canvas.width).toBe(16);
    expect(canvas.height).toBe(15);
    expect(canvas.style.width).toBe('8px');
    expect(canvas.style.height).toBe('7.5px');

    expect(putImageData).toHaveBeenCalledTimes(1);
    const [image] = putImageData.mock.lastCall as [ImageData];
    expect(image.width).toBe(16);
    expect(image.height).toBe(15);
    expect(pixelAt(new Uint8Array(image.data.buffer), 16, 4, 4)).toEqual([
      255, 0, 0, 255,
    ]);
  });

  test('draws again only when the picture or size changes', () => {
    const picture = square();
    const { rerender } = render(
      <PictureCanvas picture={picture} width={8} height={8} />,
    );
    rerender(<PictureCanvas picture={picture} width={8} height={8} />);
    expect(putImageData).toHaveBeenCalledTimes(1);
    rerender(<PictureCanvas picture={square('blue')} width={8} height={8} />);
    expect(putImageData).toHaveBeenCalledTimes(2);
    const [image] = putImageData.mock.lastCall as [ImageData];
    expect(pixelAt(new Uint8Array(image.data.buffer), 16, 4, 4)).toEqual([
      0, 0, 255, 255,
    ]);
    rerender(<PictureCanvas picture={picture} width={10} height={8} />);
    expect(putImageData).toHaveBeenCalledTimes(3);
  });

  test('clears the canvas when there’s nothing to draw', () => {
    render(<PictureCanvas picture={square()} width={0} height={8} />);
    expect(putImageData).not.toHaveBeenCalled();
    expect(clearRect).toHaveBeenCalledTimes(1);
  });

  test('draws nothing when the canvas has no 2D context', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    const { container } = render(
      <PictureCanvas picture={square()} width={8} height={8} />,
    );
    expect(container.querySelector('canvas')).not.toBeNull();
    expect(putImageData).not.toHaveBeenCalled();
  });
});
