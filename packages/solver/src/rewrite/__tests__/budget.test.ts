import * as Semantic from '@math-blocks/semantic';

import { StepKind, type DraftStep } from '../../types';

import {
  DEFAULT_SOLVE_LIMITS,
  OutOfBudgetError,
  chargeStep,
  checkSize,
  isGaveUp,
  withBudget,
} from '../budget';
import { repeat } from '../combinators';
import { fromRule, run } from '../trace';
import type { Rule } from '../types';

type Node = Semantic.types.Node;

const num = (n: number): Node => Semantic.builders.number(String(n));

// Rewrites `n` to `n + 1`, every time.
const inc = fromRule({
  id: 'inc',
  purpose: 'transform',
  *apply(node) {
    const step: DraftStep = {
      // The kind is arbitrary; these tests don't look at it.
      kind: StepKind.SimplifyExpression,
      message: 'simplify expression',
      before: node,
      after: num(Number((node as Semantic.types.Number).value) + 1),
      substeps: [],
    };
    yield step;
  },
} satisfies Rule);

// Rewrites a node to the sum of itself and 1, so the expression grows by two
// nodes with every step.
const grow = fromRule({
  id: 'grow',
  purpose: 'expand',
  *apply(node) {
    const step: DraftStep = {
      kind: StepKind.SimplifyExpression,
      message: 'simplify expression',
      before: node,
      after: Semantic.builders.add([node, num(1)]),
      substeps: [],
    };
    yield step;
  },
} satisfies Rule);

// The number of steps `run` takes with `strategy` from 0.
const stepCount = (strategy = repeat(inc, { max: 1_000 })): number =>
  run(strategy, num(0))?.steps.length ?? 0;

describe('withBudget', () => {
  test("returns the solve's result when it fits in the budget", () => {
    expect(
      withBudget({ steps: 5 }, () => stepCount(repeat(inc, { max: 5 }))),
    ).toEqual(5);
  });

  test('gives up when the solve takes more steps than the limit', () => {
    expect(withBudget({ steps: 5 }, () => stepCount())).toEqual({
      kind: 'gave-up',
      reason: 'steps',
    });
  });

  test('counts the steps of every strategy the solve runs', () => {
    const twice = (): number =>
      stepCount(repeat(inc, { max: 3 })) + stepCount(repeat(inc, { max: 3 }));

    expect(withBudget({ steps: 6 }, twice)).toEqual(6);
    expect(withBudget({ steps: 5 }, twice)).toEqual({
      kind: 'gave-up',
      reason: 'steps',
    });
  });

  test('gives up when an expression gets larger than the size limit', () => {
    // Each step adds two nodes, so the fifth step makes 11.
    expect(
      withBudget({ size: 10 }, () => stepCount(repeat(grow, { max: 100 }))),
    ).toEqual({ kind: 'gave-up', reason: 'size' });
    expect(
      withBudget({ size: 11 }, () => stepCount(repeat(grow, { max: 5 }))),
    ).toEqual(5);
  });

  test('gives up when an expression is nested more deeply than the limit', () => {
    // Each step nests the expression one level deeper, so the fourth step
    // makes 5 levels: the sum at the top, three more sums, then 0.
    expect(
      withBudget({ depth: 4 }, () => stepCount(repeat(grow, { max: 100 }))),
    ).toEqual({ kind: 'gave-up', reason: 'depth' });
    expect(
      withBudget({ depth: 4 }, () => stepCount(repeat(grow, { max: 3 }))),
    ).toEqual(3);
  });

  test('checks the expression run starts from, before the strategy runs', () => {
    let deep: Node = num(0);
    for (let i = 0; i < 10; i++) {
      deep = Semantic.builders.add([deep, num(1)]);
    }
    const strategy = vi.fn(inc);

    expect(withBudget({ depth: 10 }, () => run(strategy, deep))).toEqual({
      kind: 'gave-up',
      reason: 'depth',
    });
    expect(strategy).not.toHaveBeenCalled();
    expect(isGaveUp(withBudget({ depth: 11 }, () => run(strategy, deep)))).toBe(
      false,
    );
    expect(strategy).toHaveBeenCalled();
  });

  test('gives up when the solve runs past its time limit', () => {
    let now = 0;
    const spy = vi.spyOn(performance, 'now').mockImplementation(() => now);
    try {
      const result = withBudget({ time: 100 }, () =>
        stepCount(
          repeat(
            // Each step takes 30 ms.
            (node, context) => {
              now += 30;
              return inc(node, context);
            },
            { max: 10 },
          ),
        ),
      );

      expect(result).toEqual({ kind: 'gave-up', reason: 'time' });
    } finally {
      spy.mockRestore();
    }
  });

  test('uses the default limits for the ones it is not given', () => {
    expect(withBudget({ size: 10_000 }, () => stepCount())).toEqual({
      kind: 'gave-up',
      reason: 'steps',
    });
    expect(
      withBudget(undefined, () =>
        stepCount(repeat(inc, { max: DEFAULT_SOLVE_LIMITS.steps })),
      ),
    ).toEqual(DEFAULT_SOLVE_LIMITS.steps);
  });

  test('a nested solve shares the budget of the solve around it', () => {
    const result = withBudget({ steps: 5 }, () => {
      const inner = withBudget({ steps: 100 }, () => stepCount());
      return { inner };
    });

    // The inner solve's limit of 100 is ignored, and running out ends the
    // whole solve.
    expect(result).toEqual({ kind: 'gave-up', reason: 'steps' });
  });

  test('each solve starts with a fresh budget', () => {
    const solve = (): number => stepCount(repeat(inc, { max: 4 }));

    expect(withBudget({ steps: 5 }, solve)).toEqual(4);
    expect(withBudget({ steps: 5 }, solve)).toEqual(4);
  });

  test('rethrows errors other than running out of budget', () => {
    expect(() =>
      withBudget({}, () => {
        throw new Error('boom');
      }),
    ).toThrow('boom');
    // The failed solve's budget is gone, so it doesn't limit later code.
    expect(stepCount()).toEqual(1_000);
  });
});

describe('without a budget', () => {
  test('nothing is limited', () => {
    expect(stepCount(repeat(inc, { max: 10_000 }))).toEqual(10_000);
    expect(() => {
      chargeStep();
      checkSize(num(1));
    }).not.toThrow();
  });
});

describe('OutOfBudgetError', () => {
  test('records which limit ran out', () => {
    const error = new OutOfBudgetError('size');

    expect(error.reason).toEqual('size');
    expect(error).toBeInstanceOf(Error);
  });
});

describe('isGaveUp', () => {
  test('is true only for a gave-up result', () => {
    expect(isGaveUp({ kind: 'gave-up', reason: 'steps' })).toBe(true);
    expect(isGaveUp({ kind: StepKind.SimplifyExpression })).toBe(false);
    expect(isGaveUp(undefined)).toBe(false);
    expect(isGaveUp(null)).toBe(false);
  });
});
