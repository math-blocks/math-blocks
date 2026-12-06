/**
 * @vitest-environment jsdom
 */
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';

import * as Editor from '@math-blocks/editor';
import * as Tex from '@math-blocks/tex';

import ProblemActions from '../problem-actions';
import { getProblemState } from '../problem-state';

const renderActions = (
  tex: string | null,
): {
  onSolve: ReturnType<typeof vi.fn>;
  onShowExamples: ReturnType<typeof vi.fn>;
} => {
  const onSolve = vi.fn();
  const onShowExamples = vi.fn();
  const state = getProblemState(
    tex === null ? null : Editor.parse(Tex.parse(tex)),
  );
  render(
    <ProblemActions
      state={state}
      onSolve={onSolve}
      onShowExamples={onShowExamples}
    />,
  );
  return { onSolve, onShowExamples };
};

describe('ProblemActions', () => {
  test('says what it sees and offers a button for each variable', () => {
    const { onSolve } = renderActions('2x + 3y − 7 = x − y + 1');

    expect(screen.getByText(/A linear equation in/)).toHaveTextContent(
      'A linear equation in x and y',
    );
    const buttons = screen.getAllByRole('button');
    // The main action is last, on the right, and the others come before it.
    expect(buttons.map((button) => button.textContent)).toEqual([
      'Solve for y',
      'Solve for x',
    ]);

    fireEvent.click(screen.getByRole('button', { name: 'Solve for y' }));
    expect(onSolve).toHaveBeenCalledTimes(1);
    expect(onSolve.mock.calls[0][0]).toMatchObject({
      type: 'SolveLinearRelation',
      variable: { name: 'y' },
    });
  });

  test('offers to solve a system as a whole', () => {
    const { onSolve } = renderActions('3x − y = 6, x + 2y = −1');

    fireEvent.click(screen.getByRole('button', { name: 'Solve the system' }));
    expect(onSolve.mock.calls[0][0]).toMatchObject({
      type: 'SolveSystemOfEquations',
    });
  });

  test('when nothing fits, says what the solver can do and links to the examples', () => {
    const { onShowExamples } = renderActions('x^2 + y^2 = 1');

    expect(
      screen.getByText(/The solver can’t do anything with this yet/),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Solve/ })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Try an example' }));
    expect(onShowExamples).toHaveBeenCalledTimes(1);
  });

  test('while the input does not parse, asks to finish it and disables Solve', () => {
    const { onSolve } = renderActions(null);

    expect(
      screen.getByText(
        'Finish the equation to see what the solver can do with it.',
      ),
    ).toBeInTheDocument();
    const solve = screen.getByRole('button', { name: 'Solve' });
    expect(solve).toBeDisabled();
    fireEvent.click(solve);
    expect(onSolve).not.toHaveBeenCalled();
  });
});
