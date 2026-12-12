// PNG snapshots of what drawScene draws. Each snapshot is a PNG in
// __image_snapshots__/, so a change to one shows in a PR as a before and
// after image.
//
// @napi-rs/canvas draws in software, so the same version draws the same
// pixels on every machine. Any pixel that differs fails the test, the same as
// a text snapshot that changes, and `-u` writes the new image.
import fs from 'fs';
import path from 'path';

import { createCanvas, Image } from '@napi-rs/canvas';
import type { Canvas } from '@napi-rs/canvas';

const SNAPSHOT_DIR = path.join(__dirname, '__image_snapshots__');

const readPixels = (canvas: Canvas): Uint8ClampedArray =>
  canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;

const decode = (file: string): Canvas => {
  const image = new Image();
  image.src = fs.readFileSync(file);
  const canvas = createCanvas(image.width, image.height);
  canvas.getContext('2d').drawImage(image, 0, 0);
  return canvas;
};

const countDifferentPixels = (
  a: Uint8ClampedArray,
  b: Uint8ClampedArray,
): number => {
  let count = 0;
  for (let i = 0; i < a.length; i += 4) {
    for (let c = 0; c < 4; c++) {
      if (a[i + c] !== b[i + c]) {
        count++;
        break;
      }
    }
  }
  return count;
};

// Vitest's snapshot update mode: 'all' with `-u`, 'new' locally, so that new
// snapshots are written, and 'none' in CI, where a missing snapshot fails.
const getUpdateMode = (): 'all' | 'new' | 'none' =>
  (
    expect.getState() as unknown as {
      readonly snapshotState: {
        readonly _updateSnapshot: 'all' | 'new' | 'none';
      };
    }
  ).snapshotState._updateSnapshot;

/**
 * Checks what `canvas` has drawn against the PNG snapshot called `name`, and
 * writes the snapshot when it's new, or when it has changed and Vitest was
 * run with `-u`. When it doesn't match, the drawing is written next to the
 * snapshot as `<name>.actual.png`, which git ignores, to compare.
 */
export const expectToMatchImageSnapshot = (
  canvas: Canvas,
  name: string,
): void => {
  const file = path.join(SNAPSHOT_DIR, `${name}.png`);
  const actualFile = path.join(SNAPSHOT_DIR, `${name}.actual.png`);
  const mode = getUpdateMode();
  const write = (target: string): void => {
    fs.mkdirSync(SNAPSHOT_DIR, { recursive: true });
    fs.writeFileSync(target, canvas.encodeSync('png'));
  };
  fs.rmSync(actualFile, { force: true });

  if (!fs.existsSync(file)) {
    if (mode === 'none') {
      write(actualFile);
      throw new Error(
        `Missing image snapshot ${name}.png. Run the tests locally to write it.`,
      );
    }
    write(file);
    return;
  }

  const expected = decode(file);
  const sameSize =
    canvas.width === expected.width && canvas.height === expected.height;
  const different = sameSize
    ? countDifferentPixels(readPixels(canvas), readPixels(expected))
    : Infinity;
  if (different === 0) {
    return;
  }
  if (mode === 'all') {
    write(file);
    return;
  }
  write(actualFile);
  throw new Error(
    sameSize
      ? `${different} pixels differ from ${name}.png. Compare it with ${name}.actual.png, and run Vitest with -u to accept the change.`
      : `The drawing is ${canvas.width}×${canvas.height}, but ${name}.png is ${expected.width}×${expected.height}. Compare it with ${name}.actual.png, and run Vitest with -u to accept the change.`,
  );
};
