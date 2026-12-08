/**
 * Every public solve runs with one budget of steps, size, depth and time, and
 * returns a `gave-up` result when it runs out (see `rewrite/budget.ts`).
 *
 * The inputs here aren't written as `parse('...')` literals, so that the
 * harness tests (`testing/corpus.ts`) don't pick them up: several harnesses
 * run the solver without a budget, and these inputs take thousands of steps.
 */
import * as Semantic from '@math-blocks/semantic';

import { getApplicableProblems } from '../applicable-problems';
import { simplify, solveLinear, solveQuadratic } from '../public';
import { solveProblem } from '../solve-problem';
import { parse } from '../test-util';

// Expressions that blow up when they're expanded. Without a budget they take
// from 287 steps (1.3 MB of steps as JSON) to 9,500 steps. The editor parser
// reads `(x+y)^2(x+y)^2` as `((x+y)^2(x+y))^2`, which is part of why they
// grow so much.
const BLOWUPS: readonly string[] = [
  '(x+y)^2(x+y)^2(x+y)^2',
  '(a+b+c)^2(a+b+c)^2(a+b+c)^2',
  '(a+b+c+d+e)^2(a+b+c+d+e)^2',
  '(x+y)^2(x+y)^2(x+y)^2(x+y)^2(x+y)^2',
];

// An expression that takes 200 to 1,000 steps to expand.
const SLOW = '(x+1)(x+2)(x+3)(x+4)(x+5)(x+6)(x+7)(x+8)';

describe('the solve budget', () => {
  test.each(BLOWUPS)('simplifying %s gives up quickly', (input) => {
    const start = performance.now();

    const result = simplify(parse(input));

    expect(result).toMatchObject({ kind: 'gave-up' });
    expect(performance.now() - start).toBeLessThan(1_000);
  });

  test('solveProblem gives up too, saying which limit ran out', () => {
    const input = BLOWUPS[2];

    expect(
      solveProblem({ type: 'SimplifyExpression', expression: parse(input) }),
    ).toEqual({ kind: 'gave-up', reason: 'size' });
    expect(
      solveProblem(
        { type: 'SimplifyExpression', expression: parse(input) },
        { limits: { size: 2_000, time: 10_000 } },
      ),
    ).toEqual({ kind: 'gave-up', reason: 'steps' });
  });

  test('callers can raise the limits', () => {
    // It takes more steps than the default limit allows, but not many more.
    expect(simplify(parse(SLOW))).toEqual({ kind: 'gave-up', reason: 'steps' });

    const result = simplify(parse(SLOW), {
      limits: { steps: 1_000, size: 2_000, time: 60_000 },
    });

    expect(result).toMatchObject({ kind: 'simplify-expression' });
  });

  test('simplifying an expression nested 150 levels deep gives up', () => {
    // 2(2(…(x + 1))). Traversals recurse once per level, and SpiderMonkey
    // (Firefox's engine) overflowed the stack on this at about 150 levels.
    let deep: Semantic.types.Node = parse('x + 1');
    for (let i = 0; i < 150; i++) {
      deep = Semantic.builders.mul([Semantic.builders.number('2'), deep], true);
    }

    expect(simplify(deep)).toEqual({ kind: 'gave-up', reason: 'depth' });
    expect(
      simplify(deep, { limits: { depth: 1_000, steps: 1_000, time: 60_000 } }),
    ).toMatchObject({ kind: 'simplify-expression' });
  }, 60_000);

  test('callers can lower the limits', () => {
    expect(simplify(parse('2x+3x'), { limits: { steps: 0 } })).toEqual({
      kind: 'gave-up',
      reason: 'steps',
    });
  });

  test('solveLinear and solveQuadratic take limits too', () => {
    const x = Semantic.builders.identifier('x');
    const linear = parse('2x + 3 = 7') as Semantic.types.NumericRelation;
    const quadratic = parse(
      'x^2 + 5x + 6 = 0',
    ) as Semantic.types.NumericRelation;

    expect(solveLinear(linear, x)).toMatchObject({
      kind: 'solve-for-variable',
    });
    expect(solveLinear(linear, x, { limits: { steps: 0 } })).toEqual({
      kind: 'gave-up',
      reason: 'steps',
    });
    expect(solveQuadratic(quadratic, x)).toMatchObject({
      kind: 'solve-quadratic',
    });
    expect(solveQuadratic(quadratic, x, { limits: { steps: 0 } })).toEqual({
      kind: 'gave-up',
      reason: 'steps',
    });
  });

  test('getApplicableProblems still offers a problem the solver gives up on', () => {
    const [input] = BLOWUPS;

    expect(getApplicableProblems(parse(input)).problems).toContainEqual(
      expect.objectContaining({ type: 'SimplifyExpression' }),
    );
  });
});
