import * as Semantic from '@math-blocks/semantic';

import { choice, guard } from '../rewrite/combinators';
import { fail, firstDerivationOf, fromRule } from '../rewrite/trace';
import { indexByNodeType } from '../rewrite/rule-index';
import { innermost } from '../rewrite/traversals';
import type { Branch, Context, Strategy } from '../rewrite/types';
import { StepKind, type DraftStep } from '../types';

// `rules.ts` imports `simplify.ts`, which imports this module, so the rules
// may not be initialized yet when this module is evaluated. Everything here
// refers to them by id and looks them up when it runs.
import {
  type SimplifyGroup,
  type SimplifyRule,
  type SimplifyRuleId,
  simplifyRules,
} from './rules';
import { negatedBySubtraction } from './transforms/sub-neg-to-add';
import { hasRootsToMultiply } from './transforms/roots';

type Node = Semantic.types.Node;

const { NodeType } = Semantic;

/**
 * A condition a rule must meet at a node before `simplify` applies it there.
 * Guards keep two rules of the same phase from both applying at one node,
 * so the order of the rules within a phase doesn't matter.
 */
export type RuleGuard = {
  /** A name for tests and reports, e.g. 'no-zero-factor'. */
  readonly name: string;
  /** Whether the rule may apply to `node`. */
  readonly allows: (node: Node, context: Context) => boolean;
};

/**
 * The rules `simplify` tries before or after the rules of other phases.
 * At each node, `simplify` uses the first phase that has a rule that
 * applies, and within that phase, the rule that applies.
 */
export type SimplifyPhase = {
  /** A name for tests and reports, e.g. 'tidy first'. */
  readonly name: string;
  /** The group every rule of the phase belongs to. */
  readonly group: SimplifyGroup;
  readonly rules: readonly SimplifyRule[];
  /**
   * Whether the phase holds the deferred tidy rules, which `simplify` only
   * tries once no other rule applies anywhere in the expression.
   */
  readonly deferred: boolean;
};

const isZero = (node: Node): boolean =>
  (node.type === NodeType.Number && node.value === '0') ||
  (node.type === NodeType.Neg && isZero(node.arg));

const withoutNeg = (node: Node): Node =>
  node.type === NodeType.Neg ? withoutNeg(node.arg) : node;

const ruleById = (id: SimplifyRuleId): SimplifyRule | undefined =>
  simplifyRules.find((rule) => rule.id === id);

const numberFactorCount = (node: Node): number =>
  Semantic.util.getFactors(node).filter(Semantic.util.isRational).length;

// Each guard below says which rule goes first when two rules of the same
// phase could both apply at a node.

/**
 * A product with a factor of zero is zero, which `mul-by-zero-is-zero`
 * writes in one step, so the other rules for products leave it alone. For
 * example, `0(x + 1)` becomes `0`, not `0x + 0`.
 */
export const noZeroFactor: RuleGuard = {
  name: 'no-zero-factor',
  allows: (node) => !Semantic.util.getFactors(node).some(isZero),
};

/**
 * `drop-parens` takes the parentheses off a sum inside a sum before the
 * terms are added or rewritten as subtraction, so `(y - 8) + -5` becomes
 * `y - 8 + -5` first.
 */
export const noSumTerm: RuleGuard = {
  name: 'no-sum-term',
  allows: (node) =>
    !Semantic.util.getTerms(node).some((term) => term.type === NodeType.Add),
};

/**
 * `sub-neg-to-add` rewrites subtracting a negative as adding before
 * `drop-add-identity` drops the zeros, so `0 - -4` becomes `0 + 4` and then
 * `4`, rather than `--4`, a subtraction with nothing to subtract from.
 */
export const noSubtractedNegative: RuleGuard = {
  name: 'no-subtracted-negative',
  allows: (node) =>
    !Semantic.util
      .getTerms(node)
      .some((term) => negatedBySubtraction(term) !== undefined),
};

