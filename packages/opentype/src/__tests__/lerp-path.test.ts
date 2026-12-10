import { lerpPath } from '../lerp-path';

import type { Path } from '../tables/cff-types';

const from: Path = [
  { type: 'M', x: 0, y: 0 },
  { type: 'L', x: 10, y: 0 },
  { type: 'Q', x1: 10, y1: 10, x: 0, y: 10 },
  { type: 'C', x1: 0, y1: 5, x2: 5, y2: 5, x: 0, y: 0 },
  { type: 'Z' },
];

const to: Path = [
  { type: 'M', x: 2, y: 4 },
  { type: 'L', x: 20, y: 8 },
  { type: 'Q', x1: 30, y1: 30, x: 4, y: 20 },
  { type: 'C', x1: 8, y1: 15, x2: 15, y2: 25, x: 2, y: 4 },
  { type: 'Z' },
];

describe('lerpPath', () => {
  test('gives the first path at 0 and the second at 1', () => {
    expect(lerpPath(from, to, 0)).toEqual(from);
    expect(lerpPath(from, to, 1)).toEqual(to);
  });

  test('moves every point of every command the same fraction of the way', () => {
    expect(lerpPath(from, to, 0.5)).toEqual([
      { type: 'M', x: 1, y: 2 },
      { type: 'L', x: 15, y: 4 },
      { type: 'Q', x1: 20, y1: 20, x: 2, y: 15 },
      { type: 'C', x1: 4, y1: 10, x2: 10, y2: 15, x: 1, y: 2 },
      { type: 'Z' },
    ]);
  });

  test("throws when the paths' commands don't match", () => {
    expect(() =>
      lerpPath([{ type: 'M', x: 0, y: 0 }], [{ type: 'L', x: 0, y: 0 }], 0.5),
    ).toThrow('Command type mismatch');
  });
});
