// Icons for MathKeypad's tabs and its keys that aren't a symbol: templates such
// as a fraction, matrix operations, and cancel. They're stroke icons drawn in
// currentColor, except the blue and red bars that show a row or column being
// added or removed, which take their colors from the keypad's CSS.
import * as React from 'react';

import styles from './keypad.module.css';

type IconProps = {
  readonly size?: number;
  readonly viewBox?: number;
  readonly children: React.ReactNode;
};

const Icon = ({
  size = 22,
  viewBox = 24,
  children,
}: IconProps): React.ReactElement => (
  <svg
    width={size}
    height={size}
    viewBox={`0 0 ${viewBox} ${viewBox}`}
    fill="none"
    stroke="currentColor"
    strokeWidth={1.75}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    focusable="false"
  >
    {children}
  </svg>
);

// Tabs

export const OperatorsIcon = (): React.ReactElement => (
  <Icon>
    <path d="M4 7h6M7 4v6" />
    <path d="M14 7h6" />
    <path d="M4.9 14.9l4.2 4.2M9.1 14.9l-4.2 4.2" />
    <path d="M14 15.5h6M14 18.5h6" />
  </Icon>
);

export const StructuresIcon = (): React.ReactElement => (
  <Icon>
    <rect x="7.5" y="2.5" width="9" height="7" rx="1.5" />
    <path d="M4 12h16" />
    <rect x="7.5" y="14.5" width="9" height="7" rx="1.5" />
  </Icon>
);

export const MatricesIcon = (): React.ReactElement => (
  <Icon>
    <path d="M7 3.5H4v17h3" />
    <path d="M17 3.5h3v17h-3" />
    <circle cx="9.5" cy="9" r="1.3" fill="currentColor" stroke="none" />
    <circle cx="14.5" cy="9" r="1.3" fill="currentColor" stroke="none" />
    <circle cx="9.5" cy="15" r="1.3" fill="currentColor" stroke="none" />
    <circle cx="14.5" cy="15" r="1.3" fill="currentColor" stroke="none" />
  </Icon>
);

export const StyleIcon = (): React.ReactElement => (
  <Icon>
    <path d="M14.5 4.5l5 5L11 18l-5-5z" />
    <path d="M17 2l5 5" />
    <path d="M6 13l-2.5 2.5a2.1 2.1 0 0 0 0 3l2 2a2.1 2.1 0 0 0 3 0L11 18" />
  </Icon>
);

// Structures. Dashed boxes are the slots the template leaves for the user.

const DASH = '2 1.6';

export const FractionIcon = (): React.ReactElement => (
  <Icon size={28} viewBox={28}>
    <rect
      x="9"
      y="3"
      width="10"
      height="8"
      rx="1.5"
      strokeWidth={1.5}
      strokeDasharray={DASH}
    />
    <path d="M5 14h18" />
    <rect
      x="9"
      y="17"
      width="10"
      height="8"
      rx="1.5"
      strokeWidth={1.5}
      strokeDasharray={DASH}
    />
  </Icon>
);

export const SqrtIcon = (): React.ReactElement => (
  <Icon size={28} viewBox={28}>
    <path d="M3 15l3-1.5 4 9 4-17h12" />
    <rect
      x="14.5"
      y="10"
      width="9"
      height="10"
      rx="1.5"
      strokeWidth={1.5}
      strokeDasharray={DASH}
    />
  </Icon>
);

export const NthRootIcon = (): React.ReactElement => (
  <Icon size={28} viewBox={28}>
    <rect
      x="2.5"
      y="7"
      width="5"
      height="5"
      rx="1"
      strokeWidth={1.3}
      strokeDasharray="1.6 1.3"
    />
    <path d="M3 16.5l3-1.5 4 7.5 4-16.5h12" />
    <rect
      x="14.5"
      y="10"
      width="9"
      height="10"
      rx="1.5"
      strokeWidth={1.5}
      strokeDasharray={DASH}
    />
  </Icon>
);

export const SuperscriptIcon = (): React.ReactElement => (
  <Icon size={28} viewBox={28}>
    <rect x="4" y="10" width="12" height="14" rx="1.5" strokeWidth={1.5} />
    <rect
      x="18"
      y="3"
      width="7"
      height="8"
      rx="1.2"
      strokeWidth={1.5}
      strokeDasharray="1.8 1.4"
    />
  </Icon>
);

