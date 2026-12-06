import * as Semantic from '@math-blocks/semantic';

import { choice, guard, named, repeat, tryS } from '../rewrite/combinators';
import { fromRule, run } from '../rewrite/trace';
import { bottomup } from '../rewrite/traversals';
import type { Branch, Strategy } from '../rewrite/types';
import { StepKind, type DraftStep } from '../types';

import { simplifyRules } from './rules';

// TODO:
// - negOfNegIsPos

// Like `strategy`, but fails when `strategy` would finish without taking a
// step. The outer loop below uses it to stop once a pass changes nothing.
const progress = (strategy: Strategy): Strategy =>
  function* (node, context): Generator<Branch> {
    for (const branch of strategy(node, context)) {
      if (branch.type === 'step') {
        yield branch;
      }
    }
  };

// `simplify()` as a strategy:
//
//   named(repeat≤10(bottomup(repeat≤10(choice(rules)) at numeric nodes)))
//
// At each numeric node, on the way back up the tree, the first rule that
// applies wins, and the rules are tried again at the same node up to 10
// times. A rewritten node's new children aren't simplified until the next
// pass. The outer loop repeats the pass up to 10 times, until a pass takes
// no steps.
//
// It's built on first use because `rules.ts` imports `simplify` from this
// module (each rule passes it to its transform), so `simplifyRules` may not
// be initialized yet when this module is evaluated.
let simplifyStrategy: Strategy | undefined;
const getSimplifyStrategy = (): Strategy => {
  simplifyStrategy ??= named(
    StepKind.SimplifyExpression,
    'simplify expression',
    repeat(
      progress(
        bottomup(
          tryS(
            guard(
              // TODO: get rid of this check so that we can simplify other
              // types of expressions, e.g. logic expressions.
              Semantic.util.isNumeric,
              repeat(choice(...simplifyRules.map(fromRule)), { max: 10 }),
            ),
          ),
        ),
      ),
      { max: 10 },
    ),
  );
  return simplifyStrategy;
};

// TODO: Make simplify configurable so that we can get different behaviours.
// For instance, someetimes we might not want to allow evaluation of expressions.
export function simplify(node: Semantic.types.Node): DraftStep | void {
  // `named` groups all the steps into one, or takes no step if there were
  // none.
  return run(getSimplifyStrategy(), node)?.steps[0];
}
