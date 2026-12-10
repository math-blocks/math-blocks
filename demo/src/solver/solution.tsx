import * as React from 'react';
import classNames from 'classnames';

import * as Editor from '@math-blocks/editor';
import * as Semantic from '@math-blocks/semantic';
import { FontDataContext, MathRenderer } from '@math-blocks/react';
import * as Solver from '@math-blocks/solver';

import {
  ActiveStepContext,
  activationHandlers,
  useActiveStep,
  useNoteActivation,
} from './active-step';
import { measureRowAxis } from './line-axis';
import {
  colourNodes,
  focusedStep,
  printLine,
  showsOwnLine,
  shownLine,
} from './solution-lines';
import type { Solution, StepView } from './solution-lines';
import { revealState } from './step-by-step';
import type { Reveal } from './step-by-step';
import {
  EquationNumber,
  describeReplacement,
  describeStepOnSide,
  substitutionEquations,
} from './step-description';
import pageStyles from '../components/demo-page.module.css';
import styles from './solution.module.css';

// The number of the step to focus on, the deepest one that's expanded: its
// lines aren't greyed out. Null to grey out nothing.
const FocusContext = React.createContext<string | null>(null);

// Where the Step by step view is, or null in the All steps view.
const RevealContext = React.createContext<Reveal | null>(null);

// Whether the solution's equations are numbered, so that every row has a
// cell for its number.
const NumberedContext = React.createContext(false);

/**
 * A line's equation number in a tinted circle, in the column between the math and
 * the notes. Its tint turns to the accent colour while the active step
 * reads that equation.
 */
const Tag = ({
  number,
}: {
  readonly number?: number;
}): React.ReactElement | null => {
  const numbered = React.useContext(NumberedContext);
  const { active } = React.useContext(ActiveStepContext);
  if (!numbered) {
    return null;
  }
  const lit = number != null && active?.inputs?.includes(number) === true;
  return (
    <span className={styles.tag}>
      {number != null && (
        <span
          className={styles.tagNumber}
          data-testid="equation-tag"
          data-lit={lit || undefined}
        >
          <span className={pageStyles.visuallyHidden}>equation </span>
          <span className={styles.digits}>{number}</span>
        </span>
      )}
    </span>
  );
};

const relationSymbols: Partial<Record<Semantic.types.Node['type'], string>> = {
  [Semantic.NodeType.Equals]: '=',
  [Semantic.NodeType.NotEquals]: '≠',
  [Semantic.NodeType.LessThan]: '<',
  [Semantic.NodeType.LessThanOrEquals]: '≤',
  [Semantic.NodeType.GreaterThan]: '>',
  [Semantic.NodeType.GreaterThanOrEquals]: '≥',
};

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
  // The equation number of each row, in a system whose equations are
  // numbered.
  readonly tags?: readonly (number | undefined)[];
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
  tags = [],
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
      <Tag number={tags[index]} />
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
  // The equation number of the step's last line, when it's the last substep
  // of a step whose `after` has a number.
  readonly tag?: number;
};

