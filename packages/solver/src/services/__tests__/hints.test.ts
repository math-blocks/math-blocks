import * as Semantic from '@math-blocks/semantic';

import { getSimplifyStepsStrategy } from '../../simplify/simplify';
import { solveLinearStrategy } from '../../solve-linear/solve-linear';
import { parse, print } from '../../test-util';
import { StepKind, type DraftStep } from '../../types';

import { firstOperation, hintLadder } from '../hints';

const x = Semantic.builders.identifier('x');

// Whether `part` is a node of `node`, by id.
const contains = (node: Semantic.types.Node, part: Semantic.types.Node) => {
  let found = false;
  Semantic.util.traverse(node, {
    enter: (n) => {
      if (n.id === part.id) {
        found = true;
      }
    },
  });
  return found;
};

// The hint ladder, failing the test if there isn't one.
const ladderOf = (
  ...args: Parameters<typeof hintLadder>
): NonNullable<ReturnType<typeof hintLadder>> => {
  const ladder = hintLadder(...args);
  if (!ladder) {
    throw new Error('expected a hint ladder');
  }
  return ladder;
};

describe('hintLadder', () => {
  test('simplifying an expression', () => {
    const node = parse('3 + 2x + 4x');

    const [one, two, three] = ladderOf(node, getSimplifyStepsStrategy());
    expect(one).toEqual({ level: 1, label: StepKind.CollectLikeTerms });
    expect(two.level).toEqual(2);
    expect(two.label).toEqual(StepKind.CollectLikeTerms);
    expect(two.rule.kind).toEqual(StepKind.CollectLikeTerms);
    expect(print(two.rule.before)).toEqual('3+2x+4x');
    expect(three.level).toEqual(3);
    expect(three.rule).toBe(two.rule);
    expect(print(three.result)).toEqual('3+6x');
  });

  test('points at the part of the expression a rule applies to', () => {
    const node = parse('\\frac{6}{4} + x');

    const [, two, three] = ladderOf(node, getSimplifyStepsStrategy());

    expect(two.rule.kind).toEqual(StepKind.ReduceFraction);
    expect(print(two.rule.before)).toEqual('\\frac{6}{4}');
    expect(contains(node, two.rule.before)).toBe(true);
    expect(print(three.result)).toEqual('\\frac{3}{2}+x');
  });

  test('solving a linear equation starts with the first operation of the phase', () => {
    const node = parse('2x + 3 = 7');

    const [one, two, three] = ladderOf(node, solveLinearStrategy(x));

    expect(one.label).toEqual(StepKind.MoveTermsToOneSide);
    const { rule } = two;
    expect(rule.kind).toEqual(StepKind.DoSameOperationToBothSides);
    if (rule.kind === StepKind.DoSameOperationToBothSides) {
      expect(rule.operation).toEqual('sub');
      expect(print(rule.value)).toEqual('3');
    }
    expect(print(three.result)).toEqual('2x=4');
  });

  test('simplifying one side names the rule and the part it applies to', () => {
    const node = parse('2x + 3x = 10');

    const [one, two] = ladderOf(node, solveLinearStrategy(x));

    expect(one.label).toEqual(StepKind.SimplifyLeftHandSide);
    expect(two.rule.kind).toEqual(StepKind.CollectLikeTerms);
    expect(print(two.rule.before)).toEqual('2x+3x');
    expect(contains(node, two.rule.before)).toBe(true);
  });

  test('is undefined when there is nothing to do', () => {
    expect(hintLadder(parse('x = 2'), solveLinearStrategy(x))).toBeUndefined();
    expect(
      hintLadder(parse('6x + 3'), getSimplifyStepsStrategy()),
    ).toBeUndefined();
  });
});

describe('firstOperation', () => {
  test('is the step itself when it is an operation', () => {
    const step = {
      kind: StepKind.ReduceFraction,
      before: parse('\\frac{2}{4}'),
      after: parse('\\frac{1}{2}'),
      substeps: [],
    } as DraftStep;
    expect(firstOperation(step)).toBe(step);
  });

  test('looks through nested goals', () => {
    const inner = {
      kind: StepKind.EvaluateAddition,
      before: parse('1 + 2'),
      after: parse('3'),
      substeps: [],
    } as DraftStep;
    const side = {
      kind: StepKind.SimplifyLeftHandSide,
      before: parse('1 + 2 = x'),
      after: parse('3 = x'),
      substeps: [inner],
    } as DraftStep;
    const both = {
      kind: StepKind.SimplifyBothSides,
      before: parse('1 + 2 = x'),
      after: parse('3 = x'),
      substeps: [side],
    } as DraftStep;
    expect(firstOperation(both)).toBe(inner);
  });
});
