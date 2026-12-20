import { NodeType } from '@math-blocks/semantic';

import type { PatternRule } from '../rewrite/rule';
import type { Rule, RulePurpose } from '../rewrite/types';
import type { Transform } from '../types';

import { simplify } from './simplify';
import { addNegToSub } from './transforms/add-neg-to-sub';
import { subNegToAdd } from './transforms/sub-neg-to-add';
import { cancelDoubleNeg } from './transforms/cancel-double-neg';
import { dropParens } from './transforms/drop-parens';
import { dropAddIdentity } from './transforms/drop-add-identity';
import { evalMul, evalAdd, evalDiv } from './transforms/eval';
import { addDegrees } from './transforms/add-degrees';
import { collectLikeTerms } from './transforms/collect-like-terms';
import { distribute } from './transforms/distribute';
import { expandPow } from './transforms/expand-pow';
import { distributeDiv } from './transforms/distribute-div';
import { reduceFraction } from './transforms/reduce-fraction';
import { mulFraction } from './transforms/mul-fraction';
import { simplifyMul } from './transforms/simplify-mul';
import { mulByZeroIsZero } from './transforms/mul-by-zero-is-zero';
import { simplifyDivByFrac } from './transforms/simplify-div-by-frac';
import { removePowOne } from './transforms/remove-pow-one';
import { mulToPow } from './transforms/mul-to-pow';
import { multiplyPowers } from './transforms/multiply-powers';
import { dividePowers } from './transforms/divide-powers';
import { powerOfPower } from './transforms/power-of-power';
import { regroupFactors } from './transforms/regroup-factors';
import { evalRoot, multiplyRoots, simplifyRadical } from './transforms/roots';
import {
  cofunctionIdentity,
  evenOddIdentity,
  pythagoreanIdentity,
  quotientToTrig,
  reciprocalToTrig,
  rewriteToCancel,
  TRIG_TYPES,
} from './transforms/trig-identities';

/**
 * What a `simplify` rule does to an expression, so that strategies can refer
 * to groups of rules instead of positions in a list:
 *
 * - 'expand': rewrites an expression into another form, usually a bigger
 *   one, so that later rules can simplify it, e.g. `2(x + 1) -> 2x + 2`,
 *   `(x + 1)^2 -> (x + 1)(x + 1)` or `a / (b/c) -> a(c/b)`.
 * - 'evaluate': does arithmetic: on numbers (`2 + 3 -> 5`), fractions
 *   (`6/8 -> 3/4`), exponents (`x^2 x^3 -> x^5`) or like terms
 *   (`2x + 3x -> 5x`).
 * - 'tidy': removes clutter that other steps leave behind, without doing any
 *   arithmetic, e.g. `1x -> x`, `x + 0 -> x`, `x^1 -> x`, `--x -> x` or
 *   `xx -> x^2`.
 * - 'cosmetic': changes only how the expression is written, e.g.
 *   `a + -b -> a - b`, or dropping parentheses that aren't needed.
 */
export type SimplifyGroup = 'expand' | 'evaluate' | 'tidy' | 'cosmetic';

/** Every `SimplifyGroup`, in the order the groups are listed above. */
export const SIMPLIFY_GROUPS: readonly SimplifyGroup[] = [
  'expand',
  'evaluate',
  'tidy',
  'cosmetic',
];

/** The id of each rule that `simplify` uses. */
export type SimplifyRuleId =
  | 'drop-add-identity'
  | 'simplify-div-by-frac'
  | 'simplify-mul'
  | 'mul-by-zero-is-zero'
  | 'expand-pow'
  | 'distribute'
  | 'distribute-div'
  | 'collect-like-terms'
  | 'drop-parens'
  | 'eval-mul'
  | 'eval-add'
  | 'add-degrees'
  | 'reduce-fraction'
  | 'mul-fraction'
  | 'eval-div'
  | 'mul-to-pow'
  | 'multiply-powers'
  | 'divide-powers'
  | 'power-of-power'
  | 'remove-pow-one'
  | 'add-neg-to-sub'
  | 'sub-neg-to-add'
  | 'eval-root'
  | 'simplify-radical'
  | 'multiply-roots'
  | 'regroup-factors'
  | 'cancel-double-neg'
  | 'pythagorean-identity'
  | 'rewrite-trig-to-cancel'
  | 'quotient-to-trig'
  | 'reciprocal-to-trig'
  | 'even-odd-identity'
  | 'cofunction-identity';

