import { StepKind, type DraftStep } from '../../types';
import { parse, print } from '../../test-util';

import { rewritesAnywhere } from '../rewrites';

describe('rewritesAnywhere', () => {
  test('applies a rule at every numeric node, parents first', () => {
    const rewrites = [
      ...rewritesAnywhere(parse('a + bc'), function* (node) {
        yield {
          kind: StepKind.SimplifyExpression,
          before: node,
          after: parse('z'),
          substeps: [],
        } as DraftStep;
      }),
    ];
    expect(rewrites.map((rewrite) => print(rewrite.node))).toEqual([
      'z',
      'z+bc',
      'a+z',
      'a+zc',
      'a+bz',
    ]);
    expect(rewrites[4].path.map(print)).toEqual(['a+bc', 'bc']);
  });

  test('treats a rule that throws as not applying', () => {
    const rewrites = [
      ...rewritesAnywhere(parse('a + b'), () => {
        throw new Error('oops');
      }),
    ];
    expect(rewrites).toEqual([]);
  });
});
