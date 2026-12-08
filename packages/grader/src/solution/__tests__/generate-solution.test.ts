import * as Semantic from '@math-blocks/semantic';
import { StepKind } from '@math-blocks/solver';
import type { Step } from '@math-blocks/solver';

import * as Testing from '../../testing';

import { generateSolution, toLines } from '../generate-solution';
import type {
  ExpressionProblem,
  GenerateSolutionOptions,
  GenerateSolutionResult,
} from '../generate-solution';
import { writtenForm } from '../written-form';

const parse = Testing.parse;

const solved = (
  result: GenerateSolutionResult,
): Extract<GenerateSolutionResult, { status: 'solved' }> => {
  if (result.status !== 'solved') {
    throw new Error(`expected 'solved', got '${result.status}'`);
  }
  return result;
};

/** Each line of the solution as `kind: before -> after`. */
const lines = (result: GenerateSolutionResult): string[] =>
  solved(result).steps.map(
    (step) =>
      `${step.kind}: ${Testing.print(step.before)} -> ${Testing.print(step.after)}`,
  );

const generate = (
  problem: ExpressionProblem,
  options?: GenerateSolutionOptions,
): GenerateSolutionResult => generateSolution(problem, options);

const evaluate = (
  expression: string,
  values: Record<string, string>,
  from?: string,
): GenerateSolutionResult =>
  generate(
    {
      action: 'evaluate',
      expression: parse(expression),
      values: Object.fromEntries(
        Object.entries(values).map(([name, value]) => [name, parse(value)]),
      ),
    },
    { from: from === undefined ? undefined : parse(from) },
  );

const act = (
  action: 'expand' | 'factor' | 'simplify',
  expression: string,
  from?: string,
): GenerateSolutionResult =>
  generate(
    { action, expression: parse(expression) },
    { from: from === undefined ? undefined : parse(from) },
  );

/** Checks that each line follows from the one before it, as written. */
const expectChained = (result: GenerateSolutionResult, start: string): void => {
  const { steps, answer } = solved(result);
  let previous = writtenForm(parse(start));
  for (const step of steps) {
    expect(writtenForm(step.before)).toBe(previous);
    expect(writtenForm(step.after)).not.toBe(writtenForm(step.before));
    previous = writtenForm(step.after);
  }
  expect(writtenForm(answer)).toBe(previous);
};

