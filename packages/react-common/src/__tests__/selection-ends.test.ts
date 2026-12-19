import { compareCarets, keepEndsApart } from '../selection-ends';

describe('compareCarets', () => {
  test('orders carets in one row by offset', () => {
    expect(
      compareCarets({ path: [], offset: 1 }, { path: [], offset: 3 }),
    ).toBeLessThan(0);
    expect(
      compareCarets({ path: [], offset: 3 }, { path: [], offset: 1 }),
    ).toBeGreaterThan(0);
    expect(
      compareCarets({ path: [2, 0], offset: 1 }, { path: [2, 0], offset: 1 }),
    ).toBe(0);
  });

  test('puts a caret inside node i after offset i and before offset i + 1', () => {
    const inside = { path: [2, 0], offset: 0 };
    expect(compareCarets({ path: [], offset: 2 }, inside)).toBeLessThan(0);
    expect(compareCarets(inside, { path: [], offset: 3 })).toBeLessThan(0);
  });

  test("orders a fraction's numerator before its denominator", () => {
    expect(
      compareCarets({ path: [0, 0], offset: 5 }, { path: [0, 1], offset: 0 }),
    ).toBeLessThan(0);
  });
});

describe('keepEndsApart', () => {
  test('leaves a selection whose ends are apart', () => {
    expect(
      keepEndsApart(
        { anchor: { path: [], offset: 1 }, focus: { path: [], offset: 3 } },
        'end',
      ),
    ).toBeNull();
    expect(
      keepEndsApart(
        { anchor: { path: [], offset: 3 }, focus: { path: [], offset: 1 } },
        'start',
      ),
    ).toBeNull();
  });

  test('stops the end one node after the start', () => {
    const anchor = { path: [], offset: 2 };
    for (const offset of [2, 0]) {
      expect(
        keepEndsApart({ anchor, focus: { path: [], offset } }, 'end'),
      ).toEqual({
        anchor,
        focus: { path: [], offset: 3 },
      });
    }
  });

  test('stops the start one node before the end', () => {
    const anchor = { path: [], offset: 2 };
    for (const offset of [2, 4]) {
      expect(
        keepEndsApart({ anchor, focus: { path: [], offset } }, 'start'),
      ).toEqual({
        anchor,
        focus: { path: [], offset: 1 },
      });
    }
  });

  test("stops the end next to the start when it's dragged into a node before it", () => {
    const anchor = { path: [], offset: 2 };
    expect(
      keepEndsApart({ anchor, focus: { path: [1, 0], offset: 0 } }, 'end'),
    ).toEqual({ anchor, focus: { path: [], offset: 3 } });
  });
});
