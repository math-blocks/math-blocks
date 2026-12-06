import * as React from 'react';
import classNames from 'classnames';

import * as Editor from '@math-blocks/editor';
import * as Semantic from '@math-blocks/semantic';
import { FontDataContext, MathRenderer } from '@math-blocks/react';

import { measureRowAxis } from './line-axis';
import { printLine } from './solution-lines';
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
}: RowProps): React.ReactElement => {
  const rows = node.type === 'Sequence' ? [...node.args] : [node];

  return (
    <>
      {rows.map((row, index) => (
        <div
          key={index}
          className={classNames(styles.row, recalled && styles.recalled)}
          data-testid="solution-line"
          data-recalled={recalled || undefined}
        >
          <LineMath node={row} recalled={recalled} first={first} />
          <div className={styles.note}>{index === 0 && note}</div>
        </div>
      ))}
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
  const recall = printLine(view.before) !== above;
  const canExpand = view.substeps.length > 0;
  const isExpanded = canExpand && expanded.has(view.num);

  const note = (
    <div
      className={styles.noteTitle}
      style={{ paddingLeft: depth * 16 }}
      data-testid="step-note"
    >
      <span className={styles.num}>{view.num}</span>
      <span>{describeStepOnSide(view.step, view.after, view.side)}</span>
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
        <Line node={view.before} recalled note={note} />
        <Line node={view.after} />
      </>
    ) : (
      <Line node={view.after} note={note} />
    );
  }

  // The last substep ends on the step's `after`, so it isn't shown again.
  return (
    <div className={styles.band}>
      {recall ? (
        <Line node={view.before} recalled note={note} />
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
}: Props): React.ReactElement => (
  <div className={styles.container}>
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
  </div>
);

export default SolutionSteps;