describe('generateSolution', () => {
  describe('evaluate', () => {
    it('starts by putting in the values', () => {
      const result = evaluate('8a - 1 + 0.5b', { a: '1/4', b: '10' });
      expect(lines(result)).toEqual([
        'substitute: 8a - 1 + 0.5b -> (8)(1 / 4) - 1 + (0.5)(10)',
        'evaluate-multiplication: (8)(1 / 4) - 1 + (0.5)(10) -> 2 - 1 + (0.5)(10)',
        'evaluate-multiplication: 2 - 1 + (0.5)(10) -> 2 - 1 + 5',
        'evaluate-addition: 2 - 1 + 5 -> 6',
      ]);
      expect(Testing.print(solved(result).answer)).toBe('6');
      expectChained(result, '8a - 1 + 0.5b');
    });

    it('lists the values on the substitute step', () => {
      const { steps } = solved(
        evaluate('8a - 1 + 0.5b', { a: '1/4', b: '10' }),
      );
      const values = steps[0].values ?? {};
      expect(Object.keys(values)).toEqual(['a', 'b']);
      expect(Testing.print(values.a)).toBe('1 / 4');
      expect(steps[0].step).toBeUndefined();
      expect(steps[1].step?.kind).toBe(StepKind.EvaluateMultiplication);
      expect(Testing.print(steps[1].step!.before)).toBe('(8)(1 / 4)');
    });

    it('puts in one value at a time as substeps', () => {
      const { steps } = solved(
        evaluate('8a - 1 + 0.5b', { a: '1/4', b: '10' }),
      );
      const substeps = steps[0].substeps ?? [];
      expect(
        substeps.map(
          (step) =>
            `${step.kind} ${Object.keys(step.values ?? {}).join()}: ${Testing.print(step.before)} -> ${Testing.print(step.after)}`,
        ),
      ).toEqual([
        'substitute a: 8a - 1 + 0.5b -> (8)(1 / 4) - 1 + 0.5b',
        'substitute b: (8)(1 / 4) - 1 + 0.5b -> (8)(1 / 4) - 1 + (0.5)(10)',
      ]);
      expect(substeps[0].before).toBe(steps[0].before);
      expect(substeps[1].after).toBe(steps[0].after);
    });

    it('has no substeps when it puts in one value', () => {
      const { steps } = solved(evaluate('2a + 1', { a: '3' }));
      expect(steps[0].kind).toBe(StepKind.Substitute);
      expect(steps[0].substeps).toBeUndefined();
    });

    it('gives each copy of a value its own ids', () => {
      const { steps } = solved(evaluate('a + a', { a: '2' }));
      const after = steps[0].after;
      expect(after.type).toBe('Add');
      if (after.type === 'Add') {
        expect(after.args[0].id).not.toBe(after.args[1].id);
      }
    });

    it('puts in only the values that are left', () => {
      const result = evaluate(
        '8a - 1 + 0.5b',
        { a: '1/4', b: '10' },
        '8(1/4) - 1 + 0.5b',
      );
      const { steps } = solved(result);
      expect(steps[0].kind).toBe(StepKind.Substitute);
      expect(Object.keys(steps[0].values ?? {})).toEqual(['b']);
      expect(Testing.print(solved(result).answer)).toBe('6');
      expectChained(result, '8(1/4) - 1 + 0.5b');
    });
  });

  describe('expand', () => {
    it('gives one line per step', () => {
      const result = act('expand', '(x + 2)(x + 3)');
      expect(lines(result)).toEqual([
        'multiply-each-term: (x + 2)(x + 3) -> x(x + 3) + 2(x + 3)',
        'multiply-each-term: x(x + 3) + 2(x + 3) -> xx + (x)(3) + 2(x + 3)',
        'multiply-monomials: xx + (x)(3) + 2(x + 3) -> xx + 3x + 2(x + 3)',
        'multiply-each-term: xx + 3x + 2(x + 3) -> xx + 3x + 2x + (2)(3)',
        'multiply-monomials: xx + 3x + 2x + (2)(3) -> xx + 3x + 2x + 6',
        'factor-variable-part-of-like-terms: xx + 3x + 2x + 6 -> xx + (3 + 2)x + 6',
        'compute-new-coefficients: xx + (3 + 2)x + 6 -> xx + 5x + 6',
        'repeated-multiplication-is-power: xx + 5x + 6 -> x^2 + 5x + 6',
      ]);
      expect(Testing.print(solved(result).answer)).toBe('x^2 + 5x + 6');
      expectChained(result, '(x + 2)(x + 3)');
    });

    it('gives no steps for an expression that is already expanded', () => {
      const result = act('expand', 'x^2 + 5x + 6');
      expect(solved(result).steps).toEqual([]);
    });
  });

  describe('factor', () => {
    it('factors a quadratic', () => {
      const result = act('factor', 'x^2 - 3x - 10');
      expect(lines(result)).toEqual([
        'split-linear-term: x^2 - 3x - 10 -> x^2 + 2x - 5x - 10',
        'factor: x^2 + 2x - 5x - 10 -> x(x + 2) - 5x - 10',
        'factor: x(x + 2) - 5x - 10 -> x(x + 2) - 5(x + 2)',
        'factor: x(x + 2) - 5(x + 2) -> (x - 5)(x + 2)',
      ]);
      expectChained(result, 'x^2 - 3x - 10');
    });

    it('gives no steps for a product', () => {
      expect(solved(act('factor', '(x - 5)(x + 2)')).steps).toEqual([]);
    });
  });

  describe('simplify', () => {
    it('simplifies an expression', () => {
      const result = act('simplify', '2x + 3x - 4(x - 1)');
      expect(Testing.print(solved(result).answer)).toBe('x + 4');
      expectChained(result, '2x + 3x - 4(x - 1)');
    });

    it('leaves out a negative coefficient being rewritten', () => {
      // `(-3.5)(x)` is `Mul[Neg[3.5], x]`. Rewriting it as `Neg[Mul[3.5, x]]`
      // doesn't change how it's written, `-3.5x`, so it isn't a line.
      const result = act('simplify', '(-3.5)(x) + 2 - 2.5');
      expect(lines(result)).toEqual([
        'evaluate-addition: -3.5x + 2 - 2.5 -> -3.5x - 0.5',
      ]);
      expectChained(result, '(-3.5)(x) + 2 - 2.5');
    });

    it('uses the print option to decide which steps look the same', () => {
      // A printer that can't tell any two trees apart leaves out every step.
      const result = generate(
        { action: 'simplify', expression: parse('2 + 3') },
        { print: () => '' },
      );
      expect(solved(result).steps).toEqual([]);
    });
  });

  describe('from', () => {
    it("continues along the solution when the student's step is on it", () => {
      const result = act('expand', '(x + 2)(x + 3)', 'xx + 3x + 2x + 6');
      expect(lines(result)).toEqual([
        'factor-variable-part-of-like-terms: xx + 3x + 2x + 6 -> xx + (3 + 2)x + 6',
        'compute-new-coefficients: xx + (3 + 2)x + 6 -> xx + 5x + 6',
        'repeated-multiplication-is-power: xx + 5x + 6 -> x^2 + 5x + 6',
      ]);
    });

    it("solves again from a student's step that is off the solution", () => {
      const result = act('expand', '(x + 2)(x + 3)', 'x^2 + 3x + 2x + 6');
      expect(Testing.print(solved(result).answer)).toBe('x^2 + 5x + 6');
      expectChained(result, 'x^2 + 3x + 2x + 6');
    });

    it('continues an evaluate problem from a step off the solution', () => {
      const result = evaluate(
        '8a - 1 + 0.5b',
        { a: '1/4', b: '10' },
        '2 - 1 + 0.5(10)',
      );
      expect(lines(result)).toEqual([
        'evaluate-multiplication: 2 - 1 + (0.5)(10) -> 2 - 1 + 5',
        'evaluate-addition: 2 - 1 + 5 -> 6',
      ]);
    });

    it('gives no steps when the student has the answer', () => {
      const result = act('factor', 'x^2 - 3x - 10', '(x + 2)(x - 5)');
      expect(solved(result).steps).toEqual([]);
    });

    it('factors from a step that is no longer in standard form', () => {
      const result = act('factor', 'x^2 - 3x - 10', 'x^2 - 5x + 2x - 10');
      expect(Testing.print(solved(result).answer)).toMatch(
        /\(x [-+] \d\)\(x [-+] \d\)/,
      );
    });

    it('says when the step is not equivalent', () => {
      expect(act('expand', '(x + 2)(x + 3)', 'x^2 + 6').status).toBe(
        'not-equivalent',
      );
      expect(
        evaluate('8a - 1 + 0.5b', { a: '1/4', b: '10' }, '2 - 1 + 6').status,
      ).toBe('not-equivalent');
    });
  });

  describe('limits', () => {
    test.each(['evaluate', 'expand', 'factor', 'simplify'] as const)(
      '%s gives up when the solver runs out of steps',
      (action) => {
        const expression = parse('(x + 2)(x + 3) + 4x(x - 1)');
        const problem: ExpressionProblem =
          action === 'evaluate'
            ? { action, expression, values: { x: parse('2') } }
            : { action, expression };
        const result = generate(problem, { limits: { steps: 1 } });
        expect(result).toEqual({ status: 'gave-up', limit: 'steps' });
      },
    );
  });

  describe('factor (more)', () => {
    it('stops after simplifying when that gives a product', () => {
      const result = act('factor', 'xx + xx');
      expect(Testing.print(solved(result).answer)).toBe('2x^2');
      expectChained(result, 'xx + xx');
    });
  });

  describe('unsupported', () => {
    it("says when the solver can't factor a polynomial", () => {
      expect(act('factor', 'x^2 + 1').status).toBe('unsupported');
    });

    it("says when simplifying doesn't give a polynomial it can factor", () => {
      expect(act('factor', 'x^2 + x + x + 1 + 1').status).toBe('unsupported');
    });
  });

  describe('from (more)', () => {
    it('gives the whole solution when from is the expression as written', () => {
      const all = lines(act('expand', '(x + 2)(x + 3)'));
      expect(lines(act('expand', '(x + 2)(x + 3)', '(x + 2)(x + 3)'))).toEqual(
        all,
      );
    });

    it('simplifies an evaluate step that has all of its values in', () => {
      const result = evaluate(
        '8a - 1 + 0.5b',
        { a: '1/4', b: '10' },
        '2 + 0.5(10) - 1',
      );
      expect(solved(result).steps[0].kind).not.toBe(StepKind.Substitute);
      expect(Testing.print(solved(result).answer)).toBe('6');
    });
  });
});

