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
  // The colour of each node that the step changes, in `before`, `after` or
  // the terms its description names (see `linkColours`).
  readonly colours: LinkColours;
  readonly substeps: readonly StepView[];
  // Set when the step starts a new part of the solution, e.g. one equation
  // of a system. It says what that part sets out to do.
  readonly section?: Solver.Section;
  // In a system, the number of each equation the step reads, as in
  // `Solver.Step.inputs`: the equation it starts from first, then any it
  // uses, such as the one a substitution comes from. An equation without a
  // number, e.g. the line just above, is null. Unset outside systems.
  readonly inputs?: readonly (number | null)[];
  // The number of the step's `after`, when a later step refers back to it.
  readonly tag?: number;
};

/** A colour for each node id, as a CSS color. */
export type LinkColours = ReadonlyMap<number, string>;

// The link colours, in the order they're given to a step's groups of
// matching nodes. They're theme variables, set for light and dark mode in
// `demo-page.module.css`.
const LINK_COLOURS = ['var(--link-a)', 'var(--link-b)', 'var(--link-c)'];

// The colour of the d/dx's that differentiating each term splits one d/dx
// into. It's apart from `LINK_COLOURS`, so that it never matches a term.
const DERIVATIVE_COLOUR = 'var(--link-d)';

// The colour of the text, for the parts of a coloured node that would
// otherwise take its colour, e.g. the operators between the terms that
// `d/dx(x^3 - 4x^2)` differentiates.
const TEXT_COLOUR = 'var(--text)';

const isDerivative = (
  node: Semantic.types.Node,
): node is Semantic.types.Diff | Semantic.types.PartialDiff =>
  node.type === Semantic.NodeType.Derivative ||
  node.type === Semantic.NodeType.PartialDerivative;

// The steps with substeps whose links are worth colouring, because they're
// one operation on the terms they change. Other steps with substeps, such as
// 'solve for variable' or 'simplify both sides', chain several operations,
// so their links join terms that only end up in the same place, e.g. every
// term of the line before with the solution. Their substeps get colours of
// their own when the step is expanded.
const ONE_OPERATION_KINDS: ReadonlySet<Solver.Step['kind']> = new Set([
  Solver.StepKind.CollectLikeTerms,
  Solver.StepKind.Distribute,
  Solver.StepKind.EvaluateAddition,
]);

/**
 * Gives each of a step's first three groups of matching nodes its own colour,
 * so that the parts of the line before it and of its own line that match
 * share a colour. Later groups stay in the text colour. A step that chains
 * several operations gets no colours (see `ONE_OPERATION_KINDS`).
 *
 * The colours start at `offset` in `LINK_COLOURS` and wrap around, so that
 * neighbouring steps can start on different colours.
 *
 * Differentiating each term also gives the d/dx before it and each term's
 * own d/dx a colour of their own, so that the terms keep their colours
 * inside them, e.g. `d/dx(x^3 - 4x^2)` -> `d/dx(x^3) - d/dx(4x^2)`.
 */
export const linkColours = (step: Solver.Step, offset = 0): LinkColours => {
  const colours = new Map<number, string>();
  if (step.substeps.length > 0 && !ONE_OPERATION_KINDS.has(step.kind)) {
    return colours;
  }
  Solver.groupLinks(step)
    .slice(0, LINK_COLOURS.length)
    .forEach((group, index) => {
      for (const id of [...group.before, ...group.after]) {
        colours.set(id, LINK_COLOURS[(offset + index) % LINK_COLOURS.length]);
      }
    });
  if (step.kind === Solver.StepKind.SumRule) {
    const terms = Semantic.util
      .getTerms(step.after)
      .map((term) => (term.type === 'Neg' ? term.arg : term));
    for (const node of [step.before, ...terms]) {
      if (isDerivative(node)) {
        colours.set(node.id, DERIVATIVE_COLOUR);
        if (!colours.has(node.arg.id)) {
          colours.set(node.arg.id, TEXT_COLOUR);
        }
      }
    }
  }
  return colours;
};

/**
 * A copy of `node` with each node that has a colour in `colours` drawn in
 * that colour. `Editor.print` passes a node's colour on to the chars it
 * prints.
 */
export const colourNodes = (
  node: Semantic.types.Node,
  colours: LinkColours,
): Semantic.types.Node =>
  colours.size === 0
    ? node
    : Semantic.util.traverse(node, {
        exit: (current) => {
          const color = colours.get(current.id);
          return color
            ? { ...current, style: { ...current.style, color } }
            : undefined;
        },
      });

/**
 * Whether a step shows a line of its own in place of the solution's line,
 * which it doesn't change: a 'recall fact' step's fact, e.g. the product
 * rule, or an 'identify functions' step's definitions, e.g. `f(x) = x`.
 */
export const showsOwnLine = (step: Solver.Step): boolean =>
  step.kind === Solver.StepKind.RecallFact ||
  step.kind === Solver.StepKind.IdentifyFunctions;

/**
 * The line to show for a step: its `after`, or the line of its own that it
 * shows (see `showsOwnLine`).
 */
export const shownLine = (view: StepView): Semantic.types.Node => {
  switch (view.step.kind) {
    case Solver.StepKind.RecallFact:
      return view.step.fact.statement;
    case Solver.StepKind.IdentifyFunctions:
      return view.step.definitions;
    default:
      return view.after;
  }
};

