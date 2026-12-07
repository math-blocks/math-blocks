import * as React from 'react';
import cx from 'classnames';

import * as Editor from '@math-blocks/editor';
import * as Typesetter from '@math-blocks/typesetter';
import { macros } from '@math-blocks/tex';

import { useFontData } from './font-data-context';
import { useFontSettings } from './font-settings';
import type { CssFontSettings } from './font-settings';
import { useMissingGlyphs } from './use-missing-glyphs';
import styles from './editor.module.css';
import SceneRenderer, { getSceneOffset } from './scene-renderer';
import type { EmptyRowPlaceholders } from './scene-renderer';
import { getCursorMargin, getScrollLeftToShow } from './scroll-to-cursor';
import useEventListener from './use-event-listener';
import { useEditorShortcuts } from './shortcuts';
import type { ShortcutsConfig } from './shortcuts';
import {
  clampToScene,
  isButtonReleased,
  useMouseSelection,
} from './use-mouse-selection';
import {
  rowFromClipboard,
  selectionToClipboard,
  writeToClipboard,
} from './clipboard';
import { createEditorHandle } from './editor-handle';
import { registerEditor } from './focused-editor';
import type { MathEditorHandle } from './editor-handle';
import { useSelectionColor } from './native-selection';
import { useFrameMouseDown } from './editor-frame';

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
  // Where to draw a variable font, by axis tag, e.g. `{ wght: 600 }`. Axes it
  // leaves out take their values from CSS `font-variation-settings` where
  // the editor is, if `cssFontSettings` says to read it, and then from the
  // font (its Regular instance). Static fonts and unknown axes ignore it.
  // Changing it keeps the cursor, the selection and the undo history.
  readonly fontVariations?: Readonly<Record<string, number>>;
  // Whether to also take font settings from CSS, and whether to watch it for
  // changes (see `CssFontSettings`). Defaults to `'off'`: only the props.
  readonly cssFontSettings?: CssFontSettings;
  readonly inline?: boolean;
  // How to typeset the math. Defaults to `RenderMode.Dynamic`, which makes
  // every row at least as tall and deep as the cursor, so that typing a letter
  // with an ascender or a descender doesn't change the size of the math.
  // `RenderMode.Static` makes each row only as tall and deep as its contents,
  // as `MathRenderer` does by default.
  readonly renderMode?: Typesetter.RenderMode;
  // How to draw empty rows, such as an empty numerator, subscript or matrix
  // cell, so that the user can see where they are (see EmptyRowPlaceholders).
  // Defaults to 'solid'. The editor's top-level row never gets a
  // placeholder; MathInput shows placeholder text when the editor is empty.
  // A read-only editor draws its placeholders but never as active.
  readonly emptyRowPlaceholders?: EmptyRowPlaceholders;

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
  // The color to draw every cancel strike in, e.g. one that stands out from
  // the math so that the math stays easy to read. By default, a strike is
  // drawn in the color of the math it crosses when all of it has the same
  // color, and in the text color otherwise.
  readonly cancelColor?: string;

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

  // ARIA attributes for the editor's `role="textbox"` element. Use
  // `aria-label`, or `aria-labelledby` with the id of a visible label, to name
  // the textbox, and `aria-describedby` to point at help or error text.
  readonly 'aria-label'?: string;
  readonly 'aria-labelledby'?: string;
  readonly 'aria-describedby'?: string;
  // The hint shown while the editor is empty, as text. Screen readers read it
  // when the row is empty. MathInput sets it from its `placeholder`.
  readonly 'aria-placeholder'?: string;
  readonly 'aria-invalid'?: boolean;
  readonly 'aria-disabled'?: boolean;

  // An element around the editor that frames it, such as a box with padding.
  // A mouse down on the frame outside the math focuses the editor with the
  // cursor at the nearer end of the math, as a click beside the text in a text
  // input does, and dragging from there into the math selects. A read-only
  // editor leaves it alone. Optional: most apps should use MathInput, which
  // passes its box. Only an app that draws its own frame needs this.
  readonly frameRef?: React.RefObject<HTMLElement | null>;
};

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
    case 'Shift':
      return { type: 'StartSelecting' };
    default: {
      // Any other character, including \ and space, is typed the way
      // MathEditorHandle.insert inserts it: brackets pair up, '-' becomes a
      // minus sign, '*' a centered dot, and \ and space start and finish a
      // command.
      if (key.length === 1 && key.charCodeAt(0) >= 32) {
        return Editor.charToAction(key);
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
  const [active, setActive] = useState<boolean>(false);

  const fontData = useFontData('MathEditor');
  const recordMissingGlyph = useMissingGlyphs(props.onMissingGlyph);
  const fontSettings = useFontSettings(
    props.fontVariations,
    props.cssFontSettings ?? 'off',
    [fontData, props.fontSize],
  );
  const refreshFontSettings = fontSettings.refresh;

  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  // The <div> around the SVG, which scrolls the math sideways.
  const scrollerRef = useRef<HTMLDivElement>(null);

  // Every change goes through this handle: typing, shortcuts, the mouse and
  // apps, through the ref (editor-handle.ts has the methods). So each change
  // is applied to the latest state, recorded in the undo history and passed to
  // onChange the same way. It reads the latest props through propsRef, so it
  // never changes.
  const propsRef = useRef(props);
  propsRef.current = props;
  const handle = useMemo(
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
        refresh: refreshFontSettings,
      }),
    [refreshFontSettings],
  );
  React.useImperativeHandle(ref, () => handle, [handle]);

  // Lets getFocusedEditor find this editor's handle while it has focus, so
  // MathKeypad can type into it without a ref.
  React.useEffect(() => {
    const container = containerRef.current;
    const getHandle = (): MathEditorHandle | null =>
      propsRef.current.readonly ? null : handle;
    return container ? registerEditor(container, getHandle) : undefined;
  }, [handle]);

  // Keyboard shortcuts. shortcuts.ts holds the bindings, and each one runs a
  // command through the handle.
  const isShortcut = useEditorShortcuts({
    target: inputRef,
    config: props.readonly ? false : props.shortcuts,
    state,
    run: handle.run,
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
          props.onSubmit(handle.getState());
        }

        // The handle calls onChange whenever the state changes, even when
        // only the cursor moves. The content is the same, but how it's
        // represented in memory isn't, and an app that highlights mistakes
        // needs the latest version.
        if (action) {
          handle.apply(action);
        }

        // Keep the page from also handling a key the editor used, e.g. a
        // '/' shortcut that would move focus to a search box.
        e.stopPropagation();
      }
    },
    [props, active, isShortcut, handle],
  );

  const handleKeyUp = useCallback(
    (e: KeyboardEvent): void => {
      if (active && !props.readonly) {
        const action = keyupToAction(e.key);
        if (action) {
          handle.apply(action);
        }
      }
    },
    [props, active, handle],
  );

  useEventListener('keydown', handleKeydown);
  useEventListener('keyup', handleKeyUp);

  const mouseSelection = useMouseSelection({
    svgRef,
    getScene: () => scene,
    dispatch: handle.apply,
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

  const {
    className,
    style = {},
    fontSize = 64,
    showHitboxes,
    inline,
    emptyRowPlaceholders = 'solid',
  } = props;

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
    handle.apply({ type: 'Backspace' });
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
    handle.apply({ type: 'InsertRow', row });
  };

  const context: Typesetter.Context = {
    fontData: fontData,
    fontVariations: fontSettings.fontVariations,
    baseFontSize: fontSize,
    mathStyle: inline
      ? Typesetter.MathStyle.Text
      : Typesetter.MathStyle.Display,
    cramped: false,
    renderMode: props.renderMode ?? Typesetter.RenderMode.Dynamic,
    radicalDegreeAlgorithm: props.radicalDegreeAlgorithm,
    glyphStrokeWidth: props.glyphStrokeWidth,
    selection: state.selection,
    emptyRowPlaceholders: emptyRowPlaceholders !== 'none',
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
    // A read-only editor's rows can't be filled in, so none is shown as the
    // one to fill in next.
    showActivePlaceholder: active && !props.readonly,
    selectionColor: props.selectionColor ?? pageSelectionColor,
    cancelColor: props.cancelColor,
  };

  const scene = Typesetter.typeset(state.row, context, options);

  // While the mouse button is down after a mouse down on the math, follow the
  // mouse on the whole page, not only over the editor. A move outside the
  // editor extends the selection to the nearest edge of the math, and letting
  // go anywhere ends the drag. Otherwise a mouse up outside the editor would
  // be missed, and the selection would keep following the mouse once it came
  // back over the editor. The handlers read the latest scene and selection
  // handlers through refs, so they're added once per drag.
  const latestMouse = useRef(mouseSelection);
  latestMouse.current = mouseSelection;
  const latestScene = useRef(scene);
  latestScene.current = scene;
  useEffect(() => {
    if (!mouseSelection.mouseDown) {
      return;
    }
    const onMove = (e: MouseEvent): void => {
      if (isButtonReleased(e)) {
        latestMouse.current.onMouseUp();
        return;
      }
      const svg = svgRef.current;
      if (svg) {
        latestMouse.current.onMouseMove(
          clampToScene(svg, latestScene.current, e),
        );
      }
    };
    const onUp = (): void => latestMouse.current.onMouseUp();
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [mouseSelection.mouseDown]);

  // A mouse down on the frame around the editor (the frameRef prop), outside
  // the math, focuses the editor with the cursor at the nearer end of the math
  // and starts a drag from there, so that dragging into the math selects.
  useFrameMouseDown(props.frameRef, containerRef, (e) => {
    const container = containerRef.current;
    if (propsRef.current.readonly || !container) {
      return;
    }
    // Keeps focus on the input rather than letting it go to the page.
    e.preventDefault();
    inputRef.current?.focus();
    setActive(true);
    const { left } = container.getBoundingClientRect();
    handle.run(e.clientX < left ? 'moveToStart' : 'moveToEnd');
    latestMouse.current.startDrag();
  });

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
      // Screen readers can activate the editor with a click and no press.
      onClick={() => inputRef.current?.focus()}
      onMouseDown={(e) => {
        // Keep the press from moving focus, which would blur the input, and
        // focus the input here rather than on click. A drag that ends outside
        // the editor fires no click on it, and neither does a press that
        // collapses the selection, taking away the highlight under the
        // pointer.
        e.preventDefault();
        inputRef.current?.focus();
        setActive(true);
        // Only the main button selects. A right-click keeps the selection,
        // so that Copy in the context menu copies it, and the focus stays on
        // the input, which handles the copy.
        if (e.button !== 0) {
          return;
        }
        // The editor can be wider or taller than its math, e.g. when a grid
        // or flex layout stretches it. A mouse down in that space puts the
        // cursor at the nearest point of the math, as moves during a drag
        // do, so that a drag from past the end of the math selects from its
        // end.
        const svg = svgRef.current;
        mouseSelection.onMouseDown(
          svg ? clampToScene(svg, scene, e) : e,
          e.shiftKey,
        );
      }}
      // A double click selects all of the math, as it does in a
      // MathRenderer, so it can be copied or typed over without dragging
      // across all of it. Its two mouse downs have already put the cursor
      // where it was clicked. A read-only editor selects too, for copying.
      onDoubleClick={(e) => {
        if (e.button !== 0) {
          return;
        }
        handle.run('selectAll');
      }}
      className={cx(classNames)}
      style={style}
      role="textbox"
      aria-label={props['aria-label']}
      aria-labelledby={props['aria-labelledby']}
      aria-describedby={props['aria-describedby']}
      aria-placeholder={props['aria-placeholder']}
      aria-invalid={props['aria-invalid'] || undefined}
      aria-disabled={props['aria-disabled'] || undefined}
      aria-readonly={props.readonly || undefined}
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
        <SceneRenderer
          scene={scene}
          ref={svgRef}
          showHitboxes={showHitboxes}
          placeholders={
            emptyRowPlaceholders === 'none' ? undefined : emptyRowPlaceholders
          }
        />
      </div>
      {fontSettings.probe}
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
