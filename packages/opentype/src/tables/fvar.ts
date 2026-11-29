// The font variations table, which lists a variable font's axes and named
// instances. See
// https://learn.microsoft.com/en-us/typography/opentype/spec/fvar.
import type { ByteSource } from '../byte-source';

/** One of a variable font's axes, such as weight (`wght`). */
export type VariationAxis = {
  /** The axis tag, e.g. "wght", "opsz", or a custom one such as "MWGT". */
  readonly tag: string;
  readonly minValue: number;
  readonly defaultValue: number;
  readonly maxValue: number;
  readonly flags: number;
  /** The `name` table entry with the axis's display name. */
  readonly axisNameID: number;
  /** True if the axis shouldn't be shown in a user interface. */
  readonly hidden: boolean;
};

/** A named location in the design space, such as "Bold". */
export type NamedInstance = {
  /** The `name` table entry with the instance's subfamily name. */
  readonly subfamilyNameID: number;
  readonly flags: number;
  /** One user-space coordinate per axis, in axis order. */
  readonly coordinates: readonly number[];
  /** The `name` table entry with its PostScript name, if the font has one. */
  readonly postScriptNameID: number | null;
};

export type FvarTable = {
  readonly majorVersion: number;
  readonly minorVersion: number;
  readonly axes: readonly VariationAxis[];
  readonly instances: readonly NamedInstance[];
};

// VariationAxisRecord's flags.
const HIDDEN_AXIS = 0x0001;

const fixed = (view: DataView, offset: number): number =>
  view.getInt32(offset) / 65536;

const tag = (view: DataView, offset: number): string =>
  String.fromCharCode(
    view.getUint8(offset),
    view.getUint8(offset + 1),
    view.getUint8(offset + 2),
    view.getUint8(offset + 3),
  );

export const parseFvar = async (blob: ByteSource): Promise<FvarTable> => {
  const view = new DataView(await blob.arrayBuffer());

  const majorVersion = view.getUint16(0);
  const minorVersion = view.getUint16(2);
  if (majorVersion !== 1) {
    throw new Error(`Unsupported fvar version ${majorVersion}.${minorVersion}`);
  }
  const axesArrayOffset = view.getUint16(4);
  // 2 bytes reserved.
  const axisCount = view.getUint16(8);
  const axisSize = view.getUint16(10);
  const instanceCount = view.getUint16(12);
  const instanceSize = view.getUint16(14);

  const axes: VariationAxis[] = [];
  for (let i = 0; i < axisCount; i++) {
    const offset = axesArrayOffset + i * axisSize;
    const flags = view.getUint16(offset + 16);
    axes.push({
      tag: tag(view, offset),
      minValue: fixed(view, offset + 4),
      defaultValue: fixed(view, offset + 8),
      maxValue: fixed(view, offset + 12),
      flags,
      axisNameID: view.getUint16(offset + 18),
      hidden: (flags & HIDDEN_AXIS) !== 0,
    });
  }

  // The instances follow the axes. Each may end with a postScriptNameID,
  // which instanceSize says whether it has.
  const hasPostScriptNameID = instanceSize >= axisCount * 4 + 6;
  const instancesOffset = axesArrayOffset + axisCount * axisSize;
  const instances: NamedInstance[] = [];
  for (let i = 0; i < instanceCount; i++) {
    const offset = instancesOffset + i * instanceSize;
    const coordinates: number[] = [];
    for (let a = 0; a < axisCount; a++) {
      coordinates.push(fixed(view, offset + 4 + a * 4));
    }
    instances.push({
      subfamilyNameID: view.getUint16(offset),
      flags: view.getUint16(offset + 2),
      coordinates,
      postScriptNameID: hasPostScriptNameID
        ? view.getUint16(offset + 4 + axisCount * 4)
        : null,
    });
  }

  return { majorVersion, minorVersion, axes, instances };
};
