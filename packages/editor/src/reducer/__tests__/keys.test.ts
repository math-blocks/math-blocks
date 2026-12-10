import { keyToAction, keyUpToAction } from '../keys';

describe('keyToAction', () => {
  test.each([
    ['ArrowLeft', { type: 'ArrowLeft' }],
    ['ArrowRight', { type: 'ArrowRight' }],
    ['ArrowUp', { type: 'ArrowUp' }],
    ['ArrowDown', { type: 'ArrowDown' }],
    ['Backspace', { type: 'Backspace' }],
    ['_', { type: 'Subscript' }],
    ['^', { type: 'Superscript' }],
    ['/', { type: 'Fraction' }],
    ['√', { type: 'Root' }],
    ['Shift', { type: 'StartSelecting' }],
  ])('maps %j to its action', (key, action) => {
    expect(keyToAction(key)).toEqual(action);
  });

  test('types other characters as typing them as text would', () => {
    expect(keyToAction('x')).toEqual({ type: 'InsertChar', char: 'x' });
    expect(keyToAction('-')).toEqual({ type: 'InsertChar', char: '−' });
  });

  test('ignores keys that type nothing, such as Tab or Control', () => {
    expect(keyToAction('Tab')).toBe(null);
    expect(keyToAction('Control')).toBe(null);
    expect(keyToAction('\u0007')).toBe(null);
  });

  test("doesn't type the letter of a Ctrl or Cmd shortcut", () => {
    expect(keyToAction('c', { ctrl: true })).toBe(null);
    expect(keyToAction('r', { meta: true })).toBe(null);
  });

  test('types characters made with Alt, or AltGr (Ctrl and Alt)', () => {
    expect(keyToAction('π', { alt: true })).toEqual({
      type: 'InsertChar',
      char: 'π',
    });
    expect(keyToAction('{', { ctrl: true, alt: true })).not.toBe(null);
  });

  test("doesn't move the cursor for an arrow key with a modifier", () => {
    expect(keyToAction('ArrowLeft', { alt: true })).toBe(null);
    expect(keyToAction('ArrowRight', { ctrl: true })).toBe(null);
    expect(keyToAction('ArrowUp', { meta: true })).toBe(null);
  });
});

describe('keyUpToAction', () => {
  test('releasing Shift stops selecting', () => {
    expect(keyUpToAction('Shift')).toEqual({ type: 'StopSelecting' });
  });

  test('releasing other keys does nothing', () => {
    expect(keyUpToAction('a')).toBe(null);
    expect(keyUpToAction('ArrowLeft')).toBe(null);
  });
});
