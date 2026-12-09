import type { StepView } from './solution-lines';

/**
 * Where the Step by step view is: the number of the step it's on, e.g. '2'
 * or '3.1', or null once it has gone past the last step and shows the
 * answer.
 */
export type Position = string | null;

/**
 * The steps that Back and Next walk through, in order. A collapsed step is
 * one stop. An expanded step's substeps take its place, so Next walks them
 * one at a time.
 */
export const walkSteps = (
  steps: readonly StepView[],
  expanded: ReadonlySet<string>,
): string[] =>
  steps.flatMap((view) =>
    view.substeps.length > 0 && expanded.has(view.num)
      ? walkSteps(view.substeps, expanded)
      : [view.num],
  );

const parts = (num: string): number[] => num.split('.').map(Number);

/** Whether the step `a` contains the step `b`, e.g. '3' contains '3.1.2'. */
export const isAncestor = (a: string, b: string): boolean =>
  b.startsWith(`${a}.`);

/**
 * Whether the step `a` comes before the step `b` and isn't one of the steps
 * that contain it, e.g. '2' and '2.4' come before '3.1', but '3' doesn't.
 */
export const precedes = (a: string, b: string): boolean => {
  const [pa, pb] = [parts(a), parts(b)];
  for (let i = 0; i < Math.min(pa.length, pb.length); i++) {
    if (pa[i] !== pb[i]) {
      return pa[i] < pb[i];
    }
  }
  return false;
};

/**
 * The stop in `walk` for the step `num`: the step itself when it's a stop,
 * the collapsed step that contains it, or the first of its own substeps when
 * it's expanded. The first stop when there's no step `num`, and null when
 * there are no steps.
 */
export const stopFor = (
  walk: readonly string[],
  num: string | null,
): Position => {
  if (num != null) {
    const stop =
      walk.find((stop) => stop === num || isAncestor(stop, num)) ??
      walk.find((stop) => isAncestor(num, stop));
    if (stop) {
      return stop;
    }
  }
  return walk[0] ?? null;
};

/** The position after `position`, past the last step to the answer. */
export const nextPosition = (
  walk: readonly string[],
  position: Position,
): Position => {
  if (position == null) {
    return null;
  }
  return walk[walk.indexOf(position) + 1] ?? null;
};

/** The position before `position`, which stays on the first step. */
export const previousPosition = (
  walk: readonly string[],
  position: Position,
): Position => {
  if (position == null) {
    return walk[walk.length - 1] ?? null;
  }
  return walk[Math.max(0, walk.indexOf(position) - 1)] ?? null;
};

/**
 * The step that contains the step `num`, when it's a substep, e.g. '3' for
 * '3.1'.
 */
export const parentOf = (num: string): string | null => {
  const index = num.lastIndexOf('.');
  return index < 0 ? null : num.slice(0, index);
};

/** The last stop inside the step `parent`, for "Skip to the end of this step". */
export const lastStopIn = (
  walk: readonly string[],
  parent: string,
): Position => {
  const inside = walk.filter((stop) => isAncestor(parent, stop));
  return inside[inside.length - 1] ?? null;
};

/**
 * The step whose substeps "Skip to the end of this step" skips through: the
 * innermost step around `position` that has more stops after it. Null when
 * there's none, so the button skips to the answer instead.
 */
export const stepToSkip = (
  walk: readonly string[],
  position: Position,
): string | null => {
  let parent = position == null ? null : parentOf(position);
  while (parent != null && lastStopIn(walk, parent) === position) {
    parent = parentOf(parent);
  }
  return parent;
};

/**
 * How a step shows in the Step by step view at `position`:
 *
 * - `current`: the step it's on, which is highlighted.
 * - `containing`: an expanded step that holds the current step.
 * - `previous`: the stop just before the current step, whose line the
 *   current step starts from, so it stays at full strength.
 * - `earlier`: a step further back, which fades.
 * - `hidden`: a step that's still to come.
 * - `shown`: every step, once the answer is showing.
 */
export type RevealState =
  | 'current'
  | 'containing'
  | 'previous'
  | 'earlier'
  | 'hidden'
  | 'shown';

export type Reveal = {
  readonly position: Position;
  // The stop before the current one, or null when that's the given problem.
  readonly previous: string | null;
};

export const revealFor = (
  walk: readonly string[],
  position: Position,
): Reveal => {
  const index = position == null ? -1 : walk.indexOf(position);
  return { position, previous: index > 0 ? walk[index - 1] : null };
};

export const revealState = (num: string, reveal: Reveal): RevealState => {
  const { position, previous } = reveal;
  if (position == null) {
    return 'shown';
  }
  if (num === position) {
    return 'current';
  }
  if (isAncestor(num, position)) {
    return 'containing';
  }
  if (precedes(num, position)) {
    return num === previous ? 'previous' : 'earlier';
  }
  return 'hidden';
};

/** The view of the step `num`, at any depth. */
export const findStep = (
  steps: readonly StepView[],
  num: string,
): StepView | undefined => {
  for (const view of steps) {
    if (view.num === num) {
      return view;
    }
    if (isAncestor(view.num, num)) {
      return findStep(view.substeps, num);
    }
  }
  return undefined;
};

export type Progress = {
  // E.g. 'Step 2', or 'Done'.
  readonly label: string;
  // E.g. 'of 5' or 'of 5 · substep 1 of 7'.
  readonly detail: string;
  // One segment for each top-level step: whether it's been reached, and,
  // for the one that holds the current step when it's expanded, a smaller
  // segment for each of its stops.
  readonly segments: readonly {
    readonly num: string;
    readonly reached: boolean;
    readonly stops?: readonly boolean[];
  }[];
};

/** The text and progress bar under the Step by step view. */
export const progressAt = (
  steps: readonly StepView[],
  walk: readonly string[],
  position: Position,
): Progress => {
  const top = position == null ? null : position.split('.')[0];
  const segments = steps.map((view) => {
    const reached =
      position == null || view.num === top || precedes(view.num, position);
    const inside = walk.filter((stop) => isAncestor(view.num, stop));
    if (view.num !== top || inside.length === 0 || position == null) {
      return { num: view.num, reached };
    }
    const index = inside.indexOf(position);
    return {
      num: view.num,
      reached,
      stops: inside.map((_, i) => i <= index),
    };
  });

  if (position == null) {
    return { label: 'Done', detail: '', segments };
  }
  // Notes don't show step numbers, so the text counts top-level steps, and
  // within an expanded step, its substeps.
  const label = `Step ${top}`;
  const detail = `of ${steps.length}`;
  const parent = parentOf(position);
  if (parent == null) {
    return { label, detail, segments };
  }
  // Substeps are numbered from 1 within their step, so the last part of
  // the number says how far through it the current step is.
  const at = position.split('.').pop();
  const count = findStep(steps, parent)?.substeps.length ?? 0;
  return { label, detail: `${detail} · substep ${at} of ${count}`, segments };
};
