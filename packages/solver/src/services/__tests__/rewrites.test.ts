import * as Semantic from '@math-blocks/semantic';

import { StepKind } from '../../types';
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
        };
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

  test("skips a step that can't be put back into the expression", () => {
    const root = parse('a + b');
    // Splicing a sum into the parent sum reads its args, which throws here.
    const broken = {
      ...parse('c + d'),
      get args(): never {
        throw new Error('oops');
      },
    } as Semantic.types.Node;
    const rewrites = [
      ...rewritesAnywhere(root, function* (node) {
        if (node.type === Semantic.NodeType.Identifier && node.name === 'a') {
          yield {
            kind: StepKind.SimplifyExpression,
            before: node,
            after: broken,
            substeps: [],
          };
        }
      }),
    ];
    expect(rewrites).toEqual([]);
  });
});