const Step = ({
  view,
  above,
  next,
  depth,
  expanded,
  onToggle,
  tag,
}: StepProps): React.ReactElement | null => {
  const focus = React.useContext(FocusContext);
  const reveal = React.useContext(RevealContext);
  const activeStep = React.useContext(ActiveStepContext);
  const { activate, deactivate } = activeStep;
  const isActive = activeStep.active === view;
  const state = reveal ? revealState(view.num, reveal) : null;
  const isCurrent = state === 'current';
  // In the Step by step view, steps before the one just above the current
  // step fade. The step just above keeps the line the current step starts
  // from at full strength, but not a line it recalls. In the All steps
  // view, steps outside the focused step are greyed out.
  const dimmed = state
    ? state === 'earlier'
    : focus != null && view.num !== focus && !view.num.startsWith(`${focus}.`);
  const recallDimmed = dimmed || state === 'previous';
  // A step that shows a line of its own doesn't start from the line above.
  const recall = !showsOwnLine(view.step) && printLine(view.before) !== above;
  const noteActivation = useNoteActivation(view, recall, activeStep);
  // The next step starts from this step's line, unless this step shows a
  // line of its own in its place.
  const startOf = showsOwnLine(view.step) ? undefined : next;
  const canExpand = view.substeps.length > 0;
  const isExpanded = canExpand && expanded.has(view.num);
  const afterTag = view.tag ?? tag;
  // A recalled line shows the number of the equation the step starts from.
  const beforeTag = view.inputs?.[0] ?? undefined;
  // Between numbered equations, a substitution's note names them, and says
  // what it replaces underneath.
  const replacement =
    view.step.kind === Solver.StepKind.Substitute &&
    substitutionEquations(view.inputs)
      ? describeReplacement(view.step, isActive ? view.colours : undefined)
      : null;

  // The Step by step view's current step shows its colours, unless another
  // step is hovered over or focused.
  React.useEffect(() => {
    if (!isCurrent) {
      return undefined;
    }
    activate(view, recall, 'reveal');
    return () => deactivate(view, 'reveal');
  }, [isCurrent, view, recall, activate, deactivate]);

  if (state === 'hidden') {
    return null;
  }

  // The note can be focused, which shows the step's colours too.
  const note = (
    <div
      className={styles.noteTitle}
      style={{ paddingLeft: depth * 16 }}
      data-testid="step-note"
      data-num={view.num}
      tabIndex={0}
      {...noteActivation}
    >
      <span className={classNames(isCurrent && styles.currentTitle)}>
        {describeStepOnSide(
          view.step,
          view.after,
          view.side,
          isActive ? view.colours : undefined,
          view.inputs,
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
      {replacement && <span className={styles.noteDetail}>{replacement}</span>}
    </div>
  );

  if (!isExpanded) {
    // The recalled line and the line the step makes are one step, so they
    // hover as one.
    const lines = recall ? (
      <div className={styles.group}>
        <Line
          node={view.before}
          recalled
          note={note}
          dimmed={recallDimmed}
          view={view}
          viewRecalls
          tags={[beforeTag]}
        />
        <Line
          node={shownLine(view)}
          dimmed={dimmed}
          view={view}
          viewRecalls
          startOf={startOf}
          tags={[afterTag]}
        />
      </div>
    ) : (
      <Line
        node={shownLine(view)}
        note={note}
        dimmed={dimmed}
        view={view}
        startOf={startOf}
        tags={[afterTag]}
      />
    );
    // The Step by step view's current step is on a highlighted band.
    return isCurrent ? (
      <div className={styles.current} data-testid="current-step">
        {lines}
      </div>
    ) : (
      lines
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
        focused={view.num === focus || state === 'containing'}
        view={view}
        viewRecalls
        startOf={view.substeps[0]}
        tags={[beforeTag]}
      />
      <div className={styles.band}>
        <Steps
          steps={view.substeps}
          above={printLine(view.before)}
          next={next}
          depth={depth + 1}
          expanded={expanded}
          onToggle={onToggle}
          tag={afterTag}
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
  tag,
}: {
  readonly steps: readonly StepView[];
  readonly above: string;
  // The step that starts from the last of these steps' lines, if any.
  readonly next?: StepView;
  readonly depth: number;
  readonly expanded: ReadonlySet<string>;
  readonly onToggle: (num: string) => void;
  // The equation number of the last of these steps' lines, if any.
  readonly tag?: number;
}): React.ReactElement => {
  const reveal = React.useContext(RevealContext);
  // In the Step by step view, an expanded step says how many of its
  // substeps are still to come. Notes don't show step numbers, so this
  // doesn't name the step.
  const toCome =
    reveal && depth > 0
      ? steps.filter((view) => revealState(view.num, reveal) === 'hidden')
          .length
      : 0;
  return (
    <>
      {steps.map((view, index) => (
        <Step
          key={view.num}
          view={view}
          // A step after one that shows a line of its own, such as a 'recall
          // fact' step, recalls the line it starts from.
          above={index === 0 ? above : printLine(shownLine(steps[index - 1]))}
          next={steps[index + 1] ?? next}
          depth={depth}
          expanded={expanded}
          onToggle={onToggle}
          tag={index === steps.length - 1 ? tag : undefined}
        />
      ))}
      {toCome > 0 && (
        <div className={styles.row} data-testid="steps-to-come">
          <div className={classNames(styles.note, styles.toCome)}>
            {toCome === 1
              ? '1 more substep to come'
              : `${toCome} more substeps to come`}
          </div>
        </div>
      )}
    </>
  );
};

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
  // In a system, the number of the equation the section starts from goes in
  // front of it, e.g. "Solve (1) 3x − y = 6 for x".
  const start = view.inputs?.[0];
  const line = (
    <>
      {start != null && (
        <>
          <EquationNumber number={start} />{' '}
        </>
      )}
      <InlineMath node={before} />
    </>
  );
  switch (section?.kind) {
    case Solver.SectionKind.SolveFor:
      return (
        <>
          Solve {line} for <InlineMath node={section.variable} />
        </>
      );
    case Solver.SectionKind.SubstituteBack:
      return (
        <>
          Substitute <InlineMath node={section.variable} /> back into {line}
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
    case Solver.SectionKind.IsolateSquare:
      return <>Get the square in {line} alone</>;
    case Solver.SectionKind.TakeSquareRoot:
      return <>Take the square root of both sides of {line}</>;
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
  const reveal = React.useContext(RevealContext);
  const top = reveal?.position?.split('.')[0];
  // The rails take turns through three colours, except substituting back,
  // which has its own.
  let colour = 0;
  return (
    <>
      {groups.map((group) => {
        const [first] = group;
        // In the Step by step view, a section shows once its first step
        // does, and its header fades once the current step has moved on.
        const hidden =
          reveal != null && revealState(first.num, reveal) === 'hidden';
        const faded =
          reveal?.position != null && !group.some((view) => view.num === top);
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
          return hidden ? null : steps(solution.given);
        }
        const back = first.section.kind === Solver.SectionKind.SubstituteBack;
        if (!back) {
          colour = (colour % 3) + 1;
        }
        if (hidden) {
          return null;
        }
        return (
          <div
            key={first.num}
            className={styles.section}
            data-kind={first.section.kind}
            data-colour={back ? 'back' : colour}
            data-testid="solution-section"
          >
            <div
              className={classNames(
                styles.sectionHeader,
                faded && styles.dimmed,
              )}
            >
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
  // Where the Step by step view is. Left out for the All steps view.
  readonly reveal?: Reveal;
  // Called with a step's number when it's hovered over, tapped or its note
  // is focused, so that the Step by step view can start there.
  readonly onStepTouch?: (num: string) => void;
};

/**
 * A solution: one chain of lines, from the problem to the answer, with each
 * step's description in a margin beside it. The All steps view shows every
 * line. The Step by step view shows the lines up to the step it's on, which
 * is highlighted, and the answer only once it's past the last step.
 */
const SolutionSteps = ({
  solution,
  answer,
  expanded,
  onToggle,
  reveal,
  onStepTouch,
}: Props): React.ReactElement => {
  // The Step by step view fades steps by where it is instead.
  const focus = reveal ? null : focusedStep(expanded);
  const base = useActiveStep();
  const { activate: baseActivate } = base;
  const activate = React.useCallback<typeof baseActivate>(
    (view, recalls, source) => {
      baseActivate(view, recalls, source);
      if (source !== 'reveal') {
        onStepTouch?.(view.num);
      }
    },
    [baseActivate, onStepTouch],
  );
  const activeStep = React.useMemo(
    () => ({ ...base, activate }),
    [base, activate],
  );
  // A tapped step keeps its colours until another is tapped, and a hidden
  // step never gets a pointer leave, so when the Step by step view moves
  // on, clear the pointer's step and show the current step's colours.
  const { clear } = base;
  const position = reveal?.position;
  React.useEffect(() => {
    clear('pointer');
  }, [position, clear]);
  // The given problem is the line the first step starts from, so it fades
  // once the view has moved past that step.
  const givenFaded = reveal
    ? reveal.position != null && reveal.previous != null
    : focus != null;
  const showAnswer = reveal?.position == null;
  return (
    <ActiveStepContext.Provider value={activeStep}>
      <FocusContext.Provider value={focus}>
        <RevealContext.Provider value={reveal ?? null}>
          <NumberedContext.Provider value={solution.numbered}>
            <div className={styles.container}>
              <div
                className={classNames(
                  styles.solution,
                  solution.numbered && styles.numbered,
                )}
              >
                <Line
                  node={solution.given}
                  first
                  note={<span className={styles.given}>Given</span>}
                  tags={
                    solution.numbered && solution.given.type === 'Sequence'
                      ? solution.given.args.map((_, index) => index + 1)
                      : undefined
                  }
                  dimmed={givenFaded}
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
                {showAnswer && (
                  <div
                    className={classNames(
                      styles.answer,
                      focus != null && styles.dimmed,
                    )}
                    data-testid="solution-answer"
                  >
                    <span className={styles.answerLabel}>Answer</span>
                    <MathRenderer row={answer} fontSize={26} />
                  </div>
                )}
              </div>
            </div>
          </NumberedContext.Provider>
        </RevealContext.Provider>
      </FocusContext.Provider>
    </ActiveStepContext.Provider>
  );
};

export default SolutionSteps;
