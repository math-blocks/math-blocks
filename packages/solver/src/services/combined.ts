import * as Semantic from '@math-blocks/semantic';

import type { Context } from '../rewrite/types';
import { simplifyRules } from '../simplify/rules';
import { StepKind, type DraftStep } from '../types';

import { type MistakeStep, mistakeRules } from './mistakes';
import { orderKey, similar } from './ready-similar';
import { rewritesAnywhere, type Rewriting } from './rewrites';

type Node = Semantic.types.Node;

const { NodeType, builders } = Semantic;

/** One rule application in a sequence that explains a student's step. */
export type Move = {
  /** The rule's id, such as 'collect-like-terms' or a mistake rule's id. */
  readonly rule: string;
  /** The step, with `before` the part of the expression it changed. */
  readonly step: DraftStep | MistakeStep;
  /** The whole expression after the step. */
  readonly node: Node;
};

/** A sequence of rule applications that reaches the student's expression. */
export type Explanation = {
  readonly moves: readonly Move[];
  /** How many of the moves are mistakes. */
  readonly mistakes: number;
};

/** Options for `explainStep`. */
export type ExplainOptions = {
  /** The longest sequence to look for. Defaults to 3. */
  readonly maxDepth?: number;
  /**
   * The most expressions to try every rule on, which is what the search
   * spends its time on. Defaults to 100, which keeps a step that nothing
   * explains to a few hundred milliseconds on a two-line equation. The
   * search stops once they're spent, and reports the sequences found by
   * then.
   */
  readonly maxStates?: number;
  /** Whether to use mistake rules too. Defaults to false. */
  readonly mistakes?: boolean;
  /**
   * The most sequences to keep that reach the same expression in the same
   * number of steps. Defaults to 20.
   */
  readonly maxPathsPerState?: number;
};

const isMistake = (step: DraftStep | MistakeStep): step is MistakeStep =>
  'mistake' in step;

// The term that undoes `term` when added: `-t` for `t`, and `t` for `-t`.
const opposite = (term: Node): Node =>
  term.type === NodeType.Neg ? term.arg : builders.neg(term, true);

const appendTerm = (side: Node, term: Node): Node =>
  builders.add([...Semantic.util.getTerms(side), term]);

const bothSides = (
  rel: Semantic.types.NumericRelation,
  operation: 'add' | 'sub' | 'mul' | 'div',
  value: Node,
  change: (side: Node) => Node,
): DraftStep => ({
  kind: StepKind.DoSameOperationToBothSides,
  operation,
  value,
  before: rel,
  after: builders.numRel([change(rel.args[0]), change(rel.args[1])], rel.type),
  substeps: [],
});

// A term's number coefficient other than one, if it has a variable.
const numberCoefficient = (term: Node): Node | undefined => {
  const inner = term.type === NodeType.Neg ? term.arg : term;
  if (inner.type !== NodeType.Mul || !Semantic.util.isNumber(inner.args[0])) {
    return undefined;
  }
  const coeff = inner.args[0];
  if (coeff.type === NodeType.Number && coeff.value === '1') {
    return undefined;
  }
  return term.type === NodeType.Neg ? builders.neg(coeff) : coeff;
};

/**
 * The operations on both sides of a relation that a student might use as
 * part of a combined step: adding the opposite of any term, dividing by the
 * coefficient of a variable term that's alone on its side, and multiplying
 * by the denominator of a fraction. Adding arbitrary expressions can't be
 * searched, so only these are tried.
 *
 * @param node A node.
 * @returns The steps, if `node` is a relation.
 */
export function* bothSidesMoves(node: Node): Generator<DraftStep> {
  if (!Semantic.util.isNumericRelation(node) || node.args.length !== 2) {
    return;
  }
  const rel = node;
  for (const side of rel.args) {
    const terms = Semantic.util.getTerms(side);
    for (const term of terms) {
      const value = opposite(term);
      yield bothSides(
        rel,
        value.type === NodeType.Neg ? 'sub' : 'add',
        value.type === NodeType.Neg ? value.arg : value,
        (s) => appendTerm(s, value),
      );
    }
    if (terms.length === 1) {
      const coeff = numberCoefficient(terms[0]);
      if (coeff) {
        yield bothSides(rel, 'div', coeff, (s) => builders.div(s, coeff));
      }
    }
    for (const term of terms) {
      const inner = term.type === NodeType.Neg ? term.arg : term;
      if (
        inner.type === NodeType.Div &&
        Semantic.util.isNumber(inner.args[1])
      ) {
        const den = inner.args[1];
        yield bothSides(rel, 'mul', den, (s) => builders.mul([s, den]));
      }
    }
  }
}

