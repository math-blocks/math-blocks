// Keyboard shortcuts for MathEditor.
//
// This is the only module that imports TanStack Hotkeys, which is still in
// beta. The types it exports are our own, so the library can be replaced
// without changing MathEditor's props or the package's exports. Hotkeys are
// written as strings such as 'Mod+Shift+Z' (see `ShortcutsConfig`).
import {
  detectPlatform,
  formatForDisplay,
  matchesKeyboardEvent,
  parseHotkey,
} from '@tanstack/hotkeys';
import type { Hotkey, HotkeyChord } from '@tanstack/hotkeys';
import { useHotkeys } from '@tanstack/react-hotkeys';
import type { UseHotkeyDefinition } from '@tanstack/react-hotkeys';
import { useCallback, useMemo } from 'react';
import type { RefObject } from 'react';

import { HistoryUtils, getReducer } from '@math-blocks/editor';
import type { Action, History, State } from '@math-blocks/editor';
import { macros } from '@math-blocks/tex';

/** The commands that MathEditor's keyboard shortcuts run. */
export type ShortcutCommand =
  | 'moveToRowStart'
  | 'moveToRowEnd'
  | 'moveByRowBackward'
  | 'moveByRowForward'
  | 'moveToStart'
  | 'moveToEnd'
  | 'exitRowForward'
  | 'exitRowBackward'
  | 'extendLeft'
  | 'extendRight'
  | 'extendToRowStart'
  | 'extendToRowEnd'
  | 'extendByRowBackward'
  | 'extendByRowForward'
  | 'extendToStart'
  | 'extendToEnd'
  | 'selectAll'
  | 'undo'
  | 'redo';

/** The hotkeys bound to each command. */
export type ShortcutBindings = {
  readonly [Command in ShortcutCommand]: readonly string[];
};

/**
 * How an app configures MathEditor's shortcuts, through its `shortcuts` prop.
 *
 * - `false` turns every shortcut off.
 * - An object rebinds the commands it names and keeps the defaults for the
 *   rest. A command's value is a hotkey, such as `'Mod+Shift+Z'`, a list of
 *   hotkeys, or `null` (or `[]`) to turn that command's shortcut off.
 *
 * A hotkey is modifiers and a key joined by `+`. The modifiers are `Mod`
 * (Command on macOS, Control elsewhere), `Control`, `Alt`, `Shift` and `Meta`.
 * The key is a character, such as `A`, or a key name from
 * `KeyboardEvent.key`, such as `Home` or `ArrowLeft`.
 */
export type ShortcutsConfig =
  | false
  | {
      readonly [Command in ShortcutCommand]?: string | readonly string[] | null;
    };

/** The platform that decides what `Mod` means and how hotkeys are shown. */
export type ShortcutPlatform = 'mac' | 'windows' | 'linux';

/** An active shortcut, as `getShortcuts` lists it for a help screen. */
export type Shortcut = {
  readonly command: ShortcutCommand;
  /** What the command does, in English, e.g. "Undo". */
  readonly description: string;
  /** The hotkeys bound to it, as configured, e.g. `['Mod+Z']`. */
  readonly hotkeys: readonly string[];
  /** The hotkeys formatted for the platform, e.g. `['⌘ Z']` on macOS. */
  readonly labels: readonly string[];
};

// The defaults follow the platform's own text fields. A part of the math,
// such as a numerator, plays the role of a word, and everything in the editor
// plays the role of the line (or document).
//
// Windows and Linux: Home and End move within the line, Ctrl+Home and
// Ctrl+End to the ends of the document, and Ctrl+Left and Ctrl+Right by a word.
// Moving by word (moveByRow*) keeps going into the previous or next part when
// pressed at the edge of one, where Home and End stop.
const WINDOWS_AND_LINUX_SHORTCUTS: ShortcutBindings = {
  moveToRowStart: ['Home'],
  moveToRowEnd: ['End'],
  moveByRowBackward: ['Control+ArrowLeft'],
  moveByRowForward: ['Control+ArrowRight'],
  moveToStart: ['Control+Home'],
  moveToEnd: ['Control+End'],
  exitRowForward: ['Tab'],
  exitRowBackward: ['Shift+Tab'],
  extendLeft: ['Shift+ArrowLeft'],
  extendRight: ['Shift+ArrowRight'],
  extendToRowStart: ['Shift+Home'],
  extendToRowEnd: ['Shift+End'],
  extendByRowBackward: ['Control+Shift+ArrowLeft'],
  extendByRowForward: ['Control+Shift+ArrowRight'],
  extendToStart: ['Control+Shift+Home'],
  extendToEnd: ['Control+Shift+End'],
  selectAll: ['Control+A'],
  undo: ['Control+Z'],
  redo: ['Control+Shift+Z', 'Control+Y'],
};

