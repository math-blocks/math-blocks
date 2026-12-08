/**
 * @vitest-environment jsdom
 */
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';

import { DEFAULT_SETTINGS, parseFunctionNames } from '../parse-options';
import type { SolverSettings } from '../parse-options';
import { SettingsPanel } from '../settings-panel';

const renderPanel = (
  settings: SolverSettings = DEFAULT_SETTINGS,
): {
  onChange: ReturnType<typeof vi.fn>;
  rerender: (s: SolverSettings) => void;
} => {
  const onChange = vi.fn();
  const { rerender } = render(
    <SettingsPanel settings={settings} onChange={onChange} />,
  );
  return {
    onChange,
    rerender: (next) =>
      rerender(<SettingsPanel settings={next} onChange={onChange} />),
  };
};

describe('SettingsPanel', () => {
  test('is closed until the Settings button opens it', () => {
    renderPanel();
    const button = screen.getByRole('button', { name: 'Settings' });
    expect(button).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('textbox')).toBeNull();

    fireEvent.click(button);
    expect(button).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('textbox', { name: /Functions/ })).toHaveValue(
      'f, g, h',
    );
    expect(
      screen.getByRole('checkbox', { name: /e is Euler’s number/ }),
    ).toBeChecked();
  });

  test('changes the function letters and whether e is a constant', () => {
    const { onChange } = renderPanel();
    fireEvent.click(screen.getByRole('button', { name: 'Settings' }));

    fireEvent.change(screen.getByRole('textbox', { name: /Functions/ }), {
      target: { value: 'f, p' },
    });
    expect(onChange).toHaveBeenLastCalledWith({
      functions: ['f', 'p'],
      eIsConstant: true,
    });

    fireEvent.click(screen.getByRole('checkbox', { name: /e is Euler’s/ }));
    expect(onChange).toHaveBeenLastCalledWith({
      ...DEFAULT_SETTINGS,
      eIsConstant: false,
    });
  });

  test('shows settings that change from outside, e.g. an example', () => {
    const { rerender } = renderPanel();
    fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
    rerender({ functions: ['g'], eIsConstant: false });

    expect(screen.getByRole('textbox', { name: /Functions/ })).toHaveValue('g');
    expect(
      screen.getByRole('checkbox', { name: /e is Euler’s/ }),
    ).not.toBeChecked();
  });
});

describe('parseFunctionNames', () => {
  test('keeps each single letter once', () => {
    expect(parseFunctionNames('f, g h,f')).toEqual(['f', 'g', 'h']);
    expect(parseFunctionNames('f, gh, 2, φ')).toEqual(['f', 'φ']);
    expect(parseFunctionNames('')).toEqual([]);
  });
});
