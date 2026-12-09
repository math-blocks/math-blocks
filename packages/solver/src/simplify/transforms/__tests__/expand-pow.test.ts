import * as Semantic from '@math-blocks/semantic';

import { parse, print } from '../../../test-util';
import { StepKind } from '../../../types';

import * as Distribute from '../distribute';
import { expandPow } from '../expand-pow';

describe('expandPow', () => {
  // When multiplying each term is all the distributing does, that's the
  // substep.
  test.each`
    input          | output             | multiply
    ${'(x + 1)^2'} | ${'x(x+1)+(x+1)'}  | ${StepKind.Distribute}
    ${'(x - 3)^2'} | ${'x(x-3)-3(x-3)'} | ${StepKind.Distribute}
    ${'(a + b)^2'} | ${'a(a+b)+b(a+b)'} | ${StepKind.MultiplyEachTerm}
  `('expandPow($input) -> $output', ({ input, output, multiply }) => {
    const result = expandPow(parse(input), []);

    if (!result) {
      throw new Error('no result');
    }

    expect(result.kind).toEqual(StepKind.ExpandPower);
    expect(result.substeps.map((substep) => substep.kind)).toEqual([
      StepKind.PowerIsRepeatedMultiplication,
      multiply,
    ]);
    expect(print(result.substeps[0].after)).toEqual(
      print(parse(input.replace('^2', '').repeat(2))),
    );
    expect(print(result.after)).toEqual(output);
  });

  test.each`
    input          | reason
    ${'x + 1'}     | ${'not a power'}
    ${'x^2'}       | ${'the base is not a sum'}
    ${'(x + 1)^3'} | ${'the exponent is not 2'}
    ${'(x + 1)^n'} | ${'the exponent is not a number'}
  `('expandPow($input) does nothing because $reason', ({ input }) => {
    expect(expandPow(parse(input), [])).toBeUndefined();
  });

  test('does nothing inside a fraction', () => {
    const div = parse('\\frac{1}{(x + 1)^2}') as Semantic.types.Div;
    expect(expandPow(div.args[1], [div])).toBeUndefined();
  });

  test('does nothing if distribute does nothing', () => {
    // `distribute` always handles a product of two sums today, so stub it to
    // check that we don't return a half-expanded (x + 1)(x + 1).
    const spy = vi
      .spyOn(Distribute.distribute, 'apply')
      .mockReturnValueOnce([]);

    expect(expandPow(parse('(x + 1)^2'), [])).toBeUndefined();
    expect(spy).toHaveBeenCalledTimes(1);

    spy.mockRestore();
  });
});
