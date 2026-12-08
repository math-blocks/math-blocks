import { builders } from '@math-blocks/semantic';

import { parse } from '../test-util';
import { getApplicableProblems } from '../applicable-problems';

import type { Problem } from '../types';

const describeProblem = (problem: Problem): string => {
  return 'variable' in problem
    ? `${problem.type} ${problem.variable.name}`
    : problem.type;
};

const summarize = (
  input: string,
): { kind: string; variables: readonly string[]; problems: string[] } => {
  const { kind, variables, problems } = getApplicableProblems(parse(input));
  return { kind, variables, problems: problems.map(describeProblem) };
};

describe('getApplicableProblems', () => {
  it.each`
    input                 | kind                            | variables     | problems
    ${'x^2+5x+6'}         | ${'expression'}                 | ${['x']}      | ${['FactorPolynomial']}
    ${'3x-2x'}            | ${'expression'}                 | ${['x']}      | ${['SimplifyExpression']}
    ${'2(x+3)-4x'}        | ${'expression'}                 | ${['x']}      | ${['SimplifyExpression']}
    ${'x+1'}              | ${'expression'}                 | ${['x']}      | ${[]}
    ${'2x+3y-7=x-y+1'}    | ${'linear equation'}            | ${['x', 'y']} | ${['SolveLinearRelation x', 'SolveLinearRelation y']}
    ${'2x+5=10'}          | ${'linear equation'}            | ${['x']}      | ${['SolveLinearRelation x']}
    ${'x=3'}              | ${'linear equation'}            | ${['x']}      | ${[]}
    ${'-x>2'}             | ${'linear inequality'}          | ${['x']}      | ${['SolveLinearRelation x']}
    ${'x^2+5x+6=0'}       | ${'quadratic equation'}         | ${['x']}      | ${['SolveQuadraticEquation x']}
    ${'x^2+x+1=0'}        | ${'equation'}                   | ${['x']}      | ${[]}
    ${'3x-y=6, x+2y=-1'}  | ${'system of linear equations'} | ${['x', 'y']} | ${['SolveSystemOfEquations']}
    ${'x^2+y=6, x+2y=-1'} | ${'system of equations'}        | ${['x', 'y']} | ${[]}
    ${'x+1, x+2'}         | ${'other'}                      | ${['x']}      | ${[]}
    ${'f(x)=x^2+3x'}      | ${'function'}                   | ${['f', 'x']} | ${['Differentiate x']}
    ${'f(x)=2x+1'}        | ${'function'}                   | ${['f', 'x']} | ${['Differentiate x']}
    ${'y=x^2+3x'}         | ${'equation'}                   | ${['x', 'y']} | ${['Differentiate x']}
    ${'y=2x+3'}           | ${'linear equation'}            | ${['x', 'y']} | ${['Differentiate x', 'SolveLinearRelation x']}
    ${'ax=6'}             | ${'equation'}                   | ${['a', 'x']} | ${[]}
    ${'x=2y+3'}           | ${'linear equation'}            | ${['x', 'y']} | ${['SolveLinearRelation y']}
  `('$input', ({ input, kind, variables, problems }) => {
    expect(summarize(input)).toEqual({ kind, variables, problems });
  });

  it('fills in the node and the variable', () => {
    const node = parse('2x+5=10');
    const { problems } = getApplicableProblems(node);

    expect(problems).toEqual([
      {
        type: 'SolveLinearRelation',
        relation: node,
        variable: expect.objectContaining({ type: 'Identifier', name: 'x' }),
      },
    ]);
  });

  it('reads f(x) in a function definition as a function', () => {
    const { problems } = getApplicableProblems(parse('f(x)=x^2'));

    expect(problems).toEqual([
      {
        type: 'Differentiate',
        relation: expect.objectContaining({
          type: 'Equals',
          args: [
            expect.objectContaining({
              type: 'Function',
              func: expect.objectContaining({ name: 'f' }),
              args: [expect.objectContaining({ name: 'x' })],
            }),
            expect.objectContaining({ type: 'Power' }),
          ],
        }),
        variable: expect.objectContaining({ type: 'Identifier', name: 'x' }),
      },
    ]);
  });

  it("offers nothing for a node that isn't numeric", () => {
    expect(getApplicableProblems(builders.true())).toEqual({
      kind: 'other',
      variables: [],
      problems: [],
    });
  });
});
