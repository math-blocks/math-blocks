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
 * `step.kind` to tell steps apart, e.g.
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
  SubtractingNegativeIsAdding = 'subtracting-negative-is-adding',
  NegativeOfNegativeIsPositive = 'negative-of-negative-is-positive',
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
  PowerOfPower = 'power-of-power',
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
  // roots
  EvaluateRoot = 'evaluate-root',
  // Writes a root of a whole number in simplest radical form, with the
  // three substeps below.
  SimplifyRadical = 'simplify-radical',
  FactorRadicand = 'factor-radicand',
  SplitRoot = 'split-root',
  MultiplyRadicals = 'multiply-radicals',
  // Writes a product of products as one product, with the rational numbers first.
  RegroupFactors = 'regroup-factors',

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
  // Solving a quadratic such as `3x^2 - 12 = 0` or `(x - 1)^2 = 4` by taking
  // square roots. 'isolate-square' gets the square alone on one side, e.g.
  // `x^2 = 4`, with the same substeps as 'solve-for-variable'.
  IsolateSquare = 'isolate-square',
  // `x^2 = 4` -> `x = \pm\sqrt{4}`, or `x^2 = 0` -> `x = 0`.
  TakeSquareRootOfBothSides = 'take-square-root-of-both-sides',
  // `x = \pm 2` -> `x = 2, x = -2`.
  SplitPlusMinus = 'split-plus-minus',

  // systems of equations
  SolveSystem = 'solve-system',
  Substitute = 'substitute',

  // evaluating expressions
  // Puts in the values of an expression's variables. With more than one
  // value, its substeps are 'substitute' steps, one per variable.
  SubstituteValues = 'substitute-values',

  // differentiation
  Differentiate = 'differentiate',
  PowerRule = 'power-rule',
  ProductRule = 'product-rule',
  QuotientRule = 'quotient-rule',
  ChainRule = 'chain-rule',
  SumRule = 'sum-rule',
  // The derivative of a trig or inverse trig function of the variable
  // itself, e.g. `\sin x` -> `\cos x`.  Of anything else, it's a substep of
  // 'chain-rule'.
  SinRule = 'sin-rule',
  CosRule = 'cos-rule',
  TanRule = 'tan-rule',
  CotRule = 'cot-rule',
  SecRule = 'sec-rule',
  CscRule = 'csc-rule',
  ArcSinRule = 'arcsin-rule',
  ArcCosRule = 'arccos-rule',
  ArcTanRule = 'arctan-rule',
  ArcCotRule = 'arccot-rule',
  ArcSecRule = 'arcsec-rule',
  ArcCscRule = 'arccsc-rule',

  // trig identities
  // `\sin^2 x + \cos^2 x -> 1`, `1 - \cos^2 x -> \sin^2 x`,
  // `1 + \tan^2 x -> \sec^2 x` and the other ways of writing them.
  PythagoreanIdentity = 'pythagorean-identity',
  // `\tan x -> \frac{\sin x}{\cos x}`, or back.
  QuotientIdentity = 'quotient-identity',
  // `\sec x -> \frac{1}{\cos x}`, or `\frac{1}{\sec x} -> \cos x`.
  ReciprocalIdentity = 'reciprocal-identity',
  // `\sin(-x) -> -\sin x` and `\cos(-x) -> \cos x`.
  EvenOddIdentity = 'even-odd-identity',
  // `\sin(\frac{\pi}{2} - x) -> \cos x`.
  CofunctionIdentity = 'cofunction-identity',

  // angles
  // `150° -> \frac{5\pi}{6}`: multiplies by `\frac{\pi}{180}`, then
  // simplifies.
  ConvertDegreesToRadians = 'convert-degrees-to-radians',
  // `\frac{7\pi}{4} -> 315°`: multiplies by `\frac{180}{\pi}`, then
  // simplifies.
  ConvertRadiansToDegrees = 'convert-radians-to-degrees',
  // The first substep of a conversion: `150° -> 150 \cdot \frac{\pi}{180}`
  // or `\frac{7\pi}{4} -> (\frac{7\pi}{4} \cdot \frac{180}{\pi})°`.
  MultiplyByConversionFactor = 'multiply-by-conversion-factor',
  // `480° -> 120°`: the angle from 0° up to 360°, or 0 up to 2π, that ends
  // in the same place.  Its substeps add or subtract full turns, then
  // simplify.
  FindCoterminalAngle = 'find-coterminal-angle',
  // `-60° -> -60° + 360°`.  `turns` says how many full turns it adds.
  AddFullTurns = 'add-full-turns',
  // `480° -> 480° - 360°`.  `turns` says how many full turns it subtracts.
  SubtractFullTurns = 'subtract-full-turns',
  // `480° -> 60°`: finds a coterminal angle first if it needs one, then
  // writes the reference angle for its quadrant and simplifies.
  FindReferenceAngle = 'find-reference-angle',
  // `120° -> 180° - 120°`, for an angle in quadrant II.  `quadrant` says
  // which quadrant the angle is in.
  WriteReferenceAngle = 'write-reference-angle',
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
  TNode extends Semantic.types.Node,
  Options extends Record<string, unknown> = {},
