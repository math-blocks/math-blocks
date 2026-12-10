import { builders } from '@math-blocks/semantic';

import { parseWith, print, printSteps } from '../../test-util';
import {
  differentiateRelation,
  getFunctionDefinition,
} from '../differentiate-relation';

const parse = (input: string): ReturnType<typeof parseWith> =>
  parseWith(input, { functions: ['f', 'g'], constants: ['e'] });
const x = builders.identifier('x');
const y = builders.identifier('y');

// The answer, then each line of the steps.
const differentiated = (input: string, wrt = x): string[] => {
  const relation = parse(input);
  const step = differentiateRelation(relation, wrt);
  if (!step) {
    return [];
  }
  return [print(step.after), ...printSteps(relation, step.substeps)];
};

describe('getFunctionDefinition', () => {
  it.each(['f(x) = x^2', 'g(t) = 3t - 1', 'f(x, y) = xy'])(
    'reads %s as a definition',
    (input) => {
      expect(getFunctionDefinition(parse(input))).toBeDefined();
    },
  );

  it.each(['f(x) = f + x', 'f(x + 1) = x', 'a(x) = 6', 'y = x^2', 'f(x) < 1'])(
    "doesn't read %s as a definition",
    (input) => {
      expect(getFunctionDefinition(parse(input))).toBeUndefined();
    },
  );
});

