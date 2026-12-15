import * as Semantic from '@math-blocks/semantic';

import { areEquivalent, haveSameSolutions } from '../oracle/equivalence';
import { rootContext } from '../rewrite/trace';
import type { StepBranch, Strategy, Trace } from '../rewrite/types';
import { simplifyRules } from '../simplify/rules';
import { StepKind, type DraftStep } from '../types';

import { type Explanation, type ExplainOptions, explainStep } from './combined';
import type { MistakeStep } from './mistakes';
import { leadsSomewhere, rankSteps } from './next-steps';
import { similar } from './ready-similar';
import { replaceNode, rewritesAnywhere } from './rewrites';

/** Options for `diagnose`. */
export type DiagnoseOptions = {
  /**
   * How far to search for a sequence of rules that explains a step that no
   * single rule does. See `explainStep`.
   */
  readonly search?: Omit<ExplainOptions, 'mistakes'>;
};

type Node = Semantic.types.Node;

const { NodeType, builders } = Semantic;

/**
 * Whether a student's step is valid:
 *
 * - 'valid': an expression became an equivalent one, or an equation one with
 *   the same solutions.
 * - 'different-domain': an expression became one with the same values where
 *   both are defined, but a different domain, such as `\frac{x}{x} -> 1`.
 *   The solver's own steps do this, so it's accepted.
 * - 'unknown': the check couldn't tell, such as for an inequality. The step
 *   isn't rejected.
 * - 'invalid': anything else.
 */
export type Validity = 'valid' | 'different-domain' | 'unknown' | 'invalid';

/**
 * What a student's step was. The first three are accepted steps, the last
 * two are wrong ones.
 */
export type Diagnosis =
  | {
      /**
       * The step is one the strategy allows here, or part of one (a
       * micro-step).
       */
      readonly kind: 'expected';
      readonly validity: Exclude<Validity, 'invalid'>;
      /** The strategy's step the student took, or took part of. */
      readonly step: StepBranch;
      /**
       * For a micro-step, the biggest of `step`'s substeps (at any depth)
       * that the student's step finished. Missing when the student took the
       * whole step.
       */
      readonly substep?: DraftStep;
    }
  | {
      /** A correct rule explains the step, but the strategy wouldn't take it. */
      readonly kind: 'detour';
      readonly validity: Exclude<Validity, 'invalid'>;
      /** The rule's step, with the whole expression after it. */
      readonly step: DetourStep;
    }
  | {
      /**
       * The step is valid, and combines several correct rules (see
       * `explainStep`).
       */
      readonly kind: 'combined';
      readonly validity: Exclude<Validity, 'invalid'>;
      /**
       * Every sequence of rules found that reaches the student's
       * expression, shortest first. There can be more than one, such as
       * simplifying the left side before or after the right.
       */
      readonly sequences: readonly Explanation[];
    }
  | {
      /**
       * The step is valid, but no rule or short sequence of rules explains
       * it.
       */
      readonly kind: 'unrecognized';
      readonly validity: Exclude<Validity, 'invalid'>;
    }
  | {
      /**
       * A mistake rule, or a short sequence of rules with a mistake rule in
       * it, explains the wrong step.
       */
      readonly kind: 'mistake';
      readonly validity: 'invalid';
      /** The first mistake of the most likely sequence. */
      readonly step: MistakeStep;
      /**
       * Every sequence found, with fewer mistakes first, then shorter ones.
       * A single mistake is a sequence of one.
       */
      readonly sequences: readonly Explanation[];
    }
  | {
      /** The step is wrong, and no mistake rule explains it. */
      readonly kind: 'invalid';
      readonly validity: 'invalid';
    };

/** A correct step the strategy didn't suggest. */
export type DetourStep = {
  /**
   * The rule that explains it: a simplify rule's id, or
   * 'same-operation-on-both-sides'.
   */
  readonly rule: string;
  /** The step, with `before` the part of the expression it changed. */
  readonly step: DraftStep;
};

/**
 * Whether the step from `before` to `after` is valid. See `Validity`.
 *
 * @param before The expression or relation before the step.
 * @param after The student's version.
 * @returns Whether it's valid.
 */
export const checkValidity = (before: Node, after: Node): Validity => {
  const relation = Semantic.util.isNumericRelation(before);
  if (relation !== Semantic.util.isNumericRelation(after)) {
    return 'invalid';
  }
  if (relation) {
    const same = haveSameSolutions(before, after);
    return same === 'same'
      ? 'valid'
      : same === 'different'
        ? 'invalid'
        : 'unknown';
  }
  switch (areEquivalent(before, after)) {
    case 'equivalent':
      return 'valid';
    case 'different-domain':
      return 'different-domain';
    case 'not-equivalent':
      return 'invalid';
    default:
      return 'unknown';
  }
};

