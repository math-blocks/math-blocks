import * as b from '../../char/builders';

import * as PathUtils from '../path-utils';

import type { CharNode } from '../../char/types';

describe('PathUtils.isPrefix', () => {
  it('should return false if the paths are the same', () => {
    const result = PathUtils.isPrefix([1, 2, 3], [1, 2, 3]);

    expect(result).toBe(false);
  });

  it('should return true even if the second arg has extra elements', () => {
    const result = PathUtils.isPrefix([1, 2, 3], [1, 2, 3, 4, 5]);

    expect(result).toBe(true);
  });

  it('should return false if some of the elements are different', () => {
    const result = PathUtils.isPrefix([1, 2, 5], [1, 2, 3]);

    expect(result).toBe(false);
  });

  it('should return false if the prefix has more elements than the second arg', () => {
    const result = PathUtils.isPrefix([1, 2, 3, 4, 5], [1, 2, 3]);

    expect(result).toBe(false);
  });
});

describe('PathUtils.getNodeAtPath', () => {
  const row = b.row([
    b.char('x'),
    b.subsup(undefined, [b.char('2')]),
    b.char('+'),
    b.char('y'),
  ]);
  it('should return the root if the path is empty', () => {
    const result = PathUtils.getNodeAtPath(row, []);

    expect(result).toEqual(row);
  });

  it("should return null if the path isn't valid for the given root", () => {
    const result = PathUtils.getNodeAtPath(row, [7, 8]);

    expect(result).toBeNull();
  });

  it('should return the correct node for a valid path', () => {
    const result = PathUtils.getNodeAtPath(row, [1, 1]);

    // @ts-expect-error: we know that the subsup has children
    const exp = row.children[1].children[1];
    expect(result).toEqual(exp);
  });
});

describe('PathUtils.getCommonPrefix', () => {
  it('should return [] if there is no common prefix', () => {
    const result = PathUtils.getCommonPrefix([1, 2, 3], [4, 5, 6]);

    expect(result).toEqual([]);
  });

  it('should return a common prefix if there is one', () => {
    const result = PathUtils.getCommonPrefix([1, 2, 3, 4], [1, 2, 5]);

    expect(result).toEqual([1, 2]);
  });

  it('should return the shorter path if the whole is a prefix of the other', () => {
    const result = PathUtils.getCommonPrefix([1, 2, 3], [1, 2, 3, 4]);

    expect(result).toEqual([1, 2, 3]);
  });

  it("order of args doesn't matter", () => {
    const result = PathUtils.getCommonPrefix([1, 2, 3, 4], [1, 2, 3]);

    expect(result).toEqual([1, 2, 3]);
  });
});

describe('PathUtils.spliceRowAtPath', () => {
  // Renders a row's chars as a string, e.g. 'x+y'. Nested rows are wrapped in
  // [] and non-char nodes are shown by their type, so the tests can compare
  // whole trees at a glance.
  const show = (node: CharNode): string => {
    switch (node.type) {
      case 'char':
      case 'operatorName':
        return node.value;
      case 'row':
        return node.children.map(show).join('');
      default:
        return `${node.type}(${node.children
          .map((child) => (child ? `[${show(child)}]` : '_'))
          .join(',')})`;
    }
  };

  const row = b.row([b.char('a'), b.char('b'), b.char('c'), b.char('d')]);

  it('replaces children at the start', () => {
    const result = PathUtils.spliceRowAtPath(row, [], 0, 2, () => [
      b.char('x'),
    ]);

    expect(show(result)).toEqual('xcd');
  });

  it('replaces children in the middle', () => {
    const result = PathUtils.spliceRowAtPath(row, [], 1, 3, () => [
      b.char('x'),
      b.char('y'),
      b.char('z'),
    ]);

    expect(show(result)).toEqual('axyzd');
  });

  it('replaces children at the end', () => {
    const result = PathUtils.spliceRowAtPath(row, [], 3, 4, () => [
      b.char('x'),
    ]);

    expect(show(result)).toEqual('abcx');
  });

  it('deletes children without inserting any', () => {
    const result = PathUtils.spliceRowAtPath(row, [], 1, 3, () => []);

    expect(show(result)).toEqual('ad');
  });

  it('inserts children without deleting any when start equals end', () => {
    const result = PathUtils.spliceRowAtPath(row, [], 2, 2, () => [
      b.char('x'),
    ]);

    expect(show(result)).toEqual('abxcd');
  });

  it('passes the removed children to the callback, so they can be wrapped', () => {
    const replace = vi.fn((removed: readonly CharNode[]) => [
      b.frac(removed, []),
    ]);

    const result = PathUtils.spliceRowAtPath(row, [], 1, 3, replace);

    expect(replace).toHaveBeenCalledWith([row.children[1], row.children[2]]);
    expect(show(result)).toEqual('afrac([bc],[])d');
  });

  it('splices the row at a nested path, leaving the rest of the tree alone', () => {
    const numerator = b.row([b.char('1'), b.char('2')]);
    const after = b.char('+');
    const nested = b.row([b.frac(numerator.children, [b.char('3')]), after]);

    const result = PathUtils.spliceRowAtPath(nested, [0, 0], 1, 1, () => [
      b.char('x'),
    ]);

    expect(show(result)).toEqual('frac([1x2],[3])+');
    // The untouched nodes are reused, not copied.
    expect(result.children[1]).toBe(after);
    const frac = result.children[0];
    const originalFrac = nested.children[0];
    if (frac.type !== 'frac' || originalFrac.type !== 'frac') {
      throw new Error('expected a frac');
    }
    expect(frac.children[1]).toBe(originalFrac.children[1]);
  });

  it("returns the same root when the path isn't a row", () => {
    const replace = vi.fn(() => [b.char('x')]);

    // [5] doesn't exist, and [1] is a char rather than a row.
    expect(PathUtils.spliceRowAtPath(row, [5], 0, 0, replace)).toBe(row);
    expect(PathUtils.spliceRowAtPath(row, [1], 0, 0, replace)).toBe(row);
    expect(replace).not.toHaveBeenCalled();
  });

  it("doesn't change the original row", () => {
    PathUtils.spliceRowAtPath(row, [], 0, 4, () => []);

    expect(show(row)).toEqual('abcd');
  });
});
