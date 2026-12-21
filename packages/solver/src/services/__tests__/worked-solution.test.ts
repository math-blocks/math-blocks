import * as Semantic from '@math-blocks/semantic';

import { identity, seq, unordered } from '../../rewrite/combinators';
import { fail, fromRule, run } from '../../rewrite/trace';
import type { Rule, Strategy } from '../../rewrite/types';
import { getSimplifyStepsStrategy } from '../../simplify/simplify';
import { solveLinearStrategy } from '../../solve-linear/solve-linear';
import { parse, print } from '../../test-util';
import { StepKind } from '../../types';

import { workedSolution } from '../worked-solution';

const x = Semantic.builders.identifier('x');

// A strategy that rewrites any node to `after`. The kind is arbitrary.
const rewriteTo = (after: string): Strategy => {
  const rule: Rule = {
    id: after,
    purpose: 'transform',
    *apply(node) {
      yield {
        kind: StepKind.SimplifyExpression,
        before: node,
        after: parse(after),
        substeps: [],
      };
    },
  };
  return fromRule(rule);
};

// Each step's kind and the whole expression after it, then the result.
const summary = (input: string, strategy: Strategy): string[] | undefined => {
  const solution = workedSolution(parse(input), strategy);
  return (
    solution && [
      ...solution.steps.map(({ step, node }) => `${step.kind}: ${print(node)}`),
      print(solution.node),
    ]
  );
};

describe('workedSolution', () => {
  test('simplifies an expression one step at a time', () => {
    expect(summary('2(x + 1) + 3x', getSimplifyStepsStrategy()))
      .toMatchInlineSnapshot(`
      [
        "distribute: 2x+2+3x",
        "collect-like-terms: 5x+2",
        "5x+2",
      ]
    `);
  });

  test('solves a linear equation phase by phase', () => {
    expect(summary('2x + 3 = 7', solveLinearStrategy(x)))
      .toMatchInlineSnapshot(`
      [
        "move-terms-to-one-side: 2x=4",
        "isolate-variable: x=2",
        "x=2",
      ]
    `);
  });

  test('starts from an intermediate expression', () => {
    // The student has already moved the 3.
    expect(summary('2x = 7 - 3', solveLinearStrategy(x)))
      .toMatchInlineSnapshot(`
      [
        "simplify-right-hand-side: 2x=4",
        "isolate-variable: x=2",
        "x=2",
      ]
    `);
  });

  test('ends where the solver does when there are no ties', () => {
    for (const input of [
      '3x - 5 = x + 1',
      '\\frac{x}{2} + 1 = 4',
      '7 = 2 - x',
    ]) {
      const node = parse(input);
      const strategy = solveLinearStrategy(x);

      const solution = workedSolution(node, strategy);
      const solver = run(strategy, node);

      // Each run builds new nodes, so compare what they print.
      expect(
        solution?.steps.map(({ step }) => `${step.kind}: ${print(step.after)}`),
      ).toEqual(
        solver?.steps.map((step) => `${step.kind}: ${print(step.after)}`),
      );
      expect(print(solution?.node ?? node)).toEqual(print(solver?.node ?? x));
    }
  });

  test('has no steps when there is nothing to do', () => {
    const node = parse('x = 3');
    expect(workedSolution(node, solveLinearStrategy(x))).toEqual({
      steps: [],
      node,
    });
  });

  test('takes the preferred step by the tie-break, not the first one', () => {
    const strategy = unordered(
      rewriteTo('\\frac{2x+4}{2}=\\frac{6}{2}'),
      rewriteTo('2x=2'),
    );

    expect(summary('2x + 4 = 6', strategy)).toEqual([
      `${StepKind.SimplifyExpression}: 2x=2`,
      '2x=2',
    ]);
  });

  test('skips a step that leads to a dead end', () => {
    const strategy = unordered(
      seq(rewriteTo('1'), () => fail()),
      rewriteTo('2'),
    );

    expect(summary('x', strategy)).toEqual([
      `${StepKind.SimplifyExpression}: 2`,
      '2',
    ]);
  });

  test('is undefined when the strategy cannot finish', () => {
    expect(
      summary(
        'x',
        seq(rewriteTo('1'), () => fail()),
      ),
    ).toBeUndefined();
    expect(summary('x', () => fail())).toBeUndefined();
  });

  test('finishes when the strategy prefers to', () => {
    // `identity` finishes first, so the step after it isn't taken.
    const strategy: Strategy = function* (node, context) {
      yield* identity(node, context);
      yield* rewriteTo('1')(node, context);
    };

    expect(summary('x', strategy)).toEqual(['x']);
  });
});
