/**
 * @vitest-environment jsdom
 */
import fs from 'fs';
import path from 'path';
import React from 'react';
import { MemoryRouter } from 'react-router-dom';
import { fireEvent, render, screen, within } from '@testing-library/react';
// In the jsdom environment, Vitest resolves 'buffer' to the npm polyfill, which
// has no Blob, so ask for Node's module.
import { Blob } from 'node:buffer';

import { getFontData, parse } from '@math-blocks/opentype';
import type { FontData } from '@math-blocks/opentype';

import SolverPage from '../solver-page';

// The page loads its font's subsets over the network, so give it the whole
// font from disk instead.
const font = vi.hoisted(() => ({ data: null as FontData | null }));
vi.mock('../../shared/fonts', () => ({ useFont: () => font.data }));

beforeAll(async () => {
  const fontPath = path.join(__dirname, '../../../../assets/STIX2Math.otf');
  const otf = await parse(new Blob([fs.readFileSync(fontPath)]));
  font.data = getFontData(otf, 'STIX2');
});

// Solves the system 3x − y = 6, x + 2y = −1, which has five steps. Step 3,
// solving for y, has three substeps.
const renderSystem = (): void => {
  render(
    <MemoryRouter>
      <SolverPage />
    </MemoryRouter>,
  );
  fireEvent.click(screen.getByRole('button', { name: /Examples/ }));
  fireEvent.click(
    screen.getByRole('menuitemradio', { name: /^3x − y = 6, x \+ 2y = −1/ }),
  );
};

const solutionCard = (): HTMLElement =>
  screen.getByRole('region', { name: 'Solution' });

const mode = (name: 'All steps' | 'Step by step'): HTMLElement =>
  within(solutionCard()).getByRole('button', { name });

// The numbers of the steps showing, in order.
const nums = (): string[] =>
  screen.getAllByTestId('step-note').map((note) => note.dataset.num ?? '');

const currentNum = (): string | undefined =>
  within(screen.getByTestId('current-step')).getByTestId('step-note').dataset
    .num;

const progress = (): string =>
  within(screen.getByTestId('step-controls')).getByText(/^Step|^Done/)
    .textContent ?? '';

const button = (name: string | RegExp): HTMLElement =>
  within(screen.getByTestId('step-controls')).getByRole('button', { name });

