/* oxlint-disable typescript/ban-types */
import * as Semantic from '@math-blocks/semantic';

import type { SolveLimits } from './rewrite/budget';

export enum NumberOfSolutions {
  None = 0,
  One = 1,
  Infinite = -1,
}

/**
 * Stable identifiers for every kind of `Step` the solver produces.  Use
 * `step.kind` (not `step.message`) to tell steps apart, e.g.
 * `switch (step.kind) { case StepKind.ReduceFraction: ... }`.
 *
 * Stability promise: this enum is public API.  New values may be added in any
 * release, so callers that switch over it should handle unknown values
 * gracefully if they don't use exhaustive type checking.  Existing members and
 * their string values will never be renamed, removed, or reused for a
 * different kind of step.
 *
 * The string values are identifiers, not prose, and are not meant to be shown
 * to students.  Callers own the wording (and translation) of any text they
 * display for a step.
 */
export enum StepKind {
  // simplify
  SimplifyExpression = 'simplify-expression',
  AddingInverseIsSubtraction = 'adding-inverse-is-subtraction',
  CollectLikeTerms = 'collect-like-terms',
  SubtractionIsAddingInverse = 'subtraction-is-adding-inverse',
  ReorderLikeTerms = 'reorder-like-terms',
  WriteCoefficients = 'write-coefficients',
  FactorVariablePartOfLikeTerms = 'factor-variable-part-of-like-terms',
  ComputeNewCoefficients = 'compute-new-coefficients',
  SimplifyTerms = 'simplify-terms',
  DistributeDivision = 'distribute-division',
  DivideEachTerm = 'divide-each-term',
  DividingTwoNegativesIsPositive = 'dividing-two-negatives-is-positive',
  DividingPositiveByNegativeIsNegative = 'dividing-positive-by-negative-is-negative',
  NegationIsMultiplyingByNegativeOne = 'negation-is-multiplying-by-negative-one',
  MultiplyEachTerm = 'multiply-each-term',
  Distribute = 'distribute',
  DropAddingZero = 'drop-adding-zero',
  DropMultiplyingByOne = 'drop-multiplying-by-one',
  DropPowerOfOne = 'drop-power-of-one',
  DropParentheses = 'drop-parentheses',
  EvaluateMultiplication = 'evaluate-multiplication',
  EvaluateAddition = 'evaluate-addition',
  EvaluateDivision = 'evaluate-division',
  DividingByFractionIsMultiplyingByReciprocal = 'dividing-by-fraction-is-multiplying-by-reciprocal',
  MultiplyingByZeroIsZero = 'multiplying-by-zero-is-zero',
  MultiplyingTwoNegativesIsPositive = 'multiplying-two-negatives-is-positive',
  MultiplyingNegativeByPositiveIsNegative = 'multiplying-negative-by-positive-is-negative',
  MultiplyFractions = 'multiply-fractions',
  MultiplyMonomials = 'multiply-monomials',
  MultiplyPowers = 'multiply-powers',
  DividePowers = 'divide-powers',
  RepeatedMultiplicationIsPower = 'repeated-multiplication-is-power',
  PowerIsRepeatedMultiplication = 'power-is-repeated-multiplication',
  ExpandPower = 'expand-power',
  ReduceFraction = 'reduce-fraction',
  WriteWithCommonDenominator = 'write-with-common-denominator',
  AddNumerators = 'add-numerators',
  SimplifyMultiplication = 'simplify-multiplication',
  // The rewrite inside a 'multiply-fractions' or
  // 'dividing-by-fraction-is-multiplying-by-reciprocal' step that has tidy
  // steps attached: the step itself ends after the tidying.
  WriteAsOneFraction = 'write-as-one-fraction',
  MultiplyByReciprocal = 'multiply-by-reciprocal',