// macOS: Option+Left and Option+Right move by a word (moveByRow*), Cmd+Left and Cmd+Right
// to the ends of the line, Cmd+Up and Cmd+Down to the ends of the document,
// and Ctrl+A and Ctrl+E (from Emacs) to the ends of the line. Home, End and
// Ctrl+Home/End do nothing in a macOS text field, so they aren't bound, and
// Cmd+Y isn't redo on macOS.
const MAC_SHORTCUTS: ShortcutBindings = {
  moveToRowStart: [],
  moveToRowEnd: [],
  moveByRowBackward: ['Alt+ArrowLeft'],
  moveByRowForward: ['Alt+ArrowRight'],
  moveToStart: ['Meta+ArrowLeft', 'Meta+ArrowUp', 'Control+A'],
  moveToEnd: ['Meta+ArrowRight', 'Meta+ArrowDown', 'Control+E'],
  exitRowForward: ['Tab'],
  exitRowBackward: ['Shift+Tab'],
  extendLeft: ['Shift+ArrowLeft'],
  extendRight: ['Shift+ArrowRight'],
  extendToRowStart: [],
  extendToRowEnd: [],
  extendByRowBackward: ['Alt+Shift+ArrowLeft'],
  extendByRowForward: ['Alt+Shift+ArrowRight'],
  extendToStart: ['Meta+Shift+ArrowLeft', 'Meta+Shift+ArrowUp'],
  extendToEnd: ['Meta+Shift+ArrowRight', 'Meta+Shift+ArrowDown'],
  selectAll: ['Meta+A'],
  undo: ['Meta+Z'],
  redo: ['Meta+Shift+Z'],
};

/** Detects the platform from the browser, or `'linux'` on a server. */
const detectShortcutPlatform = (): ShortcutPlatform => detectPlatform();

/**
 * The shortcuts MathEditor uses on `platform` unless its `shortcuts` prop
 * changes them. They follow the platform's own text fields, so they differ
 * between macOS and Windows or Linux. `platform` is detected from the browser
 * when left out.
 */
export const getDefaultShortcuts = (
  platform: ShortcutPlatform = detectShortcutPlatform(),
): ShortcutBindings =>
  platform === 'mac' ? MAC_SHORTCUTS : WINDOWS_AND_LINUX_SHORTCUTS;

const DESCRIPTIONS: { readonly [Command in ShortcutCommand]: string } = {
  moveToRowStart: 'Move to the start of the current part',
  moveToRowEnd: 'Move to the end of the current part',
  moveByRowBackward:
    'Move to the start of the current part, or of the previous part',
  moveByRowForward: 'Move to the end of the current part, or of the next part',
  moveToStart: 'Move to the start',
  moveToEnd: 'Move to the end',
  exitRowForward: 'Move out of the current part, forward',
  exitRowBackward: 'Move out of the current part, backward',
  extendLeft: 'Extend the selection left',
  extendRight: 'Extend the selection right',
  extendToRowStart: 'Select to the start of the current part',
  extendToRowEnd: 'Select to the end of the current part',
  extendByRowBackward:
    'Select to the start of the current part, or of the previous part',
  extendByRowForward:
    'Select to the end of the current part, or of the next part',
  extendToStart: 'Select to the start',
  extendToEnd: 'Select to the end',
  selectAll: 'Select all',
  undo: 'Undo',
  redo: 'Redo',
};

/**
 * The editor action each command runs. Undo and redo aren't reducer actions:
 * MathEditor handles them with its undo history.
 */