/**
 * In a sum that has terms other than numbers, `collect-like-terms` adds
 * the numbers along with the other like terms, so `eval-add` only adds sums
 * of numbers. For example, `x + 1 + 4` is collected to `x + 5`.
 */
export const onlyNumberTerms: RuleGuard = {
  name: 'only-number-terms',
  allows: (node) =>
    Semantic.util.getTerms(node).every(Semantic.util.isRational),
};

/**
 * `eval-mul` multiplies the numbers in a product first, so `6 * \frac{1}{2}`
 * becomes `3`, not `\frac{(6)(1)}{2}`.
 */
export const fewerThanTwoNumberFactors: RuleGuard = {
  name: 'fewer-than-two-number-factors',
  allows: (node) => numberFactorCount(node) < 2,
};

/**
 * `mul-to-pow` writes a repeated factor as a power before `multiply-powers`
 * adds exponents, so `aa` becomes `a^2`, not `a^{1+1}`.
 */
export const noRepeatedFactor: RuleGuard = {
  name: 'no-repeated-factor',
  allows: (node) => {
    const factors = Semantic.util.getFactors(node);
    return !factors.some((factor, i) =>
      factors
        .slice(i + 1)
        .some((other) => Semantic.util.deepEquals(factor, other)),
    );
  },
};

/**
 * `mul-fraction` multiplies fractions in a product before `multiply-powers`
 * adds exponents, so `\frac{1}{3}xx^2` becomes `\frac{1xx^2}{3}` first.
 */
export const noFractionFactor: RuleGuard = {
  name: 'no-fraction-factor',
  allows: (node) =>
    !Semantic.util
      .getFactors(node)
      .some((factor) => factor.type === NodeType.Div),
};

/**
 * `multiply-roots` multiplies roots with the same index before
 * `multiply-powers` adds exponents, so `x\sqrt{2}x^2\sqrt{3}` becomes
 * `x\sqrt{2 \cdot 3}x^2` first.
 */
export const noRootsToMultiply: RuleGuard = {
  name: 'no-roots-to-multiply',
  allows: (node) => !hasRootsToMultiply(Semantic.util.getFactors(node)),
};

/**
 * Dividing by a fraction is rewritten as multiplying by its reciprocal
 * before the division is split up, so `\frac{x+y}{\frac{5}{2}}` becomes
 * `(x+y)(\frac{2}{5})`, not `\frac{x}{\frac{5}{2}} + \frac{y}{\frac{5}{2}}`.
 */
export const denominatorNotFraction: RuleGuard = {
  name: 'denominator-not-fraction',
  allows: (node) =>
    node.type !== NodeType.Div ||
    withoutNeg(node.args[1]).type !== NodeType.Div,
};

/**
 * A guard that allows a rule only where the rule `id` doesn't apply.
 *
 * @param name The guard's name.
 * @param id The rule that goes first.
 * @returns The guard.
 */
const ruleDoesNotApply = (name: string, id: SimplifyRuleId): RuleGuard => {
  let rule: SimplifyRule | undefined;
  // Whether the rule applies at each node it's been tried at. Several rules
  // can ask at the same node, and nodes aren't changed in place, so each node
  // only needs trying once.
  const appliesAt = new WeakMap<Node, boolean>();
  return {
    name,
    allows: (node, context) => {
      let applies = appliesAt.get(node);
      if (applies === undefined) {
        // Looked up on first use: `rules.ts` and `simplify.ts` import each
        // other, so the rules may not exist yet when this module loads.
        rule ??= ruleById(id);
        const steps = rule?.apply(node, context)[Symbol.iterator]();
        applies = steps ? !steps.next().done : false;
        steps?.return?.();
        appliesAt.set(node, applies);
      }
      return !applies;
    },
  };
};

/**
 * `reduce-fraction` reduces every fraction it can, so `\frac{6}{3}` and
 * `\frac{x}{x}` are reduced to `2` and `1`, not evaluated or written as
 * `x^{1-1}`. The rules with this guard handle the fractions it can't.
 */