/** A state the strategy passes through inside one of its steps. */
type MicroState = {
  /** The whole expression at this point. */
  readonly node: Node;
  /** The substep that was just finished. */
  readonly substep: DraftStep;
};

/**
 * The states `step` passes through, one for each of its substeps at any
 * depth, in order, starting from `root`. The last one is where `step` ends.
 */
function* microStates(root: Node, step: DraftStep): Generator<MicroState> {
  let current = root;
  for (const substep of step.substeps) {
    yield* microStates(current, substep);
    current = replaceNode(current, substep.before, substep.after);
    yield { node: current, substep };
  }
}

/**
 * Whether a correct operation on both sides of `before` gives `after`: adding,
 * subtracting, multiplying or dividing each side by the same thing.
 */
const sameOperationOnBothSides = (
  before: Node,
  after: Node,
): DraftStep | undefined => {
  if (
    !Semantic.util.isNumericRelation(before) ||
    after.type !== before.type ||
    before.args.length !== 2 ||
    after.args.length !== 2
  ) {
    return undefined;
  }
  const [left, right] = before.args;
  const [newLeft, newRight] = after.args as readonly Node[];
  const found = (
    operation: 'add' | 'sub' | 'mul' | 'div',
    value: Node,
  ): DraftStep => ({
    kind: StepKind.DoSameOperationToBothSides,
    operation,
    value,
    before,
    after,
    substeps: [],
  });

  // Adding or subtracting: each side gained the same last term.
  const leftTerms = Semantic.util.getTerms(newLeft);
  const rightTerms = Semantic.util.getTerms(newRight);
  const addedLeft = leftTerms[leftTerms.length - 1];
  const addedRight = rightTerms[rightTerms.length - 1];
  if (
    leftTerms.length > 1 &&
    rightTerms.length > 1 &&
    similar(builders.add(leftTerms.slice(0, -1)), left) &&
    similar(builders.add(rightTerms.slice(0, -1)), right) &&
    similar(addedLeft, addedRight)
  ) {
    return addedLeft.type === NodeType.Neg
      ? found('sub', addedLeft.arg)
      : found('add', addedLeft);
  }

  // Multiplying: each side is a product of the old side and the same factor.
  const factor = (side: Node, old: Node): Node | undefined => {
    if (side.type !== NodeType.Mul || side.args.length !== 2) {
      return undefined;
    }
    const [a, b] = side.args;
    return similar(a, old) ? b : similar(b, old) ? a : undefined;
  };
  const leftFactor = factor(newLeft, left);
  const rightFactor = factor(newRight, right);
  if (leftFactor && rightFactor && similar(leftFactor, rightFactor)) {
    return found('mul', leftFactor);
  }

  // Dividing: each side is a fraction of the old side over the same thing.
  if (
    newLeft.type === NodeType.Div &&
    newRight.type === NodeType.Div &&
    similar(newLeft.args[0], left) &&
    similar(newRight.args[0], right) &&
    similar(newLeft.args[1], newRight.args[1])
  ) {
    return found('div', newLeft.args[1]);
  }
  return undefined;
};

/**
 * The correct rules that explain the step from `before` to `after`: a
 * simplify rule anywhere in `before`, or the same operation on both sides of
 * a relation.
 */
const findDetour = (before: Node, after: Node): DetourStep | undefined => {
  const both = sameOperationOnBothSides(before, after);
  if (both) {
    return { rule: 'same-operation-on-both-sides', step: both };
  }
  for (const rule of simplifyRules) {
    for (const rewrite of rewritesAnywhere(before, rule.apply)) {
      if (similar(rewrite.node, after)) {
        return { rule: rule.id, step: rewrite.step };
      }
    }
  }
  return undefined;
};

/**
 * The step the strategy allows that `after` is, or is part of.
 *
 * @param candidates The strategy's steps from `start`, most preferred
 *   first.
 * @param start The expression the strategy's steps start from.
 * @param after The student's version.
 * @returns The step and, for a micro-step, the substep it ends with.
 */
const findExpected = (
  candidates: readonly StepBranch[],
  start: Node,
  after: Node,
): { step: StepBranch; substep?: DraftStep } | undefined => {
  for (const step of candidates) {
    if (similar(step.node, after)) {
      return { step };
    }
  }
  for (const step of candidates) {
    // A substep ends where its last substep does, so several substeps in a
    // row can match. Report the last, which is the biggest of them.
    let found: DraftStep | undefined;
    for (const state of microStates(start, step.step)) {
      if (similar(state.node, after)) {
        found = state.substep;
      } else if (found) {
        break;
      }
    }
    if (found) {
      return { step, substep: found };
    }
  }
  return undefined;
};

