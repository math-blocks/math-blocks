import * as React from 'react';

import type * as Solver from '@math-blocks/solver';

import pageStyles from '../components/demo-page.module.css';

import type { LabelPart, ProblemState } from './problem-state';
import styles from './problem-actions.module.css';

type Props = {
  readonly state: ProblemState;
  readonly onSolve: (problem: Solver.Problem) => void;
  // Opens the Examples menu, from the link in the note shown when nothing
  // fits.
  readonly onShowExamples: () => void;
};

const Label = ({
  parts,
}: {
  readonly parts: readonly LabelPart[];
}): React.ReactElement => (
  <>
    {parts.map((part, index) =>
      part.type === 'text' ? (
        <React.Fragment key={index}>{part.text}</React.Fragment>
      ) : (
        <var key={index} className={styles.variable}>
          {part.name}
        </var>
      ),
    )}
  </>
);

const InfoIcon = (): React.ReactElement => (
  <svg
    className={styles.icon}
    width="18"
    height="18"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <circle cx="12" cy="12" r="9" />
    <path d="M12 8v5M12 16.5v.01" />
  </svg>
);

/**
 * What goes under the Problem panel's math field: what the solver sees in the
 * input and a button for each action that works on it, with the main action
 * last, on the right. While the input doesn't parse, it asks the user to
 * finish it, and when nothing fits, it says what the solver can do.
 */
const ProblemActions = (props: Props): React.ReactElement => {
  const { state, onSolve, onShowExamples } = props;

  switch (state.type) {
    case 'typing':
      return (
        <div className={styles.row}>
          <span className={styles.description}>
            Finish the equation to see what the solver can do with it.
          </span>
          <button type="button" className={pageStyles.primary} disabled>
            Solve
          </button>
        </div>
      );
    case 'none':
      return (
        <div className={styles.note}>
          <InfoIcon />
          <p className={styles.noteText}>
            The solver can’t do anything with this yet. It solves linear
            equations, quadratic equations in one variable and systems of linear
            equations, differentiates functions and graphs, and simplifies and
            factors expressions.{' '}
            <button
              type="button"
              className={styles.link}
              onClick={onShowExamples}
            >
              Try an example
            </button>
          </p>
        </div>
      );
    case 'actions': {
      const [main, ...others] = state.actions;
      return (
        <div className={styles.row}>
          <span className={styles.description}>
            <Label parts={state.description} />
          </span>
          {others.map((action, index) => (
            <button
              key={index}
              type="button"
              className={pageStyles.secondary}
              onClick={() => onSolve(action.problem)}
            >
              <Label parts={action.label} />
            </button>
          ))}
          <button
            type="button"
            className={pageStyles.primary}
            onClick={() => onSolve(main.problem)}
          >
            <Label parts={main.label} />
          </button>
        </div>
      );
    }
  }
};

export default ProblemActions;
