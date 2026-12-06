import { focusedStep, toggleStep } from '../solution-lines';

describe('toggleStep', () => {
  test('expands and collapses a step', () => {
    const open = toggleStep(new Set(), '1', true);
    expect([...open]).toEqual(['1']);
    expect([...toggleStep(open, '1', true)]).toEqual([]);
  });

  test('with one per level, expanding a step collapses its siblings and their substeps', () => {
    const open = new Set(['1', '1.2', '1.2.1', '2']);
    expect([...toggleStep(open, '1.1', true)].sort()).toEqual([
      '1',
      '1.1',
      '2',
    ]);
  });

  test('with one per level, expanding a top-level step collapses the others', () => {
    const open = new Set(['1', '1.2']);
    expect([...toggleStep(open, '2', true)]).toEqual(['2']);
  });

  test('with any number, siblings stay open', () => {
    const open = new Set(['1']);
    expect([...toggleStep(open, '2', false)].sort()).toEqual(['1', '2']);
  });
});

describe('focusedStep', () => {
  test('is the deepest expanded step that is showing', () => {
    expect(focusedStep(new Set(['1', '1.2', '1.2.1']))).toBe('1.2.1');
  });

  test('skips a step whose parent is collapsed', () => {
    expect(focusedStep(new Set(['1', '2.1']))).toBe('1');
  });

  test('is null when nothing is expanded', () => {
    expect(focusedStep(new Set())).toBeNull();
  });
});
