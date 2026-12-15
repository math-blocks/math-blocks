/**
 * @vitest-environment jsdom
 */
import fs from 'fs';
import path from 'path';
import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
// In the jsdom environment, Vitest resolves 'buffer' to the npm polyfill, which
// has no Blob, so ask for Node's module.
import { Blob } from 'node:buffer';

import { getFontData, parse } from '@math-blocks/opentype';
import type { FontData } from '@math-blocks/opentype';
import { FontDataContext } from '@math-blocks/react';

import ExamplesMenu from '../examples-menu';
import type { ExamplesMenuHandle } from '../examples-menu';
import { EXAMPLE_GROUPS } from '../examples';
import type { Example } from '../examples';

let fontData: FontData;

beforeAll(async () => {
  const fontPath = path.join(__dirname, '../../../../assets/STIX2Math.otf');
  const font = await parse(new Blob([fs.readFileSync(fontPath)]));
  fontData = getFontData(font, 'STIX2');
});

const examples = EXAMPLE_GROUPS.flatMap((group) => group.examples);

const renderMenu = (
  current: Example | null = examples[0],
): { onSelect: ReturnType<typeof vi.fn> } => {
  const onSelect = vi.fn();
  render(
    <FontDataContext.Provider value={fontData}>
      <button type="button">Before</button>
      <ExamplesMenu
        groups={EXAMPLE_GROUPS}
        current={current}
        onSelect={onSelect}
      />
      <button type="button">Outside</button>
    </FontDataContext.Provider>,
  );
  return { onSelect };
};

const examplesButton = (): HTMLElement =>
  screen.getByRole('button', { name: 'Examples' });

const items = (): HTMLElement[] => screen.getAllByRole('menuitemradio');

describe('ExamplesMenu', () => {
  test('the button opens a menu of the examples, grouped, with the current one checked', () => {
    renderMenu(examples[2]);
    const button = examplesButton();
    expect(button).toHaveAttribute('aria-haspopup', 'menu');
    expect(button).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('menu')).toBeNull();

    fireEvent.click(button);

    const menu = screen.getByRole('menu', { name: 'Examples' });
    expect(button).toHaveAttribute('aria-expanded', 'true');
    expect(button).toHaveAttribute('aria-controls', menu.id);
    expect(screen.getAllByRole('group')).toHaveLength(EXAMPLE_GROUPS.length);
    expect(
      screen.getByRole('group', { name: 'Linear equations' }),
    ).toBeInTheDocument();
    expect(items().map((item) => item.getAttribute('aria-label'))).toEqual([
      '3x − y = 6, x + 2y = −1',
      '2x + 3y = 7, x − y = 1',
      '2x + 6 = 10',
      '5(x − 2) = 3x + 4',
      '2x + 3y − 7 = x − y + 1, two variables',
      'x² + 5x + 6 = 0',
      'x² − x − 6 = 0',
      'e² − 5e + 6 = 0, e is a variable',
      '1/x + 1 = 2',
      'x/(x + 1) = 2',
      'x/(x − 1) = 1/(x − 1), extraneous solution',
      'f(x) = x³ − 4x² + 5, function',
      'g(x) = 1/x + 2x, function',
      'y = x² − 6x + 1, graph',
      'y = eˣ + x², graph',
      'x = 2y + 3, with respect to x',
      'z = x²y + 3y, partial',
      'y = (x² + 1)(3x − 2), product rule',
      'f(x) = x/(x + 1), quotient rule',
      'y = e^(x²), chain rule',
      'y = (x² + 1)⁵, chain rule',
      '2(x + 3) − 4x, simplify',
      '1/2 + 1/3, simplify',
      '√12 + √27, simplify',
      '2√3 · 5√6, simplify',
      'x² + 5x + 6, factor',
    ]);
    expect(
      items().filter((item) => item.getAttribute('aria-checked') === 'true'),
    ).toEqual([items()[2]]);
    // Opening the menu focuses the checked item.
    expect(items()[2]).toHaveFocus();
  });

  test('clicking an item picks it, closes the menu and focuses the button', () => {
    const { onSelect } = renderMenu();
    fireEvent.click(examplesButton());

    fireEvent.click(
      screen.getByRole('menuitemradio', { name: 'x² − x − 6 = 0' }),
    );

    expect(onSelect).toHaveBeenCalledWith(examples[6]);
    expect(screen.queryByRole('menu')).toBeNull();
    expect(examplesButton()).toHaveFocus();
  });

  test('the arrow keys, Home and End move between the items, wrapping around', () => {
    renderMenu(null);
    // With nothing checked, ArrowDown on the button opens on the first item.
    fireEvent.keyDown(examplesButton(), { key: 'ArrowDown' });
    expect(items()[0]).toHaveFocus();

    const menu = screen.getByRole('menu');
    fireEvent.keyDown(menu, { key: 'ArrowDown' });
    expect(items()[1]).toHaveFocus();
    fireEvent.keyDown(menu, { key: 'ArrowUp' });
    fireEvent.keyDown(menu, { key: 'ArrowUp' });
    expect(items()[examples.length - 1]).toHaveFocus();
    fireEvent.keyDown(menu, { key: 'ArrowDown' });
    expect(items()[0]).toHaveFocus();
    fireEvent.keyDown(menu, { key: 'End' });
    expect(items()[examples.length - 1]).toHaveFocus();
    fireEvent.keyDown(menu, { key: 'Home' });
    expect(items()[0]).toHaveFocus();
  });

  test('ArrowUp on the button opens the menu on the last item', () => {
    renderMenu();
    fireEvent.keyDown(examplesButton(), { key: 'ArrowUp' });
    expect(items()[examples.length - 1]).toHaveFocus();
  });

  test('Escape closes the menu and focuses the button', () => {
    const { onSelect } = renderMenu();
    fireEvent.click(examplesButton());

    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });

    expect(screen.queryByRole('menu')).toBeNull();
    expect(examplesButton()).toHaveFocus();
    expect(onSelect).not.toHaveBeenCalled();
  });

  test('Tab closes the menu', () => {
    renderMenu();
    fireEvent.click(examplesButton());

    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Tab' });

    expect(screen.queryByRole('menu')).toBeNull();
  });

  test('a press outside closes the menu, and one inside it does not', () => {
    renderMenu();
    fireEvent.click(examplesButton());

    fireEvent.pointerDown(items()[3]);
    expect(screen.getByRole('menu')).toBeInTheDocument();

    fireEvent.pointerDown(screen.getByRole('button', { name: 'Outside' }));
    expect(screen.queryByRole('menu')).toBeNull();
  });

  test('clicking the button again closes the menu', () => {
    renderMenu();
    fireEvent.click(examplesButton());
    fireEvent.click(examplesButton());
    expect(screen.queryByRole('menu')).toBeNull();
  });

  test('open() opens the menu with the current example focused', () => {
    const ref = React.createRef<ExamplesMenuHandle>();
    render(
      <FontDataContext.Provider value={fontData}>
        <ExamplesMenu
          ref={ref}
          groups={EXAMPLE_GROUPS}
          current={examples[2]}
          onSelect={vi.fn()}
        />
      </FontDataContext.Provider>,
    );

    act(() => ref.current!.open());

    expect(examplesButton()).toHaveAttribute('aria-expanded', 'true');
    expect(items()[2]).toHaveFocus();
  });
});
