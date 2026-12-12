import type * as Semantic from '@math-blocks/semantic';

import { rootContext } from '../rewrite/trace';
import type { Context, StepBranch, Strategy } from '../rewrite/types';
import { StepKind, type DraftStep } from '../types';

import { nextStep } from './next-steps';

type Node = Semantic.types.Node;

/**
 * The kinds of the strategy steps that name a goal rather than an operation
 * (see the strategy layer described on `Step`). A hint looks inside them
 * for the first operation.
 */
const STRATEGY_KINDS: ReadonlySet<StepKind> = new Set([
  StepKind.SimplifyExpression,
  StepKind.SolveForVariable,
  StepKind.SimplifyBothSides,
  StepKind.SimplifyLeftHandSide,
  StepKind.SimplifyRightHandSide,
  StepKind.MoveTermsToOneSide,
  StepKind.IsolateVariable,
]);

/** Level 1 of a hint: what to do next. */
export type LabelHint = {
  readonly level: 1;
  /**
   * The kind of the preferred next step, such as `CollectLikeTerms` or
   * `MoveTermsToOneSide`.
   */
  readonly label: StepKind;
};

/** Level 2 of a hint: level 1, plus the operation to start with and where. */
export type RuleHint = Omit<LabelHint, 'level'> & {
  readonly level: 2;
  /**
   * The first operation of the next step: the step itself, or for a step
   * that names a goal (such as `MoveTermsToOneSide`), the first operation
   * inside it (such as subtracting 3 from both sides). Its `kind` says
   * which rule it is, its `before` is the part of the expression it applies
   * to, and kinds such as `DoSameOperationToBothSides` carry their details.
   */
  readonly rule: DraftStep;
};

/** Level 3 of a hint: level 2, plus the expression after the next step. */
export type ResultHint = Omit<RuleHint, 'level'> & {
  readonly level: 3;
  /** The whole expression after the next step. */
  readonly result: Node;
};

/**
 * Hints for the next step, from least to most detailed. The solver returns
 * kinds and nodes, not sentences: the caller words each level for its
 * students.
 */
export type HintLadder = readonly [LabelHint, RuleHint, ResultHint];

/**
 * The first operation of `step`: the step itself, or, if it names a goal,
 * the first operation of its first substep, recursively.
 *
 * @param step A step.
 * @returns The first operation.
 */
export const firstOperation = (step: DraftStep): DraftStep =>
  STRATEGY_KINDS.has(step.kind) && step.substeps.length > 0
    ? firstOperation(step.substeps[0])
    : step;

/**
 * The hint ladder for the step `branch` takes.
 *
 * @param branch A step branch whose `node` is the whole expression after it.
 * @returns The hints, from least to most detailed.
 */
export const hintLadderFor = (branch: StepBranch): HintLadder => {
  const label = branch.step.kind;
  const rule = firstOperation(branch.step);
  return [
    { level: 1, label },
    { level: 2, label, rule },
    { level: 3, label, rule, result: branch.node },
  ];
};

/**
 * The hint ladder for the preferred next step from `node` (see `nextStep`):
 *
 * 1. the step's label, such as "collect like terms"
 * 2. the rule it starts with and the part of the expression that rule
 *    applies to
 * 3. the expression after the step
 *
 * @param node The expression or relation the student has reached.
 * @param strategy The strategy, such as `getSimplifyStepsStrategy()` or
 *   `solveLinearStrategy(ident)`.
 * @param context Where `node` is, if it's part of a larger expression.
 * @returns The hints, or `undefined` if the strategy has no step to take
 *   from `node`.
 */
export const hintLadder = (
  node: Node,
  strategy: Strategy,
  context: Context = rootContext(),
): HintLadder | undefined => {
  const branch = nextStep(node, strategy, context);
  return branch && hintLadderFor(branch);
};
