import * as b from '../../char/builders';
import * as SelectionUtils from '../selection-utils';

import type { CharNode } from '../../char/types';

describe('SelectionUtils.isCollapsed', () => {
  it('should return true if the anchor and focus are at the same location', () => {
    const selection = SelectionUtils.makeRangeSelection([0, 1], 2, [0, 1], 2);

    const result = SelectionUtils.isCollapsed(selection);

    expect(result).toBe(true);
  });

  it('should return false if the paths are the same, but the offsets are different', () => {
    const selection = SelectionUtils.makeRangeSelection([0, 1], 2, [0, 1], 4);

    const result = SelectionUtils.isCollapsed(selection);

    expect(result).toBe(false);
  });

  it('should return false if the paths are different', () => {
    const selection = SelectionUtils.makeRangeSelection([0, 1], 4, [0, 2], 4);

    const result = SelectionUtils.isCollapsed(selection);

    expect(result).toBe(false);
  });
});

describe('getPathAndRange', () => {
  test('selections with the same path', () => {
    const selection = SelectionUtils.makeRangeSelection([0, 1], 2, [0, 1], 4);

    const result = SelectionUtils.getPathAndRange(selection);

    expect(result).toEqual({
      path: [0, 1],
      start: 2,
      end: 4,
    });
  });

  test('numerator and denominator in the same fraction', () => {
    const selection = SelectionUtils.makeRangeSelection([4, 0], 0, [4, 1], 0);

    const result = SelectionUtils.getPathAndRange(selection);

    expect(result).toEqual({
      path: [],
      start: 4,
      end: 5,
    });
  });

  test('numerator and denominator in different fractions', () => {
    const selection = SelectionUtils.makeRangeSelection([2, 0], 0, [4, 1], 0);

    const result = SelectionUtils.getPathAndRange(selection);

    expect(result).toEqual({
      path: [],
      start: 2,
      end: 5,
    });
  });

  test('numerator and denominator in different fractions (reverse)', () => {
    const selection = SelectionUtils.makeRangeSelection([4, 1], 0, [2, 0], 0);

    const result = SelectionUtils.getPathAndRange(selection);

    expect(result).toEqual({
      path: [],
      start: 2,
      end: 5,
    });
  });

  test('spanning multiple levels in hierarchy', () => {
    const selection = SelectionUtils.makeRangeSelection(
      [2, 0, 1, 0],
      0,
      [2, 1],
      0,
    );

    const result = SelectionUtils.getPathAndRange(selection);

    expect(result).toEqual({
      path: [],
      start: 2, // same as the first element in both paths
      end: 3,
    });
  });

  test('same numerator and denominator in nested fraction', () => {
    const selection = SelectionUtils.makeRangeSelection(
      [2, 0, 1, 0],
      0,
      [2, 0, 1, 1],
      0,
    );

    const result = SelectionUtils.getPathAndRange(selection);

    expect(result).toEqual({
      path: [2, 0],
      start: 1, // smae as the thir element in each path
      end: 2,
    });
  });
});

describe('SelectionUtils.selectAll', () => {
  test('selects every node in the row', () => {
    const row = b.row([b.char('2'), b.frac([b.char('1')], [b.char('x')])]);
    const selection = SelectionUtils.selectAll(row);

    expect(selection).toEqual(SelectionUtils.makeRangeSelection([], 0, [], 2));
    expect(SelectionUtils.getPathAndRange(selection)).toEqual({
      path: [],
      start: 0,
      end: 2,
    });
  });

  test('is collapsed for an empty row', () => {
    expect(
      SelectionUtils.isCollapsed(SelectionUtils.selectAll(b.row([]))),
    ).toBe(true);
  });
});

describe('SelectionUtils.replaceSelection', () => {
  const show = (node: CharNode): string =>
    node.type === 'char'
      ? node.value
      : node.type === 'row'
        ? node.children.map(show).join('')
        : node.type;
  const row = b.row([b.char('a'), b.char('b'), b.char('c')]);

  it('inserts at the cursor when the selection is collapsed', () => {
    const selection = SelectionUtils.makeSelection([], 1);

    const result = SelectionUtils.replaceSelection(row, selection, () =>
      b.char('x'),
    );

    expect(show(result)).toEqual('axbc');
  });

  it('replaces only the selected nodes', () => {
    const selection = SelectionUtils.makeRangeSelection([], 0, [], 2);

    const result = SelectionUtils.replaceSelection(row, selection, () =>
      b.char('x'),
    );

    expect(show(result)).toEqual('xc');
  });

  it("returns the same root when the selection's path isn't a row", () => {
    const selection = SelectionUtils.makeSelection([7, 0], 0);

    const result = SelectionUtils.replaceSelection(row, selection, () =>
      b.char('x'),
    );

    expect(result).toBe(row);
  });
});
