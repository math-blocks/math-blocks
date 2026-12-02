import * as React from 'react';

import styles from './controls.module.css';

type Props = {
  readonly id: string;
  readonly label: string;
  readonly min: number;
  readonly max: number;
  readonly step: number;
  readonly value: number;
  // The value as the slider's heading shows it, e.g. "64 px".
  readonly valueLabel: string;
  // Labels spread along the track, e.g. its ends.
  readonly ends: readonly string[];
  readonly onChange: (value: number) => void;
};

/** A labelled slider, with its value beside the label. */
const Slider: React.FunctionComponent<Props> = (props) => (
  <div className={styles.field}>
    <div className={styles.fieldHeader}>
      <label htmlFor={props.id} className={styles.label}>
        {props.label}
      </label>
      <output htmlFor={props.id} className={styles.value}>
        {props.valueLabel}
      </output>
    </div>
    <input
      id={props.id}
      type="range"
      className={styles.range}
      min={props.min}
      max={props.max}
      step={props.step}
      value={props.value}
      onChange={(e) => props.onChange(Number(e.target.value))}
    />
    <div className={styles.rangeEnds}>
      {props.ends.map((end) => (
        <span key={end}>{end}</span>
      ))}
    </div>
  </div>
);

export default Slider;
