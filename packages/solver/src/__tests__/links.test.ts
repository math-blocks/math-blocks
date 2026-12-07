import * as Semantic from '@math-blocks/semantic';

import { simplify, solveLinear, solveProblem } from '../index';
import { composeLinks, diffLinks, finishStep, groupLinks } from '../links';
import { checkLinks, parse, print, printLinks, solved } from '../test-util';
import { StepKind } from '../types';
import type { DraftStep, NodeLink, Problem, Step } from '../types';

const { builders } = Semantic;

const printLink = (
  [oldId, newId]: NodeLink,
  nodes: readonly Semantic.types.Node[],
): string => {
  const find = (id: number | undefined): string => {
    if (id === undefined) {
      return '_';
    }
    for (const root of nodes) {
      let found: Semantic.types.Node | undefined;
      Semantic.util.traverse(root, {
        exit: (node) => {
          if (node.id === id) {
            found = node;
          }
        },
      });
      if (found) {
        return print(found);
      }
    }
    return `#${id}`;
  };
  return `[${find(oldId)}, ${find(newId)}]`;
};

const leaf = (before: Semantic.types.Node, after: Semantic.types.Node): Step =>
  finishStep({
    kind: StepKind.SimplifyExpression,
    message: 'simplify expression',
    before,
    after,
    substeps: [],
  });

describe('diffLinks', () => {
  it('links a rewritten node to what it became', () => {
    const six = builders.number('6');
    const four = builders.number('4');
    const x = builders.identifier('x');
    const before = builders.add([x, six, four]);
    const ten = builders.number('10');
    const after = builders.add([x, ten]);

    expect(
      diffLinks(before, after).map((link) => printLink(link, [before, after])),
    ).toEqual(['[6, 10]', '[4, 10]']);
  });

  it("doesn't link a sum rebuilt around unchanged terms", () => {
    const ten = builders.number('10');
    const six = builders.neg(builders.number('6'), true);
    const after = builders.add([ten, six]);

    expect(
      diffLinks(ten, after).map((link) => printLink(link, [ten, after])),
    ).toEqual(['[_, -6]']);
  });

  it('links a subtracted term to the negative term it becomes', () => {
    // 10 − 6 -> 10 + −6: the subtracted 6 is linked to the −6 it becomes.
    const ten = builders.number('10');
    const minusSix = builders.neg(builders.number('6'), true);
    const negSix = builders.neg(builders.number('6'), false);
    const before = builders.add([ten, minusSix]);
    const after = builders.add([ten, negSix]);

    expect(diffLinks(before, after)).toEqual([[minusSix.id, negSix.id]]);
  });

  it('links a removed node to nothing', () => {
    const x = builders.mul([builders.number('3'), builders.identifier('x')]);
    const zero = builders.number('0');
    const before = builders.add([x, zero]);

    expect(
      diffLinks(before, x).map((link) => printLink(link, [before, x])),
    ).toEqual(['[0, _]']);
  });

  it('links a moved node to itself', () => {
    const a = builders.identifier('a');
    const b = builders.identifier('b');
    const c = builders.identifier('c');
    const before = builders.add([a, b, c]);
    const after = builders.add([a, c, b]);

    expect(diffLinks(before, after)).toEqual([[b.id, b.id]]);
  });

  it('links a node that changed in place but kept its parts', () => {
    const six = builders.number('6');
    const before = builders.neg(six, true);
    const after = builders.neg(six, false);

    expect(diffLinks(before, after)).toEqual([[before.id, after.id]]);
  });

  it('links a re-created node to the node it copies', () => {
    const before = builders.number('2');
    const after = builders.number('2');

    expect(diffLinks(before, after)).toEqual([[before.id, after.id]]);
  });
});

