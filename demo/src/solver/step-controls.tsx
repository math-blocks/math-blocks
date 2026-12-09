import * as React from 'react';
import classNames from 'classnames';

import type { Progress } from './step-by-step';
import styles from './step-controls.module.css';

const Arrow = ({
  direction,
}: {
  readonly direction: 'back' | 'next';
}): React.ReactElement => (
  <svg
    width="16"
    height="16"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d={direction === 'back' ? 'M15 6l-6 6 6 6' : 'm9 6 6 6-6 6'} />
  </svg>
);

type Props = {
  readonly progress: Progress;
  // Whether the view is on its first step, so there's nothing to go back to.
  readonly atStart: boolean;
  // Whether the view is on its last step, so Next shows the answer.
  readonly atLastStep: boolean;
  // Whether the view is in a step's substeps, with more of them to come, so
  // the skip button skips to the end of that step instead of to the answer.
  readonly inStep: boolean;
  readonly onBack: () => void;
  readonly onNext: () => void;
  readonly onSkip: () => void;
  readonly onStartOver: () => void;
  readonly onShowAll: () => void;
};

/**
 * The controls at the foot of the Step by step view: how far through it is,
 * as text and a progress bar, and buttons to move through the steps.
 */
const StepControls = ({
  progress,
  atStart,
  atLastStep,
  inStep,
  onBack,
  onNext,
  onSkip,
  onStartOver,
  onShowAll,
}: Props): React.ReactElement => {
  const done = progress.label === 'Done';
  return (
    <div className={styles.controls} data-testid="step-controls">
      <span className={styles.label} aria-live="polite">
        {progress.label}
        {progress.detail && (
          <span className={styles.detail}> {progress.detail}</span>
        )}
      </span>
      <div className={styles.bar} aria-hidden="true">
        {progress.segments.map((segment) =>
          segment.stops ? (
            <span key={segment.num} className={styles.stops}>
              {segment.stops.map((reached, index) => (
                <span
                  key={index}
                  className={classNames(styles.stop, reached && styles.reached)}
                />
              ))}
            </span>
          ) : (
            <span
              key={segment.num}
              className={classNames(
                styles.segment,
                segment.reached && styles.reached,
              )}
            />
          ),
        )}
      </div>
      <div className={styles.actions}>
        {done ? (
          <>
            <button type="button" className={styles.link} onClick={onShowAll}>
              Show all steps
            </button>
            <button
              type="button"
              className={styles.primary}
              onClick={onStartOver}
            >
              Start over
            </button>
          </>
        ) : (
          <>
            <span className={styles.hint}>← → to move</span>
            <button type="button" className={styles.link} onClick={onSkip}>
              {inStep ? 'Skip to the end of this step' : 'Skip to answer'}
            </button>
            <button
              type="button"
              className={styles.secondary}
              onClick={onBack}
              disabled={atStart}
            >
              <Arrow direction="back" />
              Back
            </button>
            <button type="button" className={styles.primary} onClick={onNext}>
              {atLastStep ? 'Show answer' : 'Next step'}
              <Arrow direction="next" />
            </button>
          </>
        )}
      </div>
    </div>
  );
};

export default StepControls;
