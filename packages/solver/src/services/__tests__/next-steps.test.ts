import * as Semantic from '@math-blocks/semantic';

import { seq, unordered } from '../../rewrite/combinators';
import { fail, fromRule, rootContext } from '../../rewrite/trace';
import { atArg } from '../../rewrite/traversals';
import type { Rule, Strategy } from '../../rewrite/types';
import { getSimplifyStepsStrategy } from '../../simplify/simplify';
import { solveLinearStrategy } from '../../solve-linear/solve-linear';
import { parse, print } from '../../test-util';
import { StepKind } from '../../types';

import {
  countFractions,
  countNegativeVariableTerms,
  nextStep,
  nextSteps,
  positionOf,
} from '../next-steps';

type Node = Semantic.types.Node;

const x = Semantic.builders.identifier('x');

// A rule that rewrites any node to each of `afters`, in order. The kind is
// arbitrary; these tests don't look at it.
const rewritesTo = (id: string, ...afters: readonly string[]): Rule => ({
  id,
  purpose: 'transform',
  *apply(node) {
    for (const after of afters) {
      yield {
        kind: StepKind.SimplifyExpression,
        before: node,
        after: parse(after),
        substeps: [],
      };
    }
  },
});

const rewriteTo = (after: string): Strategy =>
  fromRule(rewritesTo(after, after));

// The result of each step, in order.
const results = (node: Node, strategy: Strategy): string[] =>
  nextSteps(node, strategy).map((branch) => print(branch.node));

describe('nextSteps', () => {
  test('lists the next simplification', () => {
    const steps = nextSteps(parse('2x + 3 + 4x'), getSimplifyStepsStrategy());

    expect(steps.map((branch) => branch.step.kind)).toEqual([
      StepKind.CollectLikeTerms,
    ]);
    expect(print(steps[0].node)).toEqual('6x+3');
  });

  test('a simplification of a subterm gives the whole expression after it', () => {
    const [step] = nextSteps(
      parse('\\frac{6}{4} + 1'),
      getSimplifyStepsStrategy(),
    );

    expect(step.step.kind).toEqual(StepKind.ReduceFraction);
    expect(print(step.step.before)).toEqual('\\frac{6}{4}');
    expect(print(step.node)).toEqual('\\frac{3}{2}+1');
    expect(step.path.map(print)).toEqual(['\\frac{6}{4}+1']);
  });

  test('lists the next phase of solving a linear equation', () => {
    const steps = nextSteps(parse('2x + 3 = 7'), solveLinearStrategy(x));

    expect(steps.map((branch) => branch.step.kind)).toEqual([
      StepKind.MoveTermsToOneSide,
    ]);
    expect(print(steps[0].node)).toEqual('2x=4');
  });

  test('simplifies before solving when a side needs it', () => {
    const steps = nextSteps(parse('2x + 3x = 10'), solveLinearStrategy(x));

    expect(steps.map((branch) => branch.step.kind)).toEqual([
      StepKind.SimplifyLeftHandSide,
    ]);
    expect(print(steps[0].node)).toEqual('5x=10');
  });

  test('is empty when there is nothing left to do', () => {
    expect(nextSteps(parse('6x + 3'), getSimplifyStepsStrategy())).toEqual([]);
    expect(nextSteps(parse('x = 3'), solveLinearStrategy(x))).toEqual([]);
  });

  test('continues from where the strategy is after a step', () => {
    const [first] = nextSteps(parse('2x + 3 = 7'), solveLinearStrategy(x));

    const [second] = nextSteps(first.node, () => first.next());

    expect(second.step.kind).toEqual(StepKind.IsolateVariable);
    expect(print(second.node)).toEqual('x=2');
  });

  test('leaves out a step the strategy cannot finish after', () => {
    // `seq(a, fail)` offers `a`'s step before it finds out that it fails.
    const strategy = unordered(
      seq(rewriteTo('1'), (_node, _context) => fail()),
      rewriteTo('2'),
    );

    expect(results(parse('x'), strategy)).toEqual(['2']);
    expect(print(nextStep(parse('x'), strategy)?.node ?? parse('0'))).toEqual(
      '2',
    );
  });

  test('keeps the strategy order between steps it ranks differently', () => {
    // Two rule applications one after the other: each has its own tie
    // group, so the first one wins even though it has a fraction.
    const strategy: Strategy = function* (node, context) {
      yield* rewriteTo('\\frac{x}{2}=3')(node, context);
      yield* rewriteTo('x=6')(node, context);
    };

    expect(results(parse('2x = 6'), strategy)).toEqual([
      '\\frac{x}{2}=3',
      'x=6',
    ]);
  });
});

