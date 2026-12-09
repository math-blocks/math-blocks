import { run } from '../../rewrite/trace';
import { finishStep } from '../../links';
import { checkLinks, parse, print } from '../../test-util';
import type { DraftStep } from '../../types';
import {
  DEFAULT_TIDY_TIMINGS,
  attachedTidyRules,
  simplifyPhases,
  timingOf,
  type TidyTimings,
} from '../phases';
import { simplifyRules } from '../rules';
import { simplifyWithTimings } from '../simplify';

const ruleById = (id: string) => {
  const rule = simplifyRules.find((r) => r.id === id);
  if (!rule) {
    throw new Error(`no rule '${id}'`);
  }
  return rule;
};

// Each step and substep `simplify` takes on `input` with `timings`, indented
// by depth, leaving out the top-level 'simplify expression' step.
const stepsWith = (timings: TidyTimings, input: string): string[] => {
  const show = (step: DraftStep, depth: number): string[] => [
    `${'  '.repeat(depth)}${step.kind}: ${print(step.before)} -> ${print(step.after)}`,
    ...step.substeps.flatMap((substep) => show(substep, depth + 1)),
  ];
  const step = run(simplifyWithTimings(timings), parse(input))?.steps[0];
  return step ? step.substeps.flatMap((substep) => show(substep, 0)) : [];
};

describe('timingOf', () => {
  test("uses the rule's own timing, then the group's, then 'deferred'", () => {
    const mulToPow = ruleById('mul-to-pow');

    expect(timingOf(mulToPow, {})).toEqual('deferred');
    expect(timingOf(mulToPow, { group: 'attached' })).toEqual('attached');
    expect(
      timingOf(mulToPow, {
        group: 'attached',
        rules: { 'mul-to-pow': 'immediate' },
      }),
    ).toEqual('immediate');
  });

  test("throws for a rule that isn't a tidy rule", () => {
    expect(() => timingOf(ruleById('distribute'), {})).toThrow(
      "'distribute' isn't a tidy rule",
    );
  });
});

describe('the default timings', () => {
  // `simplify` builds its strategy from `simplifyPhases()` with no attached
  // rules, so these two tests pin down which phases `simplify` uses.
  test('put each tidy rule in the phase simplify uses', () => {
    expect(
      simplifyPhases(DEFAULT_TIDY_TIMINGS).map(
        (phase) => `${phase.name}: ${phase.rules.map((r) => r.id).join(', ')}`,
      ),
    ).toEqual([
      'tidy first: drop-add-identity, simplify-mul, remove-pow-one, sub-neg-to-add, cancel-double-neg',
      'expand: simplify-div-by-frac, expand-pow, distribute, distribute-div, regroup-factors',
      'evaluate: mul-by-zero-is-zero, collect-like-terms, eval-mul, eval-add, reduce-fraction, mul-fraction, eval-div, multiply-powers, divide-powers, eval-root, simplify-radical, multiply-roots',
      'tidy last: mul-to-pow',
      'cosmetic: drop-parens, add-neg-to-sub',
    ]);
  });

  test('attach no rule, so no step gets extra tidy substeps', () => {
    expect(attachedTidyRules(DEFAULT_TIDY_TIMINGS)).toEqual([]);
  });
});

describe('immediate', () => {
  test('tidies before any other rule at the node', () => {
    // `mul-to-pow` is deferred by default, so `(3)(3)` is evaluated.
    expect(stepsWith({}, '(3)(3)')).toEqual([
      'evaluate-multiplication: (3)(3) -> 9',
    ]);
    expect(
      stepsWith({ rules: { 'mul-to-pow': 'immediate' } }, '(3)(3)'),
    ).toEqual(['repeated-multiplication-is-power: (3)(3) -> 3^{2}']);
  });
});

describe('deferred', () => {
  test('tidies only when no other rule applies anywhere', () => {
    // `xx` comes before `1 + 2`, but is only written as a power once the
    // sum has been evaluated.
    expect(stepsWith(DEFAULT_TIDY_TIMINGS, 'xx + 1 + 2')).toEqual([
      'collect-like-terms: xx+1+2 -> xx+3',
      '  evaluate-addition: xx+1+2 -> xx+3',
      'repeated-multiplication-is-power: xx -> x^{2}',
    ]);
  });

  test('tidies only when no expand or evaluate rule applies at the node', () => {
    // `simplify-mul` is immediate by default.
    expect(stepsWith(DEFAULT_TIDY_TIMINGS, '1*5')).toEqual([
      'simplify-multiplication: 1*5 -> 5',
      '  drop-multiplying-by-one: 1*5 -> 5',
    ]);
    expect(stepsWith({ rules: { 'simplify-mul': 'deferred' } }, '1*5')).toEqual(
      ['evaluate-multiplication: 1*5 -> 5'],
    );
  });
});