  // linear equations
  SolveForVariable = 'solve-for-variable',
  DoSameOperationToBothSides = 'do-same-operation-to-both-sides',
  MoveTermsToOneSide = 'move-terms-to-one-side',
  // Not currently produced by the solver.
  MoveMatchingVariableTermsToOneSide = 'move-matching-variable-terms-to-one-side',
  MoveOtherTermsToOtherSide = 'move-other-terms-to-other-side',
  SimplifyBothSides = 'simplify-both-sides',
  SimplifyLeftHandSide = 'simplify-left-hand-side',
  SimplifyRightHandSide = 'simplify-right-hand-side',
  IsolateVariable = 'isolate-variable',

  // quadratics and factoring
  FactorQuadratic = 'factor-quadratic',
  SolveQuadratic = 'solve-quadratic',
  SplitFactoredEquation = 'split-factored-equation',
  SplitLinearTerm = 'split-linear-term',
  Factor = 'factor',

  // systems of equations
  SolveSystem = 'solve-system',
  Substitute = 'substitute',

  // differentiation
  Differentiate = 'differentiate',
  PowerRule = 'power-rule',
  ProductRule = 'product-rule',
  QuotientRule = 'quotient-rule',
  ChainRule = 'chain-rule',
}

/**
 * The `id` of a semantic node.
 */
export type NodeId = number;

/**
 * One pair in a step's `links`: a node that the step changed, and what it
 * became.
 *
 * - `[before, after]`: `after` came from `before`.  When several pairs share a
 *   node, they describe one change, e.g. `[y/3, 7y/3]` and `[2y, 7y/3]` for
 *   collecting `y/3 + 2y`.  `[a, a]` means the node moved.
 * - `[undefined, after]`: `after` is new.
 * - `[before, undefined]`: `before` was removed.
 *
 * `before` is a node in the step's `before` tree, or the `value` of a 'do the
 * same operation to both sides' step (in the step itself or in one of its
 * substeps).  `after` is a node in the step's `after` tree.
 */
export type NodeLink =
  | readonly [before: NodeId, after: NodeId]
  | readonly [before: undefined, after: NodeId]
  | readonly [before: NodeId, after: undefined];

type StepType<
  TKind extends StepKind,
  TMessage extends string,
  TNode extends Semantic.types.Node,
  Options extends Record<string, unknown> = {},
> = {
  /**
   * Identifies what this step does.  This is the discriminant of `Step`.
   */
  readonly kind: TKind;
  /**
   * An English description of the step, kept only as a debug label.  Use
   * `kind` to tell steps apart: `message` will be removed in a future
   * release, and its text is not stable or translatable.
   */
  readonly message: TMessage;
  readonly before: TNode;
  readonly after: TNode;
  readonly substeps: readonly Step<TNode>[];
  /**
   * The nodes this step changes, as pairs of node ids (see `NodeLink`).
   * Nodes the step doesn't change keep their ids and aren't listed.  A parent
   * step's links are its substeps' links composed, so they go straight from
   * the parent's `before` to its `after`.  Use `groupLinks` to turn them into
   * groups of matching nodes, e.g. to give each group its own colour.
   */
  readonly links: readonly NodeLink[];
  /**
   * Set on a step that starts a new part of its parent's solution, e.g. each
   * equation of a system.  It says what that part sets out to do, starting
   * from this step's `before`.  The part runs until the next sibling step
   * that has a `section`.
   */
  readonly section?: Section;
  /**
   * The equations this step reads, set on each substep of a system's
   * solution (`StepKind.SolveSystem`).  The first is the equation the step
   * starts from, i.e. its `before`.  Any others are equations it uses, e.g.
   * the equation a 'substitute' step takes its `substitution` from.
   *
   * For `3x - y = 6, x + 2y = -1`, substituting `x = 2 + y/3` (the result of
   * the first substep) into the second equation reads
   * `[{ kind: 'given', index: 1 }, { kind: 'step', index: 0 }]`.
   *
   * A step's `after` is an equation that a later step refers back to when
   * that step lists it here other than as the first input of the very next
   * step, which only continues from the line above.
   */
  readonly inputs?: readonly EquationRef[];
} & Options;

/**
 * An equation that a step of a system's solution reads (see `Step.inputs`):
 * one of the given equations, or the `after` of an earlier sibling step.
 */