describe('composeLinks', () => {
  it('follows a node through each substep', () => {
    const x = builders.identifier('x');
    const ten = builders.number('10');
    const six = builders.number('6');
    const t0 = builders.add([x, ten, builders.neg(six, true)]);
    const four = builders.number('4');
    const t1 = builders.add([x, four]);
    const two = builders.number('2');
    const t2 = builders.add([x, builders.mul([two, two])]);
    const substeps = [leaf(t0, t1), leaf(t1, t2)];

    expect(
      composeLinks(t0, t2, substeps).map((link) => printLink(link, [t0, t2])),
    ).toEqual(['[10, 2\\cdot2]', '[-6, 2\\cdot2]']);
  });

  it('drops a node that was added and then removed', () => {
    const x = builders.identifier('x');
    const zero = builders.number('0');
    const t1 = builders.add([x, zero]);
    const substeps = [leaf(x, t1), leaf(t1, x)];

    expect(composeLinks(x, x, substeps)).toEqual([]);
  });

  it("doesn't list a node as removed when its parts became something", () => {
    const a = builders.identifier('a');
    const b = builders.identifier('b');
    const t0 = builders.add([a, b]);
    const c = builders.identifier('c');
    const substeps = [
      finishStep({
        kind: StepKind.SimplifyExpression,
        message: 'simplify expression',
        before: t0,
        after: c,
        substeps: [],
        links: [
          [a.id, c.id],
          [b.id, c.id],
        ],
      }),
    ];

    expect(composeLinks(t0, c, substeps)).toEqual([
      [a.id, c.id],
      [b.id, c.id],
    ]);
  });

  it('lists a node of before that ends up nowhere as removed', () => {
    const x = builders.identifier('x');
    const zero = builders.number('0');
    const t0 = builders.add([x, zero]);
    const substeps = [leaf(t0, x)];

    expect(composeLinks(t0, x, substeps)).toEqual([[zero.id, undefined]]);
  });
});

describe('finishStep', () => {
  it('keeps links that a draft sets itself', () => {
    const before = builders.number('1');
    const after = builders.number('2');
    const draft: DraftStep = {
      kind: StepKind.SimplifyExpression,
      message: 'simplify expression',
      before,
      after,
      substeps: [],
      links: [[undefined, after.id]],
    };

    expect(finishStep(draft).links).toEqual([[undefined, after.id]]);
  });
});

describe('groupLinks', () => {
  it('puts links that share a node in one group', () => {
    const a = builders.identifier('a');
    const b = builders.identifier('b');
    const c = builders.identifier('c');
    const d = builders.identifier('d');
    const before = builders.add([a, b, d]);
    const after = builders.add([c, d]);

    expect(
      groupLinks({
        before,
        after,
        links: [
          [a.id, c.id],
          [b.id, c.id],
        ],
      }),
    ).toEqual([{ before: [a.id, b.id], after: [c.id] }]);
  });

  it('joins a link inside another link to its group', () => {
    const x = builders.identifier('x');
    const one = builders.number('1');
    const inner = builders.add([x, one]);
    const two = builders.number('2');
    const before = builders.mul([two, inner]);
    const copy = builders.add([x, one]);
    const after = builders.mul([builders.number('3'), copy]);

    expect(
      groupLinks({
        before,
        after,
        links: [
          [inner.id, copy.id],
          [x.id, x.id],
        ],
      }),
    ).toEqual([{ before: [inner.id, x.id], after: [copy.id, x.id] }]);
  });

  it('orders groups by where they are in after', () => {
    const a = builders.identifier('a');
    const b = builders.identifier('b');
    const before = builders.add([a, b]);
    const after = builders.add([b, a]);

    expect(
      groupLinks({
        before,
        after,
        links: [
          [a.id, a.id],
          [b.id, b.id],
        ],
      }),
    ).toEqual([
      { before: [b.id], after: [b.id] },
      { before: [a.id], after: [a.id] },
    ]);
  });
});

