import * as React from 'react';
import cx from 'classnames';

import * as Editor from '@math-blocks/editor';
import * as Typesetter from '@math-blocks/typesetter';
import { macros } from '@math-blocks/tex';

import { useFontData } from './font-data-context';
import { useMissingGlyphs } from './use-missing-glyphs';
import styles from './editor.module.css';
import SceneRenderer, { getSceneOffset } from './scene-renderer';
import { getCursorMargin, getScrollLeftToShow } from './scroll-to-cursor';
import useEventListener from './use-event-listener';
import { useEditorShortcuts } from './shortcuts';
import type { ShortcutsConfig } from './shortcuts';
import { useMouseSelection } from './use-mouse-selection';
import {
  rowFromClipboard,
  selectionToClipboard,
  writeToClipboard,
} from './clipboard';
import { createEditorHandle } from './editor-handle';
import type { MathEditorHandle } from './editor-handle';
import { useSelectionColor } from './native-selection';

import type { EditingEvent } from './math-keypad';

const { useEffect, useLayoutEffect, useState, useRef, useCallback, useMemo } =
  React;

/**
 * The cursor's box, in pixels in the viewport, like the result of
 * `getBoundingClientRect()`. For a selection, it's a cursor-sized box at the
 * selection's focus, the end that moves when the selection is extended.
 */
export type CursorRect = {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly width: number;
  readonly height: number;
};

type Props = {
  // The initial value for the editor
  // consider renaming to `content` or something like that
  readonly row: Editor.types.CharRow;
  // TODO: add a `selection` prop
  // consider grouping row/content and selection together into
  // an `Editor` type.
  readonly readonly: boolean;
  readonly fontSize?: number;
  readonly radicalDegreeAlgorithm?: Typesetter.RadicalDegreeAlgorithm;
  // The width of a stroke drawn around each glyph's outline in its own colour,
  // as a fraction of the em, to make thin fonts such as Latin Modern Math look
  // bolder. The layout makes room for the stroke and thickens rules to match.
  // Defaults to 0, no stroke.
  readonly glyphStrokeWidth?: number;
  readonly inline?: boolean;

  readonly onSubmit?: (state: Editor.State) => unknown;
  readonly onChange?: (state: Editor.State) => unknown;

  // Style
  readonly style?: React.CSSProperties;
  readonly className?: string;
  // The color to highlight a selection with. By default, it's the page's
  // ::selection background, where the page sets one (e.g. with
  // `.my-editor ::selection`), so that it matches selected text and text in
  // inputs, and the system's Highlight color otherwise.
  readonly selectionColor?: string;

  // Renders bounding boxes around each group and glyph.
  readonly showHitboxes?: boolean;

  // Called, after rendering, for each character the font can't draw (for
  // example because its glyph group isn't loaded), which is drawn as a
  // placeholder instead. `group` is set when the character's glyph group isn't
  // loaded. It's called again only when the set of missing characters changes.
  readonly onMissingGlyph?: (char: string, group: string | undefined) => void;

  // Called after rendering when the cursor has moved, or when the state has
  // changed, with the cursor's box in the viewport (see CursorRect), e.g. to
  // show something beside the cursor. It's called after the editor has
  // scrolled to the cursor. It isn't called when the page scrolls, which
  // moves the box too.
  readonly onCursorMove?: (rect: CursorRect) => void;

  // Keyboard shortcuts, such as Mod+Z to undo. They only fire while the editor
  // has focus. Pass `false` to turn them all off, or an object to rebind or
  // turn off (with `null`) some of them, e.g. `{redo: 'Mod+Y', selectAll:
  // null}`. Use `getShortcuts` with the same value to list the active ones.
  readonly shortcuts?: ShortcutsConfig;
};

const reducer = Editor.getReducer(macros);
const operators = Object.keys(macros).filter((key) => key === macros[key]);