export const reduceFractionDoesNotApply: RuleGuard = ruleDoesNotApply(
  'reduce-fraction-does-not-apply',
  'reduce-fraction',
);

/**
 * `distribute` multiplies out a product with a sum as a factor before
 * `regroup-factors` regroups it, so `(ab)(xy - yz)` becomes `abxy - abyz`,
 * not `ab(xy - yz)`. A product that `distribute` leaves alone until it's
 * tidy, such as `(2x)(3x)(x + 1)`, is regrouped first.
 */
export const distributeDoesNotApply: RuleGuard = ruleDoesNotApply(
  'distribute-does-not-apply',
  'distribute',
);

/**
 * `pythagorean-identity` combines `\sin^2 x` and `\cos^2 x`, or `1` and
 * `\cos^2 x`, before `collect-like-terms` adds anything, so
 * `1 - \cos^2 x + 3` becomes `\sin^2 x + 3`, not `4 - \cos^2 x`.
 */
export const pythagoreanIdentityDoesNotApply: RuleGuard = ruleDoesNotApply(
  'pythagorean-identity-does-not-apply',
  'pythagorean-identity',
);

/**
 * `add-degrees` adds angles in degrees as numbers, so `720° - 720°` becomes
 * `0°`, not `collect-like-terms`'s `0`, which drops the unit.
 */
export const addDegreesDoesNotApply: RuleGuard = ruleDoesNotApply(
  'add-degrees-does-not-apply',
  'add-degrees',
);

/**
 * The guards on each rule, by rule id. A rule without an entry has no
 * guards.
 */
export const RULE_GUARDS: ReadonlyMap<SimplifyRuleId, readonly RuleGuard[]> =
  new Map<SimplifyRuleId, readonly RuleGuard[]>([
    ['distribute', [noZeroFactor]],
    ['distribute-div', [denominatorNotFraction]],
    ['regroup-factors', [noZeroFactor, distributeDoesNotApply]],
    ['eval-mul', [noZeroFactor]],
    ['eval-add', [noSumTerm, onlyNumberTerms]],
    ['mul-fraction', [noZeroFactor, fewerThanTwoNumberFactors]],
    ['eval-div', [reduceFractionDoesNotApply]],
    [
      'multiply-powers',
      [
        noZeroFactor,
        fewerThanTwoNumberFactors,
        noRepeatedFactor,
        noFractionFactor,
        noRootsToMultiply,
      ],
    ],
    [
      'multiply-roots',
      [noZeroFactor, fewerThanTwoNumberFactors, noFractionFactor],
    ],
    ['divide-powers', [reduceFractionDoesNotApply]],
    [
      'collect-like-terms',
      [pythagoreanIdentityDoesNotApply, addDegreesDoesNotApply],
    ],
    ['add-neg-to-sub', [noSumTerm]],
    ['drop-add-identity', [noSubtractedNegative]],
  ]);

/**
 * @param rule A rule.
 * @param node A node the rule applies to.
 * @param context Where `node` is.
 * @returns The guards that stop `rule` from applying at `node`.
 */
export const blockingGuards = (
  rule: SimplifyRule,
  node: Node,
  context: Context,
): readonly RuleGuard[] =>
  (RULE_GUARDS.get(rule.id) ?? []).filter((g) => !g.allows(node, context));

/**
 * When a tidy rule cleans up after the other rules:
 *
 * - 'attached': as part of the step that made the mess. The tidy steps
 *   become substeps of that step, so distributing `x(x + 1)` to `x^2 + x`
 *   shows `xx -> x^2` inside the distribute step rather than as a step of
 *   its own. Mess that
 *   no step made, such as `x + 0` in the input, is tidied as if deferred.
 * - 'immediate': as its own step, as soon as it can. At each node it's tried
 *   before any other rule, and `simplify` searches the expression from the
 *   bottom up after every step, so it tidies the first mess it finds.
 * - 'deferred': as its own step, once nothing else can be done: only when no
 *   other rule applies anywhere in the expression. So `(3)(3)` is evaluated
 *   to `9` rather than written as `3^2`, and `(x + 1)(x + 3)` shows
 *   `xx + 4x + 3` before `x^2 + 4x + 3`.
 */