describe('nextStep', () => {
  test('is the first of nextSteps', () => {
    const node = parse('2(x + 1) + 3');
    const strategy = getSimplifyStepsStrategy();

    const step = nextStep(node, strategy);

    expect(step?.step.kind).toEqual(StepKind.Distribute);
    expect(print(step?.node ?? node)).toEqual('2x+2+3');
  });

  test('is undefined when there is nothing left to do', () => {
    expect(nextStep(parse('x = 3'), solveLinearStrategy(x))).toBeUndefined();
  });
});

describe('tie-break between steps the strategy ranks equally', () => {
  test('avoids introducing fractions', () => {
    const strategy = unordered(
      rewriteTo('\\frac{2x+4}{2}=\\frac{6}{2}'),
      rewriteTo('2x+4-4=6-4'),
    );

    expect(results(parse('2x + 4 = 6'), strategy)).toEqual([
      '2x+4-4=6-4',
      '\\frac{2x+4}{2}=\\frac{6}{2}',
    ]);
  });

  test('keeps coefficients positive', () => {
    // Moving `5x` to the left gives `-3x`; moving `2x` to the right doesn't.
    const strategy = unordered(rewriteTo('-3x=3'), rewriteTo('-3=3x'));

    expect(results(parse('2x = 5x + 3'), strategy)).toEqual(['-3=3x', '-3x=3']);
  });

  test('prefers the leftmost position in the expression', () => {
    // Combining the `y` terms is offered first, but the `x` terms are
    // further left.
    const strategy = unordered(rewriteTo('2x+8y+4x'), rewriteTo('6x+3y+5y'));

    expect(results(parse('2x + 3y + 4x + 5y'), strategy)).toEqual([
      '6x+3y+5y',
      '2x+8y+4x',
    ]);
  });

  test('prefers the leftmost position across subterms', () => {
    const strategy = unordered(
      atArg(1, rewriteTo('2')),
      atArg(0, rewriteTo('1')),
    );

    expect(results(parse('a + b'), strategy)).toEqual(['1+b', 'a+2']);
  });

  test('compares fractions before coefficients and coefficients before position', () => {
    const strategy = unordered(
      // Leftmost, but with a fraction.
      atArg(0, rewriteTo('\\frac{x}{2}')),
      // No fraction, but a negative coefficient.
      atArg(1, rewriteTo('-x')),
      // Neither, but furthest right.
      atArg(2, rewriteTo('x')),
    );

    expect(results(parse('a + b + c'), strategy)).toEqual([
      'a+b+x',
      'a+-x+c',
      '\\frac{x}{2}+b+c',
    ]);
  });

  test('ranks the matches of one rule equally', () => {
    // One rule application whose matches come right to left.
    const strategy = fromRule(rewritesTo('both', '2x+8y+4x', '6x+3y+5y'));

    expect(results(parse('2x + 3y + 4x + 5y'), strategy)).toEqual([
      '6x+3y+5y',
      '2x+8y+4x',
    ]);
  });

  test('keeps the strategy order when the criteria tie', () => {
    const strategy = unordered(rewriteTo('y'), rewriteTo('z'));

    expect(results(parse('x'), strategy)).toEqual(['y', 'z']);
  });
});

describe('criteria', () => {
  test.each([
    ['x', 0],
    ['\\frac{1}{2}x', 1],
    ['\\frac{x}{2} = \\frac{3}{\\frac{1}{2}}', 3],
  ])('countFractions(%s) = %i', (input, count) => {
    expect(countFractions(parse(input))).toEqual(count);
  });

  test.each([
    ['2x + 3', 0],
    ['-2x = 4', 1],
    ['5 - 3x', 1],
    ['2x = -4', 0],
    ['-2x - 3x = -x', 3],
    ['\\frac{-x}{2}', 0],
  ])('countNegativeVariableTerms(%s) = %i', (input, count) => {
    expect(countNegativeVariableTerms(parse(input))).toEqual(count);
  });

  test('positionOf gives the path to the step and the first child it changes', () => {
    const [branch] = nextSteps(
      parse('1 + (2x + 3x)'),
      atArg(1, rewriteTo('2x + 3x + 0')),
      rootContext(),
    );

    expect(positionOf(branch)).toEqual([1, 2]);
  });
});
