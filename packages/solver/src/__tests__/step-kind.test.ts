import * as Semantic from '@math-blocks/semantic';

import { parse, solved } from '../test-util';
import { solveProblem } from '../solve-problem';
import { DraftStep, StepKind } from '../types';
import type { Problem } from '../types';

// Compile-time check: `kind` is the discriminant of `Step`, so switching over
// it narrows the step and the `never` assignment fails to type check if a
// `StepKind` is missing from the switch.
const describeKind = (step: DraftStep): string => {
  switch (step.kind) {
    case StepKind.SimplifyExpression:
    case StepKind.AddingInverseIsSubtraction:
    case StepKind.SubtractingNegativeIsAdding:
    case StepKind.NegativeOfNegativeIsPositive:
    case StepKind.CollectLikeTerms:
    case StepKind.SubtractionIsAddingInverse:
    case StepKind.ReorderLikeTerms:
    case StepKind.WriteCoefficients:
    case StepKind.FactorVariablePartOfLikeTerms:
    case StepKind.ComputeNewCoefficients:
    case StepKind.SimplifyTerms:
    case StepKind.DistributeDivision:
    case StepKind.DivideEachTerm:
    case StepKind.DividingTwoNegativesIsPositive:
    case StepKind.DividingPositiveByNegativeIsNegative:
    case StepKind.NegationIsMultiplyingByNegativeOne:
    case StepKind.MultiplyEachTerm:
    case StepKind.Distribute:
    case StepKind.DropAddingZero:
    case StepKind.DropMultiplyingByOne:
    case StepKind.DropPowerOfOne:
    case StepKind.DropParentheses:
    case StepKind.EvaluateMultiplication:
    case StepKind.EvaluateAddition:
    case StepKind.EvaluateDivision:
    case StepKind.DividingByFractionIsMultiplyingByReciprocal:
    case StepKind.MultiplyingByZeroIsZero:
    case StepKind.MultiplyingTwoNegativesIsPositive:
    case StepKind.MultiplyingNegativeByPositiveIsNegative:
    case StepKind.MultiplyFractions:
    case StepKind.MultiplyMonomials:
    case StepKind.MultiplyPowers:
    case StepKind.DividePowers:
    case StepKind.PowerOfPower:
    case StepKind.RepeatedMultiplicationIsPower:
    case StepKind.PowerIsRepeatedMultiplication:
    case StepKind.ExpandPower:
    case StepKind.ReduceFraction:
    case StepKind.WriteWithCommonDenominator:
    case StepKind.AddNumerators:
    case StepKind.SimplifyMultiplication:
    case StepKind.WriteAsOneFraction:
    case StepKind.MultiplyByReciprocal:
    case StepKind.EvaluateRoot:
    case StepKind.SimplifyRadical:
    case StepKind.FactorRadicand:
    case StepKind.SplitRoot:
    case StepKind.MultiplyRadicals:
    case StepKind.RegroupFactors:
    case StepKind.MoveTermsToOneSide:
    case StepKind.SimplifyBothSides:
    case StepKind.SimplifyLeftHandSide:
    case StepKind.SimplifyRightHandSide:
    case StepKind.IsolateVariable:
    case StepKind.FactorQuadratic:
    case StepKind.SolveQuadratic:
    case StepKind.SplitFactoredEquation:
    case StepKind.SplitLinearTerm:
    case StepKind.IsolateSquare:
    case StepKind.TakeSquareRootOfBothSides:
    case StepKind.SplitPlusMinus:
    case StepKind.Factor:
    case StepKind.Differentiate:
    case StepKind.PowerRule:
    case StepKind.ProductRule:
    case StepKind.QuotientRule:
    case StepKind.ChainRule:
    case StepKind.SumRule:
    case StepKind.SinRule:
    case StepKind.CosRule:
    case StepKind.TanRule:
    case StepKind.CotRule:
    case StepKind.SecRule:
    case StepKind.CscRule:
    case StepKind.ArcSinRule:
    case StepKind.ArcCosRule:
    case StepKind.ArcTanRule:
    case StepKind.ArcCotRule:
    case StepKind.ArcSecRule:
    case StepKind.ArcCscRule:
    case StepKind.PythagoreanIdentity:
    case StepKind.QuotientIdentity:
    case StepKind.ReciprocalIdentity:
    case StepKind.EvenOddIdentity:
    case StepKind.CofunctionIdentity:
    case StepKind.ConvertDegreesToRadians:
    case StepKind.ConvertRadiansToDegrees:
    case StepKind.MultiplyByConversionFactor:
    case StepKind.FindCoterminalAngle:
    case StepKind.FindReferenceAngle:
      return step.kind;
    case StepKind.AddFullTurns:
    case StepKind.SubtractFullTurns:
      return `${step.kind} (${step.turns})`;
    case StepKind.WriteReferenceAngle:
      return `${step.kind} (${step.quadrant})`;
    case StepKind.SolveForVariable:
    case StepKind.SolveSystem:
      return `${step.kind} (${step.numberOfSolutions})`;
    case StepKind.DoSameOperationToBothSides:
      return `${step.kind} (${step.operation})`;
    case StepKind.MoveMatchingVariableTermsToOneSide:
    case StepKind.MoveOtherTermsToOtherSide:
      return `${step.kind} (${step.side})`;
    case StepKind.Substitute:
      return `${step.kind} (${step.substitution.type})`;
    case StepKind.SubstituteValues:
      return `${step.kind} (${Object.keys(step.values).join(', ')})`;
    default: {
      const unreachable: never = step;
      return unreachable;
    }
  }
};

