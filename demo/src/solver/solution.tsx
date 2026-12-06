import * as React from 'react';
import classNames from 'classnames';

import * as Editor from '@math-blocks/editor';
import * as Semantic from '@math-blocks/semantic';
import { FontDataContext, MathRenderer } from '@math-blocks/react';
import * as Solver from '@math-blocks/solver';

import { measureRowAxis } from './line-axis';
import { colourNodes, focusedStep, printLine } from './solution-lines';
import type { Solution, StepView } from './solution-lines';
import { describeStepOnSide } from './step-description';
import styles from './solution.module.css';

// The number of the step to focus on, the deepest one that's expanded: its
// lines aren't greyed out. Null to grey out nothing.
const FocusContext = React.createContext<string | null>(null);

const relationSymbols: Partial<Record<Semantic.types.Node['type'], string>> = {
  [Semantic.NodeType.Equals]: '=',
  [Semantic.NodeType.NotEquals]: '≠',
  [Semantic.NodeType.LessThan]: '<',
  [Semantic.NodeType.LessThanOrEquals]: '≤',
  [Semantic.NodeType.GreaterThan]: '>',
  [Semantic.NodeType.GreaterThanOrEquals]: '≥',
};

/**
 * How a step was made active: by hovering over or tapping its line, or by
 * focusing its note.
 */
type ActivationSource = 'pointer' | 'focus';

/**
 * The step whose line is hovered over, tapped or focused. Its line and the
 * line before it show the colours that link the parts that change, so the
 * rest of the solution stays calm. A hovered or tapped step wins over a
 * focused one, and moving off it shows the focused step again.
 */
type ActiveStep = {
  readonly active: StepView | null;
  // Whether the active step shows its start as a recalled line, so that
  // the line above it isn't its start.
  readonly recalls: boolean;
  readonly activate: (
    view: StepView,
    recalls: boolean,
    source: ActivationSource,
  ) => void;
  readonly deactivate: (view: StepView, source: ActivationSource) => void;
};

const ActiveStepContext = React.createContext<ActiveStep>({
  active: null,
  recalls: false,
  activate: () => {},
  deactivate: () => {},
});

// Hovering shows a step's colours while the pointer is over it. A tap, which
// has no hover, shows them until another step is tapped.
const activationHandlers = (
  view: StepView,
  recalls: boolean,
  { activate, deactivate }: ActiveStep,
): React.HTMLAttributes<HTMLElement> => ({
  onPointerEnter: (event) => {
    if (event.pointerType !== 'touch') {
      activate(view, recalls, 'pointer');
    }
  },
  onPointerLeave: (event) => {
    if (event.pointerType !== 'touch') {
      deactivate(view, 'pointer');
    }
  },
  onClick: () => activate(view, recalls, 'pointer'),
});

type LineMathProps = {
  readonly node: Semantic.types.Node;
  readonly recalled: boolean;
  // The first line of a solution, which isn't a continuation of the line
  // above, so an expression on its own isn't written as `= …`.
  readonly first: boolean;
};

/**
 * One row of a line, typeset as a whole so that both sides of an equation
 * share a baseline, and placed so that its relation symbol is on the axis
 * between the grid's first two columns.
 *
 * The SVG goes in the second column, pulled left by the width of the part
 * before the axis, and a spacer as wide as that part goes in the first
 * column. Each column is then as wide as the widest part on its side, so
 * every line's relation symbol is on the same axis.
 *
 * An expression on the first line has no symbol. It's placed where the right
 * side of an equation would start, by measuring it after an `=`.
 */
const LineMath = ({
  node,
  recalled,
  first,
}: LineMathProps): React.ReactElement => {
  const fontData = React.useContext(FontDataContext);
  const fontSize = recalled ? 21 : 24;

  const { row, axis } = React.useMemo(() => {
    const symbol = relationSymbols[node.type];
    if (symbol) {
      const printed = Editor.print(node);
      const anchor = printed.children.find(
        (child) => child.type === 'char' && child.value === symbol,
      );
      if (anchor) {
        return {
          row: printed,
          axis: measureRowAxis(printed, anchor, fontData, fontSize),
        };
      }
      return { row: printed, axis: { left: 0, right: 0 } };
    }

    const expression = Editor.print(node);
    const equals = Editor.builders.char('=');
    const continued = Editor.builders.row([equals, ...expression.children]);
    const continuedAxis = measureRowAxis(continued, equals, fontData, fontSize);
    if (!first) {
      return { row: continued, axis: continuedAxis };
    }
    return {
      row: expression,
      axis: {
        ...continuedAxis,
        left: continuedAxis.after - continuedAxis.right,
      },
    };
  }, [node, first, fontData, fontSize]);

  return (
    <>
      <span
        className={styles.before}
        style={{ width: Math.max(0, axis.left) }}
      />
      <span className={styles.math}>
        <MathRenderer
          row={row}
          fontSize={fontSize}
          style={{ marginLeft: -axis.left }}
        />
      </span>
    </>
  );
};