const keydownToAction = (e: KeyboardEvent): Editor.Action | null => {
  const { key } = e;
  // Don't type the letter of a shortcut such as Ctrl+C or Cmd+R. Alt is left
  // out of this check because it's used to type characters:
  // - On macOS, Option (Alt) types special characters, such as Option+P for
  //   π and Option+= for ≠. The event's `key` is that character.
  // - On Windows, Alt codes compose characters, such as Alt+0177 for ±.
  // - AltGr, which types characters such as '{' on some layouts, sets both
  //   ctrlKey and altKey on Windows. So Ctrl only blocks a key when Alt isn't
  //   also held.
  if (key.length === 1 && (e.metaKey || (e.ctrlKey && !e.altKey))) {
    return null;
  }
  // An arrow key with Alt, Ctrl or Cmd held is either a shortcut, which
  // useShortcuts handles, or not one of the editor's, such as Alt+Left (the
  // browser's Back) on Windows. Don't move the cursor one step for it.
  if (key.startsWith('Arrow') && (e.altKey || e.ctrlKey || e.metaKey)) {
    return null;
  }
  switch (key) {
    case '(':
    case ')':
    case '[':
    case ']':
    case '{':
    case '}':
    case '|':
      return { type: 'Parens', char: key };
    case 'ArrowLeft':
      return { type: 'ArrowLeft' };
    case 'ArrowRight':
      return { type: 'ArrowRight' };
    case 'ArrowUp':
      return { type: 'ArrowUp' };
    case 'ArrowDown':
      return { type: 'ArrowDown' };
    case 'Backspace':
      return { type: 'Backspace' };
    case '_':
      return { type: 'Subscript' };
    case '^':
      return { type: 'Superscript' };
    case '/':
      return { type: 'Fraction' };
    case '\u221A':
      return { type: 'Root' };
    case '*':
      return { type: 'InsertChar', char: '\u00B7' };
    case '-':
      return { type: 'InsertChar', char: '\u2212' };
    case 'Shift':
      return { type: 'StartSelecting' };
    case '\\':
      return { type: 'Backslash' };
    case ' ':
      return { type: 'Space' };
    default: {
      if (key.length === 1 && key.charCodeAt(0) > 32) {
        return { type: 'InsertChar', char: key };
      }
    }
  }
  return null;
};

const keyupToAction = (key: string): Editor.Action | null => {
  switch (key) {
    case 'Shift':
      return { type: 'StopSelecting' };
    default:
      return null;
  }
};