describe('links in solutions', () => {
  it('links the parts of each step that change', () => {
    const step = solved(simplify(parse('6+4+x')));

    expect(printLinks(step)).toEqual(['6, 4 -> 10']);
  });

  it('composes the links of a parent step from its substeps', () => {
    const relation = parse('2x+6=10') as Semantic.types.NumericRelation;
    const step = solved(solveLinear(relation, builders.identifier('x')));

    expect(printLinks(step)).toMatchInlineSnapshot(`
      [
        "10, value 6, value 2 -> 2",
        "2 -> -",
        "6 -> -",
      ]
    `);
  });

  it('links each group of like terms to the term it becomes', () => {
    const step = solved(simplify(parse('2+\\frac{y}{3}+2y')));

    expect(print(step.after)).toMatchInlineSnapshot(`"2+\\frac{7y}{3}"`);
    expect(printLinks(step)).toMatchInlineSnapshot(`
      [
        "\\frac{y}{3}, 2y -> \\frac{7y}{3}",
      ]
    `);
  });

  it('links each coefficient on its own when factoring out the variable part', () => {
    const find = (step: Step): Step | undefined =>
      step.kind === StepKind.FactorVariablePartOfLikeTerms
        ? step
        : step.substeps.map(find).find(Boolean);
    const factor = find(solved(simplify(parse('3x-y+y'))))!;

    expect(print(factor.before)).toMatchInlineSnapshot(`"3x-1y+1y"`);
    expect(print(factor.after)).toMatchInlineSnapshot(`"3x+(-1+1)y"`);
    expect(printLinks(factor)).toMatchInlineSnapshot(`
      [
        "1 -> -1",
        "1 -> 1",
        "y, y -> y",
      ]
    `);
  });

  it('links two groups of like terms separately', () => {
    const step = solved(simplify(parse('3x+2y+x+y')));

    expect(print(step.after)).toMatchInlineSnapshot(`"4x+3y"`);
    expect(printLinks(step)).toMatchInlineSnapshot(`
      [
        "3x, x -> 4x",
        "2y, y -> 3y",
      ]
    `);
  });

  it('links a distributed factor to each copy, and each term to itself', () => {
    // a(b+c) -> ab+ac: three groups, so three colours.
    const step = solved(simplify(parse('a(b+c)')));

    expect(print(step.after)).toMatchInlineSnapshot(`"ab+ac"`);
    expect(printLinks(step)).toMatchInlineSnapshot(`
      [
        "a -> a, a",
        "b -> b",
        "c -> c",
      ]
    `);
  });

  it('links the value added to both sides to each copy of it', () => {
    const relation = parse('2x+6=10') as Semantic.types.NumericRelation;
    const step = solved(solveLinear(relation, builders.identifier('x')));
    const move = step.substeps[0];
    const addToBothSides = move.substeps[0];

    expect(print(addToBothSides.after)).toMatchInlineSnapshot(`"2x+6-6=10-6"`);
    expect(printLinks(addToBothSides)).toMatchInlineSnapshot(`
      [
        "value 6 -> -6, -6",
      ]
    `);
  });

  it('links only the added terms, not the term already in the equation', () => {
    const relation = parse('3x-y=6') as Semantic.types.NumericRelation;
    const step = solved(solveLinear(relation, builders.identifier('x')));
    const addToBothSides = step.substeps[0].substeps[0];

    expect(print(addToBothSides.after)).toMatchInlineSnapshot(`"3x-y+y=6+y"`);
    expect(printLinks(addToBothSides)).toMatchInlineSnapshot(`
      [
        "value y -> y, y",
      ]
    `);
  });

  it('links a compound value to each whole copy of it', () => {
    const relation = parse('5x=2x+9') as Semantic.types.NumericRelation;
    const step = solved(solveLinear(relation, builders.identifier('x')));
    const subtract = step.substeps[0].substeps[0];

    // The copies are linked as wholes: the demo colours a node's children
    // with it, and only the value itself may sit outside the step's before.
    expect(print(subtract.after)).toMatchInlineSnapshot(`"5x-2x=2x-2x+9"`);
    expect(printLinks(subtract)).toMatchInlineSnapshot(`
      [
        "value 2x -> -2x, -2x",
      ]
    `);
  });

  it('composes the links of simplifying both sides', () => {
    const relation = parse(
      '\\frac{2x}{2}=\\frac{4}{2}',
    ) as Semantic.types.NumericRelation;
    const step = solved(solveLinear(relation, builders.identifier('x')));

    expect(print(step.after)).toMatchInlineSnapshot(`"x=2"`);
    expect(printLinks(step.substeps[0])).toMatchInlineSnapshot(`
      [
        "\\frac{4}{2} -> 2",
        "2 -> -",
        "2 -> -",
      ]
    `);
  });

  it('links the steps of factoring a quadratic', () => {
    const solution = solved(
      solveProblem({
        type: 'FactorPolynomial',
        expression: parse('x^2+5x+6') as Semantic.types.Add,
      }),
    );
    const [step] = solution.steps;

    expect(
      step.substeps.map(
        (substep) =>
          `${print(substep.after)}: ${printLinks(substep).join('; ')}`,
      ),
    ).toMatchInlineSnapshot(`
      [
        "x^{2}+3x+2x+6: 5x -> 3x, 2x",
        "x(x+3)+2x+6: x^{2}, 3x -> x(x+3)",
        "x(x+3)+2(x+3): 2x, 6 -> 2(x+3)",
        "(x+2)(x+3): x(x+3)+2(x+3) -> (x+2)(x+3)",
      ]
    `);
    expect(printLinks(step)).toMatchInlineSnapshot(`
      [
        "x^{2}, 5x, 6 -> (x+2)(x+3)",
      ]
    `);
  });

  it('links each factor to its own equation', () => {
    const solution = solved(
      solveProblem({
        type: 'SolveQuadraticEquation',
        relation: parse('x^2+5x+6=0') as Semantic.types.NumericRelation,
        variable: builders.identifier('x'),
      }),
    );
    const split = solution.steps[0].substeps.find(
      (substep) => substep.kind === StepKind.SplitFactoredEquation,
    )!;

    expect(print(split.after)).toMatchInlineSnapshot(`"x+2=0, x+3=0"`);
    expect(printLinks(split)).toMatchInlineSnapshot(`
      [
        "x+2 -> x+2",
        "0 -> 0, 0",
        "x+3 -> x+3",
      ]
    `);
  });

  it('links a substituted variable to the expression that replaces it', () => {
    const solution = solved(
      solveProblem({
        type: 'SolveSystemOfEquations',
        equations: builders.sequence([parse('3x-y=6'), parse('x+2y=-1')]),
      }),
    );
    const substitutions = solution.steps[0].substeps.filter(
      (substep) => substep.kind === StepKind.Substitute,
    );

    expect(
      substitutions.map(
        (substep) =>
          `${print(substep.after)}: ${printLinks(substep).join('; ')}`,
      ),
    ).toMatchInlineSnapshot(`
      [
        "(2+\\frac{y}{3})+2y=-1: x -> 2+\\frac{y}{3}",
        "x=2+\\frac{-\\frac{9}{7}}{3}: y -> -\\frac{9}{7}",
      ]
    `);
  });

  it.each<[string, Problem]>([
    [
      'simplify',
      { type: 'SimplifyExpression', expression: parse('2(x+3)-4x') },
    ],
    [
      'factor',
      {
        type: 'FactorPolynomial',
        expression: parse('x^2+5x+6') as Semantic.types.Add,
      },
    ],
    [
      'quadratic',
      {
        type: 'SolveQuadraticEquation',
        relation: parse('x^2+5x+6=0') as Semantic.types.NumericRelation,
        variable: builders.identifier('x'),
      },
    ],
    [
      'linear',
      {
        type: 'SolveLinearRelation',
        relation: parse('5(x-2)=3x+4') as Semantic.types.NumericRelation,
        variable: builders.identifier('x'),
      },
    ],
    [
      'system',
      {
        type: 'SolveSystemOfEquations',
        equations: builders.sequence([parse('3x-y=6'), parse('x+2y=-1')]),
      },
    ],
  ])('every link of a %s solution is in its step', (_, problem) => {
    const solution = solved(solveProblem(problem));

    for (const step of solution.steps) {
      expect(() => checkLinks(step)).not.toThrow();
    }
  });
});
