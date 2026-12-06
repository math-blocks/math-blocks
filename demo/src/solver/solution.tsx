import * as React from 'react';
import classNames from 'classnames';

import * as Editor from '@math-blocks/editor';
import * as Semantic from '@math-blocks/semantic';
import { MathRenderer } from '@math-blocks/react';

import { focusedStep, printLine } from './solution-lines';
import type { Solution, StepView } from './solution-lines';
import { describeStepOnSide } from './step-description';
import styles from './solution.module.css';

/**
 * Design exploration: how the All steps view lays out notes and expanded
 * steps, picked in the Layout settings panel.
 */
export type LayoutSettings = {
  // Wide: both sides share the space left of the notes. Compact: the math
  // sits right next to the notes.
  readonly columns: 'wide' | 'compact';
  // Nested: each level of expanded steps is indented and a shade darker.
  readonly bands: 'flat' | 'nested';
  // What links a line to its note.
  // Indent: the math moves right with each level, like the notes do.
  readonly separators: 'divider' | 'none' | 'leaders' | 'indent';
  // A hairline between lines.
  readonly rules: 'off' | 'on';
  // One: expanding a step collapses the other steps at its level.
  readonly expanding: 'many' | 'one';
  // On: lines outside the deepest expanded step are greyed out.
  readonly focus: 'off' | 'on';
  // What an expanded step's first row shows when it starts from the line
  // just above it.
  readonly repeat: 'none' | 'recalled' | 'full';
};

export const defaultLayoutSettings: LayoutSettings = {
  columns: 'compact',
  bands: 'nested',
  separators: 'none',
  rules: 'on',
  expanding: 'one',
  focus: 'on',
  repeat: 'recalled',
};

const SettingsContext = React.createContext(defaultLayoutSettings);

// The number of the step to focus on, whose lines aren't greyed out, or null
// to grey out nothing.
const FocusContext = React.createContext<string | null>(null);