describe('toLines', () => {
  const step = (
    kind: StepKind,
    before: Semantic.types.Node,
    after: Semantic.types.Node,
    substeps: readonly Step[] = [],
  ): Step => ({ kind, before, after, substeps, links: [] }) as Step;

  it("keeps a step whole when one of its substeps can't be found", () => {
    const start = parse('2 + 3 + 4');
    const end = parse('9');
    const lost = step(StepKind.EvaluateAddition, parse('5'), parse('5'));
    const group = step(StepKind.SimplifyExpression, start, end, [lost]);
    const result = toLines(start, [group], end, writtenForm);
    expect(result?.steps.map((s) => s.kind)).toEqual([
      StepKind.SimplifyExpression,
    ]);
    expect(Testing.print(result!.answer)).toBe('9');
  });

  it("gives nothing when a step can't be found at all", () => {
    const start = parse('2 + 3 + 4');
    const lost = step(StepKind.EvaluateAddition, parse('5 + 6'), parse('11'));
    expect(toLines(start, [lost], parse('9'), writtenForm)).toBeUndefined();
  });
});

describe('writtenForm', () => {
  test.each([
    [
      '-3.5x',
      Semantic.builders.mul(
        [
          Semantic.builders.neg(Semantic.builders.number('3.5')),
          Semantic.builders.identifier('x'),
        ],
        true,
      ),
    ],
  ])('%s is written the same either way', (text, tree) => {
    expect(writtenForm(tree)).toBe(writtenForm(parse(text)));
  });

  test.each([
    ['x - 2', 'x + -2'],
    ['x + 2', '2 + x'],
    ['2x', '2 * x'],
  ])('%s and %s are written differently', (a, b) => {
    expect(writtenForm(parse(a))).not.toBe(writtenForm(parse(b)));
  });

  it('ignores ids', () => {
    expect(writtenForm(parse('2x + 1'))).toBe(writtenForm(parse('2x + 1')));
  });
});
