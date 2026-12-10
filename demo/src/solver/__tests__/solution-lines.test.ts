import * as Editor from '@math-blocks/editor';
import * as Semantic from '@math-blocks/semantic';
import * as Solver from '@math-blocks/solver';
import * as Tex from '@math-blocks/tex';

import {
  buildSolution,
  focusedStep,
  printLine,
  shownLine,
  toggleStep,
} from '../solution-lines';
import type { StepView } from '../solution-lines';

const parse = (tex: string): Semantic.types.Node =>
  Editor.parse(Tex.parse(tex));

const solve = (
  problem: Solver.Problem,
): { readonly steps: readonly Solver.Step[] } => {
  const result = Solver.solveProblem(problem);
  if (!result || Solver.isGaveUp(result)) {
    throw new Error('no solution');
  }
  return result;
};

// Each step as `num kind: before -> after`, indented by depth.
const outline = (steps: readonly StepView[], depth = 0): string[] =>
  steps.flatMap((view) => [
    `${'  '.repeat(depth)}${view.num} ${view.step.kind}${view.side ? ` (${view.side})` : ''}: ${printLine(view.before)} -> ${printLine(view.after)}`,
    ...outline(view.substeps, depth + 1),
  ]);

describe('buildSolution', () => {
  test('a system: the top-level step’s substeps are the numbered steps', () => {
    const given = parse('3x − y = 6, x + 2y = −1');
    const result = solve({
      type: 'SolveSystemOfEquations',
      equations: given as Semantic.types.Sequence,
    });
    const solution = buildSolution(given, result.steps);

    expect(printLine(solution.given)).toEqual('3x-y=6, x+2y=-1');
    expect(outline(solution.steps).filter((line) => !line.startsWith(' ')))
      .toMatchInlineSnapshot(`
        [
          "1 solve-for-variable: 3x-y=6 -> x=2+\\frac{y}{3}",
          "2 substitute: x+2y=-1 -> \\left(2+\\frac{y}{3}\\right)+2y=-1",
          "3 solve-for-variable: \\left(2+\\frac{y}{3}\\right)+2y=-1 -> y=-\\frac{9}{7}",
          "4 substitute: x=2+\\frac{y}{3} -> x=2+\\frac{-\\frac{9}{7}}{3}",
          "5 simplify-expression: x=2+\\frac{-\\frac{9}{7}}{3} -> x=\\frac{11}{7}",
        ]
      `);
  });

  test('a system numbers its equations and the ones later steps refer to', () => {
    const given = parse('3x − y = 6, x + 2y = −1');
    const result = solve({
      type: 'SolveSystemOfEquations',
      equations: given as Semantic.types.Sequence,
    });
    const solution = buildSolution(given, result.steps);

    expect(solution.numbered).toBe(true);
    expect(
      solution.steps.map((view) => [
        view.num,
        view.inputs,
        view.tag ?? null,
        printLine(view.after),
      ]),
    ).toEqual([
      // x = 2 + y/3 is (3): steps 2 and 4 refer back to it.
      ['1', [1], 3, 'x=2+\\frac{y}{3}'],
      ['2', [2, 3], null, '\\left(2+\\frac{y}{3}\\right)+2y=-1'],
      // Step 3 only continues from the line above, so that line has no
      // number, and y = −9/7 is (4) for step 4.
      ['3', [null], 4, 'y=-\\frac{9}{7}'],
      ['4', [3, 4], null, 'x=2+\\frac{-\\frac{9}{7}}{3}'],
      ['5', [null], null, 'x=\\frac{11}{7}'],
    ]);
    // Substeps aren't numbered.
    expect(solution.steps[0].substeps.every((view) => !view.inputs)).toBe(true);
  });

  test('a single equation has no numbers', () => {
    const given = parse('2x + 3 = x − 4');
    const result = solve({
      type: 'SolveLinearRelation',
      relation: given as Semantic.types.NumericRelation,
      variable: Semantic.builders.identifier('x'),
    });
    const solution = buildSolution(given, result.steps);

    expect(solution.numbered).toBe(false);
    expect(solution.steps.every((view) => !view.inputs && !view.tag)).toBe(
      true,
    );
  });

  test('every line is the whole equation, not the part a substep changes', () => {
    const given = parse('2x + 3 = x − 4');
    const result = solve({
      type: 'SolveLinearRelation',
      relation: given as Semantic.types.NumericRelation,
      variable: Semantic.builders.identifier('x'),
    });
    const solution = buildSolution(given, result.steps);

    expect(outline(solution.steps)).toMatchInlineSnapshot(`
      [
        "1 move-terms-to-one-side: 2x+3=x-4 -> x=-7",
        "  1.1 do-same-operation-to-both-sides: 2x+3=x-4 -> 2x+3-3=x-4-3",
        "  1.2 simplify-both-sides: 2x+3-3=x-4-3 -> 2x=x-7",
        "    1.2.1 evaluate-addition (left): 2x+3-3=x-4-3 -> 2x=x-4-3",
        "      1.2.1.1 evaluate-addition: 2x+3-3=x-4-3 -> 2x+0=x-4-3",
        "      1.2.1.2 drop-adding-zero: 2x+0=x-4-3 -> 2x=x-4-3",
        "    1.2.2 evaluate-addition (right): 2x=x-4-3 -> 2x=x-7",
        "  1.3 do-same-operation-to-both-sides: 2x=x-7 -> 2x-x=x-x-7",
        "  1.4 simplify-both-sides: 2x-x=x-x-7 -> x=-7",
        "    1.4.1 collect-like-terms (left): 2x-x=x-x-7 -> x=x-x-7",
        "      1.4.1.1 write-coefficients: 2x-x=x-x-7 -> 2x-1x=x-x-7",
        "      1.4.1.2 factor-variable-part-of-like-terms: 2x-1x=x-x-7 -> \\left(2-1\\right)x=x-x-7",
        "      1.4.1.3 compute-new-coefficients: \\left(2-1\\right)x=x-x-7 -> 1x=x-x-7",
        "      1.4.1.4 simplify-terms: 1x=x-x-7 -> x=x-x-7",
        "    1.4.2 collect-like-terms (right): x=x-x-7 -> x=-7",
        "      1.4.2.1 write-coefficients: x=x-x-7 -> x=1x-1x-7",
        "      1.4.2.2 factor-variable-part-of-like-terms: x=1x-1x-7 -> x=\\left(1-1\\right)x-7",
        "      1.4.2.3 compute-new-coefficients: x=\\left(1-1\\right)x-7 -> x=0x-7",
        "      1.4.2.4 drop-adding-zero: x=0x-7 -> x=-7",
      ]
    `);
  });

  test('substeps chain: each starts where the one before ended', () => {
    const given = parse('3x − y = 6, x + 2y = −1');
    const result = solve({
      type: 'SolveSystemOfEquations',
      equations: given as Semantic.types.Sequence,
    });
    const check = (view: StepView): void => {
      view.substeps.forEach((substep, index) => {
        const start =
          index === 0 ? view.before : view.substeps[index - 1].after;
        expect(printLine(substep.before)).toEqual(printLine(start));
        check(substep);
      });
      const last = view.substeps.at(-1);
      if (last) {
        expect(printLine(last.after)).toEqual(printLine(view.after));
      }
    };
    buildSolution(given, result.steps).steps.forEach(check);
  });

  test('neighbouring steps start their link colours on different colours', () => {
    const given = parse('5(x − 2) = 3x + 4');
    const result = solve({
      type: 'SolveLinearRelation',
      relation: given as Semantic.types.NumericRelation,
      variable: Semantic.builders.identifier('x'),
    });
    // Each coloured step's first colour, in the order the steps are shown.
    const firstColours = (views: readonly StepView[], depth = 0): string[] =>
      views.flatMap((view) => [
        ...(view.colours.size > 0
          ? [
              `${'  '.repeat(depth)}${view.num} ${[...view.colours.values()][0]}`,
            ]
          : []),
        ...firstColours(view.substeps, depth + 1),
      ]);

    expect(firstColours(buildSolution(given, result.steps).steps))
      .toMatchInlineSnapshot(`
        [
          "1 var(--link-a)",
          "  1.1 var(--link-b)",
          "  1.2 var(--link-c)",
          "  1.3 var(--link-a)",
          "  1.4 var(--link-b)",
          "  2.1 var(--link-c)",
          "    2.2.1 var(--link-b)",
          "      2.2.1.1 var(--link-c)",
          "      2.2.1.2 var(--link-a)",
          "    2.2.2 var(--link-c)",
          "  2.3 var(--link-a)",
          "    2.4.1 var(--link-c)",
          "      2.4.1.1 var(--link-a)",
          "      2.4.1.2 var(--link-b)",
          "    2.4.2 var(--link-a)",
          "      2.4.2.1 var(--link-b)",
          "      2.4.2.2 var(--link-c)",
          "      2.4.2.3 var(--link-a)",
          "  3.1 var(--link-c)",
          "    3.2.1 var(--link-b)",
          "    3.2.2 var(--link-c)",
        ]
      `);
  });

  test('only steps that are one operation get link colours', () => {
    const given = parse('5(x − 2) = 3x + 4');
    const result = solve({
      type: 'SolveLinearRelation',
      relation: given as Semantic.types.NumericRelation,
      variable: Semantic.builders.identifier('x'),
    });
    const coloured = (views: readonly StepView[], depth = 0): string[] =>
      views.flatMap((view) => [
        `${'  '.repeat(depth)}${view.num} ${view.step.kind}: ${view.colours.size > 0}`,
        ...coloured(view.substeps, depth + 1),
      ]);
    const lines = coloured(buildSolution(given, result.steps).steps);

    // Distributing and collecting like terms are coloured, though they have
    // substeps; strategy steps like moving terms aren't, but their own
    // substeps are.
    expect(lines).toContain('1 distribute: true');
    expect(lines).toContain('2 move-terms-to-one-side: false');
    expect(lines).toContain('  2.1 do-same-operation-to-both-sides: true');
    expect(lines).toContain('3 isolate-variable: false');
    expect(
      lines.filter((line) => line.includes('collect-like-terms')),
    ).not.toEqual([]);
    for (const line of lines.filter((line) =>
      line.includes('collect-like-terms'),
    )) {
      expect(line).toMatch(/: true$/);
    }
  });

  test('differentiating each term gives the d/dx’s a colour of their own', () => {
    const given = Editor.parse(Tex.parse('f(x) = x^3 − 4x^2 + 5'), {
      functions: ['f'],
    }) as Semantic.types.Eq;
    const result = solve({
      type: 'Differentiate',
      relation: given,
      variable: Semantic.builders.identifier('x'),
    });
    const find = (views: readonly StepView[]): StepView | undefined =>
      views
        .flatMap((view) => [view, ...view.substeps])
        .find((view) => view.step.kind === Solver.StepKind.SumRule);
    const view = find(buildSolution(given, result.steps).steps);
    if (!view) {
      throw new Error('no sum rule step');
    }
    const { before, after } = view.step;
    const colour = (node: Semantic.types.Node): string | undefined =>
      view.colours.get(node.id);
    const terms = Semantic.util
      .getTerms(after)
      .map((term) => (term.type === 'Neg' ? term.arg : term));

    // The d/dx before and each term's d/dx share a colour, which no term has.
    expect(colour(before)).toEqual('var(--link-d)');
    expect(terms.map(colour)).toEqual(terms.map(() => 'var(--link-d)'));
    // Each term keeps its own colour inside its d/dx.
    const inner = terms.map((term) =>
      colour((term as Semantic.types.Diff).arg),
    );
    expect(new Set(inner).size).toEqual(3);
    expect(inner).not.toContain('var(--link-d)');
  });

  test('keeps a rule’s reminder, which shows the rule in place of its line', () => {
    const given = Editor.parse(Tex.parse('y = \\frac{x}{x + 1}'));
    const result = solve({
      type: 'Differentiate',
      relation: given as Semantic.types.Eq,
      variable: Semantic.builders.identifier('x'),
    });
    const views = buildSolution(given, result.steps).steps;

    expect(views[1].substeps.map((view) => view.step.kind)).toEqual([
      Solver.StepKind.RecallFact,
      Solver.StepKind.IdentifyFunctions,
      Solver.StepKind.SubstituteIntoFact,
      Solver.StepKind.Differentiate,
      Solver.StepKind.Differentiate,
      Solver.StepKind.SimplifyExpression,
    ]);
    const recall = views[1].substeps[0];
    expect(printLine(shownLine(views[1].substeps[1]))).toMatchInlineSnapshot(
      `"f\\left(x\\right)=x, g\\left(x\\right)=x+1"`,
    );
    expect(printLine(shownLine(recall))).toMatchInlineSnapshot(
      `"\\frac{d}{dx}\\left(\\frac{f\\left(x\\right)}{g\\left(x\\right)}\\right)=\\frac{f′\\left(x\\right)g\\left(x\\right)-f\\left(x\\right)g′\\left(x\\right)}{\\left(g\\left(x\\right)\\right)^{2}}"`,
    );
  });

  test('skips steps whose line prints the same before and after', () => {
    const given = parse('3x − y = 6, x + 2y = −1');
    const result = solve({
      type: 'SolveSystemOfEquations',
      equations: given as Semantic.types.Sequence,
    });
    const all = (steps: readonly StepView[]): StepView[] =>
      steps.flatMap((view) => [view, ...all(view.substeps)]);

    // The solver computes the coefficients of `3x + 0` without changing it.
    for (const view of all(buildSolution(given, result.steps).steps)) {
      expect(printLine(view.before)).not.toEqual(printLine(view.after));
    }
  });

  test('an expression is simplified one whole expression at a time', () => {
    const given = parse('2(x + 3) − x');
    const result = solve({
      type: 'SimplifyExpression',
      expression: given,
    });

    expect(outline(buildSolution(given, result.steps).steps))
      .toMatchInlineSnapshot(`
        [
          "1 distribute: 2\\left(x+3\\right)-x -> 2x+6-x",
          "  1.1 multiply-each-term: 2\\left(x+3\\right)-x -> 2x+\\left(2\\right)\\left(3\\right)-x",
          "  1.2 multiply-monomials: 2x+\\left(2\\right)\\left(3\\right)-x -> 2x+6-x",
          "2 collect-like-terms: 2x+6-x -> x+6",
          "  2.1 reorder-like-terms: 2x+6-x -> 2x-x+6",
          "  2.2 write-coefficients: 2x-x+6 -> 2x-1x+6",
          "  2.3 factor-variable-part-of-like-terms: 2x-1x+6 -> \\left(2-1\\right)x+6",
          "  2.4 compute-new-coefficients: \\left(2-1\\right)x+6 -> 1x+6",
          "  2.5 simplify-terms: 1x+6 -> x+6",
        ]
      `);
  });
});

