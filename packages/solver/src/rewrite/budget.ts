import type * as Semantic from '@math-blocks/semantic';

type Node = Semantic.types.Node;

/**
 * How much work one solve may do before it gives up.
 *
 * - `steps`: the most rewrite steps in the whole solve, counting every rule
 *   application, including those inside other steps' substeps.
 * - `size`: the most nodes in any expression a strategy produces along the
 *   way.
 * - `time`: the most milliseconds the solve may take. It's checked between
 *   steps, so a single slow step can run past it.
 */
export type SolveLimits = {
  readonly steps: number;
  readonly size: number;
  readonly time: number;
};

/** Which limit a solve ran out of. */
export type GaveUpReason = keyof SolveLimits;

/**
 * What a solve returns instead of its steps when it runs out of budget.
 */
export type GaveUp = {
  readonly kind: 'gave-up';
  readonly reason: GaveUpReason;
};

/**
 * Whether `result` is a `GaveUp` result rather than a solve's steps.
 *
 * @param result What a solve returned.
 * @returns `true` if the solve ran out of budget.
 */
export const isGaveUp = (result: unknown): result is GaveUp =>
  typeof result === 'object' &&
  result !== null &&
  (result as { kind?: unknown }).kind === 'gave-up';

/**
 * The limits a solve gets when its caller doesn't override them.
 *
 * Across the solver's tests and harness inputs, no solve takes more than 42
 * steps or produces an expression of more than 87 nodes, so these leave
 * plenty of room. Expressions that blow up don't fit: `(x+y)^2(x+y)^2(x+y)^2`
 * takes 287 steps and reaches 995 nodes.
 */
export const DEFAULT_SOLVE_LIMITS: SolveLimits = {
  steps: 200,
  size: 500,
  time: 1_000,
};

/**
 * Thrown from inside a solve when it runs out of budget. `withBudget`
 * catches it and returns a `GaveUp` result, so it never reaches the solver's
 * callers.
 */
export class OutOfBudgetError extends Error {
  readonly reason: GaveUpReason;

  /**
   * @param reason The limit that ran out.
   */
  constructor(reason: GaveUpReason) {
    super(`The solve ran out of its ${reason} budget`);
    this.name = 'OutOfBudgetError';
    this.reason = reason;
  }
}

type Budget = {
  readonly limits: SolveLimits;
  readonly deadline: number;
  steps: number;
};

// The budget of the solve that's running, if any. Solves are synchronous, so
// one variable is enough: a nested solve (such as the `simplify` a transform
// calls for its substeps) shares the budget of the solve it's part of.
let active: Budget | undefined;

const checkTime = (budget: Budget): void => {
  if (performance.now() > budget.deadline) {
    throw new OutOfBudgetError('time');
  }
};

/**
 * Runs `solve` with a budget, which every strategy it runs shares, and
 * returns its result. If the budget runs out, returns a `GaveUp` result
 * instead.
 *
 * If a budget is already active, `solve` shares it instead of getting its
 * own, so one budget bounds a whole solve however its parts call each other.
 * `limits` is then ignored.
 *
 * @param limits Overrides for some or all of `DEFAULT_SOLVE_LIMITS`.
 * @param solve The solve to run.
 * @returns What `solve` returned, or `{ kind: 'gave-up', reason }`.
 * @throws Whatever `solve` throws, apart from running out of budget.
 */
export const withBudget = <T>(
  limits: Partial<SolveLimits> | undefined,
  solve: () => T,
): T | GaveUp => {
  if (active) {
    return solve();
  }
  const full: SolveLimits = { ...DEFAULT_SOLVE_LIMITS, ...limits };
  active = {
    limits: full,
    deadline: performance.now() + full.time,
    steps: 0,
  };
  try {
    return solve();
  } catch (e) {
    if (e instanceof OutOfBudgetError) {
      return { kind: 'gave-up', reason: e.reason };
    }
    throw e;
  } finally {
    active = undefined;
  }
};

/**
 * @returns Whether a solve with a budget is running.
 */
export const hasActiveBudget = (): boolean => active !== undefined;

/**
 * Counts one rewrite step against the active budget. Does nothing when no
 * budget is active.
 *
 * @throws {OutOfBudgetError} If the solve has used up its steps or its time.
 */
export const chargeStep = (): void => {
  if (!active) {
    return;
  }
  active.steps++;
  if (active.steps > active.limits.steps) {
    throw new OutOfBudgetError('steps');
  }
  checkTime(active);
};

// Whether `node` has more than `limit` nodes. Stops counting once it's past
// the limit, so the check costs at most `limit` nodes however big `node` is.
const isLargerThan = (node: Node, limit: number): boolean => {
  let count = 0;
  const stack: unknown[] = [node];
  while (stack.length > 0) {
    const value = stack.pop();
    if (Array.isArray(value)) {
      stack.push(...(value as unknown[]));
    } else if (typeof value === 'object' && value !== null && 'type' in value) {
      count++;
      if (count > limit) {
        return true;
      }
      // Children are the properties that hold a node or an array of nodes,
      // as in `Semantic.util.traverse`. Other objects, such as `loc`, have
      // no `type` and aren't counted.
      for (const child of Object.values(value)) {
        if (typeof child === 'object') {
          stack.push(child);
        }
      }
    }
  }
  return false;
};

/**
 * Checks an expression that a strategy produced against the active budget.
 * Does nothing when no budget is active.
 *
 * @param node The expression, as it is after a step.
 * @throws {OutOfBudgetError} If `node` is larger than the size limit, or the
 *   solve has used up its time.
 */
export const checkSize = (node: Node): void => {
  if (!active) {
    return;
  }
  if (isLargerThan(node, active.limits.size)) {
    throw new OutOfBudgetError('size');
  }
  checkTime(active);
};
