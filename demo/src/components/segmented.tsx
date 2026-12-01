import * as React from 'react';

import styles from './controls.module.css';

type Props<T extends string | number> = {
  readonly label: string;
  readonly options: readonly { readonly value: T; readonly label: string }[];
  readonly value: T;
  readonly onChange: (value: T) => void;
};

/** Two or three options, one of them chosen, as a labelled row of buttons. */
function Segmented<T extends string | number>(
  props: Props<T>,
): React.ReactElement {
  const id = React.useId();
  return (
    <div className={styles.field}>
      <span id={id} className={styles.label}>
        {props.label}
      </span>
      <div role="group" aria-labelledby={id} className={styles.segmented}>
        {props.options.map((option) => (
          <button
            key={option.value}
            type="button"
            aria-pressed={option.value === props.value}
            onClick={() => props.onChange(option.value)}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export default Segmented;