> = {
  /**
   * Identifies what this step does.  This is the discriminant of `Step`.
   */
  readonly kind: TKind;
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
  /** Get the square alone on one side, e.g. `3x^2 - 12 = 0` -> `x^2 = 4`. */
  IsolateSquare = 'isolate-square',
  /**
   * Take the square root of both sides of an equation with a square alone on
   * one side, e.g. `x^2 = 4` -> `x = \pm 2`.
   */
  TakeSquareRoot = 'take-square-root',
}

export type Section =
  | {
      readonly kind: SectionKind.SolveFor | SectionKind.SubstituteBack;
      readonly variable: Semantic.types.Identifier;
    }
  | {
      readonly kind:
        | SectionKind.Factor
        | SectionKind.SplitIntoCases
        | SectionKind.IsolateSquare
        | SectionKind.TakeSquareRoot;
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
  | StepType<StepKind.SimplifyExpression, TNode>
  | StepType<StepKind.AddingInverseIsSubtraction, TNode>
  | StepType<StepKind.SubtractingNegativeIsAdding, TNode>
  | StepType<StepKind.NegativeOfNegativeIsPositive, TNode>
  | StepType<StepKind.CollectLikeTerms, TNode>
  | StepType<StepKind.SubtractionIsAddingInverse, TNode>
  | StepType<StepKind.ReorderLikeTerms, TNode>
  | StepType<StepKind.WriteCoefficients, TNode>
  | StepType<StepKind.FactorVariablePartOfLikeTerms, TNode>
  | StepType<StepKind.ComputeNewCoefficients, TNode>
  | StepType<StepKind.SimplifyTerms, TNode>
  | StepType<StepKind.DistributeDivision, TNode>
  | StepType<StepKind.DivideEachTerm, TNode>
  | StepType<StepKind.DividingTwoNegativesIsPositive, TNode>
  | StepType<StepKind.DividingPositiveByNegativeIsNegative, TNode>
  | StepType<StepKind.NegationIsMultiplyingByNegativeOne, TNode>
  | StepType<StepKind.MultiplyEachTerm, TNode>
  | StepType<StepKind.Distribute, TNode>
  | StepType<StepKind.DropAddingZero, TNode> // additive identity
  | StepType<StepKind.DropMultiplyingByOne, TNode> // multiplicative identity
  | StepType<StepKind.DropPowerOfOne, TNode>
  | StepType<StepKind.DropParentheses, TNode>
  | StepType<StepKind.EvaluateMultiplication, TNode>
  | StepType<StepKind.EvaluateAddition, TNode>
  | StepType<StepKind.EvaluateDivision, TNode>
  | StepType<StepKind.DividingByFractionIsMultiplyingByReciprocal, TNode>
  | StepType<StepKind.MultiplyingByZeroIsZero, TNode>
  | StepType<StepKind.MultiplyingTwoNegativesIsPositive, TNode>
  | StepType<StepKind.MultiplyingNegativeByPositiveIsNegative, TNode>
  | StepType<StepKind.MultiplyFractions, TNode>
  | StepType<StepKind.MultiplyMonomials, TNode>
  | StepType<StepKind.MultiplyPowers, TNode>
  | StepType<StepKind.DividePowers, TNode>
  | StepType<StepKind.PowerOfPower, TNode>
  | StepType<StepKind.RepeatedMultiplicationIsPower, TNode>
  | StepType<StepKind.PowerIsRepeatedMultiplication, TNode>
  | StepType<StepKind.ExpandPower, TNode>
  | StepType<StepKind.ReduceFraction, TNode>
  | StepType<StepKind.WriteWithCommonDenominator, TNode>
  | StepType<StepKind.AddNumerators, TNode>
  | StepType<StepKind.SimplifyMultiplication, TNode>
  | StepType<StepKind.WriteAsOneFraction, TNode>
  | StepType<StepKind.MultiplyByReciprocal, TNode>
  | StepType<StepKind.EvaluateRoot, TNode>
  | StepType<StepKind.SimplifyRadical, TNode>
  | StepType<StepKind.FactorRadicand, TNode>
  | StepType<StepKind.SplitRoot, TNode>
  | StepType<StepKind.MultiplyRadicals, TNode>
  | StepType<StepKind.RegroupFactors, TNode>
  | StepType<
      StepKind.SolveForVariable,
      TNode,
      { readonly numberOfSolutions: NumberOfSolutions }
    >
  | StepType<
      StepKind.DoSameOperationToBothSides,
      TNode,
      {
        readonly operation: 'add' | 'sub' | 'mul' | 'div';
        readonly value: Semantic.types.Node;
      }
    >
  | StepType<StepKind.MoveTermsToOneSide, TNode>
  | StepType<
      StepKind.MoveMatchingVariableTermsToOneSide,
      TNode,
      { readonly side: Side }
    >
  | StepType<StepKind.MoveOtherTermsToOtherSide, TNode, { readonly side: Side }>
  | StepType<StepKind.SimplifyBothSides, TNode>
  | StepType<StepKind.SimplifyLeftHandSide, TNode>
  | StepType<StepKind.SimplifyRightHandSide, TNode>
  | StepType<StepKind.IsolateVariable, TNode>
  | StepType<StepKind.FactorQuadratic, TNode>
  | StepType<
      StepKind.SolveQuadratic,
      TNode,
      {
        /**
         * `NumberOfSolutions.None` when the equation has no real solutions,
         * e.g. `x^2 = -4`: `after` is then the equation with the square
         * alone on one side. Left out when there are solutions.
         */
        readonly numberOfSolutions?: NumberOfSolutions.None;
      }
    >
  | StepType<
      StepKind.SolveSystem,
      TNode,
      { readonly numberOfSolutions: NumberOfSolutions }
    >
  | StepType<
      StepKind.Substitute,
      TNode,
      { readonly original: TNode; readonly substitution: TNode }
    >
  | StepType<
      StepKind.SubstituteValues,
      TNode,
      {
        /** The values it puts in, by variable name. */
        readonly values: Values;
      }
    >
  | StepType<StepKind.SplitFactoredEquation, TNode>
  | StepType<StepKind.SplitLinearTerm, TNode>
  | StepType<StepKind.IsolateSquare, TNode>
  | StepType<StepKind.TakeSquareRootOfBothSides, TNode>
  | StepType<StepKind.SplitPlusMinus, TNode>
  | StepType<StepKind.Factor, TNode> // TODO: update this to say what factor we're extract from an expression
  | StepType<StepKind.Differentiate, TNode>
  | StepType<StepKind.PowerRule, TNode>
  | StepType<StepKind.ProductRule, TNode>
  | StepType<StepKind.QuotientRule, TNode>
  | StepType<StepKind.ChainRule, TNode>
  | StepType<StepKind.SumRule, TNode>
  | StepType<StepKind.SinRule, TNode>
  | StepType<StepKind.CosRule, TNode>
  | StepType<StepKind.TanRule, TNode>
  | StepType<StepKind.CotRule, TNode>
  | StepType<StepKind.SecRule, TNode>
  | StepType<StepKind.CscRule, TNode>
  | StepType<StepKind.ArcSinRule, TNode>
  | StepType<StepKind.ArcCosRule, TNode>
  | StepType<StepKind.ArcTanRule, TNode>
  | StepType<StepKind.ArcCotRule, TNode>
  | StepType<StepKind.ArcSecRule, TNode>
  | StepType<StepKind.ArcCscRule, TNode>
  | StepType<StepKind.PythagoreanIdentity, TNode>
  | StepType<StepKind.QuotientIdentity, TNode>
  | StepType<StepKind.ReciprocalIdentity, TNode>
  | StepType<StepKind.EvenOddIdentity, TNode>
  | StepType<StepKind.CofunctionIdentity, TNode>
  | StepType<StepKind.ConvertDegreesToRadians, TNode>
  | StepType<StepKind.ConvertRadiansToDegrees, TNode>
  | StepType<StepKind.MultiplyByConversionFactor, TNode>
  | StepType<StepKind.FindCoterminalAngle, TNode>
  | StepType<
      StepKind.AddFullTurns,
      TNode,
      {
        /** How many full turns, of 360° or 2π, it adds. */
        readonly turns: number;
      }
    >
  | StepType<
      StepKind.SubtractFullTurns,
      TNode,
      {
        /** How many full turns, of 360° or 2π, it subtracts. */
        readonly turns: number;
      }
    >
  | StepType<StepKind.FindReferenceAngle, TNode>
  | StepType<
      StepKind.WriteReferenceAngle,
      TNode,
      {
        /** The quadrant of the step's `before`, which sets the formula. */
        readonly quadrant: Quadrant;
      }
    >;

/**
 * A quadrant of the plane, counted counterclockwise from the positive
 * x-axis: an angle from 0° to 90° is in quadrant 1, and one from 90° to 180°
 * in quadrant 2.
 */
export type Quadrant = 1 | 2 | 3 | 4;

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
   * the variables cancelled out to, e.g. `0 = -6` or `1 = 1`.
   *
   * For a quadratic equation it's only set, to `NumberOfSolutions.None`, when
   * there are no real solutions, e.g. `x^2 = -4`. `answer` is then the
   * equation with the square alone on one side. Left out for other problems.
   */
  readonly numberOfSolutions?: NumberOfSolutions;
};

