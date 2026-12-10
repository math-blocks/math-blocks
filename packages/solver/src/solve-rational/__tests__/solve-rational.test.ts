import { builders, types } from '@math-blocks/semantic';

import { parse, print } from '../../test-util';
import { StepKind, type DraftStep } from '../../types';

import { solveRational } from '../solve-rational';

const x = builders.identifier('x');

const solve = (input: string): DraftStep => {
  const result = solveRational(parse(input) as types.Eq, x);
  if (!result) {
    throw new Error('no step returned');
  }
  return result;
};

/** Each substep as `kind: before => after`, with a level of nesting. */
const printSubsteps = (step: DraftStep): string[] =>
  step.substeps.flatMap((substep) => [
    `${substep.kind}: ${print(substep.before)} => ${print(substep.after)}`,
    ...(substep.kind === StepKind.MultiplyBothSidesByLcd
      ? substep.substeps.map(
          (s) => `  ${s.kind}: ${print(s.before)} => ${print(s.after)}`,
        )
      : []),
  ]);

const restrictionsOf = (step: DraftStep): string[] => {
  const note = step.substeps.find((s) => s.kind === StepKind.NoteRestrictions);
  return note?.kind === StepKind.NoteRestrictions
    ? note.restrictions.map(print)
    : [];
};

