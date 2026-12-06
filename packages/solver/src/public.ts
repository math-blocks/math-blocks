import type * as Semantic from '@math-blocks/semantic';

import { finishStep } from './links';
import { simplify as simplifyDraft } from './simplify/simplify';
import { solveLinear as solveLinearDraft } from './solve-linear/solve-linear';
import { solveQuadratic as solveQuadraticDraft } from './solve-quadratic/solve-quadratic';
import type { Step, StepKind } from './types';

/**
 * Simplify an expression, returning the steps it takes, or nothing if it's
 * already as simple as the solver can make it.
 */
export function simplify(node: Semantic.types.Node): Step | void {
  const step = simplifyDraft(node);
  return step && finishStep(step);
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
 */ export function solveLinear(
  node: Semantic.types.NumericRelation,
  ident: Semantic.types.Identifier,
): Extract<Step, { kind: StepKind.SolveForVariable }> | void {
  const step = solveLinearDraft(node, ident);
  return step && finishStep(step);
}

/**
 * Solve a quadratic equation in the form `ax^2 + bx + c = 0` for a given
 * variable by factoring it.
 */
export function solveQuadratic(
  node: Semantic.types.NumericRelation,
  ident: Semantic.types.Identifier,
): Step | void {
  const step = solveQuadraticDraft(node, ident);
  return step && finishStep(step);
}