export const SubscriptIcon = (): React.ReactElement => (
  <Icon size={28} viewBox={28}>
    <rect x="4" y="4" width="12" height="14" rx="1.5" strokeWidth={1.5} />
    <rect
      x="18"
      y="17"
      width="7"
      height="8"
      rx="1.2"
      strokeWidth={1.5}
      strokeDasharray="1.8 1.4"
    />
  </Icon>
);

// Inserting a matrix: its delimiters around a grid of cells, one cell for each
// of the matrix's cells, at the same size whatever the matrix's size.

const CELL = 4.5;
const CELL_GAP = 2;

export const InsertMatrixIcon = ({
  size,
  delimiters,
}: {
  readonly size: 2 | 3;
  readonly delimiters: 'brackets' | 'parens';
}): React.ReactElement => {
  const grid = size * CELL + (size - 1) * CELL_GAP;
  // The delimiters sit 4 units outside the grid, and the icon is 4.5 units
  // wider than that on each side.
  const box = grid + 17;
  const start = (box - grid) / 2;
  const top = start - 4;
  const bottom = box - top;
  const left = top;
  const right = box - left;
  const cells = [];
  for (let row = 0; row < size; row++) {
    for (let col = 0; col < size; col++) {
      cells.push(
        <rect
          key={`${row}-${col}`}
          x={start + col * (CELL + CELL_GAP)}
          y={start + row * (CELL + CELL_GAP)}
          width={CELL}
          height={CELL}
          rx="1"
          strokeWidth={1.3}
        />,
      );
    }
  }
  const height = bottom - top;
  return (
    <Icon size={box} viewBox={box}>
      <g strokeWidth={1.6}>
        {delimiters === 'brackets' ? (
          <>
            <path d={`M${left + 3.5} ${top}h-3.5v${height}h3.5`} />
            <path d={`M${right - 3.5} ${top}h3.5v${height}h-3.5`} />
          </>
        ) : (
          <>
            <path
              d={`M${left + 3.5} ${top}C${left + 0.75} ${top + 2.75} ${left - 0.25} ${top + height * 0.3} ${left - 0.25} ${top + height / 2}s1 ${height * 0.4} 3.75 ${height / 2}`}
            />
            <path
              d={`M${right - 3.5} ${top}C${right - 0.75} ${top + 2.75} ${right + 0.25} ${top + height * 0.3} ${right + 0.25} ${top + height / 2}s-1 ${height * 0.4} -3.75 ${height / 2}`}
            />
          </>
        )}
      </g>
      {cells}
    </Icon>
  );
};

// Adding and removing rows and columns. The new row or column is a solid blue
// bar with a + in it, next to the cell with the cursor, which is filled in. A
// row or column being removed is a red bar with a −.

type Rect = readonly [x: number, y: number, w: number, h: number];

const MatrixEditIcon = ({
  cells,
  cursor,
  bar,
  kind,
}: {
  readonly cells: readonly Rect[];
  readonly cursor?: Rect;
  readonly bar: Rect;
  readonly kind: 'add' | 'remove';
}): React.ReactElement => {
  const [bx, by, bw, bh] = bar;
  const cx = bx + bw / 2;
  const cy = by + bh / 2;
  const length = kind === 'add' ? 7.5 : Math.min(bw, bh) - 3;
  return (
    <Icon size={30} viewBox={30}>
      {cells.map(([x, y, w, h]) => (
        <rect
          key={`${x}-${y}`}
          x={x + 0.65}
          y={y + 0.65}
          width={w - 1.3}
          height={h - 1.3}
          rx="1.2"
          strokeWidth={1.3}
          strokeOpacity={0.5}
        />
      ))}
      {cursor && (
        <rect
          x={cursor[0]}
          y={cursor[1]}
          width={cursor[2]}
          height={cursor[3]}
          rx="1.2"
          fill="currentColor"
          stroke="none"
        />
      )}
      <rect
        x={bx}
        y={by}
        width={bw}
        height={bh}
        rx="2.5"
        stroke="none"
        className={kind === 'add' ? styles.addBar : styles.removeBar}
      />
      <path
        d={
          kind === 'add'
            ? `M${cx - length / 2} ${cy}h${length}M${cx} ${cy - length / 2}v${length}`
            : `M${cx - length / 2} ${cy}h${length}`
        }
        stroke="#FFFFFF"
        strokeWidth={2.4}
      />
    </Icon>
  );
};

