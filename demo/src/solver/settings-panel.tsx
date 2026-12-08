import * as React from 'react';

import { parseFunctionNames } from './parse-options';
import type { SolverSettings } from './parse-options';
import styles from './settings-panel.module.css';

type Props = {
  readonly settings: SolverSettings;
  readonly onChange: (settings: SolverSettings) => void;
};

/**
 * The Solver page's Settings: which letters are functions and whether `e` is
 * Euler's number. It's closed until the Settings button opens it.
 */
export const SettingsPanel = ({
  settings,
  onChange,
}: Props): React.ReactElement => {
  const [open, setOpen] = React.useState(false);
  const panelId = React.useId();
  // The text as typed, so that typing `f, ` isn't tidied away mid-word. It
  // follows the settings when they change from outside, e.g. an example.
  const [functionsText, setFunctionsText] = React.useState(
    settings.functions.join(', '),
  );
  const shown = parseFunctionNames(functionsText).join(',');
  if (shown !== settings.functions.join(',')) {
    setFunctionsText(settings.functions.join(', '));
  }

  return (
    <div className={styles.root}>
      <button
        type="button"
        className={styles.toggle}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((prev) => !prev)}
      >
        Settings
        <svg
          className={styles.chevron}
          width="12"
          height="12"
          viewBox="0 0 12 12"
          aria-hidden="true"
        >
          <path
            d="M3 4.5 6 7.5 9 4.5"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>
      {open && (
        <div id={panelId} className={styles.panel}>
          <label className={styles.field}>
            <span className={styles.label}>Functions</span>
            <input
              type="text"
              className={styles.input}
              value={functionsText}
              spellCheck={false}
              autoComplete="off"
              onChange={(event) => {
                setFunctionsText(event.target.value);
                onChange({
                  ...settings,
                  functions: parseFunctionNames(event.target.value),
                });
              }}
            />
            <span className={styles.hint}>
              Letters that are functions when parentheses follow them, as in
              f(x). Any other letter before parentheses multiplies them.
            </span>
          </label>
          <label className={styles.check}>
            <input
              type="checkbox"
              checked={settings.eIsConstant}
              onChange={(event) =>
                onChange({ ...settings, eIsConstant: event.target.checked })
              }
            />
            <span>
              <span className={styles.label}>e is Euler’s number</span>
              <span className={styles.hint}>
                Turn it off when e is a variable, as in solving e² − 5e + 6 = 0
                for e.
              </span>
            </span>
          </label>
        </div>
      )}
    </div>
  );
};
