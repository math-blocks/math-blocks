import type * as Semantic from '@math-blocks/semantic';

import { finishStep } from './links';
import { restyleMultiplication } from './multiplication-style';
import { isGaveUp, withBudget, type GaveUp } from './rewrite/budget';
import { simplify as simplifyDraft } from './simplify/simplify';
import { solveLinear as solveLinearDraft } from './solve-linear/solve-linear';
import { solveQuadratic as solveQuadraticDraft } from './solve-quadratic/solve-quadratic';
import type { SolveOptions, Step, StepKind } from './types';

/**
 * Simplify an expression, returning the steps it takes, or nothing if it's
 * already as simple as the solver can make it.
 *
 * @param node The expression to simplify.
 * @param options Limits on how much work the solver may do, and how
 *   to write products. See `SolveOptions`.
 * @returns The step that simplifies `node`, with the individual steps as its
 *   substeps; nothing if there's nothing to do; or a `GaveUp` result if the
 *   solver ran out of budget.
 */
export function simplify(
  node: Semantic.types.Node,
  options: SolveOptions = {},
): Step | GaveUp | void {
  return finish(
    node,
    options,
    withBudget(options.limits, () => {
      const step = simplifyDraft(node);
      return step && finishStep(step);
    }),
  );
}

/**
 * Solve a linear equation for a given variable.
 *
 * The returned step's substeps are strategy steps, in this order (each one
 * only appears if it's needed):
 * - `StepKind.SimplifyBothSides`, `StepKind.SimplifyLeftHandSide` or
 *   `StepKind.SimplifyRightHandSide`: simplify the relation before solving it.
 * - `StepKind.MoveTermsToOneSide`: move the terms with the variable to one
 *   side and all other terms to the other side.  Its substeps alternate
 *   between `StepKind.DoSameOperationToBothSides` (adding or subtracting a
 *   term) and a step that simplifies the result.
 * - `StepKind.IsolateVariable`: multiply and/or divide both sides to remove
 *   the variable's coefficient.  Its substeps alternate between
 *   `StepKind.DoSameOperationToBothSides` (multiplying or dividing) and a step
 *   that simplifies the result.
 *
 * @param node the equation (or system of equations) being solved
 * @param ident the variable being solved for
 * @param options Limits on how much work the solver may do, and how
 *   to write products. See `SolveOptions`.
 * @returns The step that solves `node`; nothing if the solver can't solve
 *   it; or a `GaveUp` result if the solver ran out of budget.
 */
export function solveLinear(
  node: Semantic.types.NumericRelation,
  ident: Semantic.types.Identifier,
  options: SolveOptions = {},
): Extract<Step, { kind: StepKind.SolveForVariable }> | GaveUp | void {
  return finish(
    node,
    options,
    withBudget(options.limits, () => {
      const step = solveLinearDraft(node, ident);
      return step && finishStep(step);
    }),
  );
}

/**
 * Solve a quadratic equation in the form `ax^2 + bx + c = 0` for a given
 * variable by factoring it.
 *
 * @param node The equation to solve.
 * @param ident The variable to solve for.
 * @param options Limits on how much work the solver may do, and how
 *   to write products. See `SolveOptions`.
 * @returns The step that solves `node`; nothing if the solver can't solve
 *   it; or a `GaveUp` result if the solver ran out of budget.
 */
export function solveQuadratic(
  node: Semantic.types.NumericRelation,
  ident: Semantic.types.Identifier,
  options: SolveOptions = {},
): Step | GaveUp | void {
  return finish(
    node,
    options,
    withBudget(options.limits, () => {
      const step = solveQuadraticDraft(node, ident);
      return step && finishStep(step);
    }),
  );
}

/**
 * Writes the products in a solve's step in the style `options` asks for.
 */
const finish = <TStep extends Step>(
  node: Semantic.types.Node,
  options: SolveOptions,
  result: TStep | GaveUp | void,
): TStep | GaveUp | void =>
  result && !isGaveUp(result)
    ? restyleMultiplication(result, node, options.multiplication)
    : result;