export type TidyTiming = 'attached' | 'immediate' | 'deferred';

/** The timing of each tidy rule, or of the whole tidy group. */
export type TidyTimings = {
  /** The timing of every tidy rule that `rules` doesn't give one. */
  readonly group?: TidyTiming;
  /** The timing of individual tidy rules, by rule id. */
  readonly rules?: Readonly<Partial<Record<SimplifyRuleId, TidyTiming>>>;
};

/**
 * The timings `simplify` uses: `x + 0`, `1x`, negative factors, subtracting
 * a negative, the negative of a negative and powers of one are tidied first,
 * and repeated factors once the arithmetic is done. No rule is attached, so distributing `x(x + 1)`
 * gives `xx + x`, and `xx -> x^2` is a step of its own after it.
 *
 * `\frac{\sin x}{\cos x} -> \tan x` and `\frac{1}{\sec x} -> \cos x` are
 * deferred, as tidy rules are when they aren't listed, because
 * `rewrite-trig-to-cancel` goes the other way to cancel a factor:
 * `\frac{\sin x}{\cos x} \cos x` is multiplied out to
 * `\frac{\sin x \cos x}{\cos x}` and reduced, rather than written as
 * `\tan x \cos x` and back again.
 *
 * Powers of one are tidied first because the arithmetic rules can't evaluate
 * a power: `3^1 + 12` would throw if `3^1` were still there when the sum is
 * evaluated.
 *
 * Subtracting a negative is tidied first so that `2 - (-3)` shows `2 + 3`
 * before `5`, and `5k + (-2k) - (-1)` collects to `3k + 1`, not `3k - (-1)`.
 */
export const DEFAULT_TIDY_TIMINGS: TidyTimings = {
  rules: {
    'drop-add-identity': 'immediate',
    'simplify-mul': 'immediate',
    'mul-to-pow': 'deferred',
    'remove-pow-one': 'immediate',
    'sub-neg-to-add': 'immediate',
    'cancel-double-neg': 'immediate',
  },
};

/**
 * @param rule A tidy rule.
 * @param timings The timings to look it up in.
 * @returns When `rule` tidies: its own timing, else the group's, else
 *   'deferred'.
 * @throws If `rule` isn't a tidy rule.
 */
export const timingOf = (
  rule: SimplifyRule,
  timings: TidyTimings,
): TidyTiming => {
  if (rule.group !== 'tidy') {
    throw new Error(`'${rule.id}' isn't a tidy rule, so it has no timing`);
  }
  return timings.rules?.[rule.id] ?? timings.group ?? 'deferred';
};

/**
 * One of `simplify`'s phases. Most list their rules. A tidy phase holds the
 * tidy rules with one timing instead, so that `TidyTimings` decides which
 * tidy rules it holds.
 */
type PhaseSpec =
  | {
      readonly name: string;
      readonly group: Exclude<SimplifyGroup, 'tidy'>;
      readonly ids: readonly SimplifyRuleId[];
    }
  | {
      readonly name: string;
      readonly group: 'tidy';
      /**
       * The timing of the tidy rules in this phase. The 'deferred' phase also
       * holds the 'attached' rules, to tidy what no step made.
       */
      readonly timing: Exclude<TidyTiming, 'attached'>;
    };