// The editor is never wider than its container (counting its border and
// padding). Up to that width, or a max-width set in `style` or `className`,
// it grows to fit its math. Past it, the math scrolls sideways inside the
// editor, and after each change, and when the editor's width changes, the
// editor scrolls just enough to keep the cursor, or the moving end of a
// selection, in view. The math can also be scrolled with a trackpad, Shift +
// mouse wheel, a scrollbar or a swipe, without moving the cursor.
//
// TODO: expose other settings such as display style as props
// TODO: add an onBlur prop
const MathEditorWithRef = (
  props: Props,
  ref: React.ForwardedRef<MathEditorHandle>,
): React.ReactElement => {
  const memoizedState: Editor.State = useMemo(() => {
    return {
      selecting: false,
      selection: Editor.SelectionUtils.makeSelection([], 0),
      row: props.row,
    };
  }, [props.row]);

  const [history, setHistory] = useState<Editor.History>(() =>
    Editor.HistoryUtils.create(memoizedState),
  );
  const state = history.present;
  // The latest history for the ref's handle, which can change it several times
  // before the next render.
  const historyRef = useRef(history);
  historyRef.current = history;
  // Records a new state. Content changes become undo steps, cursor and
  // selection changes don't (see HistoryUtils.push).
  const setState = useCallback((newState: Editor.State): void => {
    setHistory((history) => Editor.HistoryUtils.push(history, newState));
  }, []);
  const [active, setActive] = useState<boolean>(false);

  const fontData = useFontData('MathEditor');
  const recordMissingGlyph = useMissingGlyphs(props.onMissingGlyph);

  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  // The <div> around the SVG, which scrolls the math sideways.
  const scrollerRef = useRef<HTMLDivElement>(null);

  // Lets apps drive the editor through its ref. editor-handle.ts has the
  // methods. It reads the latest props through propsRef, so it never changes.
  const propsRef = useRef(props);
  propsRef.current = props;
  React.useImperativeHandle(
    ref,
    () =>
      createEditorHandle({
        getHistory: () => historyRef.current,
        setHistory: (newHistory) => {
          historyRef.current = newHistory;
          setHistory(newHistory);
        },
        onChange: (newState) => propsRef.current.onChange?.(newState),
        focus: () => inputRef.current?.focus(),
        blur: () => inputRef.current?.blur(),
      }),
    [],
  );

  // Keyboard shortcuts. shortcuts.ts holds the bindings and what each one does.
  const isShortcut = useEditorShortcuts({
    target: inputRef,
    config: props.readonly ? false : props.shortcuts,
    history,
    setHistory,
    onChange: props.onChange,
  });

  const handleKeydown = useCallback(
    (e: KeyboardEvent): void => {
      if (active && !props.readonly) {
        // Leave shortcuts to the handlers useShortcuts registers on the
        // input. Stopping the event here, in the capture phase on window,
        // would keep it from reaching them.
        if (isShortcut(e)) {
          return;
        }

        const action = keydownToAction(e);

        if (e.key === 'Enter' && props.onSubmit) {
          props.onSubmit(state);
        }

        if (action) {
          const newState = reducer(state, action);
          setState(newState);

          // We always call on change even when the user is moving the
          // cursor.  The underlying content doesn't change, but how
          // it's represented in memory is.  If we don't do this, when
          // the tutor tries to highlight mistakes it will be doing so
          // with a stale value.
          if (props.onChange) {
            props.onChange(newState);
          }
        }

        // Keep the page from also handling a key the editor used, e.g. a
        // '/' shortcut that would move focus to a search box.
        e.stopPropagation();
      }
    },
    [state, props, active, isShortcut, setState],
  );

  const handleKeyUp = useCallback(
    (e: KeyboardEvent): void => {
      if (active && !props.readonly) {
        const action = keyupToAction(e.key);
        if (action) {
          setState(reducer(state, action));
        }
      }
    },
    [props, state, active, setState],
  );

  useEventListener('keydown', handleKeydown);
  useEventListener('keyup', handleKeyUp);

  type FormattingEvent =
    | {
        type: 'color';
        value: string;
      }
    | {
        type: 'cancel';
      }
    | {
        type: 'uncancel';
      };

  const handleFormatting = useCallback(
    (e: CustomEvent<FormattingEvent>): void => {
      if (!active || props.readonly) {
        return;
      }
      const { detail } = e;
      if (detail.type === 'color') {
        const newState = reducer(state, {
          type: 'Color',
          color: detail.value,
        });
        setState(newState);
      } else if (detail.type === 'cancel') {
        const newState = reducer(state, { type: 'Cancel' });
        setState(newState);
      } else if (detail.type === 'uncancel') {
        const newState = reducer(state, { type: 'Uncancel' });
        setState(newState);
      }
    },
    [state, active, props.readonly, setState],
  ) as EventListener;

  // TODO: don't add event listener to window otherwise this event will
  // affect multiple MathEditor instances
  useEffect(
    () => {
      // Add event listener
      window.addEventListener('formatting', handleFormatting);

      // Remove event listener on cleanup
      return () => {
        window.removeEventListener('formatting', handleFormatting);
      };
    },
    [handleFormatting], // Re-run if the handler changes
  );

  const handleEditing = useCallback(
    ({ detail }: CustomEvent<EditingEvent>): void => {
      if (!active || props.readonly) {
        return;
      }
      const newState = reducer(state, detail);
      setState(newState);
    },
    [state, active, props.readonly, setState],
  ) as EventListener;

  // TODO: don't add event listener to window otherwise this event will
  // affect multiple MathEditor instances
  useEffect(
    () => {
      // Add event listener
      window.addEventListener('editing', handleEditing);

      // Remove event listener on cleanup
      return () => {
        window.removeEventListener('editing', handleEditing);
      };
    },
    [handleEditing], // Re-run if the handler changes
  );

  const mouseSelection = useMouseSelection({
    svgRef,
    getScene: () => scene,
    dispatch: (action) => setState(reducer(state, action)),
  });

  // We need to update the state.zipper when props.zipper changes otherwise
  // it looks like fast-refresh is broken.
  // A new row starts a new undo history.
  React.useEffect(() => {
    const newState = {
      selecting: false,
      selection: Editor.SelectionUtils.makeSelection([], 0),
      row: props.row,
    };
    historyRef.current = Editor.HistoryUtils.create(newState);
    setHistory(historyRef.current);
  }, [props.row]);

  const { className, style = {}, fontSize = 64, showHitboxes, inline } = props;

  // Copying puts the selection on the clipboard as TeX and as MathML, the way
  // MathRenderer does. The browser fires copy and cut on the focused element,
  // which is the hidden <input> while the editor is active. Returns whether
  // there was anything to copy.
  const copySelection = (
    e: React.ClipboardEvent<HTMLInputElement>,
  ): boolean => {
    const content = selectionToClipboard(
      state.row,
      state.selection,
      inline ? 'inline' : 'block',
    );
    if (!content || !writeToClipboard(e.nativeEvent, content)) {
      return false;
    }
    // Keep the page's own copy handlers, such as MathRenderer's for a text
    // selection elsewhere on the page, from replacing what's copied.
    e.stopPropagation();
    return true;
  };

  const handleCopy = (e: React.ClipboardEvent<HTMLInputElement>): void => {
    copySelection(e);
  };

  // Cutting copies the selection and then deletes it, as Backspace does, in
  // one undo step. A read-only editor can't be cut from, like a read-only
  // text field.
  const handleCut = (e: React.ClipboardEvent<HTMLInputElement>): void => {
    if (props.readonly || !copySelection(e)) {
      return;
    }
    const newState = reducer(state, { type: 'Backspace' });
    setState(newState);
    if (props.onChange) {
      props.onChange(newState);
    }
  };

  // Pasting reads the clipboard's text as TeX, e.g. math copied from a
  // MathRenderer or another editor, and puts it at the cursor or in place of
  // the selection, in one undo step. Text that isn't TeX the parser
  // understands changes nothing.
  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>): void => {
    // Nothing should land in the hidden <input>, which isn't shown.
    e.preventDefault();
    if (props.readonly) {
      return;
    }
    // The native event's clipboardData is null when there's no clipboard,
    // which React's types leave out.
    const data = e.nativeEvent.clipboardData;
    const row = data && rowFromClipboard(data.getData('text/plain'));
    if (!row || row.children.length === 0) {
      return;
    }
    const newState = reducer(state, { type: 'InsertRow', row });
    setState(newState);
    if (props.onChange) {
      props.onChange(newState);
    }
  };

  const context: Typesetter.Context = {
    fontData: fontData,
    baseFontSize: fontSize,
    mathStyle: inline
      ? Typesetter.MathStyle.Text
      : Typesetter.MathStyle.Display,
    cramped: false,
    renderMode: Typesetter.RenderMode.Dynamic,
    radicalDegreeAlgorithm: props.radicalDegreeAlgorithm,
    glyphStrokeWidth: props.glyphStrokeWidth,
    selection: state.selection,
    operators: operators,
    recordMissingGlyph,
  };

  // A selection is highlighted in the selectionColor prop if it's given, or
  // else the page's ::selection color, read when the selection starts.
  const pageSelectionColor = useSelectionColor(
    svgRef,
    props.selectionColor === undefined &&
      !Editor.SelectionUtils.isCollapsed(state.selection),
  );

  const options: Typesetter.Options = {
    showCursor: active,
    selectionColor: props.selectionColor ?? pageSelectionColor,
  };

  const scene = Typesetter.typeset(state.row, context, options);

  // The latest onCursorMove, so that passing a new function each render
  // doesn't count as a change that scrolls to the cursor.
  const onCursorMoveRef = useRef(props.onCursorMove);
  onCursorMoveRef.current = props.onCursorMove;

  // After any change to the state (typing, moving the cursor, selecting, a new
  // `row`, undo), or anything that moves the cursor, such as a new font size,
  // scroll just enough to show the cursor. This runs before the browser
  // paints, so the cursor never shows out of view. Re-renders that change
  // neither, such as focusing the editor, leave the scroll position alone, so
  // that it stays where the user scrolled it.
  const { cursor } = scene;
  const offset = getSceneOffset(scene);

  // Scrolls just enough to show the cursor, with a margin. It's rebuilt each
  // render so that it sees the latest cursor.
  const scrollToCursor = (): void => {
    const scroller = scrollerRef.current;
    if (!cursor || !scroller) {
      return;
    }
    // The SVG is the scroller's only content, so the cursor's position in the
    // SVG is its position in the scroller's content.
    const start = offset.x + cursor.x;
    const end = start + cursor.width;
    const { clientWidth } = scroller;
    const scrollLeft = getScrollLeftToShow(
      { scrollLeft: scroller.scrollLeft, clientWidth },
      start,
      end,
      getCursorMargin(fontSize, clientWidth),
    );
    if (scrollLeft !== scroller.scrollLeft) {
      scroller.scrollLeft = scrollLeft;
    }
  };
  const scrollToCursorRef = useRef(scrollToCursor);
  scrollToCursorRef.current = scrollToCursor;

  useLayoutEffect(() => {
    const svg = svgRef.current;
    if (!cursor || !svg) {
      return;
    }
    scrollToCursor();

    const onCursorMove = onCursorMoveRef.current;
    if (onCursorMove) {
      const bounds = svg.getBoundingClientRect();
      const left = bounds.left + offset.x + cursor.x;
      const top = bounds.top + offset.y + cursor.y;
      onCursorMove({
        left,
        top,
        right: left + cursor.width,
        bottom: top + cursor.height,
        width: cursor.width,
        height: cursor.height,
      });
    }
    // scene, offset and scrollToCursor are left out: they're new on every
    // render. The cursor's position stands in for them.
    // oxlint-disable-next-line react/exhaustive-deps
  }, [state, fontSize, cursor?.x, cursor?.y, cursor?.width, cursor?.height]);

  // When the editor gets narrower or wider, e.g. because the window was
  // resized, scroll to the cursor again so that it doesn't end up past an
  // edge. Changes to the height alone, such as a fraction making the math
  // taller, leave the scroll position alone.
  useEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller || typeof ResizeObserver === 'undefined') {
      return;
    }
    let width = scroller.clientWidth;
    const observer = new ResizeObserver(() => {
      if (scroller.clientWidth !== width) {
        width = scroller.clientWidth;
        scrollToCursorRef.current();
      }
    });
    observer.observe(scroller);
    return () => observer.disconnect();
  }, []);

  const classNames: Record<string, boolean> = {
    [styles.container]: true,
    [styles.focus]: active,
    [styles.scroll]: true,
  };

  if (className) {
    classNames[className] = true;
  }

  return (
    <div
      tabIndex={!props.readonly ? 0 : undefined}
      ref={containerRef}
      onClick={(e) => {
        inputRef?.current?.focus();
      }}
      onMouseDown={(e) => {
        e.preventDefault(); // prevent blurring the input
        setActive(true);
        mouseSelection.onMouseDown(e, e.shiftKey);
      }}
      onMouseMove={mouseSelection.onMouseMove}
      onMouseUp={(e) => {
        mouseSelection.onMouseUp();

        console.log(state.selection);
        console.log(Editor.SelectionUtils.getPathAndRange(state.selection));
      }}
      className={cx(classNames)}
      style={style}
      role="textbox"
    >
      <input
        ref={inputRef}
        type="text"
        style={{
          transform: 'scale(0)',
          width: 0,
          height: 0,
          margin: 0,
          padding: 0,
          border: 'none',
        }}
        onBlur={() => setActive(false)}
        onFocus={() => setActive(true)}
        onCopy={handleCopy}
        onCut={handleCut}
        onPaste={handlePaste}
        autoCapitalize="off"
        autoCorrect="off"
        autoComplete="off"
        spellCheck="false"
      />
      <div
        ref={scrollerRef}
        className={styles.scroller}
        // Browsers make a scroll container with nothing focusable inside it
        // focusable, so that it can be scrolled with the keyboard. An editable
        // editor is focusable itself and scrolls to the cursor, so keep this
        // out of the tab order. A read-only editor isn't, so it keeps it.
        tabIndex={props.readonly ? undefined : -1}
      >
        <SceneRenderer scene={scene} ref={svgRef} showHitboxes={showHitboxes} />
      </div>
    </div>
  );
};

/**
 * An editor for math. Pass a `ref` to get a `MathEditorHandle`, which drives
 * the editor from code: inserting, deleting, moving the cursor, selecting,
 * undoing and reading the state.
 */
export const MathEditor = React.forwardRef(MathEditorWithRef);
MathEditor.displayName = 'MathEditor';

export default MathEditor;