type RowProps = {
  readonly node: Semantic.types.Node;
  // A smaller grey copy of a line from further up, shown because the step
  // starts from it and it isn't the line just above.
  readonly recalled?: boolean;
  // The first line of a solution, which isn't a continuation of the line
  // above, so an expression on its own isn't written as `= …`.
  readonly first?: boolean;
  readonly note?: React.ReactNode;
  // Outside the focused step, so greyed out.
  readonly dimmed?: boolean;
  // The focused step's own line, which is never grey, even when recalled.
  readonly focused?: boolean;
  // The step this line belongs to, so that hovering over it or tapping it
  // shows the step's colours, and whether that step recalls its start.
  readonly view?: StepView;
  readonly viewRecalls?: boolean;
  // The step that starts from this line, when it's the line just above that
  // step's own line, so that the step's colours show here too.
  readonly startOf?: StepView;
};

/**
 * A line of the solution: one row for an equation or expression, or one row
 * for each equation of a system. Equations line up on their relation
 * symbol, and an expression continues the line above as `= …`.
 */
const Line = ({
  node,
  recalled = false,
  first = false,
  note,
  dimmed = false,
  focused = false,
  view,
  viewRecalls = false,
  startOf,
}: RowProps): React.ReactElement => {
  const activeStep = React.useContext(ActiveStepContext);
  const { active, recalls } = activeStep;
  // The active step's own lines show its colours, and so does the line above
  // it, unless the step recalls its start on a line of its own.
  const isStart = active !== null && startOf === active && !recalls;
  const isLinked = active !== null && (view === active || isStart);
  // The line above prints the same as the step's `before`, but its ids can
  // differ, e.g. when a step between them was skipped for printing the
  // same. Draw the step's `before` there so that its colours match.
  const shown = isStart ? active.before : node;
  const coloured = isLinked ? colourNodes(shown, active.colours) : shown;
  const rows = coloured.type === 'Sequence' ? [...coloured.args] : [coloured];

  const lines = rows.map((row, index) => (
    <div
      key={index}
      className={classNames(
        styles.row,
        recalled && styles.recalled,
        dimmed && styles.dimmed,
        focused && styles.focused,
      )}
      data-testid="solution-line"
      data-recalled={recalled || undefined}
      data-linked={isLinked || undefined}
      {...(view ? activationHandlers(view, viewRecalls, activeStep) : {})}
    >
      <LineMath node={row} recalled={recalled} first={first} />
      <div className={styles.note}>{index === 0 && note}</div>
    </div>
  ));

  // The equations of a system share one note, so they hover as one.
  return rows.length > 1 ? (
    <div className={styles.group}>{lines}</div>
  ) : (
    <>{lines}</>
  );
};

const Chevron = (): React.ReactElement => (
  <svg
    width="15"
    height="15"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    className={styles.chevron}
  >
    <path d="m9 6 6 6-6 6" />
  </svg>
);

/**
 * Shows or hides a step's substeps: a chevron at the end of the step's note,
 * which turns down while they're showing.
 */
const ExpandButton = ({
  expanded,
  onClick,
}: {
  readonly expanded: boolean;
  readonly onClick: () => void;
}): React.ReactElement => (
  <button
    type="button"
    className={styles.expand}
    aria-expanded={expanded}
    aria-label={expanded ? 'Hide steps' : 'Show steps'}
    onClick={onClick}
  >
    <Chevron />
  </button>
);

type StepProps = {
  readonly view: StepView;
  // The line just above this step, as TeX.
  readonly above: string;
  // The step that starts from this step's last line, if any.
  readonly next?: StepView;
  readonly depth: number;
  readonly expanded: ReadonlySet<string>;
  readonly onToggle: (num: string) => void;
};

