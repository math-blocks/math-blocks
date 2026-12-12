// The tests draw with @napi-rs/canvas, an implementation of the Canvas 2D API
// for Node, built on Skia. It draws in software, so the same version draws
// the same pixels on every machine. Node has no Path2D or OffscreenCanvas, so
// these give it @napi-rs/canvas's, before the package under test runs.
import { createCanvas, Path2D } from '@napi-rs/canvas';
import type { Canvas } from '@napi-rs/canvas';

import type { CanvasContext } from '../draw-scene';

class OffscreenCanvasShim {
  constructor(width: number, height: number) {
    // A constructor that returns an object makes `new` return it.
    return createCanvas(width, height);
  }
}

/** Gives Node the globals that the package draws with. */
export const installCanvasGlobals = (): void => {
  vi.stubGlobal('Path2D', Path2D);
  vi.stubGlobal('OffscreenCanvas', OffscreenCanvasShim);
};

/**
 * The 2D context of a @napi-rs/canvas canvas, as the package's own type. Its
 * types differ from the DOM's in small ways, such as its own Path2D class,
 * but it implements the same API.
 */
export const getContext = (canvas: Canvas): CanvasContext =>
  canvas.getContext('2d') as unknown as CanvasContext;