describe('toggleStep', () => {
  test('expands and collapses a step', () => {
    const open = toggleStep(new Set(), '1');
    expect([...open]).toEqual(['1']);
    expect([...toggleStep(open, '1')]).toEqual([]);
  });

  test('expanding a step collapses its siblings and their substeps', () => {
    const open = new Set(['1', '1.2', '1.2.1', '2']);
    expect([...toggleStep(open, '1.1')].sort()).toEqual(['1', '1.1', '2']);
  });

  test('expanding a top-level step collapses the others', () => {
    const open = new Set(['1', '1.2']);
    expect([...toggleStep(open, '2')]).toEqual(['2']);
  });

  test('collapsing a step collapses its substeps', () => {
    const open = new Set(['1', '1.2', '1.2.1', '10']);
    expect([...toggleStep(open, '1')]).toEqual(['10']);
  });
});

describe('focusedStep', () => {
  test('is the deepest expanded step that is showing', () => {
    expect(focusedStep(new Set(['1', '1.2', '1.2.1']))).toBe('1.2.1');
  });

  test('skips a step whose parent is collapsed', () => {
    expect(focusedStep(new Set(['1', '2.1']))).toBe('1');
  });

  test('is null when nothing is expanded', () => {
    expect(focusedStep(new Set())).toBeNull();
  });
});
