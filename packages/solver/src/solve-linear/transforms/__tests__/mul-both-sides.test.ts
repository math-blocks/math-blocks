import { builders, types } from '@math-blocks/semantic';

import { parse, print } from '../../../test-util';
import type { DraftStep } from '../../../types';

import { mulBothSides } from '../mul-both-sides';

const parseNumRel = (input: string): types.NumericRelation => {
  return parse(input) as types.NumericRelation;
};

const transform = (node: types.NumericRelation): DraftStep => {
  const ident = builders.identifier('x');
  const result = mulBothSides(node, ident);
  if (!result) {
    throw new Error('no step returned');
  }
  return result;
};

describe('mulBothSides', () => {
  it('should multiple both sides (variable on left)', () => {
    const before = parseNumRel('\\frac{x}{2}=5');
    const step = transform(before);

    if (step.message !== 'do the same operation to both sides') {
      throw new Error(
        "expected step.message to be 'do the same operation to both sides'",
      );
    }
    expect(step.operation).toEqual('mul');
    expect(print(step.value)).toMatchInlineSnapshot(`"2"`);
  });

  it('should multiple both sides (variable on right)', () => {
    const before = parseNumRel('5=\\frac{x}{2}');
    const step = transform(before);

    if (step.message !== 'do the same operation to both sides') {
      throw new Error(
        "expected step.message to be 'do the same operation to both sides'",
      );
    }
    expect(step.operation).toEqual('mul');
    expect(print(step.value)).toMatchInlineSnapshot(`"2"`);
  });

  it('should multiple all terms (right)', () => {
    const before = parseNumRel('\\frac{x}{2}=a+b');
    const step = transform(before);

    expect(print(step.after)).toMatchInlineSnapshot(
      `"\\frac{x}{2}\\cdot2=(a+b)\\cdot2"`,
    );
  });

  it('should multiple all terms (left)', () => {
    const before = parseNumRel('a+b=\\frac{x}{2}');
    const step = transform(before);

    expect(print(step.after)).toMatchInlineSnapshot(
      `"(a+b)\\cdot2=\\frac{x}{2}\\cdot2"`,
    );
  });

  test.each`
    input                | output
    ${'\\frac{x}{2}<5'}  | ${'\\frac{x}{2}\\cdot2\\lt5\\cdot2'}
    ${'\\frac{x}{2}>5'}  | ${'\\frac{x}{2}\\cdot2\\gt5\\cdot2'}
    ${'\\frac{x}{2}≤5'}  | ${'\\frac{x}{2}\\cdot2\\leq5\\cdot2'}
    ${'\\frac{x}{2}≥5'}  | ${'\\frac{x}{2}\\cdot2\\geq5\\cdot2'}
    ${'5<\\frac{x}{2}'}  | ${'5\\cdot2\\lt\\frac{x}{2}\\cdot2'}
    ${'5>\\frac{x}{2}'}  | ${'5\\cdot2\\gt\\frac{x}{2}\\cdot2'}
    ${'5≤\\frac{x}{2}'}  | ${'5\\cdot2\\leq\\frac{x}{2}\\cdot2'}
    ${'5≥\\frac{x}{2}'}  | ${'5\\cdot2\\geq\\frac{x}{2}\\cdot2'}
    ${'\\frac{x}{-2}<5'} | ${'\\frac{x}{-2}\\cdot-2\\gt5\\cdot-2'}
    ${'\\frac{x}{-2}>5'} | ${'\\frac{x}{-2}\\cdot-2\\lt5\\cdot-2'}
    ${'\\frac{x}{-2}≤5'} | ${'\\frac{x}{-2}\\cdot-2\\geq5\\cdot-2'}
    ${'\\frac{x}{-2}≥5'} | ${'\\frac{x}{-2}\\cdot-2\\leq5\\cdot-2'}
    ${'5<\\frac{x}{-2}'} | ${'5\\cdot-2\\gt\\frac{x}{-2}\\cdot-2'}
    ${'5>\\frac{x}{-2}'} | ${'5\\cdot-2\\lt\\frac{x}{-2}\\cdot-2'}
    ${'5≤\\frac{x}{-2}'} | ${'5\\cdot-2\\geq\\frac{x}{-2}\\cdot-2'}
    ${'5≥\\frac{x}{-2}'} | ${'5\\cdot-2\\leq\\frac{x}{-2}\\cdot-2'}
  `('divBothSides($input) -> $output', ({ input, output }) => {
    const ident = builders.identifier('x');
    const result = mulBothSides(parseNumRel(input), ident);

    if (!result) {
      throw new Error('no result');
    }

    expect(print(result.after)).toEqual(output);
  });
});