export type EquationRef =
  | {
      readonly kind: 'given';
      /** The equation's index in the system that was given. */
      readonly index: number;
    }
  | {
      readonly kind: 'step';
      /** The step's index in its parent's `substeps`. */
      readonly index: number;
    };

/**
 * What a part of a solution sets out to do (see `Step.section`).
 *
 * Stability promise: like `StepKind`, new values may be added in any release,
 * but existing ones will never be renamed, removed or reused.
 */
export enum SectionKind {
  /** Solve the section's starting relation for `variable`. */
  SolveFor = 'solve-for',
  /**
   * Substitute the value found for `variable` back into the section's
   * starting relation, e.g. `y = 2` into `x = 2 + y/3`.
   */
  SubstituteBack = 'substitute-back',
  /** Factor the section's starting expression. */
  Factor = 'factor',
  /**
   * Split a factored equation, e.g. `(x + 2)(x + 3) = 0`, into one equation
   * per factor.
   */
  SplitIntoCases = 'split-into-cases',
}

export type Section =
  | {
      readonly kind: SectionKind.SolveFor | SectionKind.SubstituteBack;
      readonly variable: Semantic.types.Identifier;
    }
  | {
      readonly kind: SectionKind.Factor | SectionKind.SplitIntoCases;
    };

export type Side = 'left' | 'right';

/**
 * A single step in a solution, discriminated by `kind` (see `StepKind`).
 *
 * Steps form a tree: `before` and `after` describe the whole step, and
 * `substeps` break it down into smaller steps that go from `before` to
 * `after`.
 *
 * Linear relations (`StepKind.SolveForVariable`) have a strategy layer: each
 * substep of the 'solve for variable' step is a strategy step that names a
 * goal, and its substeps are the concrete operations that achieve that goal.
 * The strategy kinds are:
 * - `StepKind.SimplifyBothSides`, `StepKind.SimplifyLeftHandSide` and
 *   `StepKind.SimplifyRightHandSide`: simplify one or both sides.
 * - `StepKind.MoveTermsToOneSide`: move the variable terms to one side and
 *   all other terms to the other side by adding or subtracting terms on both
 *   sides (`StepKind.DoSameOperationToBothSides` with `operation` 'add' or
 *   'sub').
 * - `StepKind.IsolateVariable`: remove the variable's coefficient by
 *   multiplying or dividing both sides (`StepKind.DoSameOperationToBothSides`
 *   with `operation` 'mul' or 'div').
 *
 * This layering is part of the public API and is kept stable across releases.
 */
