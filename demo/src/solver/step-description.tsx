import * as React from 'react';

import * as Editor from '@math-blocks/editor';
import * as Semantic from '@math-blocks/semantic';
import * as Solver from '@math-blocks/solver';
import { MathView } from '@math-blocks/react';
import { MathStyle } from '@math-blocks/typesetter';

import type { LinkColours, Side } from './solution-lines';
import pageStyles from '../components/demo-page.module.css';
import styles from './solution.module.css';

/**
 * A reference to a numbered equation of a system, e.g. equation 3, as its
 * number in a small tinted circle, like the numbers in the solution's tag
 * column. Screen readers hear "equation 3".
 */
export const EquationNumber = ({
  number,
}: {
  readonly number: number;
}): React.ReactElement => (
  <span className={styles.equationNumber} data-testid="equation-number">
    <span className={pageStyles.visuallyHidden}>equation </span>
    <span className={styles.digits}>{number}</span>
  </span>
);

const InlineMath = ({
  node,
  color,
}: {
  readonly node: Semantic.types.Node;
  // The link colour of the part of the step that this term names.
  readonly color?: string;
}): React.ReactElement => (
  <span className={styles.inlineMath}>
    <MathView
      math={Editor.print(
        color ? { ...node, style: { ...node.style, color } } : node,
      )}
      fontSize={17}
      mathStyle={MathStyle.Text}
    />
  </span>
);

// The variable a 'solve for variable' or 'isolate variable' step solves for:
// the left side of the equation it ends with.
const solvedVariable = (after: Semantic.types.Node): React.ReactNode => {
  if (
    Semantic.util.isNumericRelation(after) &&
    after.args[0].type === Semantic.NodeType.Identifier
  ) {
    return <InlineMath node={after.args[0]} />;
  }
  return null;
};

// How an 'evaluate addition' step reads to a student. `3 - 3` and `-4 - 3`
// look like subtraction, so name them that way: look at the numbers the step
// combines and whether each one after the first is subtracted.
const evaluateAdditionText = (before: Semantic.types.Node): string => {
  const numbers = Semantic.util
    .getTerms(before)
    .filter((term) => Semantic.util.isNumber(term));
  const rest = numbers.slice(1);
  const isSubtraction = (term: Semantic.types.Node): boolean =>
    term.type === Semantic.NodeType.Neg && term.subtraction;
  if (rest.length > 0 && rest.every(isSubtraction)) {
    return 'Subtract the numbers';
  }
  if (rest.some(isSubtraction)) {
    return 'Add and subtract the numbers';
  }
  return 'Add the numbers';
};

/**
 * The numbered equations a 'substitute' step substitutes between, as
 * `[into, from]`, when both have numbers. Its description then names them,
 * e.g. "Substitute (3) into (2)", instead of saying what it replaces, and the
 * view says what's replaced underneath. Null otherwise.
 */
export const substitutionEquations = (
  inputs: readonly (number | null)[] = [],
): readonly [into: number, from: number] | null => {
  const [into, from] = inputs;
  return into != null && from != null ? [into, from] : null;
};

/**
 * What a 'substitute' step replaces, e.g. "Replace x with 2 + y/3". The
 * variable that's replaced is linked to the expression that replaces it, so
 * both share the expression's colour.
 */
export const describeReplacement = (
  step: Extract<Solver.Step, { kind: Solver.StepKind.Substitute }>,
  colours: LinkColours = new Map(),
): React.ReactNode => {
  const color = colours.get(step.substitution.id);
  return (
    <>
      Replace <InlineMath node={step.original} color={color} /> with{' '}
      <InlineMath node={step.substitution} color={color} />
    </>
  );
};

const sideText = (side: Side): string =>
  side === 'left' ? 'the left' : 'the right';

/**
 * What a step does, as a sentence. The demo owns this text: it maps each
 * `StepKind` to its own wording, as a real app would to translate it.
 */
