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
 * Wraps a transform as a rule. The rule calls the transform exactly as
 * `simplify()` does, with the node's ancestors as `path`, and yields the step
 * it returns, if any.
 *
 * @param id The rule's id, e.g. 'drop-add-identity'.
 * @param purpose What the rule is for.  See `RulePurpose`.
 * @param transform The transform to wrap.
 * @returns The rule.
 */
const fromTransform = (
  id: string,
  purpose: RulePurpose,
  transform: Transform,
): Rule => ({
  id,
  purpose,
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
  dropAddIdentity,
);
export const simplifyDivByFracRule = fromTransform(
  'simplify-div-by-frac',
  'simplify',
  simplifyDivByFrac,
);
export const simplifyMulRule = fromTransform(
  'simplify-mul',
  'simplify',
  simplifyMul,
);
export const mulByZeroIsZeroRule = fromTransform(
  'mul-by-zero-is-zero',
  'simplify',
  mulByZeroIsZero,
);
export const expandPowRule = fromTransform('expand-pow', 'expand', expandPow);
export const distributeRule = fromTransform('distribute', 'expand', distribute);
export const distributeDivRule = fromTransform(
  'distribute-div',
  'expand',
  distributeDiv,
);
export const collectLikeTermsRule = fromTransform(
  'collect-like-terms',
  'simplify',
  collectLikeTerms,
);
export const dropParensRule = fromTransform(
  'drop-parens',
  'simplify',
  dropParens,
);
export const evalMulRule = fromTransform('eval-mul', 'simplify', evalMul);
export const evalAddRule = fromTransform('eval-add', 'simplify', evalAdd);
export const reduceFractionRule = fromTransform(
  'reduce-fraction',
  'simplify',
  reduceFraction,
);
export const mulFractionRule = fromTransform(
  'mul-fraction',
  'simplify',
  mulFraction,
);
export const evalDivRule = fromTransform('eval-div', 'simplify', evalDiv);
export const mulToPowRule = fromTransform('mul-to-pow', 'simplify', mulToPow);
export const multiplyPowersRule = fromTransform(
  'multiply-powers',
  'simplify',
  multiplyPowers,
);
export const dividePowersRule = fromTransform(
  'divide-powers',
  'simplify',
  dividePowers,
);
export const removePowOneRule = fromTransform(
  'remove-pow-one',
  'simplify',
  removePowOne,
);
export const addNegToSubRule = fromTransform(
  'add-neg-to-sub',
  'simplify',
  addNegToSub,
);

/**
 * The rules `simplify()` tries at each node, in order. The first one that
 * applies wins, so the order matters; see the comments below.
 */
export const simplifyRules: readonly Rule[] = [
  dropAddIdentityRule,

  simplifyDivByFracRule,
  simplifyMulRule, // We do this first so that we don't repeat what it does in other transforms
  mulByZeroIsZeroRule,

  expandPowRule,
  distributeRule,
  distributeDivRule,
  collectLikeTermsRule,
  dropParensRule,

  evalMulRule, // we want to eval multiplication before mulToPower to avoid (3)(3) -> 3^2
  evalAddRule,
  reduceFractionRule,
  mulFractionRule,
  evalDivRule,
  mulToPowRule,
  multiplyPowersRule,
  dividePowersRule,
  removePowOneRule,

  // We put this last so that we don't covert 3 + -(x + 1) to 3 - (x + 1)
  // before distributing.
  addNegToSubRule,
];
