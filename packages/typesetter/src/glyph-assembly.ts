import type { Font } from '@math-blocks/opentype';

type GlyphConstruction = NonNullable<
  ReturnType<Font['math']['variants']['getVertGlyphConstruction']>
>;
export type GlyphAssembly = NonNullable<GlyphConstruction['glyphAssembly']>;
type GlyphPartRecord = GlyphAssembly['partRecords'][number];

// Extender parts can be repeated as many times as needed. Stop somewhere so
// that a font with zero-height extenders can't loop forever.
const MAX_EXTENDER_REPEATS = 1000;

const isExtender = (part: GlyphPartRecord): boolean =>
  (part.partsFlags & 1) === 1;

// The parts in order from bottom to top, with each extender repeated
// `repeats` times.
const expandParts = (
  parts: readonly GlyphPartRecord[],
  repeats: number,
): GlyphPartRecord[] =>
  parts.flatMap((part) =>
    isExtender(part) ? Array<GlyphPartRecord>(repeats).fill(part) : [part],
  );

// The most two neighbouring parts can overlap: the shorter of the connectors
// that meet there.
const maxOverlaps = (parts: readonly GlyphPartRecord[]): number[] =>
  parts
    .slice(1)
    .map((part, i) =>
      Math.min(parts[i].endConnectorLength, part.startConnectorLength),
    );

const sumOf = (values: readonly number[]): number =>
  values.reduce((total, value) => total + value, 0);

export type AssemblyLayout = {
  // The glyph IDs of the parts, from bottom to top.
  readonly glyphIDs: readonly number[];
  // How far each part's origin is above the bottom part's origin, in font
  // units.
  readonly offsets: readonly number[];
  // The assembly's total height, in font units.
  readonly height: number;
};

/**
 * Works out how to build a vertical glyph assembly at least `target` font
 * units tall, following the OpenType MATH spec: repeat the extenders the
 * fewest times that can reach `target`, then spread the overlap between
 * neighbouring parts evenly, keeping each overlap between
 * `minConnectorOverlap` and the connectors' lengths.
 *
 * If even the most stretched assembly is shorter than `target`, which only
 * happens when the font has no extenders, the result is as tall as possible.
 */
export const layoutAssembly = (
  assembly: GlyphAssembly,
  minConnectorOverlap: number,
  target: number,
): AssemblyLayout => {
  const { partRecords } = assembly;
  const hasExtenders = partRecords.some(isExtender);

  let parts = expandParts(partRecords, 0);
  for (let repeats = 0; repeats <= MAX_EXTENDER_REPEATS; repeats++) {
    parts = expandParts(partRecords, repeats);
    const overlaps = maxOverlaps(parts);
    // The tallest this assembly can be: the least overlap at every joint.
    const tallest =
      sumOf(parts.map((part) => part.fullAdvance)) -
      sumOf(overlaps.map((max) => Math.min(minConnectorOverlap, max)));
    if (tallest >= target || !hasExtenders) {
      break;
    }
  }

  const fullAdvances = sumOf(parts.map((part) => part.fullAdvance));
  const joints = maxOverlaps(parts);
  // Overlap every joint by the same amount, as long as each joint allows it.
  const evenOverlap =
    joints.length > 0 ? (fullAdvances - target) / joints.length : 0;
  const overlaps = joints.map((max) =>
    Math.min(max, Math.max(Math.min(minConnectorOverlap, max), evenOverlap)),
  );

  const offsets: number[] = [];
  let offset = 0;
  parts.forEach((part, i) => {
    offsets.push(offset);
    offset += part.fullAdvance - (overlaps[i] ?? 0);
  });

  return {
    glyphIDs: parts.map((part) => part.glyphID),
    offsets,
    height: fullAdvances - sumOf(overlaps),
  };
};
