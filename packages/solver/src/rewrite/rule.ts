import * as Semantic from '@math-blocks/semantic';

import type { DraftStep, NodeLink } from '../types';

import type { PlainStepKind } from './combinators';
import {
  cannotMatch,
  instantiate,
  match,
  matchesAtMostOnce,
  rootTypes,
  type Bindings,
  type NoBindings,
  type Pattern,
} from './pattern';
import type { Context, Rule, RulePurpose } from './types';

type Node = Semantic.types.Node;

/** A replacement that comes with steps of its own, such as `evalAdd`'s. */
export type Replacement = {
  /** What the matched node becomes. */
  readonly after: Node;
  /** The steps from the matched node to `after`, as the step's substeps. */
  readonly substeps: readonly DraftStep[];
  /**
   * The step's links, for a step whose links `finishStep` can't work out
   * from its substeps, such as one that copies a node. Leave it out to let
   * `finishStep` fill them in.
   */
  readonly links?: readonly NodeLink[];
  /**
   * What the step assumes, such as `x \neq 0` for a factor `x` that it
   * cancels (see `Step.restrictions`).  Leave it out when the step keeps the
   * domain.
   */
  readonly restrictions?: readonly Semantic.types.Neq[];
};

/**
 * What a replacement function is given besides the match's bindings.
 */
export type MatchInfo = {
  /** The node the pattern matched. */
  readonly node: Node;
  /** Where the node is. */
  readonly context: Context;
};

/**
 * How to describe a declarative rule to `rule`. `B` is what `match` binds,
 * and `T` is what a template `replace` uses.
 */
export type RuleSpec<
  K extends PlainStepKind,
  B extends Bindings,
  T extends Bindings = NoBindings,
> = {
  /** Stable identifier, e.g. 'mul-by-zero-is-zero'. */
  readonly id: string;
  /** What the rule is for. See `RulePurpose`. */
  readonly purpose: RulePurpose;
  /** The kind of step the rule takes. */
  readonly kind: K;
  /** The pattern the node must match. See `pattern.ts`. */
  readonly match: Pattern<B>;
  /**
   * Whether the rule may rewrite this match. Conditions fail closed: return
   * `true` only when the condition is known to hold. If it can't be shown,
   * such as `x ≠ 0` for an `x` nothing is known about, return `false`, and
   * the rule doesn't fire. Leave it out to allow every match.
   */
  readonly condition?: (bindings: B, info: MatchInfo) => boolean;
  /**
   * What the node becomes: a template built from the pattern helpers, which
   * `instantiate` fills in with the match's bindings, or a function, for
   * rules that need code, such as computing a gcd. A function can return
   * `undefined` when it finds the match can't be rewritten after all, or a
   * `Replacement` to give the step substeps.
   */
  readonly replace:
    | Pattern<T>
    | ((bindings: B, info: MatchInfo) => Node | Replacement | undefined);
  /**
   * When `replace` gives the step exactly one substep, use that substep as
   * the step, so that a step that does only one thing shows that thing's
   * kind. The substep must go from the matched node to `after`. Off by
   * default.
   */
  readonly inlineSingleSubstep?: boolean;
};

// The names a template uses that `match` doesn't bind, or binds to
// something else, such as a `bind` for a `rest`.
type UnboundTemplateNames<B extends Bindings, T extends Bindings> = {
  [Name in keyof T]: Name extends keyof B
    ? B[Name] extends T[Name]
      ? never
      : Name
    : Name;
}[keyof T];

// Makes `rule`'s argument fail to type-check when its template uses a
// name that `match` doesn't bind, giving the name in the error.
type TemplateCheck<B extends Bindings, T extends Bindings> = [
  UnboundTemplateNames<B, T>,
] extends [never]
  ? unknown
  : {
      readonly replace: `replace uses names match doesn't bind: ${UnboundTemplateNames<B, T> & string}`;
    };

/** A rule made by `rule`, which also says which nodes it can match. */
export type PatternRule = Rule & {
  /** The pattern the rule matches. */
  readonly pattern: Pattern;
  /**
   * The types of node the pattern can match, or `undefined` if it can match
   * any node. See `rootTypes`.
   */
  readonly matches: readonly Semantic.NodeType[] | undefined;
};