export const describeStep = (
  step: Solver.Step,
  after: Semantic.types.Node,
  // The colours of the parts the step changes, when they're showing, so that
  // a term the description names shares its part's colour.
  colours: LinkColours = new Map(),
  // In a system, the numbers of the equations the step reads (see
  // `StepView.inputs`), so that the description can refer to them.
  inputs: readonly (number | null)[] = [],
): React.ReactNode => {
  switch (step.kind) {
    // simplify
    case Solver.StepKind.SimplifyExpression:
      return 'Simplify';
    case Solver.StepKind.AddingInverseIsSubtraction:
      return 'Write adding a negative as subtraction';
    case Solver.StepKind.SubtractingNegativeIsAdding:
      return 'Write subtracting a negative as adding';
    case Solver.StepKind.NegativeOfNegativeIsPositive:
      return 'The negative of a negative is positive';
    case Solver.StepKind.CollectLikeTerms:
      return 'Collect like terms';
    case Solver.StepKind.SubtractionIsAddingInverse:
      return 'Write subtraction as adding a negative';
    case Solver.StepKind.ReorderLikeTerms:
      return 'Move like terms next to each other';
    case Solver.StepKind.WriteCoefficients:
      return 'Write the coefficients';
    case Solver.StepKind.FactorVariablePartOfLikeTerms:
      return 'Factor out the variable part of like terms';
    case Solver.StepKind.ComputeNewCoefficients:
      return 'Compute the new coefficients';
    case Solver.StepKind.SimplifyTerms:
      return 'Simplify the terms';
    case Solver.StepKind.DistributeDivision:
      return 'Split the fraction over each term';
    case Solver.StepKind.DivideEachTerm:
      return 'Divide each term';
    case Solver.StepKind.DividingTwoNegativesIsPositive:
      return 'A negative divided by a negative is positive';
    case Solver.StepKind.DividingPositiveByNegativeIsNegative:
      return 'A positive divided by a negative is negative';
    case Solver.StepKind.NegationIsMultiplyingByNegativeOne:
      return 'Write negation as multiplying by −1';
    case Solver.StepKind.MultiplyEachTerm:
      return 'Multiply each term';
    case Solver.StepKind.Distribute:
      return 'Distribute';
    case Solver.StepKind.DropAddingZero:
      return 'Drop adding zero';
    case Solver.StepKind.DropMultiplyingByOne:
      return 'Drop multiplying by one';
    case Solver.StepKind.DropPowerOfOne:
      return 'Drop the power of one';
    case Solver.StepKind.DropParentheses:
      return 'Drop the parentheses';
    case Solver.StepKind.EvaluateMultiplication:
      return 'Multiply the numbers';
    case Solver.StepKind.EvaluateAddition:
      return evaluateAdditionText(step.before);
    case Solver.StepKind.EvaluateDivision:
      return 'Divide the numbers';
    case Solver.StepKind.DividingByFractionIsMultiplyingByReciprocal:
      return 'Multiply by the reciprocal instead of dividing by a fraction';
    case Solver.StepKind.MultiplyingByZeroIsZero:
      return 'Multiplying by zero gives zero';
    case Solver.StepKind.MultiplyingTwoNegativesIsPositive:
      return 'A negative times a negative is positive';
    case Solver.StepKind.MultiplyingNegativeByPositiveIsNegative:
      return 'A negative times a positive is negative';
    case Solver.StepKind.MultiplyFractions:
      return 'Multiply the fractions';
    case Solver.StepKind.MultiplyMonomials:
      return 'Multiply the monomials';
    case Solver.StepKind.MultiplyPowers:
      return 'Add the exponents';
    case Solver.StepKind.DividePowers:
      return 'Subtract the exponents';
    case Solver.StepKind.PowerOfPower:
      return 'Multiply the exponents';
    case Solver.StepKind.RepeatedMultiplicationIsPower:
      return 'Write repeated multiplication as a power';
    case Solver.StepKind.PowerIsRepeatedMultiplication:
      return 'Write the power as repeated multiplication';
    case Solver.StepKind.ExpandPower:
      return 'Expand the power';
    case Solver.StepKind.ReduceFraction:
      return 'Reduce the fraction';
    case Solver.StepKind.WriteWithCommonDenominator:
      return 'Write the fractions with a common denominator';
    case Solver.StepKind.AddNumerators:
      return 'Add the numerators';
    case Solver.StepKind.SimplifyMultiplication:
      return 'Simplify the multiplication';
    case Solver.StepKind.WriteAsOneFraction:
      return 'Write as one fraction';
    case Solver.StepKind.MultiplyByReciprocal:
      return 'Multiply by the reciprocal';
    case Solver.StepKind.EvaluateRoot:
      return 'Take the root';
    case Solver.StepKind.SimplifyRadical:
      return 'Simplify the radical';
    case Solver.StepKind.FactorRadicand:
      return 'Factor out a perfect power';
    case Solver.StepKind.SplitRoot:
      return 'Write as a product of roots';
    case Solver.StepKind.MultiplyRadicals:
      return 'Multiply the radicals';
    case Solver.StepKind.RegroupFactors:
      return 'Group the numbers together';

    // linear equations
    case Solver.StepKind.SolveForVariable: {
      const variable = solvedVariable(after);
      return variable ? <>Solve for {variable}</> : 'Solve for the variable';
    }
    case Solver.StepKind.DoSameOperationToBothSides: {
      const value = (
        <InlineMath node={step.value} color={colours.get(step.value.id)} />
      );
      switch (step.operation) {
        case 'add':
          return <>Add {value} to both sides</>;
        case 'sub':
          return <>Subtract {value} from both sides</>;
        case 'mul':
          return <>Multiply both sides by {value}</>;
        case 'div':
          return <>Divide both sides by {value}</>;
      }
      break;
    }
    case Solver.StepKind.MoveTermsToOneSide:
      return 'Move the variable terms to one side';
    case Solver.StepKind.MoveMatchingVariableTermsToOneSide:
      return `Move the matching variable terms to ${sideText(step.side)}`;
    case Solver.StepKind.MoveOtherTermsToOtherSide:
      return `Move the other terms to ${sideText(step.side)}`;
    case Solver.StepKind.SimplifyBothSides:
      return 'Simplify both sides';
    case Solver.StepKind.SimplifyLeftHandSide:
      return 'Simplify the left side';
    case Solver.StepKind.SimplifyRightHandSide:
      return 'Simplify the right side';
    case Solver.StepKind.IsolateVariable: {
      const variable = solvedVariable(after);
      return variable ? <>Isolate {variable}</> : 'Isolate the variable';
    }

    // quadratics and factoring
    case Solver.StepKind.FactorQuadratic:
      return 'Factor the quadratic';
    case Solver.StepKind.SolveQuadratic:
      return 'Solve the quadratic';
    case Solver.StepKind.SplitFactoredEquation:
      return 'Set each factor equal to zero';
    case Solver.StepKind.SplitLinearTerm:
      return 'Split the middle term';
    case Solver.StepKind.IsolateSquare:
      return 'Get the square alone on one side';
    case Solver.StepKind.TakeSquareRootOfBothSides:
      return 'Take the square root of both sides';
    case Solver.StepKind.SplitPlusMinus:
      return 'Split ± into two equations';
    case Solver.StepKind.Factor:
      return 'Factor';

    // systems of equations
    case Solver.StepKind.SolveSystem:
      return 'Solve the system';
    case Solver.StepKind.Substitute: {
      // Between numbered equations, the step names them, and
      // `describeReplacement` says what's replaced.
      const equations = substitutionEquations(inputs);
      if (equations) {
        const [into, from] = equations;
        return (
          <>
            Substitute <EquationNumber number={from} /> into{' '}
            <EquationNumber number={into} />
          </>
        );
      }
      return describeReplacement(step, colours);
    }

    // evaluating expressions
    case Solver.StepKind.SubstituteValues:
      return 'Substitute the values';

    // differentiation
    case Solver.StepKind.Differentiate:
      return 'Differentiate';
    case Solver.StepKind.PowerRule:
      return 'Use the power rule';
    case Solver.StepKind.ProductRule:
      return 'Use the product rule';
    case Solver.StepKind.QuotientRule:
      return 'Use the quotient rule';
    case Solver.StepKind.ChainRule:
      return 'Use the chain rule';
    case Solver.StepKind.SumRule:
      return 'Differentiate each term';
    case Solver.StepKind.SinRule:
      return 'Use the derivative of sin';
    case Solver.StepKind.CosRule:
      return 'Use the derivative of cos';
    case Solver.StepKind.TanRule:
      return 'Use the derivative of tan';
    case Solver.StepKind.CotRule:
      return 'Use the derivative of cot';
    case Solver.StepKind.SecRule:
      return 'Use the derivative of sec';
    case Solver.StepKind.CscRule:
      return 'Use the derivative of csc';
    case Solver.StepKind.ArcSinRule:
      return 'Use the derivative of arcsin';
    case Solver.StepKind.ArcCosRule:
      return 'Use the derivative of arccos';
    case Solver.StepKind.ArcTanRule:
      return 'Use the derivative of arctan';
    case Solver.StepKind.ArcCotRule:
      return 'Use the derivative of arccot';
    case Solver.StepKind.ArcSecRule:
      return 'Use the derivative of arcsec';
    case Solver.StepKind.ArcCscRule:
      return 'Use the derivative of arccsc';
    case Solver.StepKind.PythagoreanIdentity:
      return 'Use a Pythagorean identity';
    case Solver.StepKind.QuotientIdentity:
      return 'Use a quotient identity';
    case Solver.StepKind.ReciprocalIdentity:
      return 'Use a reciprocal identity';
    case Solver.StepKind.EvenOddIdentity:
      return 'Use an even-odd identity';
    case Solver.StepKind.CofunctionIdentity:
      return 'Use a cofunction identity';

    // angles
    case Solver.StepKind.ConvertDegreesToRadians:
      return 'Convert degrees to radians';
    case Solver.StepKind.ConvertRadiansToDegrees:
      return 'Convert radians to degrees';
    case Solver.StepKind.MultiplyByConversionFactor:
      return 'Multiply by the conversion factor';
    case Solver.StepKind.FindCoterminalAngle:
      return 'Find the coterminal angle';
    case Solver.StepKind.AddFullTurns:
      return step.turns === 1
        ? 'Add a full turn'
        : `Add ${step.turns} full turns`;
    case Solver.StepKind.SubtractFullTurns:
      return step.turns === 1
        ? 'Subtract a full turn'
        : `Subtract ${step.turns} full turns`;
    case Solver.StepKind.FindReferenceAngle:
      return 'Find the reference angle';
    case Solver.StepKind.WriteReferenceAngle:
      return `Use the reference angle for quadrant ${['I', 'II', 'III', 'IV'][step.quadrant - 1]}`;
  }
};

/**
 * A step's description, with the side it's on for a step that the view
 * shows in place of the 'simplify the left/right hand side' step around it,
 * e.g. "Collect like terms on the left".
 */
export const describeStepOnSide = (
  step: Solver.Step,
  after: Semantic.types.Node,
  side?: Side,
  colours?: LinkColours,
  inputs?: readonly (number | null)[],
): React.ReactNode => {
  const description = describeStep(step, after, colours, inputs);
  return side ? (
    <>
      {description} on {sideText(side)}
    </>
  ) : (
    description
  );
};