/** A rule that `simplify` uses, with the group it belongs to. */
export type SimplifyRule = Rule & {
  readonly id: SimplifyRuleId;
  readonly group: SimplifyGroup;
  /**
   * The types of node the rule can rewrite. `simplify` only tries the rule
   * at nodes of these types (see `phasedRules`), so a type left out here
   * means a step that's silently never taken. A test in `rules.test.ts`
   * checks that no rule rewrites a node of a type it doesn't list.
   */
  readonly matches: readonly NodeType[];
};

/**
 * Wraps a transform as a rule. The rule calls the transform exactly as
 * `simplify()` does, with the node's ancestors as `path`, and yields the step
 * it returns, if any.
 *
 * @param id The rule's id, e.g. 'drop-add-identity'.
 * @param purpose What the rule is for.  See `RulePurpose`.
 * @param group Which group the rule belongs to.  See `SimplifyGroup`.
 * @param matches The types of node the transform can rewrite.
 * @param transform The transform to wrap.
 * @returns The rule.
 */
const fromTransform = (
  id: SimplifyRuleId,
  purpose: RulePurpose,
  group: SimplifyGroup,
  matches: readonly NodeType[],
  transform: Transform,
): SimplifyRule => ({
  id,
  purpose,
  group,
  matches,
  // An array, not a generator: see `fromRule`.
  apply(node, context) {
    const step = transform(node, context.path, simplify);
    return step ? [step] : [];
  },
});

/**
 * Adds what `simplify` needs to know to a rule made with `rule()`.
 *
 * @param id The rule's id, which must be the one `rule` was given.
 * @param group Which group the rule belongs to.  See `SimplifyGroup`.
 * @param patternRule The rule.
 * @returns The rule, with its group, and the node types its pattern
 *   matches as `matches`.
 * @throws If `patternRule` has a different id, or its pattern can match a
 *   node of any type, which `phasedRules` can't index.
 */
const fromPatternRule = (
  id: SimplifyRuleId,
  group: SimplifyGroup,
  patternRule: PatternRule,
): SimplifyRule => {
  const { matches } = patternRule;
  if (patternRule.id !== id) {
    throw new Error(`expected the rule '${id}', got '${patternRule.id}'`);
  }
  if (!matches) {
    throw new Error(`'${id}' can match any node, so it can't be indexed`);
  }
  return { ...patternRule, id, group, matches };
};