/**
 * Diagnoses a student's step from `before` to `after`, given the strategy's
 * alternatives at `before` (see `diagnose`).
 *
 * @param trace The strategy's alternatives at `start`.
 * @param start The node `trace` starts from: `before`, or the strategy's
 *   version of it when the strategy carries on after a step of its own,
 *   which can differ from the student's in the order of terms.
 * @param before The expression or relation before the step.
 * @param after The student's version.
 * @param options How far to search for combined steps.
 * @returns The diagnosis.
 */
export const diagnoseFrom = (
  trace: Trace,
  start: Node,
  before: Node,
  after: Node,
  options: DiagnoseOptions = {},
): Diagnosis => {
  const validity = checkValidity(before, after);
  if (validity === 'invalid') {
    // Correct rules can't make a valid step wrong, so only sequences with a
    // mistake in them explain it.
    const sequences = explainStep(before, after, {
      ...options.search,
      mistakes: true,
    }).filter((sequence) => sequence.mistakes > 0);
    const first = sequences[0]?.moves.find((move) => 'mistake' in move.step);
    return first && 'mistake' in first.step
      ? { kind: 'mistake', validity, step: first.step, sequences }
      : { kind: 'invalid', validity };
  }
  // Rule matching only describes a valid step: it never decides whether the
  // step is accepted.
  const candidates = rankSteps(trace).filter(leadsSomewhere);
  const expected = findExpected(candidates, start, after);
  if (expected) {
    return { kind: 'expected', validity, ...expected };
  }
  const detour = findDetour(before, after);
  if (detour) {
    return { kind: 'detour', validity, step: detour };
  }
  const sequences = explainStep(before, after, options.search);
  return sequences.length > 0
    ? { kind: 'combined', validity, sequences }
    : { kind: 'unrecognized', validity };
};

/**
 * Diagnoses a student's step from `before` to `after`, following the Ideas
 * framework's `diagnose` service.
 *
 * Whether the step is accepted depends only on the math (see
 * `checkValidity`): a student may take any valid step. A valid step is
 * then described as:
 *
 * - 'expected': `strategy` allows it from `before`, up to the order of terms
 *   and factors (`similar`), or it's part of a step the strategy allows: the
 *   whole expression after some substep of it, at any depth. A student who
 *   writes `(x)(x) + (1)(x) + 3(x + 1)` from `(x + 1)x + 3(x + 1)` has
 *   taken the first part of `distribute`.
 * - 'detour': a correct rule the strategy wouldn't take here explains it.
 * - 'combined': a short sequence of correct rules explains it (see
 *   `explainStep`).
 * - 'unrecognized': nothing explains it.
 *
 * A wrong step is a 'mistake' if a mistake rule, or a short sequence of
 * rules with a mistake rule in it, explains it, and 'invalid' if not.
 *
 * @param before The expression or relation before the step.
 * @param after The student's version.
 * @param strategy The strategy the student is following, such as
 *   `getSimplifyStepsStrategy()` or `solveLinearStrategy(ident)`.
 * @param options How far to search for combined steps.
 * @returns The diagnosis.
 */
export const diagnose = (
  before: Node,
  after: Node,
  strategy: Strategy,
  options: DiagnoseOptions = {},
): Diagnosis =>
  diagnoseFrom(strategy(before, rootContext()), before, before, after, options);

/**
 * Diagnoses each step of a student's work, keeping track of where the
 * student is in the strategy.
 *
 * After an expected step that's a whole step of the strategy, the next step
 * is checked against what the strategy can do after it, so a strategy with
 * phases, such as solving a linear equation, stays in the same phase. After
 * any other step, including a micro-step, a detour or a mistake, the
 * strategy starts again from the student's own expression, so the next
 * diagnosis follows from where the student is.
 *
 * @param start The problem.
 * @param steps The student's expressions after each step, in order.
 * @param strategy The strategy the student is following.
 * @param options How far to search for combined steps.
 * @returns A diagnosis for each step.
 */
export const diagnoseSteps = (
  start: Node,
  steps: readonly Node[],
  strategy: Strategy,
  options: DiagnoseOptions = {},
): Diagnosis[] => {
  const diagnoses: Diagnosis[] = [];
  let before = start;
  // Where the strategy is, and the node it's at.
  let trace: Trace = strategy(start, rootContext());
  let traceNode = start;
  for (const after of steps) {
    const diagnosis = diagnoseFrom(trace, traceNode, before, after, options);
    diagnoses.push(diagnosis);
    if (diagnosis.kind === 'expected' && !diagnosis.substep) {
      trace = diagnosis.step.next();
      traceNode = diagnosis.step.node;
    } else {
      trace = strategy(after, rootContext());
      traceNode = after;
    }
    before = after;
  }
  return diagnoses;
};
