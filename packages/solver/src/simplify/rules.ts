import type { Rule, RulePurpose } from '../rewrite/types';
import type { Transform } from '../types';

import { simplify } from './simplify';
import { addNegToSub } from './transforms/add-neg-to-sub';
import { dropParens } from './transforms/drop-parens';
import { dropAddIdentity } from './transforms/drop-add-identity';
import { evalMul, evalAdd, evalDiv } from './transforms/eval';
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
 *   arithmetic, e.g. `1x -> x`, `x + 0 -> x`, `x^1 -> x` or `xx -> x^2`.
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
  | 'reduce-fraction'
  | 'mul-fraction'
  | 'eval-div'
  | 'mul-to-pow'
  | 'multiply-powers'
  | 'divide-powers'
  | 'remove-pow-one'
  | 'add-neg-to-sub';

/** A rule that `simplify` uses, with the group it belongs to. */
export type SimplifyRule = Rule & {
  readonly id: SimplifyRuleId;
  readonly group: SimplifyGroup;
};

/**
 * Wraps a transform as a rule. The rule calls the transform exactly as
 * `simplify()` does, with the node's ancestors as `path`, and yields the step
 * it returns, if any.
 *
 * @param id The rule's id, e.g. 'drop-add-identity'.
 * @param purpose What the rule is for.  See `RulePurpose`.
 * @param group Which group the rule belongs to.  See `SimplifyGroup`.
 * @param transform The transform to wrap.
 * @returns The rule.
 */
const fromTransform = (
  id: SimplifyRuleId,
  purpose: RulePurpose,
  group: SimplifyGroup,
  transform: Transform,
): SimplifyRule => ({
  id,
  purpose,
  group,
  *apply(node, context) {
    const step = transform(node, context.path, simplify);
    if (step) {
      yield step;
    }
  },
});

export const dropAddIdentityRule = fromTransform(
  'drop-add-identity',
  'simplify',
  'tidy',
  dropAddIdentity,
);
export const simplifyDivByFracRule = fromTransform(
  'simplify-div-by-frac',
  'simplify',
  'expand',
  simplifyDivByFrac,
);
export const simplifyMulRule = fromTransform(
  'simplify-mul',
  'simplify',
  'tidy',
  simplifyMul,
);
export const mulByZeroIsZeroRule = fromTransform(
  'mul-by-zero-is-zero',
  'simplify',
  'evaluate',
  mulByZeroIsZero,
);
export const expandPowRule = fromTransform(
  'expand-pow',
  'expand',
  'expand',
  expandPow,
);
export const distributeRule = fromTransform(
  'distribute',
  'expand',
  'expand',
  distribute,
);
export const distributeDivRule = fromTransform(
  'distribute-div',
  'expand',
  'expand',
  distributeDiv,
);
export const collectLikeTermsRule = fromTransform(
  'collect-like-terms',
  'simplify',
  'evaluate',
  collectLikeTerms,
);
export const dropParensRule = fromTransform(
  'drop-parens',
  'simplify',
  'cosmetic',
  dropParens,
);
export const evalMulRule = fromTransform(
  'eval-mul',
  'simplify',
  'evaluate',
  evalMul,
);
export const evalAddRule = fromTransform(
  'eval-add',
  'simplify',
  'evaluate',
  evalAdd,
);
export const reduceFractionRule = fromTransform(
  'reduce-fraction',
  'simplify',
  'evaluate',
  reduceFraction,
);
export const mulFractionRule = fromTransform(
  'mul-fraction',
  'simplify',
  'evaluate',
  mulFraction,
);
export const evalDivRule = fromTransform(
  'eval-div',
  'simplify',
  'evaluate',
  evalDiv,
);
export const mulToPowRule = fromTransform(
  'mul-to-pow',
  'simplify',
  'tidy',
  mulToPow,
);
export const multiplyPowersRule = fromTransform(
  'multiply-powers',
  'simplify',
  'evaluate',
  multiplyPowers,
);
export const dividePowersRule = fromTransform(
  'divide-powers',
  'simplify',
  'evaluate',
  dividePowers,
);
export const removePowOneRule = fromTransform(
  'remove-pow-one',
  'simplify',
  'tidy',
  removePowOne,
);
export const addNegToSubRule = fromTransform(
  'add-neg-to-sub',
  'simplify',
  'cosmetic',
  addNegToSub,
);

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
  reduceFractionRule,
  mulFractionRule,
  evalDivRule,
  mulToPowRule,
  multiplyPowersRule,
  dividePowersRule,
  removePowOneRule,
  addNegToSubRule,
];

/**
 * The rules in `group`, in the order `simplifyRules` lists them.
 *
 * @param group The group to look up.
 * @returns The rules in that group.
 */
export const rulesInGroup = (group: SimplifyGroup): readonly SimplifyRule[] =>
  simplifyRules.filter((rule) => rule.group === group);