const Step = ({
  view,
  above,
  next,
  depth,
  expanded,
  onToggle,
}: StepProps): React.ReactElement => {
  const focus = React.useContext(FocusContext);
  const activeStep = React.useContext(ActiveStepContext);
  const isActive = activeStep.active === view;
  const dimmed =
    focus != null && view.num !== focus && !view.num.startsWith(`${focus}.`);
  const recall = printLine(view.before) !== above;
  const canExpand = view.substeps.length > 0;
  const isExpanded = canExpand && expanded.has(view.num);

  // The note can be focused, which shows the step's colours too.
  const note = (
    <div
      className={styles.noteTitle}
      style={{ paddingLeft: depth * 16 }}
      data-testid="step-note"
      tabIndex={0}
      onFocus={() => activeStep.activate(view, recall, 'focus')}
      onBlur={() => activeStep.deactivate(view, 'focus')}
    >
      <span className={styles.num}>{view.num}</span>
      <span>
        {describeStepOnSide(
          view.step,
          view.after,
          view.side,
          isActive ? view.colours : undefined,
        )}
      </span>
      {canExpand && (
        <span className={styles.expandSlot}>
          <ExpandButton
            expanded={isExpanded}
            onClick={() => onToggle(view.num)}
          />
        </span>
      )}
    </div>
  );

  if (!isExpanded) {
    // The recalled line and the line the step makes are one step, so they
    // hover as one.
    return recall ? (
      <div className={styles.group}>
        <Line
          node={view.before}
          recalled
          note={note}
          dimmed={dimmed}
          view={view}
          viewRecalls
        />
        <Line
          node={view.after}
          dimmed={dimmed}
          view={view}
          viewRecalls
          startOf={next}
        />
      </div>
    ) : (
      <Line
        node={view.after}
        note={note}
        dimmed={dimmed}
        view={view}
        startOf={next}
      />
    );
  }

  // An expanded step's first row is the line it starts from, in grey, with
  // its note. Its substeps follow on a band a shade darker than the step's
  // own, and the last one ends on the step's `after`, so that isn't shown
  // again.
  return (
    <>
      <Line
        node={view.before}
        recalled
        note={note}
        dimmed={dimmed}
        focused={view.num === focus}
        view={view}
        viewRecalls
        startOf={view.substeps[0]}
      />
      <div className={styles.band}>
        <Steps
          steps={view.substeps}
          above={printLine(view.before)}
          next={next}
          depth={depth + 1}
          expanded={expanded}
          onToggle={onToggle}
        />
      </div>
    </>
  );
};

const Steps = ({
  steps,
  above,
  next,
  depth,
  expanded,
  onToggle,
}: {
  readonly steps: readonly StepView[];
  readonly above: string;
  // The step that starts from the last of these steps' lines, if any.
  readonly next?: StepView;
  readonly depth: number;
  readonly expanded: ReadonlySet<string>;
  readonly onToggle: (num: string) => void;
}): React.ReactElement => (
  <>
    {steps.map((view, index) => (
      <Step
        key={view.num}
        view={view}
        above={index === 0 ? above : printLine(steps[index - 1].after)}
        next={steps[index + 1] ?? next}
        depth={depth}
        expanded={expanded}
        onToggle={onToggle}
      />
    ))}
  </>
);

const InlineMath = ({
  node,
}: {
  readonly node: Semantic.types.Node;
}): React.ReactElement => (
  <span className={styles.sectionMath}>
    <MathRenderer row={Editor.print(node)} fontSize={16} />
  </span>
);

/**
 * What a section sets out to do, e.g. "Solve 3x − y = 6 for x", from the
 * section the solver gives its first step.
 */
const SectionGoal = ({
  view,
}: {
  readonly view: StepView;
}): React.ReactElement | null => {
  const { section, before } = view;
  switch (section?.kind) {
    case Solver.SectionKind.SolveFor:
      return (
        <>
          Solve <InlineMath node={before} /> for{' '}
          <InlineMath node={section.variable} />
        </>
      );
    case Solver.SectionKind.SubstituteBack:
      return (
        <>
          Substitute <InlineMath node={section.variable} /> back into{' '}
          <InlineMath node={before} />
        </>
      );
    case Solver.SectionKind.Factor:
      // The step factors one side, e.g. x^2 + 5x + 6, not the whole line.
      return (
        <>
          Factor <InlineMath node={view.step.before} />
        </>
      );
    case Solver.SectionKind.SplitIntoCases:
      return (
        <>
          Split <InlineMath node={before} /> into cases
        </>
      );
    default:
      return null;
  }
};

