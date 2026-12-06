import { builders, types } from '@math-blocks/semantic';

import { parse, print } from '../../test-util';
import { NumberOfSolutions, SectionKind, DraftStep } from '../../types';

import { solveSystem } from '../solve-system';

const parseEqn = (input: string): types.Eq => {
  return parse(input) as types.Eq;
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

describe('solveSystem', () => {
  it('3x - y = 6, x + 2y = -1', () => {
    const eqn1 = parseEqn('3x - y = 6');
    const eqn2 = parseEqn('x + 2y = -1');
    const result = solveSystem(builders.sequence([eqn1, eqn2]))!;

    expect(result.numberOfSolutions).toEqual(NumberOfSolutions.One);
    expect(printSteps(result)).toMatchInlineSnapshot(`
      [
        "3x-y=6, x+2y=-1",
        "3x-y=6 => x=2+\\frac{y}{3}",
        "x+2y=-1 => (2+\\frac{y}{3})+2y=-1",
        "(2+\\frac{y}{3})+2y=-1 => y=-\\frac{9}{7}",
        "x=2+\\frac{y}{3} => x=2+\\frac{-\\frac{9}{7}}{3}",
        "x=2+\\frac{-\\frac{9}{7}}{3} => x=\\frac{11}{7}",
        "x=\\frac{11}{7}, y=-\\frac{9}{7}",
      ]
    `);
  });

  it('marks where each equation, and substituting back, starts', () => {
    const eqn1 = parseEqn('3x - y = 6');
    const eqn2 = parseEqn('x + 2y = -1');
    const result = solveSystem(builders.sequence([eqn1, eqn2]))!;

    const sections = result.substeps.map((step) =>
      step.section
        ? [
            step.section.kind,
            'variable' in step.section ? step.section.variable.name : null,
            print(step.before),
          ]
        : null,
    );
    expect(sections).toEqual([
      [SectionKind.SolveFor, 'x', '3x-y=6'],
      [SectionKind.SolveFor, 'y', 'x+2y=-1'],
      null,
      [SectionKind.SubstituteBack, 'y', 'x=2+\\frac{y}{3}'],
      null,
    ]);
  });

  it('says which equations each step reads', () => {
    const eqn1 = parseEqn('3x - y = 6');
    const eqn2 = parseEqn('x + 2y = -1');
    const result = solveSystem(builders.sequence([eqn1, eqn2]))!;

    expect(result.substeps.map((step) => step.inputs)).toEqual([
      // Solve the first equation for x.
      [{ kind: 'given', index: 0 }],
      // Substitute step 0's x = 2 + y/3 into the second equation.
      [
        { kind: 'given', index: 1 },
        { kind: 'step', index: 0 },
      ],
      // Solve the line above for y.
      [{ kind: 'step', index: 1 }],
      // Substitute step 2's y = -9/7 into step 0's x = 2 + y/3.
      [
        { kind: 'step', index: 0 },
        { kind: 'step', index: 2 },
      ],
      // Simplify the line above.
      [{ kind: 'step', index: 3 }],
    ]);
  });

  it('3u - v = 6, u + 2v = -1 (different identifiers)', () => {
    const eqn1 = parseEqn('3u - v = 6');
    const eqn2 = parseEqn('u + 2v = -1');
    const result = solveSystem(builders.sequence([eqn1, eqn2]))!;

    expect(result.numberOfSolutions).toEqual(NumberOfSolutions.One);
    expect(printSteps(result)).toMatchInlineSnapshot(`
      [
        "3u-v=6, u+2v=-1",
        "3u-v=6 => u=2+\\frac{v}{3}",
        "u+2v=-1 => (2+\\frac{v}{3})+2v=-1",
        "(2+\\frac{v}{3})+2v=-1 => v=-\\frac{9}{7}",
        "u=2+\\frac{v}{3} => u=2+\\frac{-\\frac{9}{7}}{3}",
        "u=2+\\frac{-\\frac{9}{7}}{3} => u=\\frac{11}{7}",
        "u=\\frac{11}{7}, v=-\\frac{9}{7}",
      ]
    `);
  });

  it('6 = 3x - y, -1 = x + 2y (lhs and rhs of equations is swapped)', () => {
    const eqn1 = parseEqn('6 = 3x - y');
    const eqn2 = parseEqn('-1 = x + 2y');
    const result = solveSystem(builders.sequence([eqn1, eqn2]))!;

    expect(result.numberOfSolutions).toEqual(NumberOfSolutions.One);
    expect(printSteps(result)).toMatchInlineSnapshot(`
      [
        "6=3x-y, -1=x+2y",
        "6=3x-y => 2+\\frac{y}{3}=x",
        "-1=x+2y => -1=(2+\\frac{y}{3})+2y",
        "-1=(2+\\frac{y}{3})+2y => -\\frac{9}{7}=y",
        "2+\\frac{y}{3}=x => 2+\\frac{-\\frac{9}{7}}{3}=x",
        "2+\\frac{-\\frac{9}{7}}{3}=x => \\frac{11}{7}=x",
        "\\frac{11}{7}=x, -\\frac{9}{7}=y",
      ]
    `);
  });

  it('y = 2x + 4, y = 2x - 2 (parallel lines)', () => {
    const eqn1 = parseEqn('y = 2x + 4');
    const eqn2 = parseEqn('y = 2x - 2');
    const result = solveSystem(builders.sequence([eqn1, eqn2]))!;

    expect(result.numberOfSolutions).toEqual(NumberOfSolutions.None);
    expect(printSteps(result)).toMatchInlineSnapshot(`
      [
        "y=2x+4, y=2x-2",
        "y=2x+4 => \\frac{y}{2}-2=x",
        "y=2x-2 => y=2(\\frac{y}{2}-2)-2",
        "y=2(\\frac{y}{2}-2)-2 => 0=-6",
        "\\frac{y}{2}-2=x => \\frac{y}{2}-2=x",
        "0=-6, \\frac{y}{2}-2=x",
      ]
    `);
  });

  it('y = -2x + 1, 2x + y = 1 (same line)', () => {
    const eqn1 = parseEqn('y = -2x + 1');
    const eqn2 = parseEqn('2x + y = 1');
    const result = solveSystem(builders.sequence([eqn1, eqn2]))!;

    expect(result.numberOfSolutions).toEqual(NumberOfSolutions.Infinite);
    expect(printSteps(result)).toMatchInlineSnapshot(`
      [
        "y=-2x+1, 2x+y=1",
        "y=-2x+1 => -\\frac{y}{2}+\\frac{1}{2}=x",
        "2x+y=1 => 2(-\\frac{y}{2}+\\frac{1}{2})+y=1",
        "2(-\\frac{y}{2}+\\frac{1}{2})+y=1 => 1=1",
        "-\\frac{y}{2}+\\frac{1}{2}=x => -\\frac{y}{2}+\\frac{1}{2}=x",
        "1=1, -\\frac{y}{2}+\\frac{1}{2}=x",
      ]
    `);
  });

  describe('bail-out cases', () => {
    it('should not try to solve quadratic equations', () => {
      const eqn1 = parseEqn('x^2 + y = 6');
      const eqn2 = parseEqn('x + 2y = -1');
      const result = solveSystem(builders.sequence([eqn1, eqn2]));

      expect(result).toBeUndefined();
    });

    it('should not try to solve rational equations', () => {
      const eqn1 = parseEqn('\\frac{3}{x} - y = 6');
      const eqn2 = parseEqn('x + 2y = -1');
      const result = solveSystem(builders.sequence([eqn1, eqn2]));

      expect(result).toBeUndefined();
    });

    it('should not try to solve systems of equations with more than two variables', () => {
      const eqn1 = parseEqn('3x - y = 6');
      const eqn2 = parseEqn('x + 2y + z = -1');
      const result = solveSystem(builders.sequence([eqn1, eqn2]));

      expect(result).toBeUndefined();
    });

    it('should not try to solve systems with more than two equations', () => {
      const eqn1 = parseEqn('3x - y = 6');
      const eqn2 = parseEqn('x + 2y = -1');
      const eqn3 = parseEqn('z = 0');
      const result = solveSystem(builders.sequence([eqn1, eqn2, eqn3]));

      expect(result).toBeUndefined();
    });

    it("should return if the sequence doesn't contain equations", () => {
      const expr1 = parse('3x - y');
      const expr2 = parse('x + 2y');
      const result = solveSystem(builders.sequence([expr1, expr2]));

      expect(result).toBeUndefined();
    });
  });
});
