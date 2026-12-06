import * as React from 'react';

import * as Tex from '@math-blocks/tex';
import { MathRenderer } from '@math-blocks/react';

import type { Example, ExampleGroup } from './examples';
import styles from './examples-menu.module.css';

export type ExamplesMenuHandle = {
  // Opens the menu with the current example, or else the first, focused, as
  // the button does.
  readonly open: () => void;
};

type Props = {
  readonly groups: readonly ExampleGroup[];
  // The example that's in the math field, which the menu checks.
  readonly current: Example | null;
  readonly onSelect: (example: Example) => void;
  readonly className?: string;
};

const Chevron = ({ open }: { readonly open: boolean }): React.ReactElement => (
  <svg
    width="15"
    height="15"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d={open ? 'm18 15-6-6-6 6' : 'm6 9 6 6 6-6'} />
  </svg>
);

const Check = (): React.ReactElement => (
  <svg
    className={styles.check}
    width="16"
    height="16"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.4"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M5 12l5 5L20 7" />
  </svg>
);

/**
 * The Examples button and the menu it opens: problems the solver can do,
 * grouped by what it does with them. It's a menu button as the ARIA
 * Authoring Practices describe one
 * (https://www.w3.org/WAI/ARIA/apg/patterns/menu-button/): the arrow keys,
 * Home and End move between the items, Enter, Space or a click picks one,
 * and Escape, Tab or a click outside closes the menu.
 */
const ExamplesMenuWithRef = (
  props: Props,
  ref: React.ForwardedRef<ExamplesMenuHandle>,
): React.ReactElement => {
  const { groups, current, onSelect } = props;
  const [open, setOpen] = React.useState(false);
  // The item to focus once the menu has rendered, by its index in `examples`.
  const [focusIndex, setFocusIndex] = React.useState(0);
  const menuId = React.useId();
  const rootRef = React.useRef<HTMLDivElement>(null);
  const buttonRef = React.useRef<HTMLButtonElement>(null);
  const itemRefs = React.useRef<(HTMLButtonElement | null)[]>([]);

  const examples = React.useMemo(
    () => groups.flatMap((group) => group.examples),
    [groups],
  );
  // Each example's row, for the menu to draw. They're only drawn, so they're
  // parsed once.
  const rows = React.useMemo(
    () => new Map(examples.map((example) => [example, Tex.parse(example.tex)])),
    [examples],
  );

  const openMenu = (index: number): void => {
    setFocusIndex(index);
    setOpen(true);
  };

  const close = (returnFocus: boolean): void => {
    setOpen(false);
    if (returnFocus) {
      buttonRef.current?.focus();
    }
  };

  React.useLayoutEffect(() => {
    if (open) {
      itemRefs.current[focusIndex]?.focus();
    }
  }, [open, focusIndex]);

  // A press anywhere outside the button and the menu closes the menu.
  React.useEffect(() => {
    if (!open) {
      return;
    }
    const handlePointerDown = (event: PointerEvent): void => {
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    return () => document.removeEventListener('pointerdown', handlePointerDown);
  }, [open]);

  const checkedIndex = current ? examples.indexOf(current) : -1;

  React.useImperativeHandle(ref, () => ({
    open: () => openMenu(Math.max(checkedIndex, 0)),
  }));

  const handleButtonKeyDown = (event: React.KeyboardEvent): void => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      openMenu(Math.max(checkedIndex, 0));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      openMenu(examples.length - 1);
    }
  };

  const select = (example: Example): void => {
    close(true);
    onSelect(example);
  };

  const handleMenuKeyDown = (event: React.KeyboardEvent): void => {
    const last = examples.length - 1;
    switch (event.key) {
      case 'ArrowDown':
        setFocusIndex((index) => (index === last ? 0 : index + 1));
        break;
      case 'ArrowUp':
        setFocusIndex((index) => (index === 0 ? last : index - 1));
        break;
      case 'Home':
        setFocusIndex(0);
        break;
      case 'End':
        setFocusIndex(last);
        break;
      case 'Escape':
        close(true);
        break;
      case 'Tab':
        // Tab moves on from the button, as it would if the menu were closed.
        close(false);
        return;
      default:
        return;
    }
    event.preventDefault();
  };

  let index = 0;
  return (
    <div
      ref={rootRef}
      className={[styles.root, props.className].filter(Boolean).join(' ')}
    >
      <button
        ref={buttonRef}
        type="button"
        className={styles.button}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() =>
          open ? close(false) : openMenu(Math.max(checkedIndex, 0))
        }
        onKeyDown={handleButtonKeyDown}
      >
        Examples
        <Chevron open={open} />
      </button>
      {open && (
        <div
          id={menuId}
          role="menu"
          aria-label="Examples"
          className={styles.menu}
          onKeyDown={handleMenuKeyDown}
        >
          {groups.map((group, groupIndex) => {
            const labelId = `${menuId}-group-${groupIndex}`;
            return (
              <div key={group.name} role="group" aria-labelledby={labelId}>
                <div id={labelId} role="presentation" className={styles.group}>
                  {group.name}
                </div>
                {group.examples.map((example) => {
                  const itemIndex = index++;
                  const checked = example === current;
                  return (
                    <button
                      key={example.tex}
                      ref={(el) => {
                        itemRefs.current[itemIndex] = el;
                      }}
                      type="button"
                      role="menuitemradio"
                      aria-checked={checked}
                      aria-label={
                        example.note
                          ? `${example.label}, ${example.note}`
                          : example.label
                      }
                      tabIndex={-1}
                      className={styles.item}
                      onClick={() => select(example)}
                      onMouseMove={() => {
                        if (itemIndex !== focusIndex) {
                          setFocusIndex(itemIndex);
                        }
                      }}
                    >
                      <span className={styles.math} aria-hidden="true">
                        <MathRenderer row={rows.get(example)!} fontSize={19} />
                      </span>
                      {(example.note || checked) && (
                        <span className={styles.end}>
                          {example.note && (
                            <span className={styles.note} aria-hidden="true">
                              {example.note}
                            </span>
                          )}
                          {checked && <Check />}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

const ExamplesMenu = React.forwardRef(ExamplesMenuWithRef);

export default ExamplesMenu;
