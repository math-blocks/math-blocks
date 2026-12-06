import * as React from 'react';
import classNames from 'classnames';

import * as Editor from '@math-blocks/editor';
import * as Semantic from '@math-blocks/semantic';
import { MathRenderer } from '@math-blocks/react';

import { colourNodes, printLine } from './solution-lines';
import type { Solution, StepView } from './solution-lines';
import { describeStepOnSide } from './step-description';
import styles from './solution.module.css';

const relationSymbols: Partial<Record<Semantic.types.Node['type'], string>> = {
  [Semantic.NodeType.Equals]: '=',
  [Semantic.NodeType.NotEquals]: '≠',
  [Semantic.NodeType.LessThan]: '<',
  [Semantic.NodeType.LessThanOrEquals]: '≤',
  [Semantic.NodeType.GreaterThan]: '>',
  [Semantic.NodeType.GreaterThanOrEquals]: '≥',
};

/**
 * The step whose line is hovered over, tapped or focused. Its line and the
 * line before it show the colours that link the parts that change, so the
 * rest of the solution stays calm.
 */
type ActiveStep = {
  readonly active: StepView | null;
  // Whether the active step shows its start as a recalled line, so that
  // the line above it isn't its start.
  readonly recalls: boolean;
  readonly activate: (view: StepView, recalls: boolean) => void;
  readonly deactivate: (view: StepView) => void;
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
      activate(view, recalls);
    }
  },
  onPointerLeave: (event) => {
    if (event.pointerType !== 'touch') {
      deactivate(view);
    }
  },
  onClick: () => activate(view, recalls),
});

const LineMath = ({
  node,
  recalled,
}: {
  readonly node: Semantic.types.Node;
  readonly recalled: boolean;
}): React.ReactElement => (
  <MathRenderer row={Editor.print(node)} fontSize={recalled ? 21 : 24} />
);

const RelationSymbol = ({
  symbol,
  recalled,
}: {
  readonly symbol: string;
  readonly recalled: boolean;
}): React.ReactElement => (
  <MathRenderer
    row={Editor.builders.row([Editor.builders.char(symbol)])}
    fontSize={recalled ? 21 : 24}
  />
);

type RowProps = {
  readonly node: Semantic.types.Node;
  // A smaller grey copy of a line from further up, shown because the step
  // starts from it and it isn't the line just above.
  readonly recalled?: boolean;
  // The first line of a solution, which isn't a continuation of the line
  // above, so an expression on its own isn't written as `= …`.
  readonly first?: boolean;
  readonly note?: React.ReactNode;
  // The step this line belongs to, so that hovering over it or tapping it
  // shows the step's colours, and whether that step recalls its start.
  readonly view?: StepView;
  readonly viewRecalls?: boolean;
};

/**
 * A line of the solution: one row for an equation or expression, or one row
 * for each equation of a system. Equations line up on their relation
 * symbol: the left side is right-aligned and the right side left-aligned.
 */
const Line = ({
  node,
  recalled = false,
  first = false,
  note,
  view,
  viewRecalls = false,
}: RowProps): React.ReactElement => {
  const activeStep = React.useContext(ActiveStepContext);
  const { active, recalls } = activeStep;
  // The active step's own lines show its colours, and so does the line above
  // it when that's where it starts.
  const isLinked =
    active !== null &&
    (view === active || (!recalls && !recalled && node === active.before));
  const coloured = isLinked ? colourNodes(node, active.colours) : node;
  const rows = coloured.type === 'Sequence' ? [...coloured.args] : [coloured];

  return (
    <>
      {rows.map((row, index) => {
        const symbol = relationSymbols[row.type];
        const cells =
          symbol && 'args' in row && row.args.length === 2 ? (
            <>
              <span className={styles.left}>
                <LineMath node={row.args[0]} recalled={recalled} />
              </span>
              <span className={styles.relation}>
                <RelationSymbol symbol={symbol} recalled={recalled} />
              </span>
              <span className={styles.right}>
                <LineMath node={row.args[1]} recalled={recalled} />
              </span>
            </>
          ) : (
            <>
              <span className={styles.left} />
              <span className={styles.relation}>
                {!first && !symbol && (
                  <RelationSymbol symbol="=" recalled={recalled} />
                )}
              </span>
              <span className={styles.right}>
                <LineMath node={row} recalled={recalled} />
              </span>
            </>
          );
        return (
          <div
            key={index}
            className={classNames(styles.row, recalled && styles.recalled)}
            data-testid="solution-line"
            data-recalled={recalled || undefined}
            data-linked={isLinked || undefined}
            {...(view ? activationHandlers(view, viewRecalls, activeStep) : {})}
          >
            {cells}
            <div className={styles.note}>{index === 0 && note}</div>
          </div>
        );
      })}
    </>
  );
};

