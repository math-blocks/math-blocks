import { describe, expect, test } from 'vitest';
import { builders, types } from '@math-blocks/semantic';

import { simplify, solveLinear } from '../public';
import { isGaveUp } from '../rewrite/budget';
import { parse, print } from '../test-util';
import { restyleMultiplication } from '../multiplication-style';
import type { MultiplicationStyle } from '../multiplication-style';
import type { SolveOptions, Step } from '../types';

const lines = (step: Step, depth = 0): string[] => [
  `${'  '.repeat(depth)}${print(step.before)} -> ${print(step.after)}`,
  ...step.substeps.flatMap((substep) => lines(substep, depth + 1)),
];

const simplifySteps = (tex: string, options?: SolveOptions): string[] => {
  const step = simplify(parse(tex), options);
  if (!step || isGaveUp(step)) {
    throw new Error(`can't simplify ${tex}`);
  }
  return lines(step);
};

const solveSteps = (tex: string, options?: SolveOptions): string[] => {
  const step = solveLinear(
    parse(tex) as types.NumericRelation,
    builders.identifier('x'),
    options,
  );
  if (!step || isGaveUp(step)) {
    throw new Error(`can't solve ${tex}`);
  }
  return lines(step);
};

describe('multiplication option', () => {
  test('without it, steps mix the two styles', () => {
    expect(solveSteps('\\frac{x}{3} = 4')).toContain(
      '        3*\\frac{x}{3} -> \\frac{3x}{3}',
    );
    expect(simplifySteps('2(3x + 4)')).toContain(
      '    2(3x+4) -> (2)(3x)+(2)(4)',
    );
  });

  test("'parens' writes the products the solver makes side by side", () => {
    expect(solveSteps('\\frac{x}{3} = 4', { multiplication: 'parens' }))
      .toMatchInlineSnapshot(`
        [
          "\\frac{x}{3}=4 -> x=12",
          "  \\frac{x}{3}=4 -> x=12",
          "    \\frac{x}{3}=4 -> (3)(\\frac{x}{3})=(3)(4)",
          "    (3)(\\frac{x}{3})=(3)(4) -> x=12",
          "      (3)(\\frac{x}{3}) -> x",
          "        (3)(\\frac{x}{3}) -> \\frac{3x}{3}",
          "        \\frac{3x}{3} -> x",
          "      (3)(4) -> 12",
          "        (3)(4) -> 12",
        ]
      `);
  });

  test("'cdot' writes a dot where side by side would need parentheses", () => {
    expect(simplifySteps('2(3x + 4) - 5', { multiplication: 'cdot' }))
      .toMatchInlineSnapshot(`
        [
          "2(3x+4)-5 -> 6x+3",
          "  2(3x+4)-5 -> 6x+8-5",
          "    2(3x+4) -> 2*3x+2*4",
          "    2*3x -> 6x",
          "    2*4 -> 8",
          "  6x+8-5 -> 6x+3",
          "    6x+8-5 -> 6x+3",
        ]
      `);
  });

  test("'cdot' keeps products that need no parentheses side by side", () => {
    expect(simplifySteps('(x + 1)(x + 2)', { multiplication: 'cdot' }))
      .toMatchInlineSnapshot(`
        [
          "(x+1)(x+2) -> x^{2}+3x+2",
          "  (x+1)(x+2) -> x(x+2)+(x+2)",
          "    (x+1)(x+2) -> x(x+2)+1(x+2)",
          "    1(x+2) -> x+2",
          "  x(x+2)+(x+2) -> xx+2x+(x+2)",
          "    x(x+2) -> xx+x*2",
          "    x*2 -> 2x",
          "  xx+2x+(x+2) -> xx+2x+x+2",
          "  xx+2x+x+2 -> xx+3x+2",
          "    xx+2x+x+2 -> xx+2x+1x+2",
          "    xx+2x+1x+2 -> xx+(2+1)x+2",
          "    xx+(2+1)x+2 -> xx+3x+2",
          "  xx -> x^{2}",
        ]
      `);
  });

  test.each<MultiplicationStyle>(['parens', 'cdot'])(
    "'%s' leaves the products in the problem as they were written",
    (multiplication) => {
      expect(
        simplifySteps('2 \\cdot 3 + (4)(5)', { multiplication })[0],
      ).toMatch(/^2\*3\+\(4\)\(5\) -> /);
    },
  );

  test.each<MultiplicationStyle>(['parens', 'cdot'])(
    "'%s' keeps a dot before a power of a number",
    (multiplication) => {
      // Side by side, `2 · 3^2` would read as `23^2`.
      const product = builders.mul(
        [
          builders.number('2'),
          builders.pow(builders.number('3'), builders.number('2')),
        ],
        true,
      );
      const sum = builders.add([product, builders.identifier('x')]);
      expect(print(restyleMultiplication(sum, null, multiplication))).toBe(
        '2*3^{2}+x',
      );
      const other = builders.mul([
        builders.number('2'),
        builders.pow(builders.identifier('x'), builders.number('2')),
      ]);
      expect(print(restyleMultiplication(other, null, multiplication))).toBe(
        '2x^{2}',
      );
    },
  );

  test('keeps the ids, so the links still match', () => {
    const options: SolveOptions = { multiplication: 'cdot' };
    const plain = simplify(parse('2(3x + 4)'));
    const styled = simplify(parse('2(3x + 4)'), options);
    if (!plain || isGaveUp(plain) || !styled || isGaveUp(styled)) {
      throw new Error("can't simplify");
    }
    expect(styled.links.length).toBe(plain.links.length);
    const ids = (node: types.Node): number[] => [
      node.id,
      ...('args' in node ? node.args.flatMap(ids) : []),
    ];
    const step = styled.substeps[0].substeps[0];
    for (const [, after] of step.links) {
      if (after !== undefined) {
        expect(ids(step.after)).toContain(after);
      }
    }
  });
});
