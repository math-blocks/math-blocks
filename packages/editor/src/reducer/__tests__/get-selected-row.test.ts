import * as b from '../../char/builders';

import {
  getSelectedRow,
  makeRangeSelection,
  makeSelection,
} from '../selection-utils';

// a + 1/2
const math = b.row([
  b.char('a'),
  b.char('+'),
  b.frac([b.char('1')], [b.char('2')]),
]);

describe('getSelectedRow', () => {
  test('gives the selected nodes as a row', () => {
    const selected = getSelectedRow(math, makeRangeSelection([], 0, [], 2));
    expect(selected?.children.map((node) => node.type)).toEqual([
      'char',
      'char',
    ]);
  });

  test('works inside a fraction, and with the focus before the anchor', () => {
    const selected = getSelectedRow(
      math,
      makeRangeSelection([2, 0], 1, [2, 0], 0),
    );
    expect(selected?.children).toEqual([
      expect.objectContaining({ type: 'char', value: '1' }),
    ]);
  });

  test('gives null for a collapsed selection', () => {
    expect(getSelectedRow(math, makeSelection([], 1))).toBe(null);
  });

  test('gives null for a selection that is not in the row', () => {
    expect(getSelectedRow(math, makeRangeSelection([9, 0], 0, [9, 0], 1))).toBe(
      null,
    );
  });
});
