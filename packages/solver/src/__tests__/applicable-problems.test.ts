import { builders } from '@math-blocks/semantic';

import { parse, parseWith } from '../test-util';
import { getApplicableProblems } from '../applicable-problems';

import type { Problem } from '../types';

const describeProblem = (problem: Problem): string => {
  if (problem.type === 'ConvertAngle') {
    return `${problem.type} ${problem.to}`;
  }
  return 'variable' in problem
    ? `${problem.type} ${problem.variable.name}`
    : problem.type;
};

const summarize = (
  input: string,
): { kind: string; variables: readonly string[]; problems: string[] } => {
  const { kind, variables, problems } = getApplicableProblems(
    parseWith(input, { functions: ['f'], constants: ['e'] }),
  );
  return { kind, variables, problems: problems.map(describeProblem) };
};

describe('getApplicableProblems', () => {
  it.each`
    input                 | kind                            | variables          | problems
    ${'x^2+5x+6'}         | ${'expression'}                 | ${['x']}           | ${['FactorPolynomial']}
    ${'3x-2x'}            | ${'expression'}                 | ${['x']}           | ${['SimplifyExpression']}
    ${'2(x+3)-4x'}        | ${'expression'}                 | ${['x']}           | ${['SimplifyExpression']}
    ${'x+1'}              | ${'expression'}                 | ${['x']}           | ${[]}
    ${'2x+3y-7=x-y+1'}    | ${'linear equation'}            | ${['x', 'y']}      | ${['SolveLinearRelation x', 'SolveLinearRelation y']}
    ${'2x+5=10'}          | ${'linear equation'}            | ${['x']}           | ${['SolveLinearRelation x']}
    ${'x=3'}              | ${'linear equation'}            | ${['x']}           | ${[]}
    ${'-x>2'}             | ${'linear inequality'}          | ${['x']}           | ${['SolveLinearRelation x']}
    ${'x^2+5x+6=0'}       | ${'quadratic equation'}         | ${['x']}           | ${['SolveQuadraticEquation x']}
    ${'x^2+x+1=0'}        | ${'equation'}                   | ${['x']}           | ${[]}
    ${'3x-y=6, x+2y=-1'}  | ${'system of linear equations'} | ${['x', 'y']}      | ${['SolveSystemOfEquations']}
    ${'x^2+y=6, x+2y=-1'} | ${'system of equations'}        | ${['x', 'y']}      | ${[]}
    ${'x+1, x+2'}         | ${'other'}                      | ${['x']}           | ${[]}
    ${'f(x)=x^2+3x'}      | ${'function'}                   | ${['x']}           | ${['Differentiate x']}
    ${'f(x)=2x+1'}        | ${'function'}                   | ${['x']}           | ${['Differentiate x']}
    ${'y=x^2+3x'}         | ${'equation'}                   | ${['x', 'y']}      | ${['Differentiate x']}
    ${'y=2x+3'}           | ${'linear equation'}            | ${['x', 'y']}      | ${['SolveLinearRelation x', 'Differentiate x', 'Differentiate y']}
    ${'ax=6'}             | ${'equation'}                   | ${['a', 'x']}      | ${[]}
    ${'z=x^2y+3y'}        | ${'equation'}                   | ${['x', 'y', 'z']} | ${['Differentiate x', 'Differentiate y']}
    ${'f(x,y)=x^2y'}      | ${'function'}                   | ${['x', 'y']}      | ${['Differentiate x', 'Differentiate y']}
    ${'y=e^x'}            | ${'equation'}                   | ${['x', 'y']}      | ${['Differentiate x']}
    ${'x=2y+3'}           | ${'linear equation'}            | ${['x', 'y']}      | ${['SolveLinearRelation y', 'Differentiate x', 'Differentiate y']}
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

  it('offers only to differentiate a function definition', () => {
    const relation = parseWith('f(x)=x^2', { functions: ['f'] });
    const { problems } = getApplicableProblems(relation);

    expect(problems).toEqual([
      {
        type: 'Differentiate',
        relation,
        variable: expect.objectContaining({ type: 'Identifier', name: 'x' }),
      },
    ]);
  });

  describe('angles', () => {
    it.each`
      input                      | kind            | problems
      ${'480^\\circ'}            | ${'angle'}      | ${['ConvertAngle radian', 'FindCoterminalAngle', 'FindReferenceAngle']}
      ${'30^\\circ'}             | ${'angle'}      | ${['ConvertAngle radian']}
      ${'90^\\circ'}             | ${'angle'}      | ${['ConvertAngle radian']}
      ${'\\frac{7\\pi}{4}'}      | ${'angle'}      | ${['ConvertAngle degree', 'FindReferenceAngle']}
      ${'\\frac{\\pi}{6}+2\\pi'} | ${'angle'}      | ${['SimplifyExpression', 'ConvertAngle degree', 'FindCoterminalAngle', 'FindReferenceAngle']}
      ${'150^\\circ+30^\\circ'}  | ${'expression'} | ${['SimplifyExpression']}
    `('$input', ({ input, kind, problems }) => {
      const result = summarize(input);
      expect({ kind: result.kind, problems: result.problems }).toEqual({
        kind,
        problems,
      });
    });

    it('reads a multiple of π as a number when asked to', () => {
      const { kind, problems } = getApplicableProblems(
        parse('\\frac{\\pi}{6}+2\\pi'),
        { multiplesOfPi: 'number' },
      );
      expect({ kind, problems: problems.map(describeProblem) }).toEqual({
        kind: 'expression',
        problems: ['SimplifyExpression'],
      });
    });
  });

  it("offers nothing for a node that isn't numeric", () => {
    expect(getApplicableProblems(builders.true())).toEqual({
      kind: 'other',
      variables: [],
      problems: [],
    });
  });
});