type Rule = {
  readonly id: string;
  readonly apply: (node: Node, context: Context) => Iterable<Rewriting>;
};

const correctRules: readonly Rule[] = [
  { id: 'same-operation-on-both-sides', apply: bothSidesMoves },
  ...simplifyRules,
];

const withMistakes: readonly Rule[] = [
  ...correctRules,
  ...mistakeRules.map((rule) => ({
    id: rule.id,
    apply: (node: Node) => rule.apply(node),
  })),
];

/**
 * Every single rule application from `node`, with the whole expression after
 * it.
 */
function* movesFrom(node: Node, rules: readonly Rule[]): Generator<Move> {
  for (const rule of rules) {
    for (const rewrite of rewritesAnywhere(node, rule.apply)) {
      yield {
        rule: rule.id,
        step: rewrite.step as DraftStep | MistakeStep,
        node: rewrite.node,
      };
    }
  }
}

/**
 * Searches short sequences of rule applications from `before` for ones that
 * reach `after`, up to the order of terms and factors (`similar`), to
 * explain a student's step that combines several. It looks breadth first,
 * so it finds every sequence of each length, shortest first, and skips
 * sequences that pass through an expression a shorter sequence reaches.
 *
 * A valid step should be searched with correct rules only. For a wrong step,
 * set `mistakes` to search mistake rules too: sequences with fewer mistakes
 * come first.
 *
 * @param before The expression or relation before the student's step.
 * @param after The student's version.
 * @param options How far to search, and whether to use mistake rules.
 * @returns Every sequence found, with fewer mistakes first and then shorter
 *   ones first. Empty if none was found within the limits.
 */
export const explainStep = (
  before: Node,
  after: Node,
  options: ExplainOptions = {},
): Explanation[] => {
  const {
    maxDepth = 3,
    maxStates = 100,
    mistakes = false,
    maxPathsPerState = 20,
  } = options;
  const rules = mistakes ? withMistakes : correctRules;
  const found: Move[][] = [];
  // Every expression reached so far, so that no sequence passes through one
  // that a shorter one reaches.
  const seen = new Set<string>([orderKey(before)]);
  // The expressions reached in the last round, with the sequences that
  // reach them.
  let layer = new Map<string, { node: Node; paths: Move[][] }>([
    [orderKey(before), { node: before, paths: [[]] }],
  ]);
  let expanded = 0;
  search: for (let depth = 1; depth <= maxDepth && layer.size > 0; depth++) {
    const next = new Map<string, { node: Node; paths: Move[][] }>();
    for (const { node, paths } of layer.values()) {
      if (expanded >= maxStates) {
        break search;
      }
      expanded += 1;
      for (const move of movesFrom(node, rules)) {
        if (similar(move.node, after)) {
          found.push(...paths.map((path) => [...path, move]));
          continue;
        }
        if (depth === maxDepth) {
          // Nothing reached now gets expanded.
          continue;
        }
        const key = orderKey(move.node);
        if (seen.has(key) && !next.has(key)) {
          continue;
        }
        let entry = next.get(key);
        if (!entry) {
          entry = { node: move.node, paths: [] };
          next.set(key, entry);
          seen.add(key);
        }
        for (const path of paths) {
          if (entry.paths.length >= maxPathsPerState) {
            break;
          }
          entry.paths.push([...path, move]);
        }
      }
    }
    layer = next;
  }
  return found
    .map((moves) => ({
      moves,
      mistakes: moves.filter((move) => isMistake(move.step)).length,
    }))
    .sort((a, b) => a.mistakes - b.mistakes || a.moves.length - b.moves.length);
};