const SHORTCUT_ACTIONS: {
  readonly [Command in Exclude<ShortcutCommand, 'undo' | 'redo'>]: Action;
} = {
  moveToRowStart: { type: 'MoveToStart', scope: 'row' },
  moveToRowEnd: { type: 'MoveToEnd', scope: 'row' },
  moveByRowBackward: { type: 'MoveByRow', direction: 'backward' },
  moveByRowForward: { type: 'MoveByRow', direction: 'forward' },
  moveToStart: { type: 'MoveToStart', scope: 'top' },
  moveToEnd: { type: 'MoveToEnd', scope: 'top' },
  exitRowForward: { type: 'ExitRow', direction: 'forward' },
  exitRowBackward: { type: 'ExitRow', direction: 'backward' },
  extendLeft: { type: 'ArrowLeft', extend: true },
  extendRight: { type: 'ArrowRight', extend: true },
  extendToRowStart: { type: 'MoveToStart', scope: 'row', extend: true },
  extendToRowEnd: { type: 'MoveToEnd', scope: 'row', extend: true },
  extendByRowBackward: {
    type: 'MoveByRow',
    direction: 'backward',
    extend: true,
  },
  extendByRowForward: { type: 'MoveByRow', direction: 'forward', extend: true },
  extendToStart: { type: 'MoveToStart', scope: 'top', extend: true },
  extendToEnd: { type: 'MoveToEnd', scope: 'top', extend: true },
  selectAll: { type: 'SelectAll' },
};

// The commands in the order the defaults list them.
const COMMANDS = Object.keys(
  WINDOWS_AND_LINUX_SHORTCUTS,
) as readonly ShortcutCommand[];

const toList = (
  value: string | readonly string[] | null | undefined,
  fallback: readonly string[],
): readonly string[] => {
  if (value === undefined) {
    return fallback;
  }
  if (value === null) {
    return [];
  }
  return typeof value === 'string' ? [value] : value;
};

/**
 * Applies a `shortcuts` prop to the defaults for `platform`: the hotkeys bound
 * to each command, with `[]` for a command that's turned off.
 */
const resolveShortcuts = (
  config: ShortcutsConfig | undefined,
  platform: ShortcutPlatform,
): ShortcutBindings => {
  const defaults = getDefaultShortcuts(platform);
  if (config === false) {
    return Object.fromEntries(
      COMMANDS.map((command) => [command, []]),
    ) as unknown as ShortcutBindings;
  }
  if (config === undefined) {
    return defaults;
  }
  return Object.fromEntries(
    COMMANDS.map((command) => [
      command,
      toList(config[command], defaults[command]),
    ]),
  ) as unknown as ShortcutBindings;
};

/**
 * Lists the shortcuts that are on for a `shortcuts` prop (the defaults when
 * it's left out), for a help screen or cheatsheet. Commands whose shortcut is
 * turned off are left out.
 *
 * `platform` picks the defaults (see `getDefaultShortcuts`) and sets what
 * `Mod` means and how hotkeys are shown. It's detected from the browser when
 * left out, which matches what MathEditor does.
 *
 * `Tab` and `Shift+Tab` only apply while the cursor is inside a part of the
 * math, such as a numerator, so they still move focus out of the editor
 * otherwise. They're listed either way.
 */
export const getShortcuts = (
  config?: ShortcutsConfig,
  options: { readonly platform?: ShortcutPlatform } = {},
): readonly Shortcut[] => {
  const platform = options.platform ?? detectShortcutPlatform();
  const bindings = resolveShortcuts(config, platform);
  return COMMANDS.filter((command) => bindings[command].length > 0).map(
    (command) => ({
      command,
      description: DESCRIPTIONS[command],
      hotkeys: bindings[command],
      labels: bindings[command].map((hotkey) =>
        formatForDisplay(hotkey as Hotkey, { platform }),
      ),
    }),
  );
};

/**
 * Whether `event` is one of the hotkeys in `bindings` for a command that
 * `isEnabled` allows. MathEditor's own key handler uses this to leave those
 * keys to the shortcut handlers.
 */
const isShortcutEvent = (
  event: KeyboardEvent,
  bindings: ShortcutBindings,
  isEnabled: (command: ShortcutCommand) => boolean,
  platform: ShortcutPlatform,
): boolean =>
  COMMANDS.some(
    (command) =>
      isEnabled(command) &&
      bindings[command].some((hotkey) =>
        matchesKeyboardEvent(
          event,
          parseHotkey(hotkey as HotkeyChord, platform),
          platform,
        ),
      ),
  );

