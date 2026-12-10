// PNG snapshots of what Skia draws, for drawScene's tests. Each snapshot is a
// PNG in __image_snapshots__/, so a change to one shows in a PR as a before
// and after image.
//
// CanvasKit draws in software, so the same Skia version draws the same pixels
// on every machine. Any pixel that differs fails the test, the same as a text
// snapshot that changes, and `-u` writes the new image.
import fs from 'fs';
import path from 'path';

import type { SkImage } from '@shopify/react-native-skia';

type Headless = typeof import('@shopify/react-native-skia/lib/module/headless');

const SNAPSHOT_DIR = path.join(__dirname, '__image_snapshots__');

type Pixels = {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8Array;
};

const readPixels = (image: SkImage): Pixels => {
  const info = image.getImageInfo();
  return {
    width: info.width,
    height: info.height,
    data: image.readPixels(0, 0, info) as Uint8Array,
  };
};

const countDifferentPixels = (a: Pixels, b: Pixels): number => {
  let count = 0;
  for (let i = 0; i < a.data.length; i += 4) {
    for (let c = 0; c < 4; c++) {
      if (a.data[i + c] !== b.data[i + c]) {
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
 * Checks `image` against the PNG snapshot called `name`, and writes the
 * snapshot when it's new, or when it has changed and Vitest was run with
 * `-u`. When it doesn't match, the image that was drawn is written next to
 * the snapshot as `<name>.actual.png`, which git ignores, to compare.
 */
export const expectToMatchImageSnapshot = (
  headless: Headless,
  image: SkImage,
  name: string,
): void => {
  const file = path.join(SNAPSHOT_DIR, `${name}.png`);
  const actualFile = path.join(SNAPSHOT_DIR, `${name}.actual.png`);
  const mode = getUpdateMode();
  const write = (target: string): void => {
    fs.mkdirSync(SNAPSHOT_DIR, { recursive: true });
    fs.writeFileSync(target, image.encodeToBytes());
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

  const { Skia } = headless.getSkiaExports();
  const expected = Skia.Image.MakeImageFromEncoded(
    Skia.Data.fromBytes(new Uint8Array(fs.readFileSync(file))),
  );
  if (!expected) {
    throw new Error(`Couldn't decode ${file}`);
  }
  const a = readPixels(image);
  const b = readPixels(expected);
  const sameSize = a.width === b.width && a.height === b.height;
  const different = sameSize ? countDifferentPixels(a, b) : Infinity;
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
      : `The drawing is ${a.width}×${a.height}, but ${name}.png is ${b.width}×${b.height}. Compare it with ${name}.actual.png, and run Vitest with -u to accept the change.`,
  );
};
