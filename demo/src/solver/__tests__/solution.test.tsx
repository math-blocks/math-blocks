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
  if (!result || Solver.isGaveUp(result)) {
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
  screen.getAllByTestId('step-note').map((note) => note.dataset.num ?? '');

describe('SolutionSteps', () => {
  test('shows each step once, recalling a step’s start only when it isn’t the line above', () => {
    render(<SystemSolution />);

    const lines = screen.getAllByTestId('solution-line');
    // 2 given lines, then 5 steps. Steps 1, 2 and 4 start from a line
    // further up, but each starts a section whose header shows that line, so
    // it isn't recalled. Steps 3 and 5 start from the line above.
    expect(lines).toHaveLength(2 + 5);
    expect(lines.some((line) => line.hasAttribute('data-recalled'))).toBe(
      false,
    );
    expect(nums()).toEqual(['1', '2', '3', '4', '5']);
  });

  test('a step’s button shows its substeps, which end on its last line', () => {
    render(<SystemSolution />);

    const step1 = screen.getAllByTestId('step-note')[0];
    const button = within(step1).getByRole('button', { name: 'Show steps' });
    expect(button).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(button);

    // Expanding moves the step into a band, so its button is a new element.
    const step1Button = (): HTMLElement =>
      within(screen.getAllByTestId('step-note')[0]).getByRole('button', {
        name: 'Hide steps',
      });
    expect(step1Button()).toHaveAttribute('aria-expanded', 'true');
    expect(nums().slice(0, 4)).toEqual(['1', '1.1', '1.2', '2']);
    expect(screen.getAllByTestId('step-note')[1]).toHaveTextContent(
      'Move the variable terms to one side',
    );
    // The repeated start and the two substeps' lines replace the step's own
    // line.
    expect(screen.getAllByTestId('solution-line')).toHaveLength(2 + 5 + 2);

    fireEvent.click(step1Button());
    expect(screen.getAllByTestId('solution-line')).toHaveLength(2 + 5);
  });

  test('an expanded step repeats the line it starts from, in grey', () => {
    render(<SystemSolution initialExpanded={['3']} />);

    const step3 = screen
      .getAllByTestId('step-note')
      .find((note) => note.dataset.num === '3');
    const line = step3?.closest('[data-testid="solution-line"]');
    expect(line).toHaveAttribute('data-recalled', 'true');
  });

  test("a system's steps are split into sections, one per equation and one for substituting back", () => {
    render(<SystemSolution />);

    const sections = screen.getAllByTestId('solution-section');
    expect(
      sections.map(({ dataset }) => [dataset.kind, dataset.colour]),
    ).toEqual([
      ['solve-for', '1'],
      ['solve-for', '2'],
      ['substitute-back', 'back'],
    ]);
    // The math's text comes from the MathML that's read to screen readers.
    const goal = (section: HTMLElement): string | null =>
      section.querySelector('[data-testid="section-goal"]')?.textContent ??
      null;
    expect(goal(sections[0])).toBe('Solve equation 1 3x−y=6 for x');
    expect(goal(sections[1])).toBe('Solve equation 2 x+2y=−1 for y');
    expect(goal(sections[2])).toBe('Substitute y back into equation 3 x=2+y3');
  });

  test("a quadratic's steps are split into factoring, splitting into cases and solving each case", () => {
    const given = Editor.parse(Tex.parse('x^2 + 5x + 6 = 0'));
    const result = Solver.solveProblem({
      type: 'SolveQuadraticEquation',
      relation: given as Semantic.types.NumericRelation,
      variable: Semantic.builders.identifier('x'),
    });
    if (!result || Solver.isGaveUp(result)) {
      throw new Error('no solution');
    }
    render(
      <FontDataContext.Provider value={fontData}>
        <SolutionSteps
          solution={buildSolution(given, result.steps)}
          answer={Editor.print(result.answer)}
          expanded={new Set()}
          onToggle={() => {}}
        />
      </FontDataContext.Provider>,
    );

    const goals = screen
      .getAllByTestId('section-goal')
      .map((goal) => goal.textContent);
    expect(goals).toEqual([
      'Factor x2+5x+6',
      'Split (x+2)(x+3)=0 into cases',
      'Solve x+2=0 for x',
      'Solve x+3=0 for x',
    ]);
  });

  test.each([
    ['SimplifyExpression', '\\sqrt{39}', ['≈6.24']],
    ['SolveQuadraticEquation', 'x^2 = 39', ['x≈6.24', 'x≈−6.24']],
  ] as const)(
    'a rounded answer is written with ≈: %s %s',
    (type, tex, expected) => {
      const given = Editor.parse(Tex.parse(tex));
      const result = Solver.solveProblem(
        type === 'SimplifyExpression'
          ? {
              type,
              expression: given,
              answerForm: { form: 'approximate' },
            }
          : {
              type,
              relation: given as Semantic.types.NumericRelation,
              variable: Semantic.builders.identifier('x'),
              answerForm: { form: 'approximate' },
            },
      );
      if (!result || Solver.isGaveUp(result)) {
        throw new Error('no solution');
      }
      render(
        <FontDataContext.Provider value={fontData}>
          <SolutionSteps
            solution={buildSolution(given, result.steps)}
            answer={Editor.print(result.answer)}
            expanded={new Set()}
            onToggle={() => {}}
          />
        </FontDataContext.Provider>,
      );

      // The math of each line, read from its MathML, without the step's
      // note, which sits in its own column beside the step's first line.
      const lines = screen
        .getAllByTestId('solution-line')
        .map((line) => line.querySelector('math')?.textContent);
      expect(lines.slice(-expected.length)).toEqual(expected);
      // The rounding step's note, which says what it rounded to.
      const notes = screen
        .getAllByTestId('step-note')
        .map((note) => note.textContent);
      expect(notes.at(-1)).toBe('Round to 2 decimal places');
    },
  );

  test("a section's first step doesn't repeat the line its header shows", () => {
    render(<SystemSolution />);

    const [first] = screen.getAllByTestId('solution-section');
    expect(
      within(first)
        .queryAllByTestId('solution-line')
        .filter((line) => line.hasAttribute('data-recalled')),
    ).toHaveLength(0);
  });

  test('typesets each equation as one SVG, so both sides share a baseline', () => {
    // The right side is much taller above its baseline than below it.
    const given = Editor.parse(Tex.parse('x=2+\\frac{\\frac{−9}{7}}{3}'));
    render(
      <FontDataContext.Provider value={fontData}>
        <SolutionSteps
          solution={{ given, steps: [], numbered: false }}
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

  test('numbers a system’s equations and refers to them in the notes', () => {
    render(<SystemSolution />);

    const tags = (): string[] =>
      screen.getAllByTestId('equation-tag').map((tag) => tag.textContent ?? '');
    // The given equations, x = 2 + y/3 and y = −9/7.
    expect(tags()).toEqual([
      'equation 1',
      'equation 2',
      'equation 3',
      'equation 4',
    ]);

    const goals = screen.getAllByTestId('section-goal').map((goal) =>
      within(goal)
        .queryAllByTestId('equation-number')
        .map((chip) => chip.textContent),
    );
    expect(goals).toEqual([['equation 1'], ['equation 2'], ['equation 3']]);

    const notes = screen.getAllByTestId('step-note');
    expect(notes[1].textContent).toContain(
      'Substitute equation 3 into equation 2',
    );
    expect(notes[3].textContent).toContain(
      'Substitute equation 4 into equation 3',
    );
    // What's replaced goes under the note.
    expect(notes[1].parentElement?.textContent).toContain('Replace');
  });

  test('hovering over a step lights up the numbers of the equations it reads', () => {
    render(<SystemSolution />);

    const lit = (): string[] =>
      screen
        .getAllByTestId('equation-tag')
        .filter((tag) => tag.hasAttribute('data-lit'))
        .map((tag) => tag.textContent ?? '');
    expect(lit()).toEqual([]);

    // Step 2 substitutes (3) into (2).
    const lines = screen.getAllByTestId('solution-line');
    fireEvent.pointerOver(lines[2 + 1]);
    expect(lit()).toEqual(['equation 2', 'equation 3']);
    fireEvent.pointerOut(lines[2 + 1]);
    expect(lit()).toEqual([]);
  });

  test('an expanded step’s number moves to its last substep’s line', () => {
    render(<SystemSolution initialExpanded={['1']} />);

    // Step 1 ends on x = 2 + y/3, (3), which is now its last substep's line.
    const tag = screen
      .getAllByTestId('equation-tag')
      .find((element) => element.textContent === 'equation 3');
    const line = tag?.closest('[data-testid="solution-line"]');
    const lastSubstepNote = screen
      .getAllByTestId('step-note')
      .filter((note) => note.dataset.num?.startsWith('1.'))
      .at(-1);
    expect(line).not.toBeUndefined();
    expect(line?.contains(lastSubstepNote ?? null)).toBe(true);
  });

  test('a single equation has no numbers', () => {
    const given = Editor.parse(Tex.parse('2x + 3 = x − 4'));
    const result = Solver.solveProblem({
      type: 'SolveLinearRelation',
      relation: given as Semantic.types.NumericRelation,
      variable: Semantic.builders.identifier('x'),
    });
    if (!result || Solver.isGaveUp(result)) {
      throw new Error('no solution');
    }
    render(
      <FontDataContext.Provider value={fontData}>
        <SolutionSteps
          solution={buildSolution(given, result.steps)}
          answer={Editor.print(result.answer)}
          expanded={new Set()}
          onToggle={() => {}}
        />
      </FontDataContext.Provider>,
    );
    expect(screen.queryAllByTestId('equation-tag')).toEqual([]);
    expect(screen.queryAllByTestId('equation-number')).toEqual([]);
  });

  test('hovering over a step colours its line and the line before it', () => {
    render(<SystemSolution />);

    const linkedLines = (): HTMLElement[] =>
      screen
        .getAllByTestId('solution-line')
        .filter((line) => line.hasAttribute('data-linked'));
    expect(linkedLines()).toEqual([]);

    // Step 2 replaces x in the second equation. It starts a section, whose
    // header shows that equation, so only its own line is linked.
    const lines = screen.getAllByTestId('solution-line');
    const step2Line = lines[2 + 1];
    fireEvent.pointerOver(step2Line);

    expect(linkedLines()).toEqual([step2Line]);
    // The parts that change are drawn in the link colours.
    expect(step2Line.querySelector('[style*="--link-a"]')).not.toBeNull();

    fireEvent.pointerOut(step2Line);
    expect(linkedLines()).toEqual([]);

    // Step 3, solving for y, starts from step 2's line. It chains several
    // operations, so its lines are linked but not coloured.
    const step3Line = lines[2 + 2];
    fireEvent.pointerOver(step3Line);
    expect(linkedLines()).toEqual([step2Line, step3Line]);
    expect(step3Line.querySelector('[style*="--link-"]')).toBeNull();
  });

  test('a first substep is linked to its expanded step’s recalled line', () => {
    render(<SystemSolution initialExpanded={['3']} />);

    // Step 3 is expanded, so its start is recalled with its note, and its
    // first substep starts from that line.
    const lines = screen.getAllByTestId('solution-line');
    const recalledStart = lines[2 + 2];
    expect(recalledStart).toHaveAttribute('data-recalled');
    fireEvent.pointerOver(lines[2 + 3]);

    expect(
      screen
        .getAllByTestId('solution-line')
        .filter((line) => line.hasAttribute('data-linked')),
    ).toEqual([recalledStart, lines[2 + 3]]);
  });

  test('tapping a step colours it until another step is tapped', () => {
    render(<SystemSolution />);

    const linkedLines = (): HTMLElement[] =>
      screen
        .getAllByTestId('solution-line')
        .filter((line) => line.hasAttribute('data-linked'));
    const lines = screen.getAllByTestId('solution-line');
    fireEvent.click(lines[2]);
    expect(linkedLines()).toEqual([lines[2]]);

    // A tap leaves no pointerleave to clear it, but tapping step 3 moves the
    // colours there.
    fireEvent.click(lines[2 + 2]);
    expect(linkedLines()).toEqual([lines[2 + 1], lines[2 + 2]]);
  });

  test('focusing a step’s note colours the terms it names', () => {
    render(<SystemSolution />);

    // Step 2 replaces x with the expression step 1 found for it.
    const note = screen.getAllByTestId('step-note')[1];
    expect(note).toHaveTextContent('Replace');
    expect(note.querySelector('[style*="--link-"]')).toBeNull();

    fireEvent.focus(note);
    expect(note.querySelector('[style*="--link-a"]')).not.toBeNull();

    fireEvent.blur(note);
    expect(note.querySelector('[style*="--link-"]')).toBeNull();
  });

  test('clicking a step’s note or its button doesn’t leave its colours on', () => {
    render(<SystemSolution />);

    const linkedLines = (): HTMLElement[] =>
      screen
        .getAllByTestId('solution-line')
        .filter((line) => line.hasAttribute('data-linked'));
    // Step 3's note has a button that shows its substeps.
    const note = (): HTMLElement => screen.getAllByTestId('step-note')[2];
    const button = (): HTMLElement => within(note()).getByRole('button');

    // A click focuses what it presses, between pointerdown and pointerup.
    // Hovering shows the step's colours while the pointer is over it, so
    // focus mustn't keep them on after it moves off.
    const press = (target: HTMLElement): void => {
      fireEvent.pointerDown(target);
      fireEvent.focus(target);
      fireEvent.pointerUp(target);
    };

    press(note());
    expect(linkedLines()).toEqual([]);
    fireEvent.blur(note());

    press(button());
    expect(linkedLines()).toEqual([]);
    fireEvent.blur(button());

    // Focusing it from the keyboard still shows its colours.
    fireEvent.focus(note());
    expect(linkedLines()).toHaveLength(2);
    fireEvent.blur(note());

    // Even after a press that's released off the note.
    fireEvent.pointerDown(note());
    fireEvent.pointerUp(document.body);
    fireEvent.focus(note());
    expect(linkedLines()).toHaveLength(2);
  });

  test('moving off a hovered step shows the focused note’s colours again', () => {
    render(<SystemSolution />);

    const linkedLines = (): HTMLElement[] =>
      screen
        .getAllByTestId('solution-line')
        .filter((line) => line.hasAttribute('data-linked'));
    const lines = screen.getAllByTestId('solution-line');
    const step2Line = lines[2 + 1];
    const step3Line = lines[2 + 2];
    const note = screen.getAllByTestId('step-note')[1];

    fireEvent.focus(note);
    expect(linkedLines()).toEqual([step2Line]);

    // Hovering another step shows that step instead.
    fireEvent.pointerOver(step3Line);
    expect(linkedLines()).toEqual([step2Line, step3Line]);
    expect(note.querySelector('[style*="--link-"]')).toBeNull();

    // Moving off it goes back to the focused note's step.
    fireEvent.pointerOut(step3Line);
    expect(linkedLines()).toEqual([step2Line]);
    expect(note.querySelector('[style*="--link-a"]')).not.toBeNull();
  });
});
