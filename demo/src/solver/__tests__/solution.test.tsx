/**
 * @vitest-environment jsdom
 */
import fs from 'fs';
import path from 'path';
import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
// In the jsdom environment, Vitest resolves 'buffer' to the npm polyfill, which
// has no Blob, so ask for Node's module.
import { Blob } from 'node:buffer';

import * as Editor from '@math-blocks/editor';
import * as Semantic from '@math-blocks/semantic';
import * as Solver from '@math-blocks/solver';
import * as Tex from '@math-blocks/tex';
import { getFontData, parse } from '@math-blocks/opentype';
import type { FontData } from '@math-blocks/opentype';
import { FontDataContext } from '@math-blocks/react';

import SolutionSteps from '../solution';
import { buildSolution } from '../solution-lines';

let fontData: FontData;

beforeAll(async () => {
  const fontPath = path.join(__dirname, '../../../../assets/STIX2Math.otf');
  const font = await parse(new Blob([fs.readFileSync(fontPath)]));
  fontData = getFontData(font, 'STIX2');
});

const SystemSolution = ({
  initialExpanded = [],
}: {
  readonly initialExpanded?: readonly string[];
}): React.ReactElement => {
  const given = Editor.parse(Tex.parse('3x − y = 6, x + 2y = −1'));
  const result = Solver.solveProblem({
    type: 'SolveSystemOfEquations',
    equations: given as Semantic.types.Sequence,
  });
  if (!result) {
    throw new Error('no solution');
  }
  const [expanded, setExpanded] = React.useState<ReadonlySet<string>>(
    new Set(initialExpanded),
  );
  return (
    <FontDataContext.Provider value={fontData}>
      <SolutionSteps
        solution={buildSolution(given, result.steps)}
        answer={Editor.print(result.answer)}
        expanded={expanded}
        onToggle={(num) =>
          setExpanded((prev) => {
            const next = new Set(prev);
            if (!next.delete(num)) {
              next.add(num);
            }
            return next;
          })
        }
      />
    </FontDataContext.Provider>
  );
};

// The numbers of the steps showing, in order.
const nums = (): string[] =>
  screen
    .getAllByTestId('step-note')
    .map((note) => note.firstElementChild?.textContent ?? '');

describe('SolutionSteps', () => {
  test('shows each step once, recalling a step’s start only when it isn’t the line above', () => {
    render(<SystemSolution />);

    const lines = screen.getAllByTestId('solution-line');
    // 2 given lines, then 5 steps with 3 recalled starts.
    expect(lines).toHaveLength(2 + 5 + 3);
    // Steps 1, 2 and 4 start from a line further up, so it's recalled.
    // Steps 3 and 5 start from the line above.
    const recalled = lines.map((line) =>
      line.hasAttribute('data-recalled') ? 'recalled' : 'line',
    );
    expect(recalled).toEqual([
      ...['line', 'line'], // given
      ...['recalled', 'line'], // 1
      ...['recalled', 'line'], // 2
      'line', // 3
      ...['recalled', 'line'], // 4
      'line', // 5
    ]);
    expect(nums()).toEqual(['1', '2', '3', '4', '5']);
  });

  test('a step’s button shows its substeps, which end on its last line', () => {
    render(<SystemSolution />);

    const step1 = screen.getAllByTestId('step-note')[0];
    const button = within(step1).getByRole('button', { name: '2 steps' });
    expect(button).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(button);

    // Expanding moves the step into a band, so its button is a new element.
    const step1Button = (): HTMLElement =>
      within(screen.getAllByTestId('step-note')[0]).getByRole('button', {
        name: '2 steps',
      });
    expect(step1Button()).toHaveAttribute('aria-expanded', 'true');
    expect(nums().slice(0, 4)).toEqual(['1', '1.1', '1.2', '2']);
    expect(screen.getAllByTestId('step-note')[1]).toHaveTextContent(
      'Move the variable terms to one side',
    );
    // The recalled start and the two substeps' lines replace the start and
    // the step's own last line.
    expect(screen.getAllByTestId('solution-line')).toHaveLength(2 + 5 + 3 + 1);

    fireEvent.click(step1Button());
    expect(screen.getAllByTestId('solution-line')).toHaveLength(2 + 5 + 3);
  });

  test('an expanded step with no recalled line puts its note on a line of its own', () => {
    render(<SystemSolution initialExpanded={['3']} />);

    const step3 = screen
      .getAllByTestId('step-note')
      .find((note) => note.textContent?.startsWith('3'));
    expect(step3?.closest('[data-testid="solution-line"]')).toBeNull();
  });

  test('typesets each equation as one SVG, so both sides share a baseline', () => {
    // The right side is much taller above its baseline than below it.
    const given = Editor.parse(Tex.parse('x=2+\\frac{\\frac{−9}{7}}{3}'));
    render(
      <FontDataContext.Provider value={fontData}>
        <SolutionSteps
          solution={{ given, steps: [] }}
          answer={Editor.print(given)}
          expanded={new Set()}
          onToggle={() => {}}
        />
      </FontDataContext.Provider>,
    );

    const [line] = screen.getAllByTestId('solution-line');
    const svgs = line.querySelectorAll('svg');
    expect(svgs).toHaveLength(1);
    // The SVG is pulled left across the axis by the width of `x` and half
    // the `=`, and a spacer in the first column makes room for it.
    const spacer = line.firstElementChild as HTMLElement;
    expect(parseFloat(spacer.style.width)).toBeGreaterThan(0);
    expect(svgs[0].style.marginLeft).toBe(`-${spacer.style.width}`);
  });
});
