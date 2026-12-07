import * as Semantic from '@math-blocks/semantic';

import { choice, guard } from '../rewrite/combinators';
import { fromRule } from '../rewrite/trace';
import type { Context, Strategy } from '../rewrite/types';

// `rules.ts` imports `simplify.ts`, which imports this module, so the rules
// may not be initialized yet when this module is evaluated. Everything here
// refers to them by id and looks them up when it runs.
import {
  type SimplifyGroup,
  type SimplifyRule,
  type SimplifyRuleId,
  simplifyRules,
} from './rules';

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
};

const isZero = (node: Node): boolean =>
  (node.type === NodeType.Number && node.value === '0') ||
  (node.type === NodeType.Neg && isZero(node.arg));

const withoutNeg = (node: Node): Node =>
  node.type === NodeType.Neg ? withoutNeg(node.arg) : node;

const ruleById = (id: SimplifyRuleId): SimplifyRule | undefined =>
  simplifyRules.find((rule) => rule.id === id);

const numberFactorCount = (node: Node): number =>
  Semantic.util.getFactors(node).filter(Semantic.util.isNumber).length;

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
 * In a sum that has terms other than numbers, `collect-like-terms` adds
 * the numbers along with the other like terms, so `eval-add` only adds sums
 * of numbers. For example, `x + 1 + 4` is collected to `x + 5`.
 */
export const onlyNumberTerms: RuleGuard = {
  name: 'only-number-terms',
  allows: (node) => Semantic.util.getTerms(node).every(Semantic.util.isNumber),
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
 * `reduce-fraction` reduces every fraction it can, so `\frac{6}{3}` and
 * `\frac{x}{x}` are reduced to `2` and `1`, not evaluated or written as
 * `x^{1-1}`. The rules with this guard handle the fractions it can't.
 */
let reduceFraction: SimplifyRule | undefined;
// Whether reduce-fraction applies at each node it's been tried at. Both
// eval-div and divide-powers ask at the same Div nodes, and nodes aren't
// changed in place, so each node only needs trying once.
const reduceFractionApplies = new WeakMap<Node, boolean>();

export const reduceFractionDoesNotApply: RuleGuard = {
  name: 'reduce-fraction-does-not-apply',
  allows: (node, context) => {
    let applies = reduceFractionApplies.get(node);
    if (applies === undefined) {
      // Looked up on first use: `rules.ts` and `simplify.ts` import each
      // other, so the rules may not exist yet when this module loads.
      reduceFraction ??= ruleById('reduce-fraction');
      const steps = reduceFraction?.apply(node, context)[Symbol.iterator]();
      applies = steps ? !steps.next().done : false;
      steps?.return?.();
      reduceFractionApplies.set(node, applies);
    }
    return !applies;
  },
};

/**
 * The guards on each rule, by rule id. A rule without an entry has no
 * guards.
 */
export const RULE_GUARDS: ReadonlyMap<SimplifyRuleId, readonly RuleGuard[]> =
  new Map<SimplifyRuleId, readonly RuleGuard[]>([
    ['distribute', [noZeroFactor]],
    ['distribute-div', [denominatorNotFraction]],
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
      ],
    ],
    ['divide-powers', [reduceFractionDoesNotApply]],
    ['add-neg-to-sub', [noSumTerm]],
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

const PHASES: readonly {
  readonly name: string;
  readonly group: SimplifyGroup;
  readonly ids: readonly SimplifyRuleId[];
}[] = [
  // Tidying up `x + 0`, `1x` and negative factors first means the other
  // rules never see them, so they don't each have to handle them.
  {
    name: 'tidy first',
    group: 'tidy',
    ids: ['drop-add-identity', 'simplify-mul'],
  },
  {
    name: 'expand',
    group: 'expand',
    ids: ['simplify-div-by-frac', 'expand-pow', 'distribute', 'distribute-div'],
  },
  {
    name: 'evaluate',
    group: 'evaluate',
    ids: [
      'mul-by-zero-is-zero',
      'collect-like-terms',
      'eval-mul',
      'eval-add',
      'reduce-fraction',
      'mul-fraction',
      'eval-div',
      'multiply-powers',
      'divide-powers',
    ],
  },
  // After the arithmetic, so that `(3)(3)` is evaluated to `9` rather than
  // written as `3^2`.
  {
    name: 'tidy last',
    group: 'tidy',
    ids: ['mul-to-pow', 'remove-pow-one'],
  },
  // Last, so that `3 + -(x + 1)` is distributed to `3 - x - 1` before it
  // could be rewritten as `3 - (x + 1)`.
  {
    name: 'cosmetic',
    group: 'cosmetic',
    ids: ['drop-parens', 'add-neg-to-sub'],
  },
];

/**
 * The phases `simplify` tries at each node, first to last.
 *
 * This is a function because `rules.ts` and `simplify.ts` import each other,
 * so `simplifyRules` may not be initialized when this module is evaluated.
 *
 * @returns The phases.
 * @throws If a phase names a rule that doesn't exist or isn't in the phase's
 *   group.
 */
export const simplifyPhases = (): readonly SimplifyPhase[] =>
  PHASES.map(({ name, group, ids }) => ({
    name,
    group,
    rules: ids.map((id) => {
      const rule = ruleById(id);
      if (!rule || rule.group !== group) {
        throw new Error(`phase '${name}' has no '${group}' rule '${id}'`);
      }
      return rule;
    }),
  }));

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

/**
 * A strategy that applies one rule at the node it's given: the first phase
 * with a rule that applies, and that phase's rule.
 *
 * @param phases The phases to try, first to last.
 * @returns The strategy. It fails if no rule applies.
 */
export const phasedRules = (phases: readonly SimplifyPhase[]): Strategy =>
  choice(...phases.map((phase) => choice(...phase.rules.map(guardedRule))));