/**
 * The top-level steps, split into the sections the solver marks, e.g. one
 * for each equation of a system and one for substituting back. Each section
 * has a coloured rail and a header that says what it sets out to do, with
 * the line it starts from, so its first step doesn't repeat that line. Steps
 * before the first section, if any, come first without a header.
 */
const Sections = ({
  solution,
  expanded,
  onToggle,
}: {
  readonly solution: Solution;
  readonly expanded: ReadonlySet<string>;
  readonly onToggle: (num: string) => void;
}): React.ReactElement => {
  const groups: StepView[][] = [];
  for (const view of solution.steps) {
    if (view.section || groups.length === 0) {
      groups.push([view]);
    } else {
      groups[groups.length - 1].push(view);
    }
  }
  // The rails take turns through three colours, except substituting back,
  // which has its own.
  let colour = 0;
  return (
    <>
      {groups.map((group) => {
        const [first] = group;
        const steps = (above: Semantic.types.Node): React.ReactElement => (
          <Steps
            key={first.num}
            steps={group}
            above={printLine(above)}
            depth={0}
            expanded={expanded}
            onToggle={onToggle}
          />
        );
        if (!first.section) {
          return steps(solution.given);
        }
        const back = first.section.kind === Solver.SectionKind.SubstituteBack;
        if (!back) {
          colour = (colour % 3) + 1;
        }
        return (
          <div
            key={first.num}
            className={styles.section}
            data-kind={first.section.kind}
            data-colour={back ? 'back' : colour}
            data-testid="solution-section"
          >
            <div className={styles.sectionHeader}>
              <span className={styles.sectionGoal} data-testid="section-goal">
                <SectionGoal view={first} />
              </span>
            </div>
            {steps(first.before)}
          </div>
        );
      })}
    </>
  );
};

type Props = {
  readonly solution: Solution;
  readonly answer: Editor.types.CharRow;
  // The numbers of the steps whose substeps are showing.
  readonly expanded: ReadonlySet<string>;
  readonly onToggle: (num: string) => void;
};

/**
 * The All steps view of a solution: one chain of lines, from the problem to
 * the answer, with each step's description in a margin beside it.
 */
const SolutionSteps = ({
  solution,
  answer,
  expanded,
  onToggle,
}: Props): React.ReactElement => {
  const focus = focusedStep(expanded);
  const [slots, setSlots] = React.useState<
    Partial<
      Record<
        ActivationSource,
        { readonly view: StepView; readonly recalls: boolean }
      >
    >
  >({});
  const activeStep = React.useMemo<ActiveStep>(() => {
    const slot = slots.pointer ?? slots.focus;
    return {
      active: slot?.view ?? null,
      recalls: slot?.recalls ?? false,
      activate: (view, recalls, source) =>
        setSlots((current) => ({ ...current, [source]: { view, recalls } })),
      deactivate: (view, source) =>
        setSlots((current) =>
          current[source]?.view === view
            ? { ...current, [source]: undefined }
            : current,
        ),
    };
  }, [slots]);
  return (
    <ActiveStepContext.Provider value={activeStep}>
      <FocusContext.Provider value={focus}>
        <div className={styles.container}>
          <div className={styles.solution}>
            <Line
              node={solution.given}
              first
              note={<span className={styles.given}>Given</span>}
              dimmed={focus != null}
              startOf={
                solution.given.type === 'Sequence'
                  ? undefined
                  : solution.steps[0]
              }
            />
            <div className={styles.divider} />
            {solution.steps.some((view) => view.section) ? (
              <Sections
                solution={solution}
                expanded={expanded}
                onToggle={onToggle}
              />
            ) : (
              <Steps
                steps={solution.steps}
                above={printLine(solution.given)}
                depth={0}
                expanded={expanded}
                onToggle={onToggle}
              />
            )}
            <div
              className={classNames(
                styles.answer,
                focus != null && styles.dimmed,
              )}
            >
              <span className={styles.answerLabel}>Answer</span>
              <MathRenderer row={answer} fontSize={26} />
            </div>
          </div>
        </div>
      </FocusContext.Provider>
    </ActiveStepContext.Provider>
  );
};

export default SolutionSteps;