const allSteps = (steps: readonly DraftStep[]): DraftStep[] =>
  steps.flatMap((step) => [step, ...allSteps(step.substeps)]);

const kindValues = Object.values(StepKind);

describe('StepKind', () => {
  test('values are unique, non-prose identifiers', () => {
    expect(new Set(kindValues).size).toEqual(kindValues.length);
    for (const value of kindValues) {
      expect(value).toMatch(/^[a-z]+(-[a-z]+)*$/);
    }
  });

  test.each<[string, Problem]>([
    [
      'SolveLinearRelation',
      {
        type: 'SolveLinearRelation',
        relation: parse('2x + 5 = 3x - 7') as Semantic.types.NumericRelation,
        variable: Semantic.builders.identifier('x'),
      },
    ],
    [
      'SimplifyExpression',
      {
        type: 'SimplifyExpression',
        expression: parse('2(x + 3) - (x - 1) + 6 \\div 3'),
      },
    ],
    [
      'FactorPolynomial',
      {
        type: 'FactorPolynomial',
        expression: parse('x^2 + 5x + 6') as Semantic.types.Add,
      },
    ],
    [
      'SolveQuadraticEquation',
      {
        type: 'SolveQuadraticEquation',
        relation: parse('x^2 + 5x + 6 = 0') as Semantic.types.NumericRelation,
        variable: Semantic.builders.identifier('x'),
      },
    ],
    [
      'SolveQuadraticEquation by taking square roots',
      {
        type: 'SolveQuadraticEquation',
        relation: parse(
          '2(x - 1)^{2} - 8 = 0',
        ) as Semantic.types.NumericRelation,
        variable: Semantic.builders.identifier('x'),
      },
    ],
    [
      'SolveSystemOfEquations',
      {
        type: 'SolveSystemOfEquations',
        equations: Semantic.builders.sequence([
          parse('3x - y = 6'),
          parse('x + 2y = -1'),
        ]),
      },
    ],
    [
      'FindReferenceAngle',
      { type: 'FindReferenceAngle', angle: parse('480^\\circ') },
    ],
    [
      'ConvertAngle',
      {
        type: 'ConvertAngle',
        angle: parse('\\frac{7\\pi}{4}'),
        to: 'degree',
      },
    ],
    [
      'FindArcLength',
      {
        type: 'FindArcLength',
        radius: parse('6'),
        angle: parse('60^\\circ'),
      },
    ],
    [
      'FindCoterminalAngle',
      { type: 'FindCoterminalAngle', angle: parse('-60^\\circ') },
    ],
  ])('every step from %s has a known kind', (_, problem) => {
    const solution = solved(solveProblem(problem));
    const steps = allSteps(solution.steps);
    expect(steps.length).toBeGreaterThan(0);
    for (const step of steps) {
      expect(kindValues).toContain(step.kind);
      expect(typeof describeKind(step)).toEqual('string');
    }
  });

  test('steps have no message: callers word them from the kind', () => {
    const solution = solved(
      solveProblem({
        type: 'SolveLinearRelation',
        relation: parse('2x + 5 = 10') as Semantic.types.NumericRelation,
        variable: Semantic.builders.identifier('x'),
      }),
    );
    const step = solution.steps[0];
    expect(step?.kind).toEqual(StepKind.SolveForVariable);
    expect(step).not.toHaveProperty('message');
  });
});