export const dropAddIdentityRule = fromPatternRule(
  'drop-add-identity',
  'tidy',
  dropAddIdentity,
);
export const simplifyDivByFracRule = fromPatternRule(
  'simplify-div-by-frac',
  'expand',
  simplifyDivByFrac,
);
export const simplifyMulRule = fromPatternRule(
  'simplify-mul',
  'tidy',
  simplifyMul,
);
export const mulByZeroIsZeroRule = fromPatternRule(
  'mul-by-zero-is-zero',
  'evaluate',
  mulByZeroIsZero,
);
export const expandPowRule = fromTransform(
  'expand-pow',
  'expand',
  'expand',
  [NodeType.Power],
  expandPow,
);
export const distributeRule: SimplifyRule = {
  ...distribute,
  id: 'distribute',
  group: 'expand',
  // A sum distributes its terms, and a product or negation distributes
  // itself unless it's a term of a sum.
  matches: [NodeType.Add, NodeType.Mul, NodeType.Neg],
};
export const distributeDivRule = fromPatternRule(
  'distribute-div',
  'expand',
  distributeDiv,
);
export const collectLikeTermsRule: SimplifyRule = {
  ...collectLikeTerms,
  id: 'collect-like-terms',
  group: 'evaluate',
  matches: [NodeType.Add],
};
export const dropParensRule = fromPatternRule(
  'drop-parens',
  'cosmetic',
  dropParens,
);
export const evalMulRule = fromPatternRule('eval-mul', 'evaluate', evalMul);
export const evalAddRule = fromPatternRule('eval-add', 'evaluate', evalAdd);
export const addDegreesRule = fromPatternRule(
  'add-degrees',
  'evaluate',
  addDegrees,
);
export const reduceFractionRule = fromTransform(
  'reduce-fraction',
  'simplify',
  'evaluate',
  [NodeType.Div],
  reduceFraction,
);
export const mulFractionRule = fromPatternRule(
  'mul-fraction',
  'evaluate',
  mulFraction,
);
export const evalDivRule = fromPatternRule('eval-div', 'evaluate', evalDiv);
export const mulToPowRule = fromTransform(
  'mul-to-pow',
  'simplify',
  'tidy',
  [NodeType.Mul],
  mulToPow,
);
export const multiplyPowersRule = fromPatternRule(
  'multiply-powers',
  'evaluate',
  multiplyPowers,
);
export const dividePowersRule = fromPatternRule(
  'divide-powers',
  'evaluate',
  dividePowers,
);
export const powerOfPowerRule = fromPatternRule(
  'power-of-power',
  'evaluate',
  powerOfPower,
);
export const removePowOneRule = fromPatternRule(
  'remove-pow-one',
  'tidy',
  removePowOne,
);
export const addNegToSubRule = fromPatternRule(
  'add-neg-to-sub',
  'cosmetic',
  addNegToSub,
);
export const subNegToAddRule = fromPatternRule(
  'sub-neg-to-add',
  'tidy',
  subNegToAdd,
);
export const evalRootRule = fromPatternRule('eval-root', 'evaluate', evalRoot);
export const simplifyRadicalRule = fromPatternRule(
  'simplify-radical',
  'evaluate',
  simplifyRadical,
);
export const multiplyRootsRule = fromPatternRule(
  'multiply-roots',
  'evaluate',
  multiplyRoots,
);
export const regroupFactorsRule = fromPatternRule(
  'regroup-factors',
  'expand',
  regroupFactors,
);
export const cancelDoubleNegRule = fromPatternRule(
  'cancel-double-neg',
  'tidy',
  cancelDoubleNeg,
);
export const pythagoreanIdentityRule: SimplifyRule = {
  ...pythagoreanIdentity,
  id: 'pythagorean-identity',
  group: 'evaluate',
  matches: [NodeType.Add],
};
export const rewriteTrigToCancelRule: SimplifyRule = {
  ...rewriteToCancel,
  id: 'rewrite-trig-to-cancel',
  group: 'expand',
  matches: [NodeType.Mul],
};
export const quotientToTrigRule = fromPatternRule(
  'quotient-to-trig',
  'tidy',
  quotientToTrig,
);
export const reciprocalToTrigRule = fromPatternRule(
  'reciprocal-to-trig',
  'tidy',
  reciprocalToTrig,
);
export const evenOddIdentityRule: SimplifyRule = {
  ...evenOddIdentity,
  id: 'even-odd-identity',
  group: 'evaluate',
  matches: TRIG_TYPES,
};
export const cofunctionIdentityRule: SimplifyRule = {
  ...cofunctionIdentity,
  id: 'cofunction-identity',
  group: 'evaluate',
  matches: TRIG_TYPES,
};

/**
 * The rules `simplify()` uses. Their order doesn't matter: `phases.ts` says
 * which rule `simplify()` applies when more than one applies at a node.
 */
export const simplifyRules: readonly SimplifyRule[] = [
  dropAddIdentityRule,
  simplifyDivByFracRule,
  simplifyMulRule,
  mulByZeroIsZeroRule,
  expandPowRule,
  distributeRule,
  distributeDivRule,
  collectLikeTermsRule,
  dropParensRule,
  evalMulRule,
  evalAddRule,
  addDegreesRule,
  reduceFractionRule,
  mulFractionRule,
  evalDivRule,
  mulToPowRule,
  multiplyPowersRule,
  dividePowersRule,
  powerOfPowerRule,
  removePowOneRule,
  addNegToSubRule,
  subNegToAddRule,
  evalRootRule,
  simplifyRadicalRule,
  multiplyRootsRule,
  regroupFactorsRule,
  cancelDoubleNegRule,
  pythagoreanIdentityRule,
  rewriteTrigToCancelRule,
  quotientToTrigRule,
  reciprocalToTrigRule,
  evenOddIdentityRule,
  cofunctionIdentityRule,
];

/**
 * The rules in `group`, in the order `simplifyRules` lists them.
 *
 * @param group The group to look up.
 * @returns The rules in that group.
 */
export const rulesInGroup = (group: SimplifyGroup): readonly SimplifyRule[] =>
  simplifyRules.filter((rule) => rule.group === group);