const relationSymbols: Partial<Record<Semantic.types.Node['type'], string>> = {
  [Semantic.NodeType.Equals]: '=',
  [Semantic.NodeType.NotEquals]: '≠',
  [Semantic.NodeType.LessThan]: '<',
  [Semantic.NodeType.LessThanOrEquals]: '≤',
  [Semantic.NodeType.GreaterThan]: '>',
  [Semantic.NodeType.GreaterThanOrEquals]: '≥',
};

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
  // How deeply nested the line's step is, for indenting the math.
  readonly depth?: number;
  // Outside the focused step, so greyed out.
  readonly dimmed?: boolean;
  // The focused step's own line, which is never grey, even when recalled.
  readonly focused?: boolean;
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
  depth = 0,
  dimmed = false,
  focused = false,
}: RowProps): React.ReactElement => {
  const rows = node.type === 'Sequence' ? [...node.args] : [node];

  const lines = rows.map((row, index) => {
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
        className={classNames(
          styles.row,
          recalled && styles.recalled,
          dimmed && styles.dimmed,
          focused && styles.focused,
        )}
        data-testid="solution-line"
        data-recalled={recalled || undefined}
        style={{ '--depth': depth } as React.CSSProperties}
      >
        {cells}
        <div className={styles.note}>{index === 0 && note}</div>
      </div>
    );
  });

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
  const { repeat, bands } = React.useContext(SettingsContext);
  const focus = React.useContext(FocusContext);
  const dimmed =
    focus != null && view.num !== focus && !view.num.startsWith(`${focus}.`);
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
          depth={depth}
          dimmed={dimmed}
        />
        <Line node={view.after} depth={depth} dimmed={dimmed} />
      </div>
    ) : (
      <Line node={view.after} note={note} depth={depth} dimmed={dimmed} />
    );
  }

  // The last substep ends on the step's `after`, so it isn't shown again.
  const header =
    recall || repeat === 'recalled' ? (
      <Line
        node={view.before}
        recalled
        note={note}
        depth={depth}
        dimmed={dimmed}
        focused={view.num === focus}
      />
    ) : repeat === 'full' ? (
      <Line node={view.before} note={note} depth={depth} dimmed={dimmed} />
    ) : (
      <div
        className={classNames(
          styles.row,
          styles.header,
          dimmed && styles.dimmed,
        )}
      >
        <div className={styles.note}>{note}</div>
      </div>
    );
  const substeps = (
    <Steps
      steps={view.substeps}
      above={printLine(view.before)}
      depth={depth + 1}
      expanded={expanded}
      onToggle={onToggle}
    />
  );

  // Nested shades: the step's own line stays on its level's shade, and only
  // its substeps go on the next, darker one.
  if (bands === 'nested') {
    return (
      <>
        {header}
        <div className={styles.band} data-depth={depth}>
          {substeps}
        </div>
      </>
    );
  }

  return (
    <div className={styles.band} data-depth={depth}>
      {header}
      {substeps}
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

// The variable a section solves for: the left side of its last line, when
// that's a variable on its own, e.g. `x` in `x = 2 + y/3`.
const solvedVariable = (
  group: readonly StepView[],
): Semantic.types.Identifier | null => {
  const last = group[group.length - 1].after;
  if (last.type === 'Equals' && last.args[0].type === 'Identifier') {
    return last.args[0];
  }
  return null;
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
 * A system's top-level steps, split into sections wherever a step starts
 * from a line other than the one just above it, e.g. the next equation, or
 * the expression for x to substitute back into. Each section has a coloured
 * rail and a header with the line it starts from, so its first step doesn't
 * repeat that line.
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
  const equations =
    solution.given.type === 'Sequence'
      ? solution.given.args.map((eq) => printLine(eq))
      : [];
  const groups: StepView[][] = [];
  solution.steps.forEach((view, index) => {
    const prev = solution.steps[index - 1];
    if (!prev || printLine(view.before) !== printLine(prev.after)) {
      groups.push([view]);
    } else {
      groups[groups.length - 1].push(view);
    }
  });
  return (
    <>
      {groups.map((group, index) => {
        const start = group[0].before;
        const eq = equations.indexOf(printLine(start));
        const tag = eq >= 0 ? `E${eq + 1}` : 'Back';
        const solved = solvedVariable(group);
        const substituted =
          index > 0 ? solvedVariable(groups[index - 1]) : null;
        // What the section sets out to do, e.g. "Solve 3x − y = 6 for x",
        // or "Substitute y back into x = 2 + y/3".
        const goal =
          eq < 0 && substituted ? (
            <>
              Substitute <InlineMath node={substituted} /> back into{' '}
              <InlineMath node={start} />
            </>
          ) : solved ? (
            <>
              Solve <InlineMath node={start} /> for <InlineMath node={solved} />
            </>
          ) : (
            <>
              {eq < 0 ? 'Substitute back into' : 'Solve'}{' '}
              <InlineMath node={start} />
            </>
          );
        return (
          <div
            key={group[0].num}
            className={styles.section}
            data-tag={tag}
            data-testid="solution-section"
          >
            <div className={styles.sectionHeader}>
              <span className={styles.sectionTag}>{tag}</span>
              <span className={styles.sectionGoal} data-testid="section-goal">
                {goal}
              </span>
            </div>
            <Steps
              steps={group}
              above={printLine(start)}
              depth={0}
              expanded={expanded}
              onToggle={onToggle}
            />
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
  readonly settings?: LayoutSettings;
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
  settings = defaultLayoutSettings,
}: Props): React.ReactElement => {
  const focus = settings.focus === 'on' ? focusedStep(expanded) : null;
  return (
    <SettingsContext.Provider value={settings}>
      <FocusContext.Provider value={focus}>
        <div
          className={styles.solution}
          data-columns={settings.columns}
          data-bands={settings.bands}
          data-separators={settings.separators}
          data-rules={settings.rules}
        >
          <Line
            node={solution.given}
            first
            note={<span className={styles.given}>Given</span>}
            dimmed={focus != null}
          />
          <div className={styles.divider} />
          {solution.given.type === 'Sequence' ? (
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
      </FocusContext.Provider>
    </SettingsContext.Provider>
  );
};

export default SolutionSteps;