describe('attached', () => {
  test('makes the tidy steps substeps of the step that needed them', () => {
    expect(
      stepsWith({ rules: { 'mul-to-pow': 'attached' } }, '(x + 1)(x + 3)'),
    ).toEqual([
      'distribute: (x+1)(x+3) -> x(x+3)+(x+3)',
      '  multiply-each-term: (x+1)(x+3) -> x(x+3)+1(x+3)',
      '  multiply-monomials: 1(x+3) -> x+3',
      'distribute: x(x+3)+(x+3) -> x^{2}+3x+(x+3)',
      '  multiply-each-term: x(x+3) -> xx+(x)(3)',
      '  multiply-monomials: (x)(3) -> 3x',
      '  repeated-multiplication-is-power: xx -> x^{2}',
      'drop-parentheses: x^{2}+3x+(x+3) -> x^{2}+3x+x+3',
      'collect-like-terms: x^{2}+3x+x+3 -> x^{2}+4x+3',
      '  write-coefficients: x^{2}+3x+x+3 -> x^{2}+3x+1x+3',
      '  factor-variable-part-of-like-terms: x^{2}+3x+1x+3 -> x^{2}+(3+1)x+3',
      '  compute-new-coefficients: x^{2}+(3+1)x+3 -> x^{2}+4x+3',
    ]);
  });

  // `multiply-fractions` rewrites `\frac{1}{6}x` to `\frac{1x}{6}` in one step,
  // with no substeps, and `simplify-mul` then tidies `1x` to `x`. Attached,
  // the tidy step becomes a substep of the `multiply-fractions` step, which
  // then ends at `\frac{x}{6}`. A step's substeps go from its `before` to its
  // `after`, so the rewrite itself becomes the first substep, as
  // `write-as-one-fraction` so that it doesn't repeat the step's kind.
  test('keeps a step without substeps as the first substep', () => {
    expect(
      stepsWith(
        { rules: { 'simplify-mul': 'attached' } },
        '\\frac{x}{2}-\\frac{x}{3}',
      ).slice(-4),
    ).toEqual([
      'multiply-fractions: \\frac{1}{6}x -> \\frac{x}{6}',
      '  write-as-one-fraction: \\frac{1}{6}x -> \\frac{1x}{6}',
      '  simplify-multiplication: 1x -> x',
      '    drop-multiplying-by-one: 1x -> x',
    ]);
  });

  test("gives a reciprocal step's rewrite its own kind too", () => {
    expect(
      stepsWith({ group: 'attached' }, '\\frac{2}{-\\frac{1}{y}}').slice(0, 3),
    ).toEqual([
      'dividing-by-fraction-is-multiplying-by-reciprocal: \\frac{2}{-\\frac{1}{y}} -> -(2)(\\frac{y}{1})',
      '  multiply-by-reciprocal: \\frac{2}{-\\frac{1}{y}} -> (2)(-\\frac{y}{1})',
      '  simplify-multiplication: (2)(-\\frac{y}{1}) -> -(2)(\\frac{y}{1})',
    ]);
  });

  test('tidies mess that no step made as a deferred step', () => {
    expect(stepsWith({ group: 'attached' }, 'x + 0')).toEqual([
      'drop-adding-zero: x+0 -> x',
    ]);
    expect(stepsWith({ group: 'attached' }, '1x')).toEqual([
      'simplify-multiplication: 1x -> x',
      '  drop-multiplying-by-one: 1x -> x',
    ]);
  });

  test('gives the step links that end at its new result', () => {
    for (const input of [
      '(x + 1)(x + 3)',
      '\\frac{x}{2}-\\frac{x}{3}',
      '2(x + 0)',
    ]) {
      const step = run(simplifyWithTimings({ group: 'attached' }), parse(input))
        ?.steps[0];

      expect(step).toBeDefined();
      expect(() => checkLinks(finishStep(step as DraftStep))).not.toThrow();
    }
  });

  test('can be set for the whole tidy group', () => {
    expect(
      stepsWith({ group: 'attached' }, '(x + 1)(x + 3)').filter((line) =>
        line.includes('repeated-multiplication-is-power'),
      ),
    ).toEqual(['  repeated-multiplication-is-power: xx -> x^{2}']);
  });
});
