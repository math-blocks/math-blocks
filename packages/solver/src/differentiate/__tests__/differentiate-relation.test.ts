import { builders } from '@math-blocks/semantic';

import { parse, print, printSteps } from '../../test-util';
import {
  differentiateRelation,
  getDefinition,
} from '../differentiate-relation';

const x = builders.identifier('x');

describe('getDefinition', () => {
  it.each`
    input              | name      | variable
    ${'f(x) = x^2'}    | ${'f(x)'} | ${'x'}
    ${'g(t) = 3t - 1'} | ${'g(t)'} | ${'t'}
    ${'y = x^2 + 1'}   | ${'y'}    | ${'x'}
    ${'y = e^x'}       | ${'y'}    | ${'x'}
  `('reads $input as defining $name', ({ input, name, variable }) => {
    const definition = getDefinition(parse(input))!;
    expect(print(definition.name)).toBe(name);
    expect(definition.variable.name).toBe(variable);
  });

  it.each([
    'f(x) = f + x',
    'f(x + 1) = x',
    'f(x) + 1 = 2x',
    'ax = 6',
    'x = 2y + 3',
    'y = x + z',
    'y = y^2 + x',
    'y = 5',
    'x^2 + 1',
    'y < x',
  ])("doesn't read %s as a definition", (input) => {
    expect(getDefinition(parse(input))).toBeUndefined();
  });
});

describe('differentiateRelation', () => {
  it('differentiates a function term by term', () => {
    const relation = parse('f(x) = x^3 - 4x^2 + 5');
    const definition = getDefinition(relation)!;
    const given = builders.eq([definition.name, definition.expression]);
    const step = differentiateRelation(given, x)!;

    expect(print(step.after)).toMatchInlineSnapshot(`"f′(x)=3x^{2}-8x"`);
    expect(printSteps(given, step.substeps)).toMatchInlineSnapshot(`
      [
        "f(x)=x^{3}-4x^{2}+5",
        "f′(x)=\\frac{d}{dx}(x^{3}-4x^{2}+5) - differentiate",
        "f′(x)=\\frac{d}{dx}(x^{3})-\\frac{d}{dx}(4x^{2})+\\frac{d}{dx}(5) - sum-rule",
        "f′(x)=3x^{2}-\\frac{d}{dx}(4x^{2})+\\frac{d}{dx}(5) - power-rule",
        "f′(x)=3x^{2}-8x+\\frac{d}{dx}(5) - power-rule",
        "f′(x)=3x^{2}-8x+0 - differentiate",
        "f′(x)=3x^{2}-8x - simplify-expression",
      ]
    `);
  });

  it('differentiates a curve', () => {
    const relation = parse('y = \\frac{1}{x} + 2x');
    const step = differentiateRelation(relation, x)!;

    expect(print(step.after)).toMatchInlineSnapshot(
      `"\\frac{dy}{dx}=\\frac{-1}{x^{2}}+2"`,
    );
    expect(printSteps(relation, step.substeps)).toMatchInlineSnapshot(`
      [
        "y=\\frac{1}{x}+2x",
        "\\frac{dy}{dx}=\\frac{d}{dx}(\\frac{1}{x}+2x) - differentiate",
        "\\frac{dy}{dx}=\\frac{d}{dx}(\\frac{1}{x})+\\frac{d}{dx}(2x) - sum-rule",
        "\\frac{dy}{dx}=\\frac{-1}{x^{2}}+\\frac{d}{dx}(2x) - quotient-rule",
        "\\frac{dy}{dx}=\\frac{-1}{x^{2}}+2 - differentiate",
      ]
    `);
  });

  it('differentiates a single term without the sum rule', () => {
    const relation = parse('y = 4x^3');
    const step = differentiateRelation(relation, x)!;

    expect(printSteps(relation, step.substeps)).toMatchInlineSnapshot(`
      [
        "y=4x^{3}",
        "\\frac{dy}{dx}=\\frac{d}{dx}(4x^{3}) - differentiate",
        "\\frac{dy}{dx}=12x^{2} - power-rule",
      ]
    `);
  });

  it('returns nothing for another variable or something it can’t differentiate', () => {
    expect(differentiateRelation(parse('y = t^2'), x)).toBeUndefined();
    expect(differentiateRelation(parse('y = \\sqrt{x}'), x)).toBeUndefined();
    expect(differentiateRelation(parse('x^2 = 4'), x)).toBeUndefined();
    expect(
      differentiateRelation(parse('y = 3(x^2 + \\sqrt{x})'), x),
    ).toBeUndefined();
  });
});