/**
 * Registers the shortcuts in `bindings` on `target`, the editor's hidden
 * input, so they only fire while it has focus. Each one calls `run` with its
 * command. A command that `isEnabled` rejects lets its key through, e.g. so
 * `Tab` moves focus when there's no part to leave.
 */
const useShortcuts = (
  target: RefObject<HTMLElement | null>,
  bindings: ShortcutBindings,
  isEnabled: (command: ShortcutCommand) => boolean,
  run: (command: ShortcutCommand) => void,
  platform: ShortcutPlatform,
): void => {
  const definitions: UseHotkeyDefinition[] = [];
  for (const command of COMMANDS) {
    const enabled = isEnabled(command);
    for (const hotkey of bindings[command]) {
      definitions.push({
        hotkey: hotkey as Hotkey,
        callback: () => run(command),
        options: { enabled, meta: { name: DESCRIPTIONS[command] } },
      });
    }
  }
  useHotkeys(definitions, {
    target,
    platform,
    // The target is the input itself, which uses typing keys, so don't skip
    // them the way TanStack Hotkeys does for inputs inside a target.
    ignoreInputs: false,
    preventDefault: true,
    stopPropagation: true,
    // Two editors on a page each register the same hotkeys on their own input.
    conflictBehavior: 'allow',
  });
};

const reducer = getReducer(macros);

/**
 * Runs a shortcut's command against an undo history: undo, redo, or the
 * command's editor action, recorded with HistoryUtils.push. Returns `history`
 * itself when nothing changes, such as undo with nothing to undo or Tab at the
 * top level.
 */
const applyShortcut = (history: History, command: ShortcutCommand): History => {
  if (command === 'undo') {
    return HistoryUtils.undo(history);
  }
  if (command === 'redo') {
    return HistoryUtils.redo(history);
  }
  return HistoryUtils.push(
    history,
    reducer(history.present, SHORTCUT_ACTIONS[command]),
  );
};

/**
 * Sets up MathEditor's keyboard shortcuts: detects the platform, applies the
 * `shortcuts` prop (`config`) to the platform's defaults and registers the
 * hotkeys on `target`, the editor's hidden input.
 *
 * Each shortcut updates the editor's undo history with `setHistory`: undo,
 * redo, or its command's action as a new step. Like typing, every shortcut that
 * changes the history calls `onChange`, even when only the cursor moves.
 *
 * Tab and Shift+Tab only move out of a part, such as a numerator, when the
 * cursor is inside one. Otherwise they're left alone, so they move focus out of
 * the editor.
 *
 * Returns a function that says whether a keydown event is one of the active
 * shortcuts. MathEditor's own key handler uses it to leave those keys to the
 * shortcut handlers.
 */
export const useEditorShortcuts = ({
  target,
  config,
  history,
  setHistory,
  onChange,
}: {
  readonly target: RefObject<HTMLElement | null>;
  readonly config: ShortcutsConfig | undefined;
  readonly history: History;
  readonly setHistory: (history: History) => void;
  readonly onChange: ((state: State) => unknown) | undefined;
}): ((event: KeyboardEvent) => boolean) => {
  const platform = useMemo(detectShortcutPlatform, []);
  const bindings = useMemo(
    () => resolveShortcuts(config, platform),
    [config, platform],
  );
  const canExitRow = history.present.selection.focus.path.length > 0;
  const isEnabled = useCallback(
    (command: ShortcutCommand): boolean =>
      (command !== 'exitRowForward' && command !== 'exitRowBackward') ||
      canExitRow,
    [canExitRow],
  );
  const run = (command: ShortcutCommand): void => {
    const newHistory = applyShortcut(history, command);
    if (newHistory === history) {
      return;
    }
    setHistory(newHistory);
    onChange?.(newHistory.present);
  };

  useShortcuts(target, bindings, isEnabled, run, platform);

  return useCallback(
    (event: KeyboardEvent): boolean =>
      isShortcutEvent(event, bindings, isEnabled, platform),
    [bindings, isEnabled, platform],
  );
};