describe('differentiateRelation', () => {
  it('differentiates a function term by term', () => {
    expect(differentiated('f(x) = x^3 - 4x^2 + 5')).toMatchInlineSnapshot(`
      [
        "f′(x)=3x^{2}-8x",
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

  it('differentiates a graph', () => {
    expect(differentiated('y = \\frac{1}{x} + 2x')).toMatchInlineSnapshot(`
      [
        "\\frac{dy}{dx}=-\\frac{1}{x^{2}}+2",
        "y=\\frac{1}{x}+2x",
        "\\frac{dy}{dx}=\\frac{d}{dx}(\\frac{1}{x}+2x) - differentiate",
        "\\frac{dy}{dx}=\\frac{d}{dx}(\\frac{1}{x})+\\frac{d}{dx}(2x) - sum-rule",
        "\\frac{dy}{dx}=-\\frac{1}{x^{2}}+\\frac{d}{dx}(2x) - quotient-rule",
        "\\frac{dy}{dx}=-\\frac{1}{x^{2}}+2 - differentiate",
      ]
    `);
  });

  it("keeps the quotient rule's answer as one fraction", () => {
    expect(differentiated('y = \\frac{x^2}{x - 1}')[0]).toMatchInlineSnapshot(
      `"\\frac{dy}{dx}=\\frac{x^{2}-2x}{(x-1)^{2}}"`,
    );
  });

  it('differentiates a single term without the sum rule', () => {
    expect(differentiated('y = 4x^3')).toMatchInlineSnapshot(`
      [
        "\\frac{dy}{dx}=12x^{2}",
        "y=4x^{3}",
        "\\frac{dy}{dx}=\\frac{d}{dx}(4x^{3}) - differentiate",
        "\\frac{dy}{dx}=12x^{2} - power-rule",
      ]
    `);
  });

  it("differentiates Euler's number's powers", () => {
    expect(differentiated('y = e^x + e^2')).toMatchInlineSnapshot(`
      [
        "\\frac{dy}{dx}=e^{x}",
        "y=e^{x}+e^{2}",
        "\\frac{dy}{dx}=\\frac{d}{dx}(e^{x}+e^{2}) - differentiate",
        "\\frac{dy}{dx}=\\frac{d}{dx}(e^{x})+\\frac{d}{dx}(e^{2}) - sum-rule",
        "\\frac{dy}{dx}=e^{x}+\\frac{d}{dx}(e^{2}) - chain-rule",
        "\\frac{dy}{dx}=e^{x}+0 - differentiate",
        "\\frac{dy}{dx}=e^{x} - simplify-expression",
      ]
    `);
  });

  it('applies the chain rule to a power of a sum', () => {
    expect(differentiated('y = (2x + 1)^3')).toMatchInlineSnapshot(`
      [
        "\\frac{dy}{dx}=24x^{2}+24x+6",
        "y=(2x+1)^{3}",
        "\\frac{dy}{dx}=\\frac{d}{dx}((2x+1)^{3}) - differentiate",
        "\\frac{dy}{dx}=24x^{2}+24x+6 - chain-rule",
      ]
    `);
  });

  it('solves for the other variable first', () => {
    expect(differentiated('x = 2y + 3')).toMatchInlineSnapshot(`
      [
        "\\frac{dy}{dx}=\\frac{1}{2}",
        "x=2y+3",
        "\\frac{x}{2}-\\frac{3}{2}=y - solve-for-variable",
        "\\frac{dy}{dx}=\\frac{d}{dx}(\\frac{x}{2}-\\frac{3}{2}) - differentiate",
        "\\frac{dy}{dx}=\\frac{d}{dx}(\\frac{x}{2})-\\frac{d}{dx}(\\frac{3}{2}) - sum-rule",
        "\\frac{dy}{dx}=\\frac{1}{2}-\\frac{d}{dx}(\\frac{3}{2}) - differentiate",
        "\\frac{dy}{dx}=\\frac{1}{2}-0 - differentiate",
        "\\frac{dy}{dx}=\\frac{1}{2} - simplify-expression",
      ]
    `);
    expect(differentiated('x = 2y + 3', y)).toMatchInlineSnapshot(`
      [
        "\\frac{dx}{dy}=2",
        "x=2y+3",
        "\\frac{dx}{dy}=\\frac{d}{dy}(2y+3) - differentiate",
        "\\frac{dx}{dy}=\\frac{d}{dy}(2y)+\\frac{d}{dy}(3) - sum-rule",
        "\\frac{dx}{dy}=2+\\frac{d}{dy}(3) - differentiate",
        "\\frac{dx}{dy}=2+0 - differentiate",
        "\\frac{dx}{dy}=2 - simplify-expression",
      ]
    `);
  });

  it('takes partial derivatives with three or more variables', () => {
    expect(differentiated('z = x^2 y + 3y')).toMatchInlineSnapshot(`
      [
        "\\frac{\\partial z}{\\partial x}=2xy",
        "z=x^{2}y+3y",
        "\\frac{\\partial z}{\\partial x}=\\frac{\\partial}{\\partial x}(x^{2}y+3y) - differentiate",
        "\\frac{\\partial z}{\\partial x}=\\frac{\\partial}{\\partial x}(x^{2}y)+\\frac{\\partial}{\\partial x}(3y) - sum-rule",
        "\\frac{\\partial z}{\\partial x}=2xy+\\frac{\\partial}{\\partial x}(3y) - power-rule",
        "\\frac{\\partial z}{\\partial x}=2xy+0 - differentiate",
        "\\frac{\\partial z}{\\partial x}=2xy - simplify-expression",
      ]
    `);
    expect(differentiated('f(x, y) = x^2 y', y)).toMatchInlineSnapshot(`
      [
        "\\frac{\\partial f}{\\partial y}=x^{2}",
        "f(x,y)=x^{2}y",
        "\\frac{\\partial f}{\\partial y}=\\frac{\\partial}{\\partial y}(x^{2}y) - differentiate",
        "\\frac{\\partial f}{\\partial y}=x^{2} - differentiate",
      ]
    `);
  });

  it('returns nothing when it does not fit', () => {
    // Not a variable of the relation, or the function's.
    expect(differentiated('y = t^2')).toEqual([]);
    expect(differentiated('f(t) = t^2 + x')).toEqual([]);
    // One variable.
    expect(differentiated('x^2 = 4')).toEqual([]);
    // Not linear in the variable to solve for.
    expect(differentiated('y^2 = x')).toEqual([]);
    // Three variables, not solved for one of them.
    expect(differentiated('x + y + z = 1')).toEqual([]);
    // A term it can't differentiate.
    expect(differentiated('y = 3(x^2 + \\sqrt{x})')).toEqual([]);
    // `e` as a variable is a constant base, which isn't supported.
    expect(
      differentiateRelation(parseWith('y = e^x', { functions: [] }), x),
    ).toBeUndefined();
  });
});
