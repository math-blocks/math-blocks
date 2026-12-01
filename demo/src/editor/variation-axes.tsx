import * as React from 'react';

import type { Font } from '@math-blocks/opentype';

import controls from '../components/controls.module.css';
import pageStyles from '../components/demo-page.module.css';
import styles from './editor-page.module.css';

// Where a variable font is drawn: a value for each axis, by tag.
export type Location = Readonly<Record<string, number>>;

type Props = {
  readonly font: Font;
  // Where the font is drawn: a value for every axis, by tag.
  readonly location: Location;
  readonly onChange: (location: Location) => void;
  // Called by the Reset button, instead of onChange with the Regular
  // instance's location.
  readonly onReset: () => void;
};

// Axes with a small range, such as a slant from -15 to 0 degrees, move in
// tenths, and the rest in whole units.
const stepFor = (min: number, max: number): number =>
  max - min <= 20 ? 0.1 : 1;

const sameLocation = (a: Location, b: Location): boolean =>
  Object.keys(a).length === Object.keys(b).length &&
  Object.keys(a).every((tag) => a[tag] === b[tag]);

/**
 * The settings for a variable font: a menu of its named instances, which sets
 * every axis at once, a button that goes back to the Regular instance, and a
 * slider for each axis. A dot marks each axis that isn't where Regular has it.
 * Renders nothing for a static font.
 */
const VariationAxes: React.FunctionComponent<Props> = ({
  font,
  location,
  onChange,
  onReset,
}) => {
  if (font.variationAxes.length === 0) {
    return null;
  }

  // The font as parsed is drawn at its Regular instance.
  const regular = font.location;
  const instanceIndex = font.namedInstances.findIndex((instance) =>
    sameLocation(instance.location, location),
  );

  return (
    <>
      {/* Reset is here, not next to the instance menu, so that a font with
          axes but no named instances still has it. */}
      <div className={controls.fieldHeader}>
        <h4 className={styles.subsectionTitle}>Variation axes</h4>
        <button
          type="button"
          className={styles.resetButton}
          disabled={sameLocation(location, regular)}
          onClick={onReset}
          aria-label="Reset to Regular"
          title="Reset to Regular"
        >
          <svg
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M4 12a8 8 0 1 0 2.4-5.7" />
            <path d="M4 4v4.5h4.5" />
          </svg>
          Reset
        </button>
      </div>
      {font.namedInstances.length > 0 && (
        <div className={controls.field}>
          <label htmlFor="font-instance" className={controls.label}>
            Named instance
          </label>
          <div className={styles.instanceRow}>
            <select
              id="font-instance"
              className={styles.select}
              value={instanceIndex}
              onChange={(e) => {
                const instance = font.namedInstances[parseInt(e.target.value)];
                if (instance) {
                  onChange(instance.location);
                }
              }}
            >
              {instanceIndex === -1 && <option value={-1}>Custom</option>}
              {font.namedInstances.map((instance, index) => (
                <option key={index} value={index}>
                  {instance.name ?? `Instance ${index + 1}`}
                </option>
              ))}
            </select>
          </div>
        </div>
      )}
      {font.variationAxes.map((axis) => {
        const id = `font-axis-${axis.tag}`;
        const value = location[axis.tag] ?? regular[axis.tag];
        const name = axis.name === axis.tag ? axis.tag : axis.name;
        return (
          <div key={axis.tag} className={controls.field}>
            <div className={controls.fieldHeader}>
              <label htmlFor={id} className={controls.label}>
                {name}
              </label>
              {name !== axis.tag && (
                <code className={styles.tag}>{axis.tag}</code>
              )}
              <span className={pageStyles.spacer} />
              {value !== regular[axis.tag] && (
                <span className={styles.moved} title="Changed from Regular" />
              )}
              <output htmlFor={id} className={controls.value}>
                {value}
              </output>
            </div>
            <input
              id={id}
              type="range"
              className={controls.range}
              min={axis.minValue}
              max={axis.maxValue}
              step={stepFor(axis.minValue, axis.maxValue)}
              value={value}
              onChange={(e) =>
                onChange({ ...location, [axis.tag]: Number(e.target.value) })
              }
            />
            <div className={controls.rangeEnds}>
              <span>{axis.minValue}</span>
              <span>{axis.maxValue}</span>
            </div>
          </div>
        );
      })}
    </>
  );
};

export default VariationAxes;
