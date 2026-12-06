import * as sharedTypes from '../shared-types';

export type Char = {
  readonly type: 'char';
  readonly value: string;
  readonly pending?: boolean; // TODO: move this into Style
  readonly composition?: readonly CharAtom[];
};

/**
 * A named operator or function, such as sin, ln or det, after TeX's
 * `\\operatorname`. It's drawn upright as one word. A `char` always holds
 * one character, such as a letter, digit, operator or delimiter.
 */
export type OperatorName = {
  readonly type: 'operatorName';
  readonly value: string;
};

export type Style = {
  readonly color?: string;
  readonly cancel?: number; // The ID of the cancel notation
};

type Common = {
  readonly id: number;
  style: Readonly<Style>;
};

export type CharRow = sharedTypes.Row<Char, Common, OperatorName>;
export type CharDelimited = sharedTypes.Delimited<Char, Common, OperatorName>;
export type CharAccent = sharedTypes.Accent<Char, Common, OperatorName>;
export type CharMacro = sharedTypes.Macro<Char, Common, OperatorName>;
export type CharTable = sharedTypes.Table<Char, Common, OperatorName>;
export type CharSubSup = sharedTypes.SubSup<Char, Common, OperatorName>;
export type CharLimits = sharedTypes.Limits<Char, Common, OperatorName>;
export type CharFrac = sharedTypes.Frac<Char, Common, OperatorName>;
export type CharRoot = sharedTypes.Root<Char, Common, OperatorName>;
export type CharAtom = sharedTypes.Atom<Char, Common>;
export type CharOperatorName = sharedTypes.Atom<OperatorName, Common>;

// TODO: split the concept of Node and Children where Children doesn't include
// Row.
export type CharNode =
  | CharRow
  | CharDelimited
  | CharAccent
  | CharMacro
  | CharTable
  | CharSubSup
  | CharLimits
  | CharFrac
  | CharRoot
  | CharAtom
  | CharOperatorName;

// The editor nodes need IDs so we can position the cursor relative to
// layout nodes which get their ID from the editor nodes.

export type HasChildren = CharRow;

export type Cursor = {
  readonly path: readonly number[];
  // these are indices of the node inside the parent
  readonly prev: number;
  readonly next: number;
};
