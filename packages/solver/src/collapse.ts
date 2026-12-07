import { StepKind, type Step } from './types';

/**
 * What kind of work a step does, for choosing which steps to show in detail.
 *
 * - 'arithmetic': evaluating numbers, fractions and powers, e.g. `2 + 3 -> 5`
 *   or `\frac{4}{6} -> \frac{2}{3}`.
 * - 'like-terms': collecting like terms and the steps that make it up.
 * - 'expand': distributing and expanding products and powers.
 * - 'notation': writing the same thing another way, e.g. `x + 0 -> x`,
 *   `a + -b -> a - b` or `xx -> x^2`.
 * - 'inverse-operation': doing the same thing to both sides of an equation.
 * - 'factor': factoring and splitting a factored equation.
 * - 'derivative': the rules of differentiation.
 * - 'strategy': a step that groups the steps of a larger task, such as
 *   'simplify expression' or 'solve for variable'.
 */
export type StepCategory =
  | 'arithmetic'
  | 'like-terms'
  | 'expand'
  | 'notation'
  | 'inverse-operation'
  | 'factor'
  | 'derivative'
  | 'strategy';

// A `Record` so that a new step kind can't be left without a category.
const CATEGORIES: Record<StepKind, StepCategory> = {
  [StepKind.SimplifyExpression]: 'strategy',
  [StepKind.AddingInverseIsSubtraction]: 'notation',
  [StepKind.CollectLikeTerms]: 'like-terms',
  [StepKind.SubtractionIsAddingInverse]: 'notation',
  [StepKind.ReorderLikeTerms]: 'like-terms',
  [StepKind.WriteCoefficients]: 'like-terms',
  [StepKind.FactorVariablePartOfLikeTerms]: 'like-terms',
  [StepKind.ComputeNewCoefficients]: 'arithmetic',
  [StepKind.SimplifyTerms]: 'like-terms',
  [StepKind.DistributeDivision]: 'expand',
  [StepKind.NegationIsMultiplyingByNegativeOne]: 'notation',
  [StepKind.MultiplyEachTerm]: 'expand',
  [StepKind.Distribute]: 'expand',
  [StepKind.DropAddingZero]: 'notation',
  [StepKind.DropPowerOfOne]: 'notation',
  [StepKind.DropParentheses]: 'notation',
  [StepKind.EvaluateMultiplication]: 'arithmetic',
  [StepKind.EvaluateAddition]: 'arithmetic',
  [StepKind.EvaluateDivision]: 'arithmetic',
  [StepKind.DividingByFractionIsMultiplyingByReciprocal]: 'arithmetic',
  [StepKind.MultiplyingByZeroIsZero]: 'arithmetic',
  [StepKind.MultiplyingTwoNegativesIsPositive]: 'arithmetic',
  [StepKind.MultiplyingNegativeByPositiveIsNegative]: 'arithmetic',
  [StepKind.MultiplyFractions]: 'arithmetic',
  [StepKind.MultiplyMonomials]: 'arithmetic',
  [StepKind.MultiplyPowers]: 'arithmetic',
  [StepKind.DividePowers]: 'arithmetic',
  [StepKind.RepeatedMultiplicationIsPower]: 'notation',
  [StepKind.PowerIsRepeatedMultiplication]: 'expand',
  [StepKind.ExpandPower]: 'expand',
  [StepKind.ReduceFraction]: 'arithmetic',
  [StepKind.WriteWithCommonDenominator]: 'arithmetic',
  [StepKind.AddNumerators]: 'arithmetic',
  [StepKind.SimplifyMultiplication]: 'notation',
  [StepKind.WriteAsOneFraction]: 'arithmetic',
  [StepKind.MultiplyByReciprocal]: 'arithmetic',
  [StepKind.SolveForVariable]: 'strategy',
  [StepKind.DoSameOperationToBothSides]: 'inverse-operation',
  [StepKind.MoveTermsToOneSide]: 'inverse-operation',
  [StepKind.MoveMatchingVariableTermsToOneSide]: 'inverse-operation',
  [StepKind.MoveOtherTermsToOtherSide]: 'inverse-operation',
  [StepKind.SimplifyBothSides]: 'strategy',
  [StepKind.SimplifyLeftHandSide]: 'strategy',
  [StepKind.SimplifyRightHandSide]: 'strategy',
  [StepKind.IsolateVariable]: 'inverse-operation',
  [StepKind.FactorQuadratic]: 'factor',
  [StepKind.SolveQuadratic]: 'strategy',
  [StepKind.SplitFactoredEquation]: 'factor',
  [StepKind.SplitLinearTerm]: 'factor',
  [StepKind.Factor]: 'factor',
  [StepKind.SolveSystem]: 'strategy',
  [StepKind.Substitute]: 'strategy',
  [StepKind.Differentiate]: 'strategy',
  [StepKind.PowerRule]: 'derivative',
  [StepKind.ProductRule]: 'derivative',
  [StepKind.QuotientRule]: 'derivative',
  [StepKind.ChainRule]: 'derivative',
};

