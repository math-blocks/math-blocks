import * as Semantic from '@math-blocks/semantic';
import { parse, print } from '../test-util';

import { applyStep, applySteps } from '../apply';
import { DraftStep, StepKind } from '../types';

describe('applyStep', () => {
  test('can update root node', () => {
    const ast = parse('a');

    const step: DraftStep = {
      // The kind is arbitrary; these tests don't look at it.
      kind: StepKind.SimplifyExpression,
      message: 'simplify expression',
      before: ast,
      after: parse('b'),
      substeps: [],
    };

    const result = applyStep(ast, step);

    expect(print(result)).toMatchInlineSnapshot(`"b"`);
  });

  test('can update child nodes', () => {
    const ast = parse('a + b') as Semantic.types.Add;

    const step: DraftStep = {
      // The kind is arbitrary; these tests don't look at it.
      kind: StepKind.SimplifyExpression,
      message: 'simplify expression',
      before: ast.args[1],
      after: parse('c'),
      substeps: [],
    };

    const result = applyStep(ast, step);

    expect(print(result)).toMatchInlineSnapshot(`"a+c"`);
  });

  test('spreads add terms in parent add', () => {
    const ast = parse('a + b') as Semantic.types.Add;

    const step: DraftStep = {
      // The kind is arbitrary; these tests don't look at it.
      kind: StepKind.SimplifyExpression,
      message: 'simplify expression',
      before: ast.args[1],
      after: parse('c + d'),
      substeps: [],
    };

    const result = applyStep(ast, step);

    expect(print(result)).toMatchInlineSnapshot(`"a+c+d"`);
  });
});

describe('applySteps', () => {
  test('applies multiple steps', () => {
    const ast = parse('a + b') as Semantic.types.Add;
    const c = parse('c');
    const dPlusE = parse('d + e');

    const steps: DraftStep[] = [];
    steps.push({
      // The kind is arbitrary; these tests don't look at it.
      kind: StepKind.SimplifyExpression,
      message: 'simplify expression',
      before: ast.args[1],
      after: c,
      substeps: [],
    });
    steps.push({
      // The kind is arbitrary; these tests don't look at it.
      kind: StepKind.SimplifyExpression,
      message: 'simplify expression',
      before: c,
      after: dPlusE,
      substeps: [],
    });

    const result = applySteps(ast, steps);

    expect(print(result)).toMatchInlineSnapshot(`"a+d+e"`);
  });

  test("returns the original expression when there's no steps", () => {
    const ast = parse('a + b') as Semantic.types.Add;

    const steps: DraftStep[] = [];
    const result = applySteps(ast, steps);

    expect(print(result)).toMatchInlineSnapshot(`"a+b"`);
  });
});