const toReplacement = (
  result: Node | Replacement | undefined,
): Replacement | undefined =>
  result === undefined
    ? undefined
    : 'after' in result && 'substeps' in result
      ? result
      : { after: result, substeps: [] };

/**
 * Makes a rule from a pattern, a condition and a replacement:
 *
 * ```ts
 * const mulByZeroIsZero = rule({
 *   id: 'mul-by-zero-is-zero',
 *   purpose: 'simplify',
 *   kind: StepKind.MultiplyingByZeroIsZero,
 *   match: mul(rest('before'), bind('z'), rest('after')),
 *   condition: ({ z }) => isZero(z),
 *   replace: num('0'),
 * });
 * ```
 *
 * The rule yields one step for each match that meets the condition, in the
 * order `match` finds them, with the node as the step's `before` and the
 * replacement as its `after`. A match whose replacement equals an earlier
 * step's `after` is skipped, so `0 \cdot x \cdot 0` gives one step, not one
 * for each zero. Steps leave out `links`, so `finishStep` fills them in,
 * unless the replacement gives them.
 *
 * @param spec The rule's id, purpose, kind, pattern, condition and
 *   replacement. See `RuleSpec`.
 * @returns The rule.
 * @throws If `spec.replace` is a pattern that can't be used as a template.
 *   That's thrown when the rule is first applied, by `instantiate`.
 */
export const rule = <
  K extends PlainStepKind,
  B extends Bindings,
  T extends Bindings = NoBindings,
>(
  spec: RuleSpec<K, B, T> & TemplateCheck<B, T>,
): PatternRule => {
  const { id, purpose, kind, condition, replace, inlineSingleSubstep } = spec;
  const pattern = spec.match;
  // The step for one match, or `undefined` if the condition turns it down or
  // `replace` finds it can't be rewritten after all.
  const stepFor = (bindings: B, info: MatchInfo): DraftStep | undefined => {
    if (condition && !condition(bindings, info)) {
      return undefined;
    }
    const replacement = toReplacement(
      typeof replace === 'function'
        ? replace(bindings, info)
        : instantiate(replace, bindings),
    );
    if (!replacement) {
      return undefined;
    }
    if (inlineSingleSubstep && replacement.substeps.length === 1) {
      const [only] = replacement.substeps;
      return replacement.links ? { ...only, links: replacement.links } : only;
    }
    // TypeScript can't check this assignment because the `Step` union has
    // too many members to match `kind` against. It's safe for the same
    // reason as in `named`: every `PlainStepKind` belongs to a variant with
    // exactly these fields.
    return {
      kind,
      before: info.node,
      after: replacement.after,
      substeps: replacement.substeps,
      ...(replacement.links ? { links: replacement.links } : {}),
      ...(replacement.restrictions?.length
        ? { restrictions: replacement.restrictions }
        : {}),
    } as unknown as DraftStep;
  };
  // Every step, one for each match with a different result.
  const applyEach = function* (
    node: Node,
    context: Context,
  ): Generator<DraftStep> {
    const info: MatchInfo = { node, context };
    const afters: Node[] = [];
    for (const bindings of match(pattern, node)) {
      const step = stepFor(bindings, info);
      if (
        !step ||
        afters.some((after) => Semantic.util.deepEquals(after, step.after))
      ) {
        continue;
      }
      afters.push(step.after);
      yield step;
    }
  };
  return {
    id,
    purpose,
    pattern,
    matches: rootTypes(pattern),
    // Most nodes a rule is tried at don't match, so a pattern that can
    // match in at most one way gives its step, or none, as an array,
    // without the cost of a generator.
    apply: matchesAtMostOnce(pattern)
      ? (node, context) => {
          for (const bindings of match(pattern, node)) {
            const step = stepFor(bindings, { node, context });
            return step ? [step] : [];
          }
          return [];
        }
      : (node, context) =>
          // Skip starting the generator where the pattern clearly can't
          // match, such as a product with no factor that could be zero.
          cannotMatch(pattern, node) ? [] : applyEach(node, context),
  };
};
