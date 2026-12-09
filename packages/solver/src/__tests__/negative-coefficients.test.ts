import * as Semantic from '@math-blocks/semantic';

import { applyStep } from '../apply';
import { parse, print, solved } from '../test-util';
import { isGaveUp } from '../rewrite/budget';
import { solveProblem } from '../solve-problem';
import { StepKind } from '../types';
import type { Problem, Step } from '../types';

const { NodeType } = Semantic;

/**
 * Parses `input` the way an app's parser usually reads a negative
 * coefficient: `-3.5x` as `(-3.5)(x)`, not `-(3.5x)`.  The editor's parser
 * reads it as `-(3.5x)`, so this moves the sign of a negated product onto
 * its first factor when that's a number.
 */
const parseWithNegativeCoefficients = (input: string): Semantic.types.Node =>
  Semantic.util.traverse(parse(input), {
    exit: (node) => {
      if (
        node.type === NodeType.Neg &&
        !node.subtraction &&
        node.arg.type === NodeType.Mul &&
        node.arg.args[0].type === NodeType.Number
      ) {
        const [first, ...others] = node.arg.args;
        return Semantic.builders.mul(
          [Semantic.builders.neg(first), ...others],
          node.arg.implicit,
        );
      }
      return undefined;
    },
  });

const problemFor = (node: Semantic.types.Node): Problem =>
  node.type === NodeType.Equals
    ? {
        type: 'SolveLinearRelation',
        relation: node,
        variable: Semantic.builders.identifier('x'),
      }
    : { type: 'SimplifyExpression', expression: node };

const allSteps = (steps: readonly Step[]): Step[] =>
  steps.flatMap((step) => [step, ...allSteps(step.substeps)]);

const leafSteps = (steps: readonly Step[]): Step[] =>
  steps.flatMap((step) =>
    step.substeps.length > 0 ? leafSteps(step.substeps) : [step],
  );

/**
 * The steps whose `before` and `after` are written the same.  A
 * `solve-for-variable` step with no substeps doesn't count: it's how
 * `solveLinear` says that the variable is already alone on one side.
 */
const unchangedSteps = (node: Semantic.types.Node): string[] => {
  const result = solveProblem(problemFor(node));
  if (!result || isGaveUp(result)) {
    return [];
  }
  return allSteps(result.steps)
    .filter(
      (step) =>
        !(
          step.kind === StepKind.SolveForVariable && step.substeps.length === 0
        ),
    )
    .filter((step) => print(step.before) === print(step.after))
    .map((step) => `${step.kind}: ${print(step.before)}`);
};

describe('negative coefficients', () => {
  test('the first step of -3.5x=2-2.5-4x changes how it is written', () => {
    const ast = parseWithNegativeCoefficients('-3.5x=2-2.5-4x');
    const [first] = leafSteps(solved(solveProblem(problemFor(ast))).steps);

    expect(
      `${first.kind}: ${print(first.before)} -> ${print(first.after)}`,
    ).toMatchInlineSnapshot(`"evaluate-addition: 2-2.5-4x -> -0.5-4x"`);
  });

  test.each([
    '-3.5x=2-2.5-4x',
    '-2x+3=5',
    '4-3x=-5x+1',
    '2x-(-3)(x)=6',
    '(6)(-5)+100',
    '-2x+5x',
  ])('no step of %s leaves it written the same', (input) => {
    const ast = parseWithNegativeCoefficients(input);
    expect(solveProblem(problemFor(ast))).toBeDefined();
    expect(unchangedSteps(ast)).toEqual([]);
  });

  test.each([
    '-3.5x=2-2.5-4x',
    '-2x+3=5',
    '4-3x=-5x+1',
    '2x-(-3)(x)=6',
    '(6)(-5)+100',
    '-2x+5x',
  ])(
    'solving %s again after each step, printed and parsed, makes progress',
    (input) => {
      let current = parseWithNegativeCoefficients(input);
      const steps = leafSteps(solved(solveProblem(problemFor(current))).steps);
      for (const step of steps) {
        current = applyStep(current, step);
        const reparsed = parseWithNegativeCoefficients(print(current));
        expect(unchangedSteps(reparsed)).toEqual([]);
      }
    },
  );
});
