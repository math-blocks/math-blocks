import { parse, print } from '../../../test-util';

import { getNodes } from '../../../node-utils';
import { StepKind } from '../../../types';

import { cancelledFactors, reduceFraction } from '../reduce-fraction';

// The factors a reduce step cancels, printed as `[numerator, denominator]`.
const printCancelled = (input: string): [string, string][] => {
  const before = parse(input);
  const step = reduceFraction(before);
  if (step?.kind !== StepKind.ReduceFraction) {
    throw new Error(`${input} doesn't reduce`);
  }
  const nodes = new Map(getNodes(before).map((node) => [node.id, node]));
  return step.cancelled.map(([num, den]) => [
    print(nodes.get(num)!),
    print(nodes.get(den)!),
  ]);
};

describe('reduce fraction', () => {
  test.each`
    input                  | output
    ${'\\frac{xyz}{xy}'}   | ${'z'}
    ${'\\frac{-xyz}{xy}'}  | ${'-z'}
    ${'\\frac{-xyz}{-xy}'} | ${'z'}
    ${'\\frac{xyz}{-xy}'}  | ${'-z'}
    ${'\\frac{xy}{xyz}'}   | ${'\\frac{1}{z}'}
    ${'\\frac{-xy}{xyz}'}  | ${'-\\frac{1}{z}'}
    ${'\\frac{-xy}{-xyz}'} | ${'\\frac{1}{z}'}
    ${'\\frac{xy}{-xyz}'}  | ${'-\\frac{1}{z}'}
    ${'\\frac{6x}{2}'}     | ${'3x'}
    ${'\\frac{6x}{-2}'}    | ${'-3x'}
    ${'\\frac{-6x}{2}'}    | ${'-3x'}
    ${'\\frac{-6x}{-2}'}   | ${'3x'}
    ${'\\frac{2x}{6}'}     | ${'\\frac{x}{3}'}
    ${'\\frac{10x}{6}'}    | ${'\\frac{5x}{3}'}
    ${'\\frac{1}{-1}'}     | ${'-1'}
    ${'\\frac{1}{-2}'}     | ${'-\\frac{1}{2}'}
    ${'\\frac{1}{1}'}      | ${'1'}
    ${'\\frac{0}{-1}'}     | ${'0'}
    ${'\\frac{0}{-3}'}     | ${'0'}
  `('isNegative($input) -> $output', ({ input, output }) => {
    const result = reduceFraction(parse(input))!;
    expect(print(result.after)).toEqual(output);
  });

  test.each(['\\frac{1}{2}', '\\frac{1}{x}', '\\frac{x}{2}'])(
    "doesn't reduce %s",
    (input) => {
      expect(reduceFraction(parse(input))).toBeUndefined();
    },
  );

  test.each`
    input                       | cancelled
    ${'\\frac{3x}{3}'}          | ${[['3', '3']]}
    ${'\\frac{-3x}{3}'}         | ${[['3', '3']]}
    ${'\\frac{3x}{-3}'}         | ${[['3', '3']]}
    ${'\\frac{xyz}{xy}'}        | ${[['x', 'x'], ['y', 'y']]}
    ${'\\frac{xx}{x}'}          | ${[['x', 'x']]}
    ${'\\frac{3(x+1)}{(x+1)y}'} | ${[['x+1', 'x+1']]}
    ${'\\frac{6x}{2}'}          | ${[]}
    ${'\\frac{10x}{6}'}         | ${[]}
  `('$input cancels $cancelled', ({ input, cancelled }) => {
    expect(printCancelled(input)).toEqual(cancelled);
  });

  describe('cancelledFactors', () => {
    test('pairs the factors of a negative fraction', () => {
      const node = parse('-\\frac{3x}{3}');
      if (node.type !== 'Neg' || node.arg.type !== 'Div') {
        throw new Error('expected a negative fraction');
      }
      const [num, den] = node.arg.args;
      if (num.type !== 'Mul') {
        throw new Error('expected a product');
      }
      expect(cancelledFactors(node)).toEqual([[num.args[0].id, den.id]]);
    });

    test('is empty for a node that isn’t a fraction', () => {
      expect(cancelledFactors(parse('3x'))).toEqual([]);
      expect(cancelledFactors(parse('-3'))).toEqual([]);
    });
  });
});
