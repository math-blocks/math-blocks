import { toEqualMath } from '../../test-util';

import { char, frac, operatorName, row } from '../builders';
import * as util from '../util';

expect.extend({ toEqualMath });

describe('isEqual', () => {
  describe('equal', () => {
    it('1 + 2', () => {
      const result = util.isEqual(util.row('1+2'), util.row('1+2'));
      expect(result).toBe(true);
    });

    it('(1 + 2)', () => {
      const result = util.isEqual(util.row('(1+2)'), util.row('(1+2)'));
      expect(result).toBe(true);
    });

    it('a/b', () => {
      const result = util.isEqual(util.frac('a', 'b'), util.frac('a', 'b'));
      expect(result).toBe(true);
    });

    it('√1+2', () => {
      const result = util.isEqual(util.sqrt('1+2'), util.sqrt('1+2'));
      expect(result).toBe(true);
    });

    it('^3√1+2', () => {
      const result = util.isEqual(util.root('1+2', '3'), util.root('1+2', '3'));
      expect(result).toBe(true);
    });

    it('a_n', () => {
      const result = util.isEqual(
        row([char('a'), util.sub('n')]),
        row([char('a'), util.sub('n')]),
      );
      expect(result).toBe(true);
    });

    it('e^x', () => {
      const result = util.isEqual(
        row([char('e'), util.sup('x')]),
        row([char('e'), util.sup('x')]),
      );
      expect(result).toBe(true);
    });

    it('e_n^x', () => {
      const result = util.isEqual(
        row([char('e'), util.subsup('n', 'x')]),
        row([char('e'), util.subsup('n', 'x')]),
      );
      expect(result).toBe(true);
    });
  });

  describe('not equal', () => {
    it('(1 + 2) != 1 + 2', () => {
      const result = util.isEqual(util.row('(1+2)'), util.row('1+2'));
      expect(result).toBe(false);
    });

    it('1 + 2 != 1 + 3', () => {
      const result = util.isEqual(util.row('1+2'), util.row('1+3'));
      expect(result).toBe(false);
    });

    it('1 + 2 != 1 + 2 + 3', () => {
      const result = util.isEqual(util.row('1+2'), util.row('1+2+3'));
      expect(result).toBe(false);
    });

    it('(1 + 2) != (1 + 3)', () => {
      const result = util.isEqual(util.row('(1+2)'), util.row('(1+3)'));
      expect(result).toBe(false);
    });

    it('(1 + 2) != (1 + 2 + 3)', () => {
      const result = util.isEqual(util.row('(1+2)'), util.row('(1+2+3)'));
      expect(result).toBe(false);
    });

    it('a/b == a/c', () => {
      const result = util.isEqual(util.frac('a', 'b'), util.frac('a', 'c'));
      expect(result).toBe(false);
    });

    it('√1+2 != √1+3', () => {
      const result = util.isEqual(util.sqrt('1+2'), util.sqrt('1+3'));
      expect(result).toBe(false);
    });

    it('^a√1+2 != ^b√1+2', () => {
      const result = util.isEqual(util.root('1+2', 'a'), util.root('1+2', 'b'));
      expect(result).toBe(false);
    });

    it('√1+2 != ^2√1+2', () => {
      const result = util.isEqual(util.sqrt('1+2'), util.root('1+2', '2'));
      expect(result).toBe(false);
    });

    it('a_n != a_m', () => {
      const result = util.isEqual(
        row([char('a'), util.sub('n')]),
        row([char('a'), util.sub('m')]),
      );
      expect(result).toBe(false);
    });

    it('a_n != a^n', () => {
      const result = util.isEqual(
        row([char('a'), util.sub('n')]),
        row([char('a'), util.sup('n')]),
      );
      expect(result).toBe(false);
    });

    it('e^x != e^y', () => {
      const result = util.isEqual(
        row([char('e'), util.sup('x')]),
        row([char('e'), util.sup('y')]),
      );
      expect(result).toBe(false);
    });

    it('e_n^x != e^y', () => {
      const result = util.isEqual(
        row([char('e'), util.subsup('n', 'x')]),
        row([char('e'), util.sup('y')]),
      );
      expect(result).toBe(false);
    });
  });
});

describe('row', () => {
  it('makes one char per code point', () => {
    // U+1D465 MATHEMATICAL ITALIC SMALL X is a surrogate pair in UTF-16.
    const values = util
      .row('a\u{1D465}-1')
      .children.map((node) => (node.type === 'char' ? node.value : null));
    expect(values).toEqual(['a', '\u{1D465}', '−', '1']);
  });
});

describe('operator names', () => {
  it('are equal when their names are', () => {
    expect(util.isEqual(operatorName('sin'), operatorName('sin'))).toBe(true);
    expect(util.isEqual(operatorName('sin'), operatorName('cos'))).toBe(false);
    expect(util.isEqual(operatorName('x'), char('x'))).toBe(false);
  });

  it('are leaves', () => {
    expect(util.isLeaf(operatorName('sin'))).toBe(true);
    expect(util.isLeaf(char('x'))).toBe(true);
    expect(util.isLeaf(row([]))).toBe(false);
  });

  it('have no path inside them', () => {
    const name = operatorName('sin');
    const tree = row([frac([name], [char('x')])]);
    expect(util.pathForNode(tree, name)).toEqual([0, 0, 0]);
    expect(util.pathForNode(name, char('x'))).toBeNull();
    expect(util.nodeAtPath(tree, [0, 0, 0])).toBe(name);
    expect(() => util.nodeAtPath(name, [0])).toThrow('invalid path');
  });
});