describe('solveRational', () => {
  it('\\frac{1}{x} + 1 = 2', () => {
    const result = solve('\\frac{1}{x} + 1 = 2');

    expect(restrictionsOf(result)).toEqual(['x\\neq0']);
    expect(printSubsteps(result)).toMatchInlineSnapshot(`
      [
        "note-restrictions: \\frac{1}{x}+1=2 => \\frac{1}{x}+1=2",
        "multiply-both-sides-by-lcd: \\frac{1}{x}+1=2 => 1+x=2x",
        "  multiply-each-term: \\frac{1}{x}+1=2 => \\frac{1}{x}x+1x=2x",
        "  cancel-denominators: \\frac{1}{x}x+1x=2x => 1+x=2x",
        "solve-for-variable: 1+x=2x => x=1",
        "check-for-extraneous-solutions: x=1 => x=1",
      ]
    `);
    expect(print(result.after)).toEqual('x=1');
  });

  it('\\frac{x}{x+1} = 2', () => {
    const result = solve('\\frac{x}{x+1} = 2');

    expect(restrictionsOf(result)).toEqual(['x\\neq-1']);
    expect(printSubsteps(result)).toMatchInlineSnapshot(`
      [
        "note-restrictions: \\frac{x}{x+1}=2 => \\frac{x}{x+1}=2",
        "multiply-both-sides-by-lcd: \\frac{x}{x+1}=2 => x=2(x+1)",
        "  multiply-each-term: \\frac{x}{x+1}=2 => \\frac{x}{x+1}(x+1)=2(x+1)",
        "  cancel-denominators: \\frac{x}{x+1}(x+1)=2(x+1) => x=2(x+1)",
        "solve-for-variable: x=2(x+1) => x=-2",
        "check-for-extraneous-solutions: x=-2 => x=-2",
      ]
    `);
    expect(print(result.after)).toEqual('x=-2');
  });

  it('rejects an extraneous solution', () => {
    const result = solve('\\frac{x}{x-1} = \\frac{1}{x-1}');

    expect(restrictionsOf(result)).toEqual(['x\\neq1']);
    expect(printSubsteps(result)).toMatchInlineSnapshot(`
      [
        "note-restrictions: \\frac{x}{x-1}=\\frac{1}{x-1} => \\frac{x}{x-1}=\\frac{1}{x-1}",
        "multiply-both-sides-by-lcd: \\frac{x}{x-1}=\\frac{1}{x-1} => x=1",
        "  multiply-each-term: \\frac{x}{x-1}=\\frac{1}{x-1} => \\frac{x}{x-1}(x-1)=\\frac{1}{x-1}(x-1)",
        "  cancel-denominators: \\frac{x}{x-1}(x-1)=\\frac{1}{x-1}(x-1) => x=1",
        "check-for-extraneous-solutions: x=1 => \\emptyset",
      ]
    `);
    expect(result.after.type).toEqual('EmptySet');
  });

  it('multiplies by the least common denominator', () => {
    const result = solve('\\frac{1}{x} + \\frac{1}{2x} = 3');

    expect(printSubsteps(result)).toMatchInlineSnapshot(`
      [
        "note-restrictions: \\frac{1}{x}+\\frac{1}{2x}=3 => \\frac{1}{x}+\\frac{1}{2x}=3",
        "multiply-both-sides-by-lcd: \\frac{1}{x}+\\frac{1}{2x}=3 => 2+1=3*2*x",
        "  multiply-each-term: \\frac{1}{x}+\\frac{1}{2x}=3 => (\\frac{1}{x})(2x)+(\\frac{1}{2x})(2x)=(3)(2x)",
        "  cancel-denominators: (\\frac{1}{x})(2x)+(\\frac{1}{2x})(2x)=(3)(2x) => 2+1=3*2*x",
        "solve-for-variable: 2+1=3*2*x => \\frac{1}{2}=x",
        "check-for-extraneous-solutions: \\frac{1}{2}=x => \\frac{1}{2}=x",
      ]
    `);
    expect(print(result.after)).toEqual('\\frac{1}{2}=x');
  });

  it('notes a restriction for each denominator', () => {
    const result = solve('\\frac{2}{x+1} - \\frac{1}{x} = 0');

    expect(restrictionsOf(result)).toEqual(['x\\neq-1', 'x\\neq0']);
    expect(printSubsteps(result)).toMatchInlineSnapshot(`
      [
        "note-restrictions: \\frac{2}{x+1}-\\frac{1}{x}=0 => \\frac{2}{x+1}-\\frac{1}{x}=0",
        "multiply-both-sides-by-lcd: \\frac{2}{x+1}-\\frac{1}{x}=0 => 2x-(x+1)=0",
        "  multiply-each-term: \\frac{2}{x+1}-\\frac{1}{x}=0 => (\\frac{2}{x+1})((x+1)x)-(\\frac{1}{x})((x+1)x)=(0)((x+1)x)",
        "  cancel-denominators: (\\frac{2}{x+1})((x+1)x)-(\\frac{1}{x})((x+1)x)=(0)((x+1)x) => 2x-(x+1)=0",
        "solve-for-variable: 2x-(x+1)=0 => x=1",
        "check-for-extraneous-solutions: x=1 => x=1",
      ]
    `);
    expect(print(result.after)).toEqual('x=1');
  });

  it('solves for every value but the restricted ones', () => {
    const result = solve('\\frac{x}{x} = 1');

    expect(print(result.after)).toEqual('x\\neq0');
  });

  it('finds the restrictions of a quadratic denominator', () => {
    const result = solve('\\frac{1}{x^2+3x+2} = 0');

    expect(restrictionsOf(result)).toEqual(['x\\neq-1', 'x\\neq-2']);
  });

  it.each([
    ['\\frac{1}{x} = \\frac{1}{x^2}', 'x=1'],
    ['\\frac{1}{x^2} = \\frac{1}{x}', '1=x'],
    ['\\frac{x^2+5x+6}{x} = 0', 'x=-2, x=-3'],
    ['\\frac{x^2+5x+6}{x+2} = 0', 'x=-3'],
    [
      '\\frac{1}{x} - \\frac{1}{x} + \\frac{1}{x+1} = \\frac{1}{x+1}',
      'x\\neq0, x\\neq-1',
    ],
  ])('%s', (input, expected) => {
    expect(print(solve(input).after)).toEqual(expected);
  });

  it.each([
    // A negative denominator.
    '\\frac{1}{-x} = 1',
    // A decimal coefficient in a denominator.
    '\\frac{1}{0.5x} = 1',
    // A power of the variable that isn't a whole number.
    '\\frac{1}{x^{y}} = 1',
    // `evalNode` can't evaluate the roots `±\\sqrt{7}`, so they can't be
    // compared with the restrictions.
    '\\frac{1}{x^2-7} = 1',
    '\\frac{x^2}{x+1} = \\frac{7}{x+1}',
    // `x^2 + 4` is never zero, but the quadratic solver doesn't say so.
    '\\frac{1}{x^2+4} = 1',
  ])('returns nothing for %s', (input) => {
    expect(solveRational(parse(input) as types.Eq, x)).toBeUndefined();
  });
});