const PHASES: readonly PhaseSpec[] = [
  // Tidying up `x + 0`, `1x` and negative factors first means the other
  // rules never see them, so they don't each have to handle them.
  { name: 'tidy first', group: 'tidy', timing: 'immediate' },
  {
    name: 'expand',
    group: 'expand',
    ids: [
      'simplify-div-by-frac',
      'expand-pow',
      'distribute',
      'distribute-div',
      'regroup-factors',
      'rewrite-trig-to-cancel',
    ],
  },
  {
    name: 'evaluate',
    group: 'evaluate',
    ids: [
      'mul-by-zero-is-zero',
      'collect-like-terms',
      'eval-mul',
      'eval-add',
      'add-degrees',
      'reduce-fraction',
      'mul-fraction',
      'eval-div',
      'multiply-powers',
      'divide-powers',
      'power-of-power',
      'eval-root',
      'simplify-radical',
      'multiply-roots',
      'pythagorean-identity',
      'even-odd-identity',
      'cofunction-identity',
    ],
  },
  // After the arithmetic, so that `(3)(3)` is evaluated to `9` rather than
  // written as `3^2`.
  { name: 'tidy last', group: 'tidy', timing: 'deferred' },
  // Last, so that `3 + -(x + 1)` is distributed to `3 - x - 1` before it
  // could be rewritten as `3 - (x + 1)`.
  {
    name: 'cosmetic',
    group: 'cosmetic',
    ids: ['drop-parens', 'add-neg-to-sub'],
  },
];

/**
 * The phases `simplify` tries at each node, first to last. Immediate tidy
 * rules make up the first phase, and deferred ones the phase after the
 * arithmetic. Attached tidy rules run as part of other rules' steps (see
 * `attachedTidyRules`), and are also in the deferred phase, so that mess no
 * step made still gets tidied.
 *
 * This is a function because `rules.ts` and `simplify.ts` import each other,
 * so `simplifyRules` may not be initialized when this module is evaluated.
 *
 * @param timings When each tidy rule tidies. Defaults to
 *   `DEFAULT_TIDY_TIMINGS`.
 * @returns The phases.
 * @throws If a phase names a rule that doesn't exist or isn't in the phase's
 *   group.
 */
export const simplifyPhases = (
  timings: TidyTimings = DEFAULT_TIDY_TIMINGS,
): readonly SimplifyPhase[] =>
  PHASES.map((phase) => ({
    name: phase.name,
    group: phase.group,
    deferred: phase.group === 'tidy' && phase.timing === 'deferred',
    rules:
      phase.group === 'tidy'
        ? simplifyRules.filter((rule) => {
            if (rule.group !== 'tidy') {
              return false;
            }
            const timing = timingOf(rule, timings);
            return (
              timing === phase.timing ||
              (phase.timing === 'deferred' && timing === 'attached')
            );
          })
        : phase.ids.map((id) => {
            const rule = ruleById(id);
            if (!rule || rule.group !== phase.group) {
              throw new Error(
                `phase '${phase.name}' has no '${phase.group}' rule '${id}'`,
              );
            }
            return rule;
          }),
  }));

/**
 * @param timings When each tidy rule tidies. Defaults to
 *   `DEFAULT_TIDY_TIMINGS`.
 * @returns The tidy rules that tidy as part of another rule's step.
 */
export const attachedTidyRules = (
  timings: TidyTimings = DEFAULT_TIDY_TIMINGS,
): readonly SimplifyRule[] =>
  simplifyRules.filter(
    (rule) => rule.group === 'tidy' && timingOf(rule, timings) === 'attached',
  );

/**
 * @param rule A rule.
 * @returns A strategy that applies `rule` where all of its guards allow it.
 */
const guardedRule = (rule: SimplifyRule): Strategy => {
  const guards = RULE_GUARDS.get(rule.id) ?? [];
  const strategy = fromRule(rule);
  return guards.length === 0
    ? strategy
    : guard(
        (node, context) => guards.every((g) => g.allows(node, context)),
        strategy,
      );
};

// How many tidy steps can be attached to one step. Each tidy rule makes the
// expression smaller, so this is only reached by a step that leaves a great
// deal to tidy, or by two tidy rules that undo each other. Whatever is left
// is tidied afterwards as deferred steps of its own.
const MAX_ATTACHED_STEPS = 100;

