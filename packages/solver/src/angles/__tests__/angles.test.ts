import { builders } from '@math-blocks/semantic';

import { checkLinks, parse, print, printLinks, solved } from '../../test-util';
import { solveProblem } from '../../solve-problem';
import { StepKind } from '../../types';
import type { Problem, Solution, Step } from '../../types';

const solve = (problem: Problem): Solution => {
  const solution = solved(solveProblem(problem));
  solution.steps.forEach(checkLinks);
  return solution;
};

/** Each step and its substeps, indented, as `kind: before -> after`. */
const printTree = (steps: readonly Step[], depth = 0): string[] =>
  steps.flatMap((step) => [
    `${'  '.repeat(depth)}${step.kind}: ${print(step.before)} -> ${print(step.after)}`,
    ...printTree(step.substeps, depth + 1),
  ]);

const convert = (angle: string, to: 'degree' | 'radian'): Solution =>
  solve({ type: 'ConvertAngle', angle: parse(angle), to });

const coterminal = (angle: string): Solution =>
  solve({ type: 'FindCoterminalAngle', angle: parse(angle) });

const reference = (angle: string): Solution =>
  solve({ type: 'FindReferenceAngle', angle: parse(angle) });

describe('ConvertAngle', () => {
  it('multiplies degrees by π/180, then simplifies', () => {
    const solution = convert('150^\\circ', 'radian');

    expect(print(solution.answer)).toBe('\\frac{5\\pi}{6}');
    expect(printTree(solution.steps)).toMatchInlineSnapshot(`
      [
        "convert-degrees-to-radians: 150^{\\circ} -> \\frac{5\\pi}{6}",
        "  multiply-by-conversion-factor: 150^{\\circ} -> 150*\\frac{\\pi}{180}",
        "  simplify-expression: 150*\\frac{\\pi}{180} -> \\frac{5\\pi}{6}",
        "    multiply-fractions: 150*\\frac{\\pi}{180} -> \\frac{150\\pi}{180}",
        "    reduce-fraction: \\frac{150\\pi}{180} -> \\frac{5\\pi}{6}",
      ]
    `);
  });

  it('keeps the number of degrees, and adds the conversion factor', () => {
    const [step] = convert('150^\\circ', 'radian').steps;

    expect(printLinks(step.substeps[0])).toMatchInlineSnapshot(`
      [
        "+ -> \\frac{\\pi}{180}",
      ]
    `);
  });

  it('multiplies radians by 180/π, then simplifies', () => {
    const solution = convert('\\frac{7\\pi}{4}', 'degree');

    expect(print(solution.answer)).toBe('315^{\\circ}');
    expect(printTree(solution.steps)).toMatchInlineSnapshot(`
      [
        "convert-radians-to-degrees: \\frac{7\\pi}{4} -> 315^{\\circ}",
        "  multiply-by-conversion-factor: \\frac{7\\pi}{4} -> (\\frac{7\\pi}{4}*\\frac{180}{\\pi})^{\\circ}",
        "  simplify-expression: (\\frac{7\\pi}{4}*\\frac{180}{\\pi})^{\\circ} -> 315^{\\circ}",
        "    multiply-fractions: \\frac{7\\pi}{4}*\\frac{180}{\\pi} -> \\frac{(7)(\\pi)(180)}{4\\pi}",
        "    evaluate-multiplication: (7)(\\pi)(180) -> 1260\\pi",
        "    reduce-fraction: \\frac{1260\\pi}{4\\pi} -> 315",
      ]
    `);
  });

  it.each`
    angle                 | to          | answer
    ${'-30^\\circ'}       | ${'radian'} | ${'-\\frac{\\pi}{6}'}
    ${'180^\\circ'}       | ${'radian'} | ${'\\pi'}
    ${'-\\frac{\\pi}{2}'} | ${'degree'} | ${'-90^{\\circ}'}
    ${'\\pi'}             | ${'degree'} | ${'180^{\\circ}'}
    ${'2'}                | ${'degree'} | ${'\\frac{360}{\\pi}^{\\circ}'}
  `('converts $angle to $to: $answer', ({ angle, to, answer }) => {
    expect(print(convert(angle, to).answer)).toBe(answer);
  });

  it('keeps the sign of a negative angle outside', () => {
    const [step] = convert('-30^\\circ', 'radian').steps;

    expect(print(step.substeps[0].after)).toBe('-(30*\\frac{\\pi}{180})');
  });

  it.each`
    angle                | to
    ${'30^\\circ'}       | ${'degree'}
    ${'\\frac{\\pi}{6}'} | ${'radian'}
    ${'x+30^\\circ'}     | ${'radian'}
    ${'\\pi+30^\\circ'}  | ${'degree'}
  `("doesn't convert $angle to $to", ({ angle, to }) => {
    expect(
      solveProblem({ type: 'ConvertAngle', angle: parse(angle), to }),
    ).toBeUndefined();
  });
});

