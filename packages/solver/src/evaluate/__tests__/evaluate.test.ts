import { builders } from '@math-blocks/semantic';
import type { types } from '@math-blocks/semantic';

import { parse, print, printLinks, solved } from '../../test-util';
import { solveProblem } from '../../solve-problem';
import { StepKind } from '../../types';
import type { Solution, Step } from '../../types';

const evaluate = (
  expression: string,
  values: Record<string, string>,
): Solution =>
  solved(
    solveProblem({
      type: 'EvaluateExpression',
      expression: parse(expression),
      values: Object.fromEntries(
        Object.entries(values).map(([name, value]) => [name, parse(value)]),
      ),
    }),
  );

const show = (step: Step): string =>
  `${step.kind}: ${print(step.before)} -> ${print(step.after)}`;

describe('EvaluateExpression', () => {
  it('puts in the values, then simplifies', () => {
    const result = evaluate('8a-1+0.5b', { a: '\\frac{1}{4}', b: '10' });

    expect(result.steps.map(show)).toMatchInlineSnapshot(`
      [
        "substitute-values: 8a-1+0.5b -> (8)(\\frac{1}{4})-1+(0.5)(10)",
        "simplify-expression: (8)(\\frac{1}{4})-1+(0.5)(10) -> 6",
      ]
    `);
    expect(print(result.answer)).toBe('6');
  });

  it('puts in one value at a time as substeps', () => {
    const [substitute] = evaluate('8a-1+0.5b', {
      a: '\\frac{1}{4}',
      b: '10',
    }).steps;

    expect(substitute.kind).toBe(StepKind.SubstituteValues);
    if (substitute.kind === StepKind.SubstituteValues) {
      expect(Object.keys(substitute.values)).toEqual(['a', 'b']);
    }
    expect(substitute.substeps.map(show)).toMatchInlineSnapshot(`
      [
        "substitute: 8a-1+0.5b -> (8)(\\frac{1}{4})-1+0.5b",
        "substitute: (8)(\\frac{1}{4})-1+0.5b -> (8)(\\frac{1}{4})-1+(0.5)(10)",
      ]
    `);
    expect(substitute.substeps[0].before).toBe(substitute.before);
    expect(substitute.substeps[1].after).toBe(substitute.after);
  });

  it('has no substeps when it puts in one value', () => {
    const [substitute] = evaluate('2a+1', { a: '3' }).steps;

    expect(substitute.kind).toBe(StepKind.SubstituteValues);
    expect(substitute.substeps).toEqual([]);
  });

  it('links each variable to its value', () => {
    const [substitute] = evaluate('a+a', { a: '2' }).steps;

    expect(printLinks(substitute)).toMatchInlineSnapshot(`
      [
        "a -> 2",
        "a -> 2",
      ]
    `);
    const after = substitute.after as types.Add;
    expect(after.args[0].id).not.toBe(after.args[1].id);
  });

  it('puts in only the values of the variables that are left', () => {
    const result = evaluate('8(\\frac{1}{4})-1+0.5b', {
      a: '\\frac{1}{4}',
      b: '10',
    });
    const [substitute] = result.steps;

    expect(substitute.kind).toBe(StepKind.SubstituteValues);
    if (substitute.kind === StepKind.SubstituteValues) {
      expect(Object.keys(substitute.values)).toEqual(['b']);
    }
    expect(print(result.answer)).toBe('6');
  });

  it('only simplifies a step that has all of its values in', () => {
    const result = evaluate('2-1+0.5(10)', { a: '\\frac{1}{4}', b: '10' });

    expect(result.steps.map((step) => step.kind)).toEqual([
      StepKind.SimplifyExpression,
    ]);
    expect(print(result.answer)).toBe('6');
  });

  it("doesn't give a subscripted variable the value of the variable", () => {
    const c1 = builders.identifier('c', builders.number('1'));
    const result = solved(
      solveProblem({
        type: 'EvaluateExpression',
        expression: builders.add([builders.identifier('c'), c1]),
        values: { c: parse('2') },
      }),
    );
    const after = result.steps[0].after as types.Add;
    expect(print(after.args[0])).toBe('2');
    expect(after.args[1]).toEqual(c1);
  });

  it('gives nothing for a number with no variables to put in', () => {
    expect(
      solveProblem({
        type: 'EvaluateExpression',
        expression: parse('6'),
        values: { a: parse('1') },
      }),
    ).toBeUndefined();
  });
});
