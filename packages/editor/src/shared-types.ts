// TODO: make all of these object types readonly

export enum NodeType {
  Row = 'row',
  Delimited = 'delimited',
  Accent = 'accent',
  Macro = 'macro',
  Table = 'table',
  SubSup = 'subsup',
  Limits = 'limits',
  Frac = 'frac',
  Root = 'root',
}

// A = Atom type
// C = Common type
// X = an extra kind of leaf that isn't an atom, such as the editor's operator
//     names, which can't be a delimiter
export type Row<A, C, X = never> = C & {
  readonly type: NodeType.Row;
  readonly children: readonly Node<A, C, X>[];
};

export type Delimited<A, C, X = never> = C & {
  readonly type: NodeType.Delimited;
  readonly children: readonly [Row<A, C, X>];
  // How do we limit what can be used as a delimiter?s
  readonly leftDelim: Atom<A, C>;
  readonly rightDelim: Atom<A, C>;
};

export enum AccentType {
  Hat = 'hat',
  Bar = 'bar',
  Vec = 'vec',
  Dot = 'dot',
  DDot = 'ddot',
  Tilde = 'tilde',
  Acute = 'acute',
  Grave = 'grave',
}
export const isAccentType = (accent: string): accent is AccentType =>
  Object.values(AccentType).includes(accent as AccentType);

export type Accent<A, C, X = never> = C & {
  readonly type: NodeType.Accent;
  readonly accent: AccentType;
  readonly wide: boolean;
  readonly children: readonly [Row<A, C, X>];
};

export type Macro<A, C, X = never> = C & {
  readonly type: NodeType.Macro;
  readonly children: readonly [Row<A, C, X>];
};

export type RowStyle = {
  readonly border?: 'top' | 'bottom';
  readonly alignment?: 'top' | 'middle' | 'bottom';
};

type ColStyle = {
  readonly border?: 'left' | 'right';
  readonly alignment?: 'left' | 'center' | 'right';
};

export type Table<A, C, X = never> = C & {
  readonly type: NodeType.Table;
  readonly children: readonly (Row<A, C, X> | null)[];
  readonly rowCount: number;
  readonly colCount: number;
  // How do we limit what can be used as a delimiter?s
  readonly delimiters?: {
    readonly left: Atom<A, C>;
    readonly right: Atom<A, C>;
  };
  readonly rowStyles?: readonly (RowStyle | null)[];
  readonly colStyles?: readonly (ColStyle | null)[];
};

export type SubSup<A, C, X = never> = C & {
  readonly type: NodeType.SubSup;
  readonly children: readonly [Row<A, C, X> | null, Row<A, C, X> | null]; // subscript, superscript
};

export type Limits<A, C, X = never> = C & {
  readonly type: NodeType.Limits;
  readonly inner: Node<A, C, X>;
  readonly children: readonly [Row<A, C, X>, Row<A, C, X> | null]; // lower, upper
};

export type Frac<A, C, X = never> = C & {
  readonly type: NodeType.Frac;
  readonly children: readonly [Row<A, C, X>, Row<A, C, X>]; // numerator, denominator
};

export type Root<A, C, X = never> = C & {
  readonly type: NodeType.Root;
  readonly children: readonly [Row<A, C, X> | null, Row<A, C, X>]; // index, radicand
};

export type Atom<A, C> = C & A;

export type Node<A, C, X = never> =
  | Row<A, C, X>
  | Delimited<A, C, X>
  | Accent<A, C, X>
  | Macro<A, C, X>
  | Table<A, C, X>
  | SubSup<A, C, X>
  | Limits<A, C, X>
  | Frac<A, C, X>
  | Root<A, C, X>
  | Atom<A, C>
  // An extra kind of leaf, such as the editor's operator names.
  | (C & X);
