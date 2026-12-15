import { builders } from '@math-blocks/semantic';

import { applySteps } from '../../apply';
import { finishStep } from '../../links';
import { checkLinks, parseWith, print, printSteps } from '../../test-util';
import { FactKind, StepKind } from '../../types';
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

describe('product and quotient rule substeps', () => {
  // Each line of the substeps of the step that the steps of `input` list
  // at `index`, starting from the line before that step.
  const substeps = (input: string, index: number, wrt = x): string[] => {
    const relation = parse(input);
    const step = differentiateRelation(relation, wrt);
    if (!step) {
      return [];
    }
    const before = applySteps(relation, step.substeps.slice(0, index));
    return printSteps(before, step.substeps[index].substeps);
  };

  it('states the product rule, substitutes into it and simplifies', () => {
    expect(differentiated('y = xe^x')).toMatchInlineSnapshot(`
      [
        "\\frac{dy}{dx}=e^{x}+xe^{x}",
        "y=xe^{x}",
        "\\frac{dy}{dx}=\\frac{d}{dx}(xe^{x}) - differentiate",
        "\\frac{dy}{dx}=e^{x}+xe^{x} - product-rule",
      ]
    `);
    expect(substeps('y = xe^x', 1)).toMatchInlineSnapshot(`
      [
        "\\frac{dy}{dx}=\\frac{d}{dx}(xe^{x})",
        "\\frac{d}{dx}(f(x)g(x))=f′(x)g(x)+f(x)g′(x) - recall-fact",
        "f(x)=x, g(x)=e^{x} - identify-functions",
        "\\frac{dy}{dx}=\\frac{d}{dx}(x)*e^{x}+x\\frac{d}{dx}(e^{x}) - substitute-into-fact",
        "\\frac{dy}{dx}=1*e^{x}+x\\frac{d}{dx}(e^{x}) - differentiate",
        "\\frac{dy}{dx}=1*e^{x}+xe^{x} - chain-rule",
        "\\frac{dy}{dx}=e^{x}+xe^{x} - simplify-expression",
      ]
    `);
  });

  it('keeps a product in a sum one term', () => {
    expect(differentiated('y = xe^x + x^2')).toMatchInlineSnapshot(`
      [
        "\\frac{dy}{dx}=e^{x}+xe^{x}+2x",
        "y=xe^{x}+x^{2}",
        "\\frac{dy}{dx}=\\frac{d}{dx}(xe^{x}+x^{2}) - differentiate",
        "\\frac{dy}{dx}=\\frac{d}{dx}(xe^{x})+\\frac{d}{dx}(x^{2}) - sum-rule",
        "\\frac{dy}{dx}=e^{x}+xe^{x}+\\frac{d}{dx}(x^{2}) - product-rule",
        "\\frac{dy}{dx}=e^{x}+xe^{x}+2x - power-rule",
      ]
    `);
    expect(substeps('y = xe^x + x^2', 2)).toMatchInlineSnapshot(`
      [
        "\\frac{dy}{dx}=\\frac{d}{dx}(xe^{x})+\\frac{d}{dx}(x^{2})",
        "\\frac{d}{dx}(f(x)g(x))=f′(x)g(x)+f(x)g′(x) - recall-fact",
        "f(x)=x, g(x)=e^{x} - identify-functions",
        "\\frac{dy}{dx}=(\\frac{d}{dx}(x)*e^{x}+x\\frac{d}{dx}(e^{x}))+\\frac{d}{dx}(x^{2}) - substitute-into-fact",
        "\\frac{dy}{dx}=(1*e^{x}+x\\frac{d}{dx}(e^{x}))+\\frac{d}{dx}(x^{2}) - differentiate",
        "\\frac{dy}{dx}=(1*e^{x}+xe^{x})+\\frac{d}{dx}(x^{2}) - chain-rule",
        "\\frac{dy}{dx}=(e^{x}+xe^{x})+\\frac{d}{dx}(x^{2}) - simplify-expression",
        "\\frac{dy}{dx}=e^{x}+xe^{x}+\\frac{d}{dx}(x^{2}) - drop-parentheses",
      ]
    `);
  });

  it('states the quotient rule, substitutes into it and simplifies', () => {
    expect(substeps('y = \\frac{x}{1 + x}', 1)).toMatchInlineSnapshot(`
      [
        "\\frac{dy}{dx}=\\frac{d}{dx}(\\frac{x}{1+x})",
        "\\frac{d}{dx}(\\frac{f(x)}{g(x)})=\\frac{f′(x)g(x)-f(x)g′(x)}{(g(x))^{2}} - recall-fact",
        "f(x)=x, g(x)=1+x - identify-functions",
        "\\frac{dy}{dx}=\\frac{\\frac{d}{dx}(x)*(1+x)-x\\frac{d}{dx}(1+x)}{(1+x)^{2}} - substitute-into-fact",
        "\\frac{dy}{dx}=\\frac{1*(1+x)-x\\frac{d}{dx}(1+x)}{(1+x)^{2}} - differentiate",
        "\\frac{dy}{dx}=\\frac{1*(1+x)-(x)(1)}{(1+x)^{2}} - differentiate",
        "\\frac{dy}{dx}=\\frac{1}{(1+x)^{2}} - simplify-expression",
      ]
    `);
    expect(substeps('y = \\frac{1}{x} + 2x', 2)).toMatchInlineSnapshot(`
      [
        "\\frac{dy}{dx}=\\frac{d}{dx}(\\frac{1}{x})+\\frac{d}{dx}(2x)",
        "\\frac{d}{dx}(\\frac{f(x)}{g(x)})=\\frac{f′(x)g(x)-f(x)g′(x)}{(g(x))^{2}} - recall-fact",
        "f(x)=1, g(x)=x - identify-functions",
        "\\frac{dy}{dx}=\\frac{\\frac{d}{dx}(1)*x-1\\frac{d}{dx}(x)}{x^{2}}+\\frac{d}{dx}(2x) - substitute-into-fact",
        "\\frac{dy}{dx}=\\frac{0*x-1\\frac{d}{dx}(x)}{x^{2}}+\\frac{d}{dx}(2x) - differentiate",
        "\\frac{dy}{dx}=\\frac{0*x-(1)(1)}{x^{2}}+\\frac{d}{dx}(2x) - differentiate",
        "\\frac{dy}{dx}=-\\frac{1}{x^{2}}+\\frac{d}{dx}(2x) - simplify-expression",
      ]
    `);
  });

  it('applies a rule inside a rule', () => {
    expect(substeps('y = \\frac{xe^x}{x + 1}', 1)).toMatchInlineSnapshot(`
      [
        "\\frac{dy}{dx}=\\frac{d}{dx}(\\frac{xe^{x}}{x+1})",
        "\\frac{d}{dx}(\\frac{f(x)}{g(x)})=\\frac{f′(x)g(x)-f(x)g′(x)}{(g(x))^{2}} - recall-fact",
        "f(x)=xe^{x}, g(x)=x+1 - identify-functions",
        "\\frac{dy}{dx}=\\frac{\\frac{d}{dx}(xe^{x})*(x+1)-(xe^{x})(\\frac{d}{dx}(x+1))}{(x+1)^{2}} - substitute-into-fact",
        "\\frac{dy}{dx}=\\frac{(e^{x}+xe^{x})*(x+1)-(xe^{x})(\\frac{d}{dx}(x+1))}{(x+1)^{2}} - product-rule",
        "\\frac{dy}{dx}=\\frac{(e^{x}+xe^{x})*(x+1)-(xe^{x})(1)}{(x+1)^{2}} - differentiate",
        "\\frac{dy}{dx}=\\frac{e^{x}x+e^{x}+x^{2}e^{x}}{(x+1)^{2}} - simplify-expression",
      ]
    `);
  });

  it('names the functions in a rule after ones the problem does not use', () => {
    expect(substeps('f(x) = xe^x', 1)[1]).toMatchInlineSnapshot(
      `"\\frac{d}{dx}(u(x)v(x))=u′(x)v(x)+u(x)v′(x) - recall-fact"`,
    );
  });

  it('states the rules with partial derivatives', () => {
    expect(substeps('z = x^2 \\frac{y}{x}', 1)[1]).toMatchInlineSnapshot(
      `"\\frac{\\partial}{\\partial x}(f(x,y)g(x,y))=\\frac{\\partial f}{\\partial x}g(x,y)+f(x,y)\\frac{\\partial g}{\\partial x} - recall-fact"`,
    );
  });

  it('records what it substitutes', () => {
    const step = differentiateRelation(parse('y = xe^x'), x);
    const substitute = step?.substeps[1].substeps[2];
    expect(substitute?.kind).toBe(StepKind.SubstituteIntoFact);
    if (substitute?.kind !== StepKind.SubstituteIntoFact) {
      return;
    }
    expect(substitute.fact.kind).toBe(FactKind.ProductRule);
    expect(
      Object.fromEntries(
        Object.entries(substitute.values).map(([k, v]) => [k, print(v)]),
      ),
    ).toEqual({ f: 'x', g: 'e^{x}' });
  });

  it('links every step', () => {
    const step = differentiateRelation(
      parse('y = \\frac{xe^x}{x + 1} + xe^x'),
      x,
    );
    expect(() => checkLinks(finishStep(step!))).not.toThrow();
  });
});
