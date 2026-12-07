import type * as Semantic from '@math-blocks/semantic';

import { getNodes } from '../../node-utils';
import { parse, print } from '../../test-util';
import {
  forEachRandomExpression,
  mulberry32,
  randomExpression,
  seeds,
} from '../random';

// Drops node ids (and source locations), which differ between two builds of
// the same expression.
const strip = (node: Semantic.types.Node): unknown =>
  JSON.parse(
    JSON.stringify(node, (key, value: unknown) =>
      key === 'id' || key === 'loc' ? undefined : value,
    ),
  );

describe('mulberry32', () => {
  test('is reproducible and spreads values over [0, 1)', () => {
    const a = mulberry32(42);
    const b = mulberry32(42);
    const values = Array.from({ length: 1000 }, () => a());
    expect(values).toEqual(Array.from({ length: 1000 }, () => b()));
    expect(Math.min(...values)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...values)).toBeLessThan(1);
    // Each tenth of the range gets roughly a tenth of the values.
    for (let i = 0; i < 10; i++) {
      const count = values.filter((v) => Math.floor(v * 10) === i).length;
      expect(count).toBeGreaterThan(60);
      expect(count).toBeLessThan(140);
    }
  });
});

describe('randomExpression', () => {
  test('gives the same expression for the same seed', () => {
    for (const seed of [1, 2, 3, 1000, 123456]) {
      expect(strip(randomExpression(seed))).toEqual(
        strip(randomExpression(seed)),
      );
    }
  });

  // Pins the output for a few seeds, so that a seed recorded in a failure or
  // a known-bug list still names the same expression after a change.
  test.each([
    [1, 'y^{1}+xx'],
    [2, '((5+\\frac{7}{3}+x)(1+0+-6))^{2}-6-12'],
    [3, 'x+\\frac{4}{9}\\cdot8\\cdot y-11+-10'],
    [4, '6--8'],
    [5, '\\frac{x}{\\frac{y^{2}}{x}}'],
    [6, 'x+-12'],
    [7, '12'],
    [8, '-\\frac{x\\cdot7\\cdot12}{x+\\frac{5}{6}}'],
  ])('seed %i makes %s', (seed, expected) => {
    expect(print(randomExpression(seed))).toBe(expected);
  });

  test('stays within the size limit', () => {
    for (const seed of seeds({ runs: 500 })) {
      expect(getNodes(randomExpression(seed)).length).toBeLessThanOrEqual(30);
      expect(
        getNodes(randomExpression(seed, { maxNodes: 10 })).length,
      ).toBeLessThanOrEqual(10);
    }
  });

  test('uses every operator and leaf kind', () => {
    const types = new Set<string>();
    for (const seed of seeds({ runs: 200 })) {
      for (const node of getNodes(randomExpression(seed))) {
        types.add(
          node.type === 'Neg' && node.subtraction ? 'Subtraction' : node.type,
        );
      }
    }
    expect([...types].sort()).toEqual([
      'Add',
      'Div',
      'Identifier',
      'Mul',
      'Neg',
      'Number',
      'Power',
      'Subtraction',
    ]);
  });

  test('respects the options', () => {
    for (const seed of seeds({ runs: 200 })) {
      const nodes = getNodes(
        randomExpression(seed, { variables: [], operators: ['add', 'mul'] }),
      );
      expect(
        nodes.every((n) => ['Add', 'Mul', 'Number'].includes(n.type)),
      ).toBe(true);
      // A leaf is a number, a variable, a fraction or a negative number.
      expect(
        getNodes(randomExpression(seed, { maxDepth: 0 })).length,
      ).toBeLessThanOrEqual(3);
    }
  });

  test('rejects a maxInt too small for fractions', () => {
    expect(() => randomExpression(1, { maxInt: 1 })).toThrow(
      'maxInt must be at least 2',
    );
    expect(() =>
      randomExpression(1, { maxInt: 1, operators: ['add'] }),
    ).not.toThrow();
  });

  test('prints expressions that parse back to the same tree', () => {
    // Each expression has already been through the printer and parser.
    // Doing it again must give back the same tree, or the failure messages,
    // which print the expression, wouldn't re-create it.
    forEachRandomExpression({ runs: 1000 }, (node) => {
      expect(strip(parse(print(node)))).toEqual(strip(node));
    });
  });
});

describe('forEachRandomExpression', () => {
  test('reports the seed and expression of a failing case', () => {
    expect(() =>
      forEachRandomExpression({ runs: 10, seed: 5 }, (_node, seed) => {
        if (seed === 7) {
          throw new Error('boom');
        }
      }),
    ).toThrow(
      `Failed for randomExpression(7): ${print(randomExpression(7))}\nSmallest failing expression found: 0\nboom`,
    );
  });

  test('reports a smaller expression that still fails', () => {
    const hasFraction = (node: Semantic.types.Node): boolean =>
      getNodes(node).some((n) => n.type === 'Div');
    const seed = seeds({ runs: 100 }).find((s) =>
      hasFraction(randomExpression(s)),
    );
    expect(() =>
      forEachRandomExpression({ runs: 1, seed }, (node) => {
        if (hasFraction(node)) {
          throw new Error('has a fraction');
        }
      }),
    ).toThrow(
      `Failed for randomExpression(${seed}): ${print(randomExpression(seed!))}\nSmallest failing expression found: \\frac{0}{0}\nhas a fraction`,
    );
  });
});

describe('seeds', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  test('reads FUZZ_SEED and FUZZ_RUNS', () => {
    vi.stubEnv('FUZZ_SEED', '10');
    vi.stubEnv('FUZZ_RUNS', '3');
    expect(seeds({ runs: 100 })).toEqual([10, 11, 12]);
  });

  test('rejects values that would silently run nothing', () => {
    vi.stubEnv('FUZZ_RUNS', '100k');
    expect(() => seeds()).toThrow('FUZZ_RUNS must be a whole number, got 100k');
    vi.stubEnv('FUZZ_RUNS', '');
    vi.stubEnv('FUZZ_SEED', '-1');
    expect(() => seeds()).toThrow('FUZZ_SEED must be a whole number, got -1');
  });
});
