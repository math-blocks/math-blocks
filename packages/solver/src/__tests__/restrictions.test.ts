import * as Semantic from '@math-blocks/semantic';

import { areEquivalent, haveSameSolutions } from '../oracle/equivalence';
import { defined, nonZero } from '../restrictions';
import { solveProblem } from '../solve-problem';
import { checkLinks, parse, print, solved } from '../test-util';
import { walkSteps } from '../testing/corpus';
import { StepKind, type Step } from '../types';

const printAll = (restrictions?: readonly Semantic.types.Neq[]): string[] =>
  (restrictions ?? []).map(print);

describe('nonZero', () => {
  test.each`
    input                 | output
    ${'x'}                | ${['x\\neq0']}
    ${'-2(y + 1)x^3'}     | ${['y+1\\neq0', 'x\\neq0']}
    ${'\\frac{x}{y}'}     | ${['x\\neq0', 'y\\neq0']}
    ${'x^{-3}'}           | ${['x\\neq0']}
    ${'xx'}               | ${['x\\neq0']}
    ${'5'}                | ${[]}
    ${'0'}                | ${['0\\neq0']}
    ${'x + \\frac{1}{y}'} | ${['x+\\frac{1}{y}\\neq0', 'y\\neq0']}
    ${'x^0'}              | ${[]}
    ${'(\\frac{1}{x})^0'} | ${['x\\neq0']}
  `('nonZero($input) -> $output', ({ input, output }) => {
    expect(printAll(nonZero([parse(input)]))).toEqual(output);
  });
});

describe('defined', () => {
  test.each`
    input                        | output
    ${'x'}                       | ${[]}
    ${'\\frac{1}{x}'}            | ${['x\\neq0']}
    ${'\\frac{2}{3}x'}           | ${[]}
    ${'x + \\frac{1}{y - 1}'}    | ${['y-1\\neq0']}
    ${'\\frac{1}{\\frac{x}{y}}'} | ${['x\\neq0', 'y\\neq0']}
    ${'x^{-2}'}                  | ${['x\\neq0']}
  `('defined($input) -> $output', ({ input, output }) => {
    expect(printAll(defined([parse(input)]))).toEqual(output);
  });
});

const simplifyExpression = (input: string): Step => {
  const result = solved(
    solveProblem({ type: 'SimplifyExpression', expression: parse(input) }),
  );
  const [step] = result.steps;
  checkLinks(step);
  return step;
};

describe('simplifying keeps restrictions', () => {
  test.each`
    input                                   | after                 | restrictions
    ${'\\frac{x}{x}'}                       | ${'1'}                | ${['x\\neq0']}
    ${'\\frac{x}{x} + \\frac{1}{x - 2}'}    | ${'1+\\frac{1}{x-2}'} | ${['x\\neq0']}
    ${'\\frac{2}{\\frac{1}{y}}'}            | ${'2y'}               | ${['y\\neq0']}
    ${'\\frac{\\frac{1}{x}}{\\frac{1}{y}}'} | ${'\\frac{y}{x}'}     | ${['y\\neq0']}
    ${'\\frac{x^2}{x^{-3}}'}                | ${'x^{5}'}            | ${['x\\neq0']}
    ${'\\frac{(x + 1)^2}{x + 1}'}           | ${'x+1'}              | ${['x+1\\neq0']}
    ${'\\frac{-abc}{b}'}                    | ${'-ac'}              | ${['b\\neq0']}
    ${'0 \\cdot \\frac{1}{x}'}              | ${'0'}                | ${['x\\neq0']}
    ${'\\frac{x}{y}+\\frac{y}{y}'}          | ${'\\frac{x}{y}+1'}   | ${['y\\neq0']}
    ${'2x + 3x'}                            | ${'5x'}               | ${[]}
  `('$input -> $after with $restrictions', ({ input, after, restrictions }) => {
    const step = simplifyExpression(input);
    expect(print(step.after)).toEqual(after);
    expect(printAll(step.restrictions)).toEqual(restrictions);
    // The restrictions say exactly which points the step drops.
    expect(
      areEquivalent(step.before, step.after, {
        restrictions: step.restrictions,
      }),
    ).toBe('equivalent');
  });

  test('a parent step has the restrictions of its substeps', () => {
    const step = simplifyExpression('\\frac{x}{x} + \\frac{y^2}{y}');
    expect(printAll(step.restrictions)).toEqual(['x\\neq0', 'y\\neq0']);
    const leaves: Step[] = [];
    walkSteps([step], (s) => {
      if (s.substeps.length === 0 && s.restrictions) {
        leaves.push(s);
      }
    });
    expect(leaves.map((s) => [s.kind, printAll(s.restrictions)])).toEqual([
      [StepKind.ReduceFraction, ['x\\neq0']],
      [StepKind.DividePowers, ['y\\neq0']],
    ]);
  });

  test('an equation keeps the restrictions of simplifying a side', () => {
    const result = solved(
      solveProblem({
        type: 'SolveLinearRelation',
        relation: parse(
          '2x = 0 \\cdot \\frac{1}{x} + 4',
        ) as Semantic.types.NumericRelation,
        variable: Semantic.builders.identifier('x'),
      }),
    );
    const [step] = result.steps;
    checkLinks(step);
    expect(print(result.answer)).toEqual('x=2');
    expect(printAll(step.restrictions)).toEqual(['x\\neq0']);
    expect(
      haveSameSolutions(step.before, step.after, {
        restrictions: step.restrictions,
      }),
    ).toBe('same');
  });
});