describe('FindCoterminalAngle', () => {
  it('subtracts a full turn, then simplifies', () => {
    const solution = coterminal('480^\\circ');

    expect(print(solution.answer)).toBe('120^{\\circ}');
    expect(printTree(solution.steps)).toMatchInlineSnapshot(`
      [
        "find-coterminal-angle: 480^{\\circ} -> 120^{\\circ}",
        "  subtract-full-turns: 480^{\\circ} -> 480^{\\circ}-360^{\\circ}",
        "  simplify-expression: 480^{\\circ}-360^{\\circ} -> 120^{\\circ}",
        "    evaluate-addition: 480^{\\circ}-360^{\\circ} -> 120^{\\circ}",
      ]
    `);
  });

  it('subtracts all the full turns at once, and says how many', () => {
    const [step] = coterminal('1000^\\circ').steps;
    const [turns] = step.substeps;

    expect(print(turns.after)).toBe('1000^{\\circ}-720^{\\circ}');
    expect(turns.kind).toBe(StepKind.SubtractFullTurns);
    if (turns.kind === StepKind.SubtractFullTurns) {
      expect(turns.turns).toBe(2);
    }
    expect(print(step.after)).toBe('280^{\\circ}');
  });

  it('adds full turns to a negative angle', () => {
    const [step] = coterminal('-60^\\circ').steps;
    const [turns] = step.substeps;

    expect(turns.kind).toBe(StepKind.AddFullTurns);
    expect(print(turns.after)).toBe('-60^{\\circ}+360^{\\circ}');
    expect(print(step.after)).toBe('300^{\\circ}');
  });

  it('subtracts 2π from an angle in radians', () => {
    const solution = coterminal('\\frac{13\\pi}{6}');

    expect(print(solution.answer)).toBe('\\frac{\\pi}{6}');
    expect(printTree(solution.steps).slice(0, 3)).toMatchInlineSnapshot(`
      [
        "find-coterminal-angle: \\frac{13\\pi}{6} -> \\frac{\\pi}{6}",
        "  subtract-full-turns: \\frac{13\\pi}{6} -> \\frac{13\\pi}{6}-2\\pi",
        "  simplify-expression: \\frac{13\\pi}{6}-2\\pi -> \\frac{\\pi}{6}",
      ]
    `);
  });

  it.each`
    angle                  | answer
    ${'-\\frac{\\pi}{4}'}  | ${'\\frac{7\\pi}{4}'}
    ${'720^\\circ'}        | ${'0^{\\circ}'}
    ${'-\\frac{9\\pi}{2}'} | ${'\\frac{3\\pi}{2}'}
  `('$angle is coterminal with $answer', ({ angle, answer }) => {
    expect(print(coterminal(angle).answer)).toBe(answer);
  });

  it('measures an angle in parentheses', () => {
    expect(print(coterminal('(480^\\circ)').answer)).toBe('120^{\\circ}');
  });

  it.each([
    '120^\\circ',
    '0^\\circ',
    '\\frac{\\pi}{6}',
    'x^\\circ',
    '2',
    '2k\\pi',
  ])('has nothing to do for %s', (angle) => {
    expect(
      solveProblem({ type: 'FindCoterminalAngle', angle: parse(angle) }),
    ).toBeUndefined();
  });
});

describe('FindReferenceAngle', () => {
  it('finds a coterminal angle first, then uses its quadrant', () => {
    const solution = reference('480^\\circ');

    expect(print(solution.answer)).toBe('60^{\\circ}');
    expect(printTree(solution.steps)).toMatchInlineSnapshot(`
      [
        "find-reference-angle: 480^{\\circ} -> 60^{\\circ}",
        "  find-coterminal-angle: 480^{\\circ} -> 120^{\\circ}",
        "    subtract-full-turns: 480^{\\circ} -> 480^{\\circ}-360^{\\circ}",
        "    simplify-expression: 480^{\\circ}-360^{\\circ} -> 120^{\\circ}",
        "      evaluate-addition: 480^{\\circ}-360^{\\circ} -> 120^{\\circ}",
        "  write-reference-angle: 120^{\\circ} -> 180^{\\circ}-120^{\\circ}",
        "  simplify-expression: 180^{\\circ}-120^{\\circ} -> 60^{\\circ}",
        "    evaluate-addition: 180^{\\circ}-120^{\\circ} -> 60^{\\circ}",
      ]
    `);
  });

  it.each`
    angle                 | quadrant | formula                        | answer
    ${'30^\\circ'}        | ${1}     | ${'30^{\\circ}'}               | ${'30^{\\circ}'}
    ${'120^\\circ'}       | ${2}     | ${'180^{\\circ}-120^{\\circ}'} | ${'60^{\\circ}'}
    ${'200^\\circ'}       | ${3}     | ${'200^{\\circ}-180^{\\circ}'} | ${'20^{\\circ}'}
    ${'300^\\circ'}       | ${4}     | ${'360^{\\circ}-300^{\\circ}'} | ${'60^{\\circ}'}
    ${'\\frac{2\\pi}{3}'} | ${2}     | ${'\\pi-\\frac{2\\pi}{3}'}     | ${'\\frac{\\pi}{3}'}
    ${'\\frac{7\\pi}{6}'} | ${3}     | ${'\\frac{7\\pi}{6}-\\pi'}     | ${'\\frac{\\pi}{6}'}
    ${'\\frac{5\\pi}{3}'} | ${4}     | ${'2\\pi-\\frac{5\\pi}{3}'}    | ${'\\frac{\\pi}{3}'}
  `(
    '$angle is in quadrant $quadrant: $formula = $answer',
    ({ angle, quadrant, formula, answer }) => {
      const [step] = reference(angle).steps;
      const write = step.substeps.find(
        (substep) => substep.kind === StepKind.WriteReferenceAngle,
      );

      expect(
        write?.kind === StepKind.WriteReferenceAngle && write.quadrant,
      ).toBe(quadrant);
      expect(write && print(write.after)).toBe(formula);
      expect(print(step.after)).toBe(answer);
    },
  );

  it.each([
    '90^\\circ',
    '180^\\circ',
    '0^\\circ',
    '\\frac{3\\pi}{2}',
    'x^\\circ',
    '450^\\circ',
  ])('has no reference angle for %s, on an axis or unknown', (angle) => {
    expect(
      solveProblem({ type: 'FindReferenceAngle', angle: parse(angle) }),
    ).toBeUndefined();
  });
});

