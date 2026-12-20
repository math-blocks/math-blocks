import { builders } from '@math-blocks/semantic';

import { getNodes, withoutRepeatedIds } from '../node-utils';
import { print } from '../test-util';

describe('withoutRepeatedIds', () => {
  test('copies each node after its first appearance', () => {
    const x = builders.identifier('x');
    const square = builders.pow(x, builders.number('2'));
    // x^2 + 2x, with the same x node in both terms.
    const sum = builders.add([
      square,
      builders.mul([builders.number('2'), x], true),
    ]);

    const result = withoutRepeatedIds(sum);

    expect(print(result)).toBe('x^{2}+2x');
    const ids = getNodes(result).map((node) => node.id);
    expect(new Set(ids).size).toBe(ids.length);
    // The first appearance keeps its ids.
    expect(getNodes(result)[1]).toBe(square);
  });

  test('returns a tree with no repeats as it is', () => {
    const node = builders.add([builders.identifier('x'), builders.number('1')]);
    expect(withoutRepeatedIds(node)).toBe(node);
  });
});
