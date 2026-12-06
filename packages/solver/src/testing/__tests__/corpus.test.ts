import { inputsFromTests, randomEquation, walkSteps } from '../corpus';
import { simplify } from '../../public';
import { parse, print, solved } from '../../test-util';

describe('inputsFromTests', () => {
  test('finds the math in the solver tests, but not prose', () => {
    const inputs = inputsFromTests();
    expect(inputs.length).toBeGreaterThan(100);
    // From a `parse('...')` call, with its escapes undone.
    expect(inputs).toContain('3(x + 1)');
    expect(inputs).toContain('\\frac{x^2}{x^3}');
    // A `test.each` table cell that's prose.
    expect(inputs).not.toContain('not a power');
  });
});

describe('randomEquation', () => {
  test('examples', () => {
    expect([1, 2, 3, 4].map((seed) => print(randomEquation(seed))))
      .toMatchInlineSnapshot(`
        [
          "12=x+x+x+x",
          "6--8=-x",
          "x+-12=12",
          "--(6\\cdot6\\cdot7)=\\frac{\\frac{9}{9}}{-2}",
        ]
      `);
  });
});

describe('walkSteps', () => {
  test('visits substeps after their parent', () => {
    const step = solved(simplify(parse('2x + 3x + 1 + 1')));
    const kinds: string[] = [];
    walkSteps([step], (s, parents) => {
      kinds.push(`${parents.length}:${s.kind}`);
    });
    expect(kinds[0]).toBe('0:simplify-expression');
    expect(kinds.slice(1).every((k) => !k.startsWith('0:'))).toBe(true);
  });
});