export type Step<TNode extends Semantic.types.Node = Semantic.types.Node> =
  | StepType<StepKind.SimplifyExpression, 'simplify expression', TNode>
  | StepType<
      StepKind.AddingInverseIsSubtraction,
      'adding the inverse is the same as subtraction',
      TNode
    >
  | StepType<StepKind.CollectLikeTerms, 'collect like terms', TNode>
  | StepType<
      StepKind.SubtractionIsAddingInverse,
      'subtraction is the same as adding the inverse',
      TNode
    >
  | StepType<
      StepKind.ReorderLikeTerms,
      'reorder terms so that like terms are beside each other',
      TNode
    >
  | StepType<StepKind.WriteCoefficients, 'write the coefficients', TNode>
  | StepType<
      StepKind.FactorVariablePartOfLikeTerms,
      'factor variable part of like terms',
      TNode
    >
  | StepType<StepKind.ComputeNewCoefficients, 'compute new coefficients', TNode>
  | StepType<StepKind.SimplifyTerms, 'simplify terms', TNode>
  | StepType<StepKind.DistributeDivision, 'distribute division', TNode>
  | StepType<StepKind.DivideEachTerm, 'divide each term', TNode>
  | StepType<
      StepKind.DividingTwoNegativesIsPositive,
      'dividing two negatives is a positive',
      TNode
    >
  | StepType<
      StepKind.DividingPositiveByNegativeIsNegative,
      'dividing a positive by a negative is negative',
      TNode
    >
  | StepType<
      StepKind.NegationIsMultiplyingByNegativeOne,
      'negation is the same as multiplying by negative one',
      TNode
    >
  | StepType<StepKind.MultiplyEachTerm, 'multiply each term', TNode>
  | StepType<StepKind.Distribute, 'distribute', TNode>
  | StepType<StepKind.DropAddingZero, 'drop adding zero', TNode> // additive identity
  | StepType<StepKind.DropMultiplyingByOne, 'drop multiplying by one', TNode> // multiplicative identity
  | StepType<StepKind.DropPowerOfOne, 'drop power of one', TNode>
  | StepType<StepKind.DropParentheses, 'drop parentheses', TNode>
  | StepType<StepKind.EvaluateMultiplication, 'evaluate multiplication', TNode>
  | StepType<StepKind.EvaluateAddition, 'evaluate addition', TNode>
  | StepType<StepKind.EvaluateDivision, 'evaluate division', TNode>
  | StepType<
      StepKind.DividingByFractionIsMultiplyingByReciprocal,
      'dividing by a fraction is the same as multiplyin by the reciprocal',
      TNode
    >
  | StepType<
      StepKind.MultiplyingByZeroIsZero,
      'multiplying by zero is equivalent to zero',
      TNode
    >
  | StepType<
      StepKind.MultiplyingTwoNegativesIsPositive,
      'multiplying two negatives is a positive',
      TNode
    >
  | StepType<
      StepKind.MultiplyingNegativeByPositiveIsNegative,
      'multiplying a negative by a positive is negative',
      TNode
    >
  | StepType<StepKind.MultiplyFractions, 'multiply fraction(s)', TNode>
  | StepType<StepKind.MultiplyMonomials, 'multiply monomials', TNode>
  | StepType<StepKind.MultiplyPowers, 'multiply powers', TNode>
  | StepType<StepKind.DividePowers, 'divide powers', TNode>
  | StepType<
      StepKind.RepeatedMultiplicationIsPower,
      'repeated multiplication can be written as a power',
      TNode
    >
  | StepType<
      StepKind.PowerIsRepeatedMultiplication,
      'a power is repeated multiplication',
      TNode
    >
  | StepType<StepKind.ExpandPower, 'expand power', TNode>
  | StepType<StepKind.ReduceFraction, 'reduce fraction', TNode>
  | StepType<
      StepKind.WriteWithCommonDenominator,
      'write the fractions with a common denominator',
      TNode
    >
  | StepType<StepKind.AddNumerators, 'add the numerators', TNode>
  | StepType<StepKind.SimplifyMultiplication, 'simplify multiplication', TNode>
  | StepType<StepKind.WriteAsOneFraction, 'write as one fraction', TNode>
  | StepType<StepKind.MultiplyByReciprocal, 'multiply by the reciprocal', TNode>
  | StepType<
      StepKind.SolveForVariable,
      'solve for variable',
      TNode,
      { readonly numberOfSolutions: NumberOfSolutions }
    >
  | StepType<
      StepKind.DoSameOperationToBothSides,
      'do the same operation to both sides',
      TNode,
      {
        readonly operation: 'add' | 'sub' | 'mul' | 'div';
        readonly value: Semantic.types.Node;
      }
    >
  | StepType<StepKind.MoveTermsToOneSide, 'move terms to one side', TNode>
  | StepType<
      StepKind.MoveMatchingVariableTermsToOneSide,
      'move matching variable terms to one side',
      TNode,
      { readonly side: Side }
    >
  | StepType<
      StepKind.MoveOtherTermsToOtherSide,
      'move other terms to the other side',
      TNode,
      { readonly side: Side }
    >
  | StepType<StepKind.SimplifyBothSides, 'simplify both sides', TNode>
  | StepType<
      StepKind.SimplifyLeftHandSide,
      'simplify the left hand side',
      TNode
    >
  | StepType<
      StepKind.SimplifyRightHandSide,
      'simplify the right hand side',
      TNode
    >
  | StepType<StepKind.IsolateVariable, 'isolate the variable', TNode>
  | StepType<StepKind.FactorQuadratic, 'factor quadratic', TNode>
  | StepType<StepKind.SolveQuadratic, 'solve quadratic', TNode>
  | StepType<
      StepKind.SolveSystem,
      'solve system',
      TNode,
      { readonly numberOfSolutions: NumberOfSolutions }
    >
  | StepType<
      StepKind.Substitute,
      'substitute',
      TNode,
      { readonly original: TNode; readonly substitution: TNode }
    >
  | StepType<StepKind.SplitFactoredEquation, 'split factored equation', TNode>
  | StepType<StepKind.SplitLinearTerm, 'split linear term', TNode>
  | StepType<StepKind.Factor, 'factor', TNode> // TODO: update this to say what factor we're extract from an expression
  | StepType<StepKind.Differentiate, 'differentiate', TNode>
  | StepType<StepKind.PowerRule, 'power rule', TNode>
  | StepType<StepKind.ProductRule, 'product rule', TNode>
  | StepType<StepKind.QuotientRule, 'quotient rule', TNode>
  | StepType<StepKind.ChainRule, 'chain rule', TNode>;

