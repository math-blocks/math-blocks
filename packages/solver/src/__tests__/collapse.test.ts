import {
  byCategory,
  byDepth,
  byKind,
  collapseSubsteps,
  stepCategory,
} from '../collapse';
import { isGaveUp } from '../rewrite/budget';
import { simplify } from '../public';
import { parse, print } from '../test-util';
import { StepKind, type Step } from '../types';

// The step tree as indented lines: each step's kind, and what it rewrites.
const outline = (steps: readonly Step[], indent = ''): string[] =>
  steps.flatMap((step) => [
    `${indent}${step.kind}: ${print(step.before)} -> ${print(step.after)}`,
    ...outline(step.substeps, `${indent}  `),
  ]);

const solve = (input: string): Step[] => {
  const step = simplify(parse(input));
  if (!step || isGaveUp(step)) {
    throw new Error(`can't simplify ${input}`);
  }
  return [step];
};

describe('collapseSubsteps', () => {
  const steps = solve('2(x + 3) + 4');

  test('the input has three levels of steps', () => {
    expect(outline(steps)).toMatchInlineSnapshot(`
      [
        "simplify-expression: 2(x+3)+4 -> 2x+10",
        "  distribute: 2(x+3)+4 -> 2x+6+4",
        "    multiply-each-term: 2(x+3) -> 2x+(2)(3)",
        "    multiply-monomials: (2)(3) -> 6",
        "  collect-like-terms: 2x+6+4 -> 2x+10",
        "    evaluate-addition: 2x+6+4 -> 2x+10",
      ]
    `);
  });

  test('by depth', () => {
    expect(outline(collapseSubsteps(steps, byDepth(0)))).toEqual([
      'simplify-expression: 2(x+3)+4 -> 2x+10',
    ]);
    expect(outline(collapseSubsteps(steps, byDepth(1)))).toEqual([
      'simplify-expression: 2(x+3)+4 -> 2x+10',
      '  distribute: 2(x+3)+4 -> 2x+6+4',
      '  collect-like-terms: 2x+6+4 -> 2x+10',
    ]);
    expect(collapseSubsteps(steps, byDepth(Infinity))).toEqual(steps);
  });

  test('by category', () => {
    expect(
      outline(collapseSubsteps(steps, byCategory(['strategy', 'like-terms']))),
    ).toEqual([
      'simplify-expression: 2(x+3)+4 -> 2x+10',
      '  distribute: 2(x+3)+4 -> 2x+6+4',
      '  collect-like-terms: 2x+6+4 -> 2x+10',
      '    evaluate-addition: 2x+6+4 -> 2x+10',
    ]);
  });

  // `byKind` asks a predicate about each step's kind: true shows that step's
  // substeps, false hides them. Here the predicate hides them for the kinds
  // a student has mastered, so 'collect-like-terms' becomes one line, while
  // 'distribute', which they haven't mastered, keeps its substeps.
  test('hides the substeps of the kinds a student has mastered', () => {
    const mastered = new Set([StepKind.CollectLikeTerms]);
    const notMastered = (kind: StepKind): boolean => !mastered.has(kind);

    expect(outline(collapseSubsteps(steps, byKind(notMastered)))).toEqual([
      'simplify-expression: 2(x+3)+4 -> 2x+10',
      '  distribute: 2(x+3)+4 -> 2x+6+4',
      '    multiply-each-term: 2(x+3) -> 2x+(2)(3)',
      '    multiply-monomials: (2)(3) -> 6',
      '  collect-like-terms: 2x+6+4 -> 2x+10',
    ]);
  });

  test("doesn't ask about the substeps of a collapsed step", () => {
    const asked: StepKind[] = [];

    collapseSubsteps(steps, (step) => {
      asked.push(step.kind);
      return step.kind !== StepKind.SimplifyExpression;
    });

    expect(asked).toEqual([StepKind.SimplifyExpression]);
  });

  test('a collapsed step keeps its before, after and links', () => {
    const [collapsed] = collapseSubsteps(steps, byDepth(0));
    const [original] = steps;

    expect(collapsed.substeps).toEqual([]);
    expect(collapsed.before).toBe(original.before);
    expect(collapsed.after).toBe(original.after);
    expect(collapsed.links).toBe(original.links);
    // The original isn't changed.
    expect(original.substeps).not.toEqual([]);
  });

  test('returns steps it keeps whole as they are', () => {
    expect(collapseSubsteps(steps, () => true)[0]).toBe(steps[0]);
  });
});

describe('stepCategory', () => {
  test.each([
    [StepKind.EvaluateAddition, 'arithmetic'],
    [StepKind.CollectLikeTerms, 'like-terms'],
    [StepKind.Distribute, 'expand'],
    [StepKind.DropAddingZero, 'notation'],
    [StepKind.DoSameOperationToBothSides, 'inverse-operation'],
    [StepKind.SolveForVariable, 'strategy'],
  ])('%s is %s', (kind, category) => {
    expect(stepCategory(kind)).toEqual(category);
  });
});