/**
 * @param kind A step's kind.
 * @returns The kind of work steps of that kind do.
 */
export const stepCategory = (kind: StepKind): StepCategory => CATEGORIES[kind];

/**
 * Decides whether to show a step's substeps.
 *
 * @param step The step.
 * @param depth How deep the step is: 0 for the steps passed to
 *   `collapseSubsteps`, 1 for their substeps, and so on.
 * @returns Whether to keep the step's substeps.
 */
export type ShowSubsteps = (step: Step, depth: number) => boolean;

/**
 * Hides the substeps that `show` says not to show, without solving again.
 * A step whose substeps are hidden keeps its `before`, `after` and `links`,
 * so it reads as one step. The solver always gives every step in full
 * detail; this picks how much of it to show, e.g. only 'distribute' to a
 * student who's confident with it, and its substeps to one who isn't.
 *
 * @param steps The steps, e.g. from `solveProblem`.
 * @param show Whether to keep a step's substeps. It isn't asked about the
 *   substeps of a step whose substeps are hidden.
 * @returns The steps, with the substeps `show` rejects removed. Steps that
 *   don't change are returned as they are.
 */
export const collapseSubsteps = (
  steps: readonly Step[],
  show: ShowSubsteps,
): Step[] => {
  const collapse = (step: Step, depth: number): Step => {
    if (step.substeps.length === 0) {
      return step;
    }
    if (!show(step, depth)) {
      return { ...step, substeps: [] };
    }
    const substeps = step.substeps.map((substep) =>
      collapse(substep, depth + 1),
    );
    return substeps.every((substep, i) => substep === step.substeps[i])
      ? step
      : { ...step, substeps };
  };
  return steps.map((step) => collapse(step, 0));
};

/**
 * @param levels How many levels of substeps to show: 0 shows none, 1 shows
 *   the substeps of the top-level steps but not theirs, and so on.
 * @returns A `ShowSubsteps` that shows `levels` levels.
 */
export const byDepth =
  (levels: number): ShowSubsteps =>
  (_, depth) =>
    depth < levels;

/**
 * @param categories The categories of steps whose substeps to show.
 * @returns A `ShowSubsteps` that shows the substeps of steps in
 *   `categories`, e.g. `['like-terms', 'inverse-operation']` to collapse
 *   arithmetic but show how like terms are collected.
 */
export const byCategory = (
  categories: readonly StepCategory[],
): ShowSubsteps => {
  const shown = new Set(categories);
  return (step) => shown.has(stepCategory(step.kind));
};

/**
 * @param show Whether to show the substeps of steps of a kind, e.g. `false`
 *   for the kinds a student has mastered.
 * @returns A `ShowSubsteps` that asks `show` about each step's kind.
 */
export const byKind =
  (show: (kind: StepKind) => boolean): ShowSubsteps =>
  (step) =>
    show(step.kind);
