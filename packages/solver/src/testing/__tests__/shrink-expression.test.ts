import type * as Semantic from '@math-blocks/semantic';

import { getNodes } from '../../node-utils';
import { parse, print } from '../../test-util';
import { randomExpression } from '../random';
import { shrinkExpression } from '../shrink-expression';

type Node = Semantic.types.Node;

const hasVariableDenominator = (node: Node): boolean =>
  getNodes(node).some(
    (n) =>
      n.type === 'Div' &&
      getNodes(n.args[1]).some((d) => d.type === 'Identifier'),
  );

describe('shrinkExpression', () => {
  test('drops everything that the failure does not need', () => {
    const node = parse('\\frac{3 + y}{2(x + 1)} + 7 - x^2');
    expect(print(shrinkExpression(node, hasVariableDenominator))).toEqual(
      '\\frac{0}{x}',
    );
  });

  test('drops terms of a long sum', () => {
    const node = parse('1 + 2 + x + 3 + x + 4');
    const twoXs = (n: Node): boolean =>
      getNodes(n).filter((m) => m.type === 'Identifier').length >= 2;
    expect(print(shrinkExpression(node, twoXs))).toEqual('x+x');
  });

  test('prefers smaller numbers', () => {
    const node = parse('12 + 11');
    const isSum = (n: Node): boolean => n.type === 'Add';
    expect(print(shrinkExpression(node, isSum))).toEqual('0+0');
  });

  test('keeps an equation an equation', () => {
    const node = parse('2x + 5 = 3(x - 1)');
    const isEquation = (n: Node): boolean => n.type === 'Equals';
    expect(print(shrinkExpression(node, isEquation))).toEqual('0=0');
  });

  test('shrinks random expressions to a few nodes', () => {
    let seen = 0;
    for (let seed = 1; seen < 20; seed++) {
      const node = randomExpression(seed);
      if (!hasVariableDenominator(node)) {
        continue;
      }
      seen++;
      const shrunk = shrinkExpression(node, hasVariableDenominator);
      expect(hasVariableDenominator(shrunk)).toBe(true);
      expect(getNodes(shrunk).length).toBe(3);
    }
  });

  test('returns the expression itself if nothing smaller fails', () => {
    const node = parse('x + 1');
    const isXPlusOne = (n: Node): boolean => print(n) === 'x+1';
    expect(shrinkExpression(node, isXPlusOne)).toBe(node);
  });

  test("doesn't count a candidate that makes the check throw", () => {
    const node = parse('(x + 1)(y + 2)');
    const shrunk = shrinkExpression(node, (n) => {
      if (getNodes(n).some((m) => m.type === 'Identifier' && m.name === 'y')) {
        return true;
      }
      throw new Error('no y');
    });
    expect(print(shrunk)).toEqual('y');
  });

  test('stops after maxChecks calls', () => {
    let calls = 0;
    shrinkExpression(
      randomExpression(136),
      () => {
        calls++;
        return false;
      },
      { maxChecks: 5 },
    );
    expect(calls).toBe(5);
  });
});