export const AddRowAboveIcon = (): React.ReactElement => (
  <MatrixEditIcon
    kind="add"
    bar={[2, 1, 26, 10]}
    cursor={[11, 13.5, 8, 6.5]}
    cells={[
      [2, 13.5, 8, 6.5],
      [20, 13.5, 8, 6.5],
      [2, 22, 8, 6.5],
      [11, 22, 8, 6.5],
      [20, 22, 8, 6.5],
    ]}
  />
);

export const AddRowBelowIcon = (): React.ReactElement => (
  <MatrixEditIcon
    kind="add"
    bar={[2, 19, 26, 10]}
    cursor={[11, 10, 8, 6.5]}
    cells={[
      [2, 1.5, 8, 6.5],
      [11, 1.5, 8, 6.5],
      [20, 1.5, 8, 6.5],
      [2, 10, 8, 6.5],
      [20, 10, 8, 6.5],
    ]}
  />
);

export const AddColumnLeftIcon = (): React.ReactElement => (
  <MatrixEditIcon
    kind="add"
    bar={[1, 2, 10, 26]}
    cursor={[13.5, 11, 6.5, 8]}
    cells={[
      [13.5, 2, 6.5, 8],
      [22, 2, 6.5, 8],
      [22, 11, 6.5, 8],
      [13.5, 20, 6.5, 8],
      [22, 20, 6.5, 8],
    ]}
  />
);

export const AddColumnRightIcon = (): React.ReactElement => (
  <MatrixEditIcon
    kind="add"
    bar={[19, 2, 10, 26]}
    cursor={[10, 11, 6.5, 8]}
    cells={[
      [1.5, 2, 6.5, 8],
      [10, 2, 6.5, 8],
      [1.5, 11, 6.5, 8],
      [1.5, 20, 6.5, 8],
      [10, 20, 6.5, 8],
    ]}
  />
);

export const DeleteRowIcon = (): React.ReactElement => (
  <MatrixEditIcon
    kind="remove"
    bar={[2, 10, 26, 10]}
    cells={[
      [2, 1, 8, 6.5],
      [11, 1, 8, 6.5],
      [20, 1, 8, 6.5],
      [2, 22.5, 8, 6.5],
      [11, 22.5, 8, 6.5],
      [20, 22.5, 8, 6.5],
    ]}
  />
);

export const DeleteColumnIcon = (): React.ReactElement => (
  <MatrixEditIcon
    kind="remove"
    bar={[10, 2, 10, 26]}
    cells={[
      [1, 2, 6.5, 8],
      [1, 11, 6.5, 8],
      [1, 20, 6.5, 8],
      [22.5, 2, 6.5, 8],
      [22.5, 11, 6.5, 8],
      [22.5, 20, 6.5, 8],
    ]}
  />
);

// Drawn over an 𝑥 in the math font (see MathKeypad): a slash for cancel, and
// a faded, dashed slash with an undo arrow for uncancel.
export const CancelOverlay = ({
  undo,
}: {
  readonly undo?: boolean;
}): React.ReactElement => (
  <svg
    className={styles.cancelOverlay}
    width={30}
    height={30}
    viewBox="0 0 30 30"
    fill="none"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    focusable="false"
  >
    {undo ? (
      <>
        <path
          d="M7 24L21 8"
          className={styles.cancelStroke}
          strokeWidth={1.6}
          strokeDasharray="2.2 2.4"
          opacity={0.6}
        />
        <g stroke="currentColor" strokeWidth={1.6}>
          <path d="M21.5 3.5a4.5 4.5 0 1 1-1.3 6.9" />
          <path d="M20 7.5l.2 3 3-.4" />
        </g>
      </>
    ) : (
      <path d="M8 24L22 6" className={styles.cancelStroke} strokeWidth={2} />
    )}
  </svg>
);

export const BackspaceIcon = (): React.ReactElement => (
  <Icon>
    <path d="M9 5h10.5a1.5 1.5 0 0 1 1.5 1.5v11a1.5 1.5 0 0 1-1.5 1.5H9l-6-7z" />
    <path d="M12 9.5l5 5M17 9.5l-5 5" />
  </Icon>
);

export const ArrowLeftIcon = (): React.ReactElement => (
  <Icon>
    <path d="M19 12H5M11 6l-6 6 6 6" />
  </Icon>
);

export const ArrowRightIcon = (): React.ReactElement => (
  <Icon>
    <path d="M5 12h14M13 6l6 6-6 6" />
  </Icon>
);

export const PlusIcon = (): React.ReactElement => (
  <Icon size={20}>
    <path d="M12 5v14M5 12h14" />
  </Icon>
);
