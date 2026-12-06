import { parse, print, printSteps } from '../../../test-util';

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

  describe('a common factor that isn’t written out', () => {
    test.each`
      input                | written                     | cancelled
      ${'\\frac{6x}{4}'}   | ${'\\frac{2*3*x}{2*2}'}     | ${'\\frac{3x}{2}'}
      ${'\\frac{6x}{2}'}   | ${'\\frac{2*3*x}{2}'}       | ${'3x'}
      ${'\\frac{2x}{6}'}   | ${'\\frac{2x}{2*3}'}        | ${'\\frac{x}{3}'}
      ${'\\frac{2}{6}'}    | ${'\\frac{2}{2*3}'}         | ${'\\frac{1}{3}'}
      ${'\\frac{-6x}{4}'}  | ${'\\frac{-(2*3*x)}{2*2}'}  | ${'-\\frac{3x}{2}'}
      ${'\\frac{6x}{-4}'}  | ${'\\frac{2*3*x}{-(2*2)}'}  | ${'-\\frac{3x}{2}'}
      ${'\\frac{6xy}{4x}'} | ${'\\frac{2*3*x*y}{2*2*x}'} | ${'\\frac{3y}{2}'}
      ${'\\frac{6}{4}'}    | ${'\\frac{2*3}{2*2}'}       | ${'\\frac{3}{2}'}
    `(
      '$input is written as $written, then cancels to $cancelled',
      ({ input, written, cancelled }) => {
        const node = parse(input);
        const step = reduceFraction(node)!;
        expect(printSteps(node, step.substeps)).toEqual([
          input,
          `${written} - write the common factor`,
          `${cancelled} - cancel the common factors`,
        ]);
        expect(print(step.after)).toEqual(cancelled);
        const [write, cancel] = step.substeps;
        if (
          write.kind !== StepKind.WriteCommonFactor ||
          cancel.kind !== StepKind.CancelCommonFactors
        ) {
          throw new Error('unexpected substeps');
        }
        expect(print(write.factor)).toEqual('2');
        // The parent ends on its last substep's line.
        expect(step.after).toBe(cancel.after);
      },
    );

    test('the cancel step strikes out the common factors it wrote', () => {
      const step = reduceFraction(parse('\\frac{6xy}{4x}'))!;
      const cancel = step.substeps[1];
      if (cancel.kind !== StepKind.CancelCommonFactors) {
        throw new Error('expected a cancel step');
      }
      const nodes = new Map(
        getNodes(cancel.before).map((node) => [node.id, node]),
      );
      expect(
        cancel.cancelled.map(([num, den]) => [
          print(nodes.get(num)!),
          print(nodes.get(den)!),
        ]),
      ).toEqual([
        ['2', '2'],
        ['x', 'x'],
      ]);
    });

    test('the factors that are left keep their nodes', () => {
      const step = reduceFraction(parse('\\frac{6x}{4}'))!;
      const [, cancel] = step.substeps;
      const before = new Set(getNodes(cancel.before).map((node) => node.id));
      const kept = getNodes(cancel.after).filter((node) => before.has(node.id));
      expect(kept.map((node) => print(node))).toEqual(['3', 'x', '2']);
    });

    test.each([
      '\\frac{4}{2}',
      '\\frac{3x}{3}',
      '\\frac{6x}{5}',
      '\\frac{0}{-3}',
    ])('%s needs no common factor written out', (input) => {
      const step = reduceFraction(parse(input));
      expect(step?.substeps ?? []).toEqual([]);
    });
  });
});