describe('Step by step', () => {
  test('starts at step 1, with the answer hidden', () => {
    renderSystem();
    expect(screen.getByTestId('solution-answer')).toBeInTheDocument();

    fireEvent.click(mode('Step by step'));

    expect(mode('Step by step')).toHaveAttribute('aria-pressed', 'true');
    expect(nums()).toEqual(['1']);
    expect(currentNum()).toBe('1');
    expect(progress()).toBe('Step 1 of 5');
    expect(button('Back')).toBeDisabled();
    expect(screen.queryByTestId('solution-answer')).toBeNull();
  });

  test('Next, Back and the arrow keys move one step at a time', () => {
    renderSystem();
    fireEvent.click(mode('Step by step'));

    fireEvent.click(button('Next step'));
    expect(nums()).toEqual(['1', '2']);
    expect(currentNum()).toBe('2');
    expect(progress()).toBe('Step 2 of 5');

    fireEvent.keyDown(solutionCard(), { key: 'ArrowRight' });
    expect(currentNum()).toBe('3');

    fireEvent.keyDown(solutionCard(), { key: 'ArrowLeft' });
    fireEvent.click(button('Back'));
    expect(currentNum()).toBe('1');
  });

  test('the step before the current one stays at full strength, and earlier lines fade', () => {
    renderSystem();
    fireEvent.click(mode('Step by step'));
    fireEvent.click(button('Next step'));
    fireEvent.click(button('Next step'));

    const lineOf = (num: string): HTMLElement | null | undefined =>
      screen
        .getAllByTestId('step-note')
        .find((note) => note.dataset.num === num)
        ?.closest('[data-testid="solution-line"]');
    expect(lineOf('1')?.className).toMatch(/dimmed/);
    expect(lineOf('2')?.className).not.toMatch(/dimmed/);
    expect(lineOf('3')?.className).not.toMatch(/dimmed/);
  });

  test("the current step's colours link it to the line before it", () => {
    renderSystem();
    fireEvent.click(mode('Step by step'));
    fireEvent.click(button('Next step'));

    const linked = screen
      .getAllByTestId('solution-line')
      .filter((line) => line.hasAttribute('data-linked'));
    expect(linked.length).toBeGreaterThan(0);
    for (const line of linked) {
      expect(screen.getByTestId('current-step')).toContainElement(line);
    }
  });

  test('moving on shows the new current step’s colours, even after another step was tapped', () => {
    renderSystem();
    fireEvent.click(mode('Step by step'));
    fireEvent.click(button('Next step'));
    fireEvent.click(button('Next step'));

    // Tapping an earlier step shows its colours instead of the current
    // step's.
    const step2 = screen
      .getAllByTestId('step-note')
      .find((note) => note.dataset.num === '2')
      ?.closest('[data-testid="solution-line"]');
    fireEvent.click(step2!);
    expect(step2).toHaveAttribute('data-linked');

    fireEvent.click(button('Next step'));

    const linked = screen
      .getAllByTestId('solution-line')
      .filter((line) => line.hasAttribute('data-linked'));
    expect(linked.length).toBeGreaterThan(0);
    for (const line of linked) {
      expect(screen.getByTestId('current-step')).toContainElement(line);
    }
  });

  test("expanding the current step walks its substeps, and can skip to the step's end", () => {
    renderSystem();
    fireEvent.click(mode('Step by step'));
    fireEvent.click(button('Next step'));
    fireEvent.click(button('Next step'));

    fireEvent.click(
      within(screen.getByTestId('current-step')).getByRole('button', {
        name: 'Show steps',
      }),
    );

    expect(currentNum()).toBe('3.1');
    expect(progress()).toBe('Step 3 of 5 · substep 1 of 3');
    expect(screen.getByTestId('steps-to-come')).toHaveTextContent(
      '2 more substeps to come',
    );

    fireEvent.click(button('Skip to the end of this step'));
    expect(currentNum()).toBe('3.3');
    expect(screen.queryByTestId('steps-to-come')).toBeNull();

    // At the end of step 3, Next goes on to step 4.
    fireEvent.click(button('Next step'));
    expect(currentNum()).toBe('4');
  });

  test('Skip to answer reveals everything, then offers Start over and Show all steps', () => {
    renderSystem();
    fireEvent.click(mode('Step by step'));

    fireEvent.click(button('Skip to answer'));

    expect(progress()).toBe('Done');
    expect(nums()).toEqual(['1', '2', '3', '4', '5']);
    expect(screen.queryByTestId('current-step')).toBeNull();
    expect(screen.getByTestId('solution-answer')).toBeInTheDocument();

    fireEvent.click(button('Start over'));
    expect(currentNum()).toBe('1');

    fireEvent.click(button('Skip to answer'));
    fireEvent.click(button('Show all steps'));
    expect(mode('All steps')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByTestId('step-controls')).toBeNull();
  });

  test('the answer appears after Next on the last step', () => {
    renderSystem();
    fireEvent.click(mode('Step by step'));
    for (let i = 0; i < 4; i++) {
      fireEvent.click(button('Next step'));
    }
    expect(currentNum()).toBe('5');
    expect(screen.queryByTestId('solution-answer')).toBeNull();

    fireEvent.click(button('Show answer'));
    expect(progress()).toBe('Done');
    expect(screen.getByTestId('solution-answer')).toBeInTheDocument();
  });

  test('starts at the step last hovered over in All steps', () => {
    renderSystem();

    const step4 = screen
      .getAllByTestId('step-note')
      .find((note) => note.dataset.num === '4');
    fireEvent.pointerOver(step4!);
    fireEvent.click(mode('Step by step'));

    expect(currentNum()).toBe('4');
  });

  test('switching to All steps and back keeps your place', () => {
    renderSystem();
    fireEvent.click(mode('Step by step'));
    fireEvent.click(button('Next step'));

    fireEvent.click(mode('All steps'));
    expect(nums()).toEqual(['1', '2', '3', '4', '5']);
    expect(screen.queryByTestId('current-step')).toBeNull();

    fireEvent.click(mode('Step by step'));
    expect(currentNum()).toBe('2');
  });
});