export type Solution = {
  // The problem as it was given.
  readonly given: Semantic.types.Node;
  readonly steps: readonly StepView[];
  // Whether the equations are numbered: a system's given equations are
  // (1), (2), …, and the derived equations that later steps refer back to
  // take the next numbers.
  readonly numbered: boolean;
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

/**
 * Builds the views of `steps`. Each step that gets colours starts them one
 * colour after the coloured step before it, and a step's substeps start one
 * colour after the step itself, so that hovering one step after another
 * doesn't show unrelated groups in the same colour.
 */
const buildSteps = (
  steps: readonly Solver.Step[],
  start: Semantic.types.Node,
  prefix: string,
  firstOffset = 0,
  numbers?: EquationNumbers,
): StepView[] => {
  const views: StepView[] = [];
  let current = start;
  let offset = firstOffset;
  // The section of a step that's skipped below, which the next step shown
  // starts instead.
  let section: Solver.Section | undefined;

  for (const [index, step] of steps.entries()) {
    section = step.section ?? section;
    // A section starts from a line of its own, e.g. one equation of a
    // system, instead of changing part of the line above it.
    const ownLines = step.section != null && isLine(step.before);
    const before = ownLines ? step.before : current;
    const after = ownLines ? step.after : Solver.applyStep(current, step);
    current = after;

    // Some steps don't change how the line prints, e.g. 'simplify
    // multiplication' when it only regroups the factors. A step that shows
    // a line of its own never changes it (see `shownLine`).
    // TODO(#906): drop this once the solver stops making these steps.
    if (!showsOwnLine(step) && printLine(before) === printLine(after)) {
      continue;
    }

    const num = prefix
      ? `${prefix}.${views.length + 1}`
      : `${views.length + 1}`;
    const { step: shown, side } = unwrap(step);

    const colours = linkColours(shown, offset);
    const tag = numbers?.steps.get(index);
    views.push({
      num,
      step: shown,
      side,
      before,
      after,
      colours,
      substeps: buildSteps(shown.substeps, before, num, offset + 1),
      ...(section && { section }),
      ...(numbers && { inputs: numbers.inputs(step) }),
      ...(tag != null && { tag }),
    });
    section = undefined;
    if (colours.size > 0) {
      offset++;
    }
  }

  return views;
};

type EquationNumbers = {
  // The number of each step's `after` that has one, by the step's index.
  readonly steps: ReadonlyMap<number, number>;
  readonly inputs: (step: Solver.Step) => readonly (number | null)[];
};

/**
 * Numbers the equations of a system's solution, whose steps say which
 * equations they read (`Solver.Step.inputs`). The given equations are
 * (1), (2), …, and each step's `after` that a later step refers back to
 * takes the next number, in order. A step that only continues from the line
 * above, i.e. whose first input is the step just before it, doesn't refer
 * back to it.
 */
export const numberEquations = (
  givenCount: number,
  steps: readonly Solver.Step[],
): EquationNumbers => {
  const referenced = new Set<number>();
  steps.forEach((step, index) => {
    step.inputs?.forEach((input, position) => {
      const continues = position === 0 && input.index === index - 1;
      if (input.kind === 'step' && !continues) {
        referenced.add(input.index);
      }
    });
  });
  const numbers = new Map(
    [...referenced]
      .sort((a, b) => a - b)
      .map((index, order) => [index, givenCount + order + 1]),
  );
  return {
    steps: numbers,
    inputs: (step) =>
      (step.inputs ?? []).map((input) =>
        input.kind === 'given'
          ? input.index + 1
          : (numbers.get(input.index) ?? null),
      ),
  };
};

/**
 * Turns the steps `solveProblem` returns for the problem `given` into the
 * lines of the All steps view. When there's one top-level step, such as
 * 'solve system', its substeps are the numbered steps, since the step itself
 * is the whole problem. A system's equations are numbered (see
 * `numberEquations`).
 */
export const buildSolution = (
  given: Semantic.types.Node,
  steps: readonly Solver.Step[],
): Solution => {
  if (steps.length === 1 && steps[0].substeps.length > 0) {
    const [root] = steps;
    const numbers =
      root.before.type === 'Sequence' &&
      root.substeps.some((step) => step.inputs)
        ? numberEquations(root.before.args.length, root.substeps)
        : undefined;
    return {
      given,
      steps: buildSteps(root.substeps, root.before, '', 0, numbers),
      numbered: numbers != null,
    };
  }
  return { given, steps: buildSteps(steps, given, ''), numbered: false };
};

/**
 * Expands or collapses the step `num`. Only one step is open at each level,
 * so expanding a step collapses any other step at its level, along with that
 * step's substeps. Collapsing a step also collapses its substeps.
 */
export const toggleStep = (
  expanded: ReadonlySet<string>,
  num: string,
): ReadonlySet<string> => {
  const next = new Set(expanded);
  if (next.delete(num)) {
    // Its substeps close with it, so it opens fresh next time.
    for (const other of expanded) {
      if (other.startsWith(`${num}.`)) {
        next.delete(other);
      }
    }
    return next;
  }
  const parts = num.split('.');
  const level = parts.length - 1;
  const parent = parts.slice(0, level).join('.');
  for (const other of expanded) {
    const otherParts = other.split('.');
    const sameParent =
      otherParts.length > level &&
      otherParts.slice(0, level).join('.') === parent;
    if (sameParent && otherParts[level] !== parts[level]) {
      next.delete(other);
    }
  }
  next.add(num);
  return next;
};

/**
 * The deepest expanded step that's showing, i.e. whose parents are all
 * expanded too, or null when none is.
 */
export const focusedStep = (expanded: ReadonlySet<string>): string | null => {
  let focus: string | null = null;
  for (const num of expanded) {
    const parts = num.split('.');
    const showing = parts
      .slice(1)
      .every((_, i) => expanded.has(parts.slice(0, i + 1).join('.')));
    if (showing && (!focus || parts.length > focus.split('.').length)) {
      focus = num;
    }
  }
  return focus;
};