describe('FindArcLength', () => {
  const arcLength = (radius: string, angle: string): Solution =>
    solve({
      type: 'FindArcLength',
      radius: parse(radius),
      angle: parse(angle),
    });

  it('writes s = rθ, puts in the values, then simplifies', () => {
    const solution = arcLength('6', '\\frac{\\pi}{3}');

    expect(print(solution.answer)).toBe('s=2\\pi');
    expect(printTree(solution.steps)).toMatchInlineSnapshot(`
      [
        "substitute-values: s=r\\theta -> s=(6)(\\frac{\\pi}{3})",
        "  substitute: s=r\\theta -> s=6\\theta",
        "  substitute: s=6\\theta -> s=(6)(\\frac{\\pi}{3})",
        "simplify-expression: s=(6)(\\frac{\\pi}{3}) -> s=2\\pi",
        "  multiply-fractions: (6)(\\frac{\\pi}{3}) -> \\frac{6\\pi}{3}",
        "  reduce-fraction: \\frac{6\\pi}{3} -> 2\\pi",
      ]
    `);
  });

  it('converts an angle in degrees to radians first', () => {
    const solution = arcLength('6', '60^\\circ');

    expect(print(solution.answer)).toBe('s=2\\pi');
    expect(solution.steps.map((step) => step.kind)).toEqual([
      StepKind.ConvertDegreesToRadians,
      StepKind.SubstituteValues,
      StepKind.SimplifyExpression,
    ]);
    expect(print(solution.steps[1].after)).toBe('s=(6)(\\frac{\\pi}{3})');
  });

  it("doesn't convert an angle it can't, such as -(-30°)", () => {
    const angle = builders.neg(builders.neg(parse('30^\\circ')));

    expect(
      solveProblem({ type: 'FindArcLength', radius: parse('6'), angle }),
    ).toBeUndefined();
    expect(
      solveProblem({ type: 'ConvertAngle', angle, to: 'radian' }),
    ).toBeUndefined();
  });

  it('takes a plain number as radians', () => {
    const solution = arcLength('5', '2');

    expect(print(solution.answer)).toBe('s=10');
  });
});

describe('adding angles in degrees', () => {
  it.each`
    input                               | answer
    ${'150^\\circ+30^\\circ-45^\\circ'} | ${'135^{\\circ}'}
    ${'30^\\circ-90^\\circ'}            | ${'-60^{\\circ}'}
    ${'x+30^\\circ+15^\\circ'}          | ${'x+45^{\\circ}'}
    ${'30^\\circ+30^\\circ'}            | ${'60^{\\circ}'}
    ${'720^\\circ-720^\\circ'}          | ${'0^{\\circ}'}
  `('$input = $answer, in one step', ({ input, answer }) => {
    const solution = solve({
      type: 'SimplifyExpression',
      expression: parse(input),
    });
    const [step] = solution.steps;

    expect(print(solution.answer)).toBe(answer);
    expect(step.substeps.map((substep) => substep.kind)).toContain(
      StepKind.EvaluateAddition,
    );
  });

  it('leaves a mix of degrees and radians alone', () => {
    expect(
      solveProblem({
        type: 'SimplifyExpression',
        expression: parse('30^\\circ+\\frac{\\pi}{6}'),
      }),
    ).toBeUndefined();
  });
});
