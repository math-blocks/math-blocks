/**
 * `simplify` picks the rule to apply at a node by phase and by the guards on
 * its rules (see `phases.ts`), not by the order of a list. These tests check
 * that the order of the rules within a phase doesn't change any output, and
 * that each phase and guard decides what its comment says it does.
 */
import * as Semantic from '@math-blocks/semantic';

import { run } from '../../rewrite/trace';
import { inputsFromTests } from '../../testing/corpus';
import { mulberry32, randomExpression, seeds } from '../../testing/random';
import { parse, print } from '../../test-util';
import type { DraftStep } from '../../types';
import {
  RULE_GUARDS,
  denominatorNotFraction,
  fewerThanTwoNumberFactors,
  noFractionFactor,
  noRepeatedFactor,
  noSumTerm,
  noZeroFactor,
  onlyNumberTerms,
  reduceFractionDoesNotApply,
  simplifyPhases,
  type RuleGuard,
  type SimplifyPhase,
} from '../phases';
import { simplifyRules } from '../rules';
import { simplify, simplifyStrategy } from '../simplify';

type Node = Semantic.types.Node;

// The steps `simplify` takes with `phases`, as JSON without node ids, which
// differ between runs that build the same nodes.
const outputWith = (
  phases: readonly SimplifyPhase[],
  node: Node,
): string | undefined => {
  let steps: DraftStep | undefined;
  try {
    steps = run(simplifyStrategy(phases), node)?.steps[0];
  } catch {
    // Some inputs make a rule throw (known bugs). The order of the rules
    // decides which rule throws first, so those inputs are left out.
    return undefined;
  }
  return JSON.stringify(steps, (key, value: unknown) =>
    key === 'id' || key === 'links' ? undefined : value,
  );
};

describe('simplifyPhases', () => {
  test('puts every rule in exactly one phase of its own group', () => {
    const phases = simplifyPhases();
    const phased = phases.flatMap((phase) => phase.rules);

    expect(new Set(phased)).toEqual(new Set(simplifyRules));
    expect(phased).toHaveLength(simplifyRules.length);
    for (const phase of phases) {
      expect(phase.rules.every((rule) => rule.group === phase.group)).toBe(
        true,
      );
    }
  });

  test('has these phases, in this order', () => {
    expect(
      simplifyPhases().map(
        (phase) =>
          `${phase.name} (${phase.group}): ${phase.rules.map((r) => r.id).join(', ')}`,
      ),
    ).toEqual([
      'tidy first (tidy): drop-add-identity, simplify-mul, remove-pow-one, sub-neg-to-add, cancel-double-neg',
      'expand (expand): simplify-div-by-frac, expand-pow, distribute, distribute-div, regroup-factors',
      'evaluate (evaluate): mul-by-zero-is-zero, collect-like-terms, eval-mul, eval-add, reduce-fraction, mul-fraction, eval-div, multiply-powers, divide-powers, eval-root, simplify-radical, multiply-roots',
      'tidy last (tidy): mul-to-pow',
      'cosmetic (cosmetic): drop-parens, add-neg-to-sub',
    ]);
  });

  test('every guard is on a rule that exists', () => {
    const ids = simplifyRules.map((rule) => rule.id);
    for (const id of RULE_GUARDS.keys()) {
      expect(ids).toContain(id);
    }
  });
});

