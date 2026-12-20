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

  test('keeps values in a list that are not nodes', () => {
    const x = builders.identifier('x');
    const sum = builders.add([x, x]);
    // A field that lists other values next to nodes, as no node type does
    // yet.
    const node = { ...sum, args: [x, 'a', x] } as unknown as typeof sum;

    const result = withoutRepeatedIds(node) as unknown as {
      readonly args: readonly unknown[];
    };

    expect(result.args[0]).toBe(x);
    expect(result.args[1]).toBe('a');
    expect(result.args[2]).not.toBe(x);
  });
});
