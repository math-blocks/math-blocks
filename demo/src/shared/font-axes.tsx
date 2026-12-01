import * as React from 'react';

import type { Font } from '@math-blocks/opentype';

import { HStack, VStack } from './layout';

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

const labelStyle: React.CSSProperties = {
  fontFamily: 'sans-serif',
  paddingRight: 8,
};

// Axes with a small range, such as a slant from -15 to 0 degrees, move in
// tenths, and the rest in whole units.
const stepFor = (min: number, max: number): number =>
  max - min <= 20 ? 0.1 : 1;

const sameLocation = (a: Location, b: Location): boolean =>
  Object.keys(a).length === Object.keys(b).length &&
  Object.keys(a).every((tag) => a[tag] === b[tag]);

/**
 * Controls for where a variable font is drawn: a slider for each of its
 * axes, a menu of its named instances, which sets every axis at once, and a
 * button that goes back to the Regular instance, where the font is drawn by
 * default. Renders nothing for a static font.
 */
const FontAxes: React.FunctionComponent<Props> = ({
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
    <VStack style={{ gap: 4 }}>
      {font.variationAxes.map((axis) => {
        const id = `font-axis-${axis.tag}`;
        const value = location[axis.tag] ?? regular[axis.tag];
        return (
          <HStack key={axis.tag} style={{ alignItems: 'center' }}>
            <label htmlFor={id} style={labelStyle}>
              {axis.name === axis.tag ? axis.tag : `${axis.name} (${axis.tag})`}
              :
            </label>
            <input
              id={id}
              type="range"
              min={axis.minValue}
              max={axis.maxValue}
              step={stepFor(axis.minValue, axis.maxValue)}
              value={value}
              onChange={(e) =>
                onChange({ ...location, [axis.tag]: Number(e.target.value) })
              }
            />
            <output htmlFor={id} style={{ ...labelStyle, paddingLeft: 8 }}>
              {value}
            </output>
          </HStack>
        );
      })}
      {font.namedInstances.length > 0 && (
        <HStack style={{ alignItems: 'center' }}>
          <label htmlFor="font-instance" style={labelStyle}>
            Instance:
          </label>
          <select
            id="font-instance"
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
        </HStack>
      )}
      <HStack>
        <button
          type="button"
          disabled={sameLocation(location, regular)}
          onClick={onReset}
        >
          Reset to Regular
        </button>
      </HStack>
    </VStack>
  );
};

export default FontAxes;