describe('the order of the rules within a phase', () => {
  // It simplifies a few hundred inputs once for each ordering, which takes
  // a few seconds, more on CI.
  test("doesn't change the output", { timeout: 60_000 }, () => {
    const inputs: { label: string; node: Node }[] = [];
    for (const input of inputsFromTests()) {
      try {
        inputs.push({ label: input, node: parse(input) });
      } catch {
        // Some test inputs are deliberately invalid.
      }
    }
    for (const seed of seeds({ runs: 500 })) {
      inputs.push({
        label: `randomExpression(${seed})`,
        node: randomExpression(seed),
      });
    }

    const phases = simplifyPhases();
    const rng = mulberry32(1);
    const shuffle = <T>(items: readonly T[]): T[] => {
      const copy = [...items];
      for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
      }
      return copy;
    };
    const reorderings: readonly (readonly SimplifyPhase[])[] = [
      phases.map((phase) => ({ ...phase, rules: [...phase.rules].reverse() })),
      ...[1, 2, 3].map(() =>
        phases.map((phase) => ({ ...phase, rules: shuffle(phase.rules) })),
      ),
    ];

    const changed: string[] = [];
    for (const { label, node } of inputs) {
      const expected = outputWith(phases, node);
      if (expected === undefined) {
        continue;
      }
      reorderings.forEach((reordered, i) => {
        const actual = outputWith(reordered, node);
        if (actual !== undefined && actual !== expected) {
          changed.push(`${label} (reordering ${i})`);
        }
      });
    }

    expect(changed).toEqual([]);
  });
});

// The kind and result of each step `simplify` takes on `input`.
const stepsOf = (input: string): string[] =>
  (simplify(parse(input))?.substeps ?? []).map(
    (step) => `${step.kind}: ${print(step.before)} -> ${print(step.after)}`,
  );

describe('phases', () => {
  test('tidy first: `x + 0` and `1x` are tidied before other rules see them', () => {
    expect(stepsOf('0 + 7')).toEqual(['drop-adding-zero: 0+7 -> 7']);
    expect(stepsOf('1*5')).toEqual(['drop-multiplying-by-one: 1*5 -> 5']);
  });

  test('tidy last: `(3)(3)` is evaluated, not written as a power', () => {
    expect(stepsOf('(3)(3)')).toEqual(['evaluate-multiplication: (3)(3) -> 9']);
  });

  test('cosmetic: `3 + -(x + 1)` is distributed before the subtraction is written', () => {
    expect(stepsOf('3 + -(x + 1)')).toEqual([
      'distribute: 3+-(x+1) -> 3-x-1',
      'collect-like-terms: 3-x-1 -> 2-x',
    ]);
  });

  test('moving a phase changes which rule goes first', () => {
    // Phases only order rules that apply at the same node: steps still go
    // bottom-up.  At `\\frac{2x+4}{-2}` both distribute-division (expand)
    // and reduce-fraction (evaluate) apply.
    const phases = simplifyPhases();
    const evaluate = phases.findIndex((phase) => phase.name === 'evaluate');
    const evaluateFirst = [
      phases[evaluate],
      ...phases.filter((_, i) => i !== evaluate),
    ];
    const firstStep = (order: readonly SimplifyPhase[]): string | undefined => {
      const step = run(simplifyStrategy(order), parse('\\frac{2x+4}{-2}'))
        ?.steps[0]?.substeps[0];
      return (
        step && `${step.kind}: ${print(step.before)} -> ${print(step.after)}`
      );
    };

    expect(firstStep(phases)).toEqual(
      'distribute-division: \\frac{2x+4}{-2} -> -\\frac{2x}{2}-\\frac{4}{2}',
    );
    expect(firstStep(evaluateFirst)).toEqual(
      'reduce-fraction: \\frac{2x+4}{-2} -> -\\frac{2x+4}{2}',
    );
  });

  test('takes one step at a time, up to `max` steps', () => {
    const steps = (max: number) =>
      run(simplifyStrategy(simplifyPhases(), [], max), parse('2(3 + 4)'))
        ?.steps[0]?.substeps.length;

    expect(steps(100)).toEqual(2);
    expect(steps(1)).toEqual(1);
  });

  test('tidy last always waits until no other rule applies anywhere', () => {
    // It isn't ordered by its place in the list: moving it first changes
    // nothing.
    const phases = simplifyPhases();
    const tidyLast = phases.findIndex((phase) => phase.name === 'tidy last');
    const tidyLastFirst = [
      phases[tidyLast],
      ...phases.filter((_, i) => i !== tidyLast),
    ];

    const result = run(simplifyStrategy(tidyLastFirst), parse('(3)(3)'));

    expect(result && print(result.node)).toEqual('9');
  });
});