const ExpandButton = ({
  count,
  expanded,
  onClick,
}: {
  readonly count: number;
  readonly expanded: boolean;
  readonly onClick: () => void;
}): React.ReactElement => (
  <button
    type="button"
    className={styles.expand}
    aria-expanded={expanded}
    onClick={onClick}
  >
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
    {count === 1 ? '1 step' : `${count} steps`}
  </button>
);

type StepProps = {
  readonly view: StepView;
  // The line just above this step, as TeX.
  readonly above: string;
  readonly depth: number;
  readonly expanded: ReadonlySet<string>;
  readonly onToggle: (num: string) => void;
};

const Step = ({
  view,
  above,
  depth,
  expanded,
  onToggle,
}: StepProps): React.ReactElement => {
  const activeStep = React.useContext(ActiveStepContext);
  const isActive = activeStep.active === view;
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
      onFocus={() => activeStep.activate(view, recall)}
      onBlur={() => activeStep.deactivate(view)}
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
        <ExpandButton
          count={view.substeps.length}
          expanded={isExpanded}
          onClick={() => onToggle(view.num)}
        />
      )}
    </div>
  );

  if (!isExpanded) {
    return recall ? (
      <>
        <Line node={view.before} recalled note={note} view={view} viewRecalls />
        <Line node={view.after} view={view} viewRecalls />
      </>
    ) : (
      <Line node={view.after} note={note} view={view} />
    );
  }

  // The last substep ends on the step's `after`, so it isn't shown again.
  return (
    <div className={styles.band}>
      {recall ? (
        <Line node={view.before} recalled note={note} view={view} viewRecalls />
      ) : (
        <div className={classNames(styles.row, styles.header)}>
          <div className={styles.note}>{note}</div>
        </div>
      )}
      <Steps
        steps={view.substeps}
        above={printLine(view.before)}
        depth={depth + 1}
        expanded={expanded}
        onToggle={onToggle}
      />
    </div>
  );
};

const Steps = ({
  steps,
  above,
  depth,
  expanded,
  onToggle,
}: {
  readonly steps: readonly StepView[];
  readonly above: string;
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
        depth={depth}
        expanded={expanded}
        onToggle={onToggle}
      />
    ))}
  </>
);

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
  const [state, setState] = React.useState<{
    readonly active: StepView | null;
    readonly recalls: boolean;
  }>({ active: null, recalls: false });
  const activeStep = React.useMemo<ActiveStep>(
    () => ({
      ...state,
      activate: (view, recalls) => setState({ active: view, recalls }),
      deactivate: (view) =>
        setState((current) =>
          current.active === view ? { active: null, recalls: false } : current,
        ),
    }),
    [state],
  );
  return (
    <ActiveStepContext.Provider value={activeStep}>
      <SolutionLines
        solution={solution}
        answer={answer}
        expanded={expanded}
        onToggle={onToggle}
      />
    </ActiveStepContext.Provider>
  );
};

const SolutionLines = ({
  solution,
  answer,
  expanded,
  onToggle,
}: Props): React.ReactElement => (
  <div className={styles.solution}>
    <Line
      node={solution.given}
      first
      note={<span className={styles.given}>Given</span>}
    />
    <div className={styles.divider} />
    <Steps
      steps={solution.steps}
      above={printLine(solution.given)}
      depth={0}
      expanded={expanded}
      onToggle={onToggle}
    />
    <div className={styles.answer}>
      <span className={styles.answerLabel}>Answer</span>
      <MathRenderer row={answer} fontSize={26} />
    </div>
  </div>
);

export default SolutionSteps;