/**
 * The value to put in place of each variable, by the variable's name, e.g.
 * `{ a: 1/4, b: 10 }`.
 */
export type Values = Readonly<Record<string, Semantic.types.Node>>;

type EvaluateExpression = {
  readonly type: 'EvaluateExpression';
  readonly expression: Semantic.types.Node;
  /**
   * The value of each variable. The variables of `expression` that have a
   * value here are replaced by it, and the result is simplified.
   */
  readonly values: Values;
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

type Differentiate = {
  readonly type: 'Differentiate';
  /**
   * The equation to differentiate: one that defines a function, such as
   * `f(x) = x^2` with a `Function` node on the left (see `Editor.parse`'s
   * `functions` option); an equation in two variables, such as `y = x^2` or
   * `x = 2y + 3`; or one in three or more, solved for one of them, such as
   * `z = x^2 y`, whose derivatives are partial.
   */
  readonly relation: Semantic.types.Eq;
  /**
   * The variable to differentiate with respect to. In an equation in two
   * variables, the other one is the one that depends on it, and the equation
   * is solved for that one first if it isn't already.
   */
  readonly variable: Semantic.types.Identifier;
};

type ConvertAngle = {
  readonly type: 'ConvertAngle';
  /**
   * The angle to convert: one in degrees, such as `150°`, or one in radians,
   * such as `\frac{7\pi}{4}` or `2`.
   */
  readonly angle: Semantic.types.Node;
  /** The unit to convert it to. */
  readonly to: Semantic.util.AngleUnit;
};

type FindCoterminalAngle = {
  readonly type: 'FindCoterminalAngle';
  /**
   * The angle, such as `480°` or `\frac{13\pi}{6}`.  The answer is the
   * angle that ends in the same place, from 0° up to 360° for an angle in
   * degrees, or from 0 up to 2π for one in radians.
   */
  readonly angle: Semantic.types.Node;
};

type FindReferenceAngle = {
  readonly type: 'FindReferenceAngle';
  /**
   * The angle, such as `120°` or `\frac{2\pi}{3}`.  The answer is the acute
   * angle between it and the x-axis.  An angle on an axis, such as 90°, has
   * none.
   */
  readonly angle: Semantic.types.Node;
};

type FindArcLength = {
  readonly type: 'FindArcLength';
  /** The radius of the circle, such as `6`. */
  readonly radius: Semantic.types.Node;
  /**
   * The central angle, such as `\frac{\pi}{3}` or `60°`.  An angle in
   * degrees is converted to radians first.
   */
  readonly angle: Semantic.types.Node;
};

export type Problem =
  | ConvertAngle
  | Differentiate
  | FindArcLength
  | FindCoterminalAngle
  | FindReferenceAngle
  | EvaluateExpression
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