/**
 * Options for a solve: `simplify`, `solveLinear`, `solveQuadratic` or
 * `solveProblem`.
 */
export type SolveOptions = {
  /**
   * Overrides for some or all of the limits on how much work the solve may
   * do. When it reaches one, it stops and returns a `GaveUp` result instead
   * of its steps. The defaults are `DEFAULT_SOLVE_LIMITS`.
   *
   * Only the outermost solve's limits count: a solve called from inside
   * another one, such as a transform calling `simplify`, shares the outer
   * solve's budget and ignores its own `limits`.
   */
  readonly limits?: Partial<SolveLimits>;
};

// TODO: update to support multiple parts
export type Solution<T extends Semantic.types.Node = Semantic.types.Node> = {
  readonly steps: readonly Step[];
  readonly answer: T;
  /**
   * How many solutions a linear relation or a system of equations has. With
   * none or infinitely many, `answer` is the relation between numbers that
   * the variables cancelled out to, e.g. `0 = -6` or `1 = 1`. Left out for
   * other problems.
   */
  readonly numberOfSolutions?: NumberOfSolutions;
};

type FactorPolynomial = {
  readonly type: 'FactorPolynomial';
  readonly expression: Semantic.types.Add;
};

type SimplifyExpression = {
  readonly type: 'SimplifyExpression';
  readonly expression: Semantic.types.Node;
};

type SolveLinearRelation = {
  readonly type: 'SolveLinearRelation';
  readonly relation: Semantic.types.NumericRelation;
  readonly variable: Semantic.types.Identifier;
};

type SolveQuadraticEquation = {
  readonly type: 'SolveQuadraticEquation';
  readonly relation: Semantic.types.NumericRelation;
  readonly variable: Semantic.types.Identifier;
};

type SolveSystemOfEquations = {
  readonly type: 'SolveSystemOfEquations';
  readonly equations: Semantic.types.Sequence;
};

export type Problem =
  | FactorPolynomial
  | SimplifyExpression
  | SolveLinearRelation
  | SolveQuadraticEquation
  | SolveSystemOfEquations;

/**
 * A step as the solver builds it, before `finishStep` fills in its links.  A
 * draft that sets `links` keeps them; one that leaves them out gets them
 * worked out from its `before` and `after` (a leaf step) or from its
 * substeps' links (a parent step).
 */
export type DraftStep<TNode extends Semantic.types.Node = Semantic.types.Node> =
  Step<TNode> extends infer S
    ? S extends Step<TNode>
      ? Omit<S, 'links' | 'substeps'> & {
          readonly links?: readonly NodeLink[];
          readonly substeps: readonly DraftStep<TNode>[];
        }
      : never
    : never;

export type Transform = (
  node: Semantic.types.Node,
  path: readonly Semantic.types.Node[],
  simplify: Transform,
) => DraftStep | void;
