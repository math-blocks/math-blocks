import * as React from 'react';

import type { StepView } from './solution-lines';

/**
 * How a step was made active: by hovering over or tapping its line, by
 * focusing its note from the keyboard, or by being the step that the Step
 * by step view is on.
 */
export type ActivationSource = 'pointer' | 'focus' | 'reveal';

/**
 * The step whose line is hovered over, tapped or focused. Its line and the
 * line before it show the colours that link the parts that change, so the
 * rest of the solution stays calm. A hovered or tapped step wins over a
 * focused one, which wins over the Step by step view's current step, and
 * moving off one shows the next again.
 */
export type ActiveStep = {
  readonly active: StepView | null;
  // Whether the active step shows its start as a recalled line, so that
  // the line above it isn't its start.
  readonly recalls: boolean;
  readonly activate: (
    view: StepView,
    recalls: boolean,
    source: ActivationSource,
  ) => void;
  readonly deactivate: (view: StepView, source: ActivationSource) => void;
  // Clears a source's step, whichever it is, e.g. a tapped step when the
  // Step by step view moves on.
  readonly clear: (source: ActivationSource) => void;
};

export const ActiveStepContext = React.createContext<ActiveStep>({
  active: null,
  recalls: false,
  activate: () => {},
  deactivate: () => {},
  clear: () => {},
});

// Hovering shows a step's colours while the pointer is over it. A tap, which
// has no hover, shows them until another step is tapped.
export const activationHandlers = (
  view: StepView,
  recalls: boolean,
  { activate, deactivate }: ActiveStep,
): React.HTMLAttributes<HTMLElement> => ({
  onPointerEnter: (event) => {
    if (event.pointerType !== 'touch') {
      activate(view, recalls, 'pointer');
    }
  },
  onPointerLeave: (event) => {
    if (event.pointerType !== 'touch') {
      deactivate(view, 'pointer');
    }
  },
  onClick: () => activate(view, recalls, 'pointer'),
});

/**
 * Handlers for a step's note, which shows the step's colours while it's
 * focused from the keyboard. Clicking the note, or the button in it, focuses
 * it too, but a click is already a hover or a tap, so focus mustn't keep the
 * colours on once the pointer moves off.
 */
export const useNoteActivation = (
  view: StepView,
  recalls: boolean,
  { activate, deactivate }: ActiveStep,
): React.HTMLAttributes<HTMLElement> => {
  // Whether a pointer is pressed on the note. A browser focuses what's
  // clicked between pointerdown and pointerup. The pointer can be released
  // off the note, so the release is heard on the window.
  const pressed = React.useRef(false);
  return {
    onPointerDown: () => {
      pressed.current = true;
      const release = (): void => {
        pressed.current = false;
        window.removeEventListener('pointerup', release, true);
        window.removeEventListener('pointercancel', release, true);
      };
      window.addEventListener('pointerup', release, true);
      window.addEventListener('pointercancel', release, true);
    },
    onFocus: () => {
      if (!pressed.current) {
        activate(view, recalls, 'focus');
      }
    },
    onBlur: () => deactivate(view, 'focus'),
  };
};

/**
 * The active step's state for a solution: the step hovered over or tapped,
 * the step whose note is focused, and the Step by step view's current step,
 * kept apart so that each can be cleared without losing the others.
 */
export const useActiveStep = (): ActiveStep => {
  const [slots, setSlots] = React.useState<
    Partial<
      Record<
        ActivationSource,
        { readonly view: StepView; readonly recalls: boolean }
      >
    >
  >({});
  const activate = React.useCallback<ActiveStep['activate']>(
    (view, recalls, source) =>
      setSlots((current) => ({ ...current, [source]: { view, recalls } })),
    [],
  );
  const deactivate = React.useCallback<ActiveStep['deactivate']>(
    (view, source) =>
      setSlots((current) =>
        current[source]?.view === view
          ? { ...current, [source]: undefined }
          : current,
      ),
    [],
  );
  const clear = React.useCallback<ActiveStep['clear']>(
    (source) =>
      setSlots((current) =>
        current[source] ? { ...current, [source]: undefined } : current,
      ),
    [],
  );
  return React.useMemo<ActiveStep>(() => {
    const slot = slots.pointer ?? slots.focus ?? slots.reveal;
    return {
      active: slot?.view ?? null,
      recalls: slot?.recalls ?? false,
      activate,
      deactivate,
      clear,
    };
  }, [slots, activate, deactivate, clear]);
};