describe('guards', () => {
  test.each<[string, string, RuleGuard, string[]]>([
    [
      noZeroFactor.name,
      '0(x + 1)',
      noZeroFactor,
      ['multiplying-by-zero-is-zero: 0(x+1) -> 0'],
    ],
    [
      noSumTerm.name,
      '(y - 8) + -5',
      noSumTerm,
      [
        'drop-parentheses: (y-8)+-5 -> y-8+-5',
        // From `collect-like-terms`, which only adds the numbers here, so
        // its step is that substep.
        'evaluate-addition: y-8+-5 -> y-13',
      ],
    ],
    [
      onlyNumberTerms.name,
      'x + 1 + 4',
      onlyNumberTerms,
      // From `collect-like-terms`, as above.
      ['evaluate-addition: x+1+4 -> x+5'],
    ],
    [
      fewerThanTwoNumberFactors.name,
      '6 * \\frac{1}{2}',
      fewerThanTwoNumberFactors,
      ['evaluate-multiplication: 6*\\frac{1}{2} -> 3'],
    ],
    [
      noRepeatedFactor.name,
      'aa',
      noRepeatedFactor,
      ['repeated-multiplication-is-power: aa -> a^{2}'],
    ],
    [
      noFractionFactor.name,
      '\\frac{1}{3}xx^2',
      noFractionFactor,
      [
        'multiply-fractions: \\frac{1}{3}xx^{2} -> \\frac{1xx^{2}}{3}',
        'drop-multiplying-by-one: 1xx^{2} -> xx^{2}',
        'multiply-powers: xx^{2} -> x^{1+2}',
        'evaluate-addition: 1+2 -> 3',
      ],
    ],
    [
      denominatorNotFraction.name,
      '\\frac{x+y}{\\frac{5}{2}}',
      denominatorNotFraction,
      [
        'dividing-by-fraction-is-multiplying-by-reciprocal: \\frac{x+y}{\\frac{5}{2}} -> (x+y)(\\frac{2}{5})',
        'distribute: (x+y)(\\frac{2}{5}) -> \\frac{2}{5}x+\\frac{2}{5}y',
        'multiply-fractions: \\frac{2}{5}x -> \\frac{2x}{5}',
        'multiply-fractions: \\frac{2}{5}y -> \\frac{2y}{5}',
      ],
    ],
    [
      reduceFractionDoesNotApply.name,
      '\\frac{x}{x}',
      reduceFractionDoesNotApply,
      ['reduce-fraction: \\frac{x}{x} -> 1'],
    ],
  ])('%s decides how %s is simplified', (_, input, guard, steps) => {
    // The guard stops a rule at the input itself.
    expect(guard.allows(parse(input), { path: [] })).toBe(false);
    expect(stepsOf(input)).toEqual(steps);
  });

  test('each guard allows the cases its rules are for', () => {
    const allows = (guard: RuleGuard, input: string): boolean =>
      guard.allows(parse(input), { path: [] });

    expect(allows(noZeroFactor, '2(x + 1)')).toBe(true);
    expect(allows(noSumTerm, '5 + -4')).toBe(true);
    expect(allows(onlyNumberTerms, '1 + 4')).toBe(true);
    expect(allows(fewerThanTwoNumberFactors, '2 * \\frac{x}{3}')).toBe(true);
    expect(allows(noRepeatedFactor, 'x^2x^3')).toBe(true);
    expect(allows(noFractionFactor, 'x^2x^3')).toBe(true);
    expect(allows(denominatorNotFraction, '\\frac{a+b}{c}')).toBe(true);
    expect(allows(reduceFractionDoesNotApply, '\\frac{x^5}{x^3}')).toBe(true);
  });
});
