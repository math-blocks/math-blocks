import { types, builders } from '@math-blocks/semantic';

import { parse, print } from '../../test-util';
import {
  NumberOfSolutions,
  SectionKind,
  StepKind,
  type DraftStep,
} from '../../types';

import { solveQuadratic } from '../solve-quadratic';

const parseNumRel = (input: string): types.NumericRelation => {
  return parse(input) as types.NumericRelation;
};

const printSteps = (result: DraftStep): string[] => {
  return [
    print(result.before),
    ...result.substeps.map((step) => {
      const before = print(step.before);
      const after = print(step.after);
      return `${before} => ${after}`;
    }),
    print(result.after),
  ];
};

const transform = (
  node: types.NumericRelation,
  ident: types.Identifier,
): DraftStep => {
  const result = solveQuadratic(node, ident);
  if (!result) {
    throw new Error('no step returned');
  }
  return result;
};

describe('solveQuadtratic', () => {
  it('x^2 + 5x + 6 = 0', () => {
    const before = parseNumRel('x^2 + 5x + 6 = 0');
    const ident = builders.identifier('x');
    const result = transform(before, ident);

    expect(result.kind).toEqual(StepKind.SolveQuadratic);
    expect(printSteps(result)).toMatchInlineSnapshot(`
      [
        "x^{2}+5x+6=0",
        "x^{2}+5x+6 => (x+2)(x+3)",
        "(x+2)(x+3)=0 => x+2=0, x+3=0",
        "x+2=0 => x=-2",
        "x+3=0 => x=-3",
        "x=-2, x=-3",
      ]
    `);
  });

  it('marks factoring, splitting, and solving each case as sections', () => {
    const result = transform(
      parseNumRel('x^2 + 5x + 6 = 0'),
      builders.identifier('x'),
    );

    expect(
      result.substeps.map((step) => [
        step.section?.kind,
        step.section && 'variable' in step.section
          ? step.section.variable.name
          : null,
      ]),
    ).toEqual([
      [SectionKind.Factor, null],
      [SectionKind.SplitIntoCases, null],
      [SectionKind.SolveFor, 'x'],
      [SectionKind.SolveFor, 'x'],
    ]);
  });

  it('t^2 + 5t + 6 > 0', () => {
    const before = parseNumRel('t^2 + 5t + 6 > 0');
    const ident = builders.identifier('t');
    const result = transform(before, ident);

    expect(result.kind).toEqual(StepKind.SolveQuadratic);
    expect(printSteps(result)).toMatchInlineSnapshot(`
      [
        "t^{2}+5t+6\\gt0",
        "t^{2}+5t+6 => (t+2)(t+3)",
        "(t+2)(t+3)=0 => t+2\\gt0, t+3\\gt0",
        "t+2\\gt0 => t\\gt-2",
        "t+3\\gt0 => t\\gt-3",
        "t\\gt-2, t\\gt-3",
      ]
    `);
  });

  it('-3x^2 + 11x + 4 < 0', () => {
    const before = parseNumRel('-3x^2 + 11x + 4 < 0');
    const ident = builders.identifier('x');
    const result = transform(before, ident);

    // TODO: '(-3x-1)(x-4)=0' should be '(-3x-1)(x-4)\\lt0'
    expect(result.kind).toEqual(StepKind.SolveQuadratic);
    expect(printSteps(result)).toMatchInlineSnapshot(`
      [
        "-3x^{2}+11x+4\\lt0",
        "-3x^{2}+11x+4 => (-3x-1)(x-4)",
        "(-3x-1)(x-4)=0 => -3x-1\\lt0, x-4\\lt0",
        "-3x-1\\lt0 => x\\gt-\\frac{1}{3}",
        "x-4\\lt0 => x\\lt4",
        "x\\gt-\\frac{1}{3}, x\\lt4",
      ]
    `);
  });

  describe('taking square roots', () => {
    const solve = (input: string): DraftStep =>
      transform(parseNumRel(input), builders.identifier('x'));

    it('x^2 = 4', () => {
      const result = solve('x^2 = 4');

      expect(result.kind).toEqual(StepKind.SolveQuadratic);
      expect(printSteps(result)).toMatchInlineSnapshot(`
        [
          "x^{2}=4",
          "x^{2}=4 => x=\\pm\\sqrt{4}",
          "x=\\pm\\sqrt{4} => x=\\pm2",
          "x=\\pm2 => x=2, x=-2",
          "x=2, x=-2",
        ]
      `);
      expect(result.substeps.map((step) => step.kind)).toEqual([
        StepKind.TakeSquareRootOfBothSides,
        StepKind.SimplifyRightHandSide,
        StepKind.SplitPlusMinus,
      ]);
    });

    it('x^2 = 7', () => {
      expect(printSteps(solve('x^2 = 7'))).toMatchInlineSnapshot(`
        [
          "x^{2}=7",
          "x^{2}=7 => x=\\pm\\sqrt{7}",
          "x=\\pm\\sqrt{7} => x=\\sqrt{7}, x=-\\sqrt{7}",
          "x=\\sqrt{7}, x=-\\sqrt{7}",
        ]
      `);
    });

    it('3x^2 - 12 = 0 isolates the square first', () => {
      const result = solve('3x^2 - 12 = 0');

      expect(printSteps(result)).toMatchInlineSnapshot(`
        [
          "3x^{2}-12=0",
          "3x^{2}-12=0 => x^{2}=4",
          "x^{2}=4 => x=\\pm\\sqrt{4}",
          "x=\\pm\\sqrt{4} => x=\\pm2",
          "x=\\pm2 => x=2, x=-2",
          "x=2, x=-2",
        ]
      `);
      expect(result.substeps[0].kind).toEqual(StepKind.IsolateSquare);
    });

    it('(x - 1)^2 = 4', () => {
      expect(printSteps(solve('(x - 1)^2 = 4'))).toMatchInlineSnapshot(`
        [
          "(x-1)^{2}=4",
          "(x-1)^{2}=4 => x-1=\\pm\\sqrt{4}",
          "x-1=\\pm\\sqrt{4} => x-1=\\pm2",
          "x-1=\\pm2 => x-1=2, x-1=-2",
          "x-1=2 => x=3",
          "x-1=-2 => x=-1",
          "x=3, x=-1",
        ]
      `);
    });

    it('(x - 1)^2 = 7', () => {
      expect(printSteps(solve('(x - 1)^2 = 7'))).toMatchInlineSnapshot(`
        [
          "(x-1)^{2}=7",
          "(x-1)^{2}=7 => x-1=\\pm\\sqrt{7}",
          "x-1=\\pm\\sqrt{7} => x-1=\\sqrt{7}, x-1=-\\sqrt{7}",
          "x-1=\\sqrt{7} => x=\\sqrt{7}+1",
          "x-1=-\\sqrt{7} => x=-\\sqrt{7}+1",
          "x=\\sqrt{7}+1, x=-\\sqrt{7}+1",
        ]
      `);
    });

    it('4 = x^2 keeps the variable on the right', () => {
      expect(printSteps(solve('4 = x^2'))).toMatchInlineSnapshot(`
        [
          "4=x^{2}",
          "4=x^{2} => \\pm\\sqrt{4}=x",
          "\\pm\\sqrt{4}=x => \\pm2=x",
          "\\pm2=x => 2=x, -2=x",
          "2=x, -2=x",
        ]
      `);
    });

    it('x^2 = 0 has one solution', () => {
      expect(printSteps(solve('x^2 = 0'))).toMatchInlineSnapshot(`
        [
          "x^{2}=0",
          "x^{2}=0 => x=0",
          "x=0",
        ]
      `);
    });

    it('x^2 = 1 - 1 simplifies the zero', () => {
      expect(printSteps(solve('x^2 = 1 - 1'))).toMatchInlineSnapshot(`
        [
          "x^{2}=1-1",
          "x^{2}=1-1 => x=1-1",
          "x=1-1 => x=0",
          "x=0",
        ]
      `);
    });

    it('(x - 1)^2 = 0 has one solution', () => {
      expect(printSteps(solve('(x - 1)^2 = 0'))).toMatchInlineSnapshot(`
        [
          "(x-1)^{2}=0",
          "(x-1)^{2}=0 => x-1=0",
          "x-1=0 => x=1",
          "x=1",
        ]
      `);
    });

    it('x^2 = -4 has no real solutions', () => {
      const result = solve('x^2 = -4');

      expect(result).toMatchObject({
        kind: StepKind.SolveQuadratic,
        numberOfSolutions: NumberOfSolutions.None,
      });
      expect(printSteps(result)).toMatchInlineSnapshot(`
        [
          "x^{2}=-4",
          "x^{2}=-4",
        ]
      `);
    });

    it('3x^2 + 12 = 0 has no real solutions', () => {
      const result = solve('3x^2 + 12 = 0');

      expect(result).toMatchObject({
        numberOfSolutions: NumberOfSolutions.None,
      });
      expect(printSteps(result)).toMatchInlineSnapshot(`
        [
          "3x^{2}+12=0",
          "3x^{2}+12=0 => x^{2}=-4",
          "x^{2}=-4",
        ]
      `);
    });

    it('marks isolating, taking the root, splitting and solving as sections', () => {
      const result = solve('2(x - 1)^{2} - 8 = 0');

      expect(result.substeps.map((step) => step.section?.kind)).toEqual([
        SectionKind.IsolateSquare,
        SectionKind.TakeSquareRoot,
        undefined,
        SectionKind.SplitIntoCases,
        SectionKind.SolveFor,
        SectionKind.SolveFor,
      ]);
    });

    it('still factors a quadratic that can be factored', () => {
      expect(solve('x^2 + 5x + 6 = 0').substeps[0].section?.kind).toEqual(
        SectionKind.Factor,
      );
    });

    it.each([
      'x^2 + x = 6',
      'x^2 = x',
      'x^2 + (x + 1)^2 = 4',
      'x^2 > 4',
      // The square can't be isolated.
      '\\frac{1}{x^2} = 4',
      // The square is equal to a number that isn't rational.
      'x^2 = \\sqrt{2}',
      // The square's base isn't linear.
      '(\\frac{1}{x})^2 = 4',
    ])("doesn't take square roots of %s", (input) => {
      expect(
        solveQuadratic(parseNumRel(input), builders.identifier('x')),
      ).toBeUndefined();
    });
  });

  describe('bail-out cases', () => {
    it('5x = 0', () => {
      const node = parseNumRel('5x = 0');
      const ident = builders.identifier('x');

      const result = solveQuadratic(node, ident);

      expect(result).toBeUndefined();
    });

    // TODO: handle this case
    it('x^2 - 5x = 6', () => {
      const node = parseNumRel('x^2 - 5x = 6');
      const ident = builders.identifier('x');

      const result = solveQuadratic(node, ident);

      expect(result).toBeUndefined();
    });

    // TODO: handle this case
    it('x^2 - 5x = 0', () => {
      const node = parseNumRel('x^2 - 5x = 0');
      const ident = builders.identifier('x');

      const result = solveQuadratic(node, ident);

      expect(result).toBeUndefined();
    });
  });
});