// When a step with no substeps gets tidy steps attached, its rewrite becomes
// its first substep. Giving that substep the same kind as the step would show
// the same description twice, so these kinds get a narrower one. A kind not
// listed keeps its own.
const REWRITE_SUBSTEP_KINDS: Partial<Record<StepKind, StepKind>> = {
  [StepKind.MultiplyFractions]: StepKind.WriteAsOneFraction,
  [StepKind.DividingByFractionIsMultiplyingByReciprocal]:
    StepKind.MultiplyByReciprocal,
};

/**
 * The first substep of a step with no substeps that gets tidy steps attached:
 * the step's own rewrite, under a narrower kind where it has one.
 *
 * @param step A step with no substeps.
 * @returns The substep.
 */
const rewriteSubstep = (step: DraftStep): DraftStep => {
  const kind = REWRITE_SUBSTEP_KINDS[step.kind];
  return kind ? ({ ...step, kind } as DraftStep) : step;
};

/**
 * Like `strategy`, a strategy built from one rule, but each of its steps also
 * tidies the expression it produced with `tidy`. The tidy steps become
 * substeps of the step: after its own substeps, or after a copy of the step
 * itself if it had none (see `rewriteSubstep`).
 *
 * @param strategy A strategy from `fromRule`, whose steps each finish the
 *   strategy.
 * @param tidy The tidy rules to apply after each step.
 * @returns The strategy.
 */
const withAttachedTidy = (
  strategy: Strategy,
  tidy: readonly SimplifyRule[],
): Strategy => {
  const tidyStrategy = innermost(choice(...tidy.map(guardedRule)), {
    max: MAX_ATTACHED_STEPS,
  });
  return function* (node, context): Generator<Branch> {
    for (const branch of strategy(node, context)) {
      if (branch.type !== 'step') {
        yield branch;
        continue;
      }
      const tidied = firstDerivationOf(tidyStrategy(branch.node, context));
      if (!tidied || tidied.steps.length === 0) {
        yield branch;
        continue;
      }
      const after = tidied.node;
      // `links` is left out, so `finishStep` composes the step's links from
      // its substeps, which now end at `after`.
      const step = {
        ...branch.step,
        after,
        links: undefined,
        substeps: [
          ...(branch.step.substeps.length > 0
            ? branch.step.substeps
            : [rewriteSubstep(branch.step)]),
          ...tidied.steps,
        ],
      } as DraftStep;
      yield {
        ...branch,
        step,
        node: after,
        next: () => [{ type: 'done', node: after }],
      };
    }
  };
};

/**
 * A strategy that applies one rule at the node it's given: the first phase
 * with a rule that applies, and that phase's rule.
 *
 * It only tries the rules whose `matches` include the node's type, in the
 * same order, so each node costs a few rules instead of all of them. The
 * rules for each type are looked up when the strategy is built.
 *
 * @param phases The phases to try, first to last.
 * @param attached Tidy rules to apply as part of each step of a rule that
 *   isn't a tidy rule. See `TidyTiming`.
 * @returns The strategy. It fails if no rule applies.
 */
export const phasedRules = (
  phases: readonly SimplifyPhase[],
  attached: readonly SimplifyRule[] = [],
): Strategy => {
  // Every rule in phase order. Left-biased choice is associative, so trying
  // them one after another is the same as trying each phase's rules in turn.
  const rules = phases.flatMap((phase) =>
    phase.rules.map((rule) => ({
      rule,
      strategy:
        attached.length > 0 && rule.group !== 'tidy'
          ? withAttachedTidy(guardedRule(rule), attached)
          : guardedRule(rule),
    })),
  );
  const rulesFor = indexByNodeType(rules, ({ rule }) => rule.matches);
  const byType = new Map<string, Strategy>();
  for (const { rule } of rules) {
    for (const type of rule.matches) {
      if (!byType.has(type)) {
        byType.set(type, choice(...rulesFor(type).map((r) => r.strategy)));
      }
    }
  }
  return (node, context) => byType.get(node.type)?.(node, context) ?? fail();
};
