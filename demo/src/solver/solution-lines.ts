import * as Editor from '@math-blocks/editor';
import * as Semantic from '@math-blocks/semantic';
import * as Solver from '@math-blocks/solver';
import * as Tex from '@math-blocks/tex';

// The side of an equation that a step works on.
export type Side = 'left' | 'right';

/**
 * One step of a solution as the All steps view shows it, with the whole line
 * (the equation, system or expression) before and after it.
 *
 * A substep's `before` and `after` are often only the part of the line it
 * changes, e.g. `3x + 0 -> 3x` in `3x + 0 = 6 + y`. The view shows whole
 * lines, so `before` and `after` here are the lines it goes between.
 */
export type StepView = {
  // The step's number, e.g. '1' or '1.2'.
  readonly num: string;
  // The step whose description to show. For a step that only wraps one
  // substep, such as 'simplify the left hand side' around 'collect like
  // terms', this is the substep, and `side` says which side it's on.
  readonly step: Solver.Step;
  readonly side?: Side;
  readonly before: Semantic.types.Node;
  readonly after: Semantic.types.Node;
  readonly substeps: readonly StepView[];
};

export type Solution = {
  // The problem as it was given.
  readonly given: Semantic.types.Node;
  readonly steps: readonly StepView[];
};

/** A line as TeX, to tell whether two lines look the same. */
export const printLine = (node: Semantic.types.Node): string =>
  Tex.print(Editor.print(node));

const isLine = (node: Semantic.types.Node): boolean =>
  node.type === 'Sequence' || Semantic.util.isNumericRelation(node);

// A step that only wraps one substep on one side, which the view shows as
// that substep, e.g. "Collect like terms on the left".
const unwrap = (
  step: Solver.Step,
): { readonly step: Solver.Step; readonly side?: Side } => {
  if (step.substeps.length !== 1) {
    return { step };
  }
  const [only] = step.substeps;
  switch (step.kind) {
    case Solver.StepKind.SimplifyLeftHandSide:
      return { step: only, side: 'left' };
    case Solver.StepKind.SimplifyRightHandSide:
      return { step: only, side: 'right' };
    case Solver.StepKind.SimplifyBothSides:
      return unwrap(only);
    default:
      return { step };
  }
};

const buildSteps = (
  steps: readonly Solver.Step[],
  start: Semantic.types.Node,
  prefix: string,
): StepView[] => {
  const views: StepView[] = [];
  let current = start;

  for (const step of steps) {
    // A section starts from a line of its own, e.g. one equation of a
    // system, instead of changing part of the line above it.
    const ownLines = step.section === true && isLine(step.before);
    const before = ownLines ? step.before : current;
    const after = ownLines ? step.after : Solver.applyStep(current, step);
    current = after;

    // Some steps don't change how the line prints, e.g. computing the
    // coefficient of `3x + 0` when there's nothing to compute.
    // TODO(#1146): drop this once the solver stops making these steps.
    if (printLine(before) === printLine(after)) {
      continue;
    }

    const num = prefix
      ? `${prefix}.${views.length + 1}`
      : `${views.length + 1}`;
    const { step: shown, side } = unwrap(step);

    views.push({
      num,
      step: shown,
      side,
      before,
      after,
      substeps: buildSteps(shown.substeps, before, num),
    });
  }

  return views;
};

/**
 * Turns the steps `solveProblem` returns for the problem `given` into the
 * lines of the All steps view. When there's one top-level step, such as
 * 'solve system', its substeps are the numbered steps, since the step itself
 * is the whole problem.
 */
export const buildSolution = (
  given: Semantic.types.Node,
  steps: readonly Solver.Step[],
): Solution => {
  if (steps.length === 1 && steps[0].substeps.length > 0) {
    const [root] = steps;
    return { given, steps: buildSteps(root.substeps, root.before, '') };
  }
  return { given, steps: buildSteps(steps, given, '') };
};

/** The numbers of every step that has substeps, for Expand all. */
export const expandableNums = (steps: readonly StepView[]): string[] =>
  steps.flatMap((view) =>
    view.substeps.length > 0
      ? [view.num, ...expandableNums(view.substeps)]
      : [],
  );
