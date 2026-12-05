import * as React from 'react';

import type * as Editor from '@math-blocks/editor';

import { rowToClipboard } from './clipboard';

// The page's own text selection doesn't take in MathRenderer's math: the SVG
// has no text, and the hidden MathML for screen readers can't be selected (see
// editor-mathml.tsx). So that a text selection across the math behaves as if
// the math were text, this module
//
// - tells each renderer when a text selection covers any of its SVG, so that
//   it can highlight all of its math (`selectionchange`), and
// - puts each covered expression's TeX, in order, in place of the math when
//   the selection is copied (`copy`), the way KaTeX's copy-tex does. The HTML
//   gets each expression's MathML.
//
// Only the SVG counts. The hidden MathML isn't drawn and can't be selected
// with the mouse, so a selection that reaches it but not the SVG wasn't made
// on purpose. It leaves the math out of both the highlight and the copy.
//
// One pair of listeners on the document serves every renderer.

// The attribute that marks a renderer's elements, so that they can be found
// in a copy of the selected part of the page. It's only set while copying.
const MATH_ATTRIBUTE = 'data-math-blocks-copy';

type Entry = {
  // Whether the renderer takes part in text selections. One that doesn't is
  // left out of what's copied, as the browser would leave it out.
  readonly isEnabled: () => boolean;
  // The renderer's SVG, whose selection selects the math.
  readonly getSvg: () => Element | null;
  // The renderer's elements: its SVG, its hidden MathML and the element it
  // reads its font settings from.
  readonly getElements: () => readonly Element[];
  readonly getRow: () => Editor.types.CharRow;
  readonly getDisplay: () => 'block' | 'inline';
  // Called when the text selection changes. `covered` is whether it covers
  // any of the renderer's SVG.
  readonly onChange: (covered: boolean) => void;
};

const entries = new Map<string, Entry>();
let nextId = 0;

/** Whether there's a text selection that isn't empty. */
export const hasTextSelection = (): boolean => {
  const selection = document.getSelection();
  return !!selection && selection.rangeCount > 0 && !selection.isCollapsed;
};

/** Whether the text selection covers any part of the element. */
const covers = (element: Element | null): boolean => {
  const selection = document.getSelection();
  if (!element || !selection || !hasTextSelection()) {
    return false;
  }
  for (let i = 0; i < selection.rangeCount; i++) {
    if (selection.getRangeAt(i).intersectsNode(element)) {
      return true;
    }
  }
  return false;
};

const onSelectionChange = (): void => {
  for (const entry of entries.values()) {
    entry.onChange(entry.isEnabled() && covers(entry.getSvg()));
  }
};

// TeX in text is set off by dollar signs: one for inline math, two for
// display math.
const delimit = (tex: string, display: 'block' | 'inline'): string =>
  display === 'block' ? `$$${tex}$$` : `$${tex}$`;

/**
 * Replaces each renderer's SVG in a copy of part of the page with its TeX (for
 * text/plain) or its MathML (for text/html). The hidden MathML is removed, and
 * so are renderers that aren't selectable. Returns whether there were any
 * renderers.
 */
const replaceMath = (
  fragment: DocumentFragment,
  kind: 'text' | 'html',
): boolean => {
  let found = false;
  for (const element of Array.from(
    fragment.querySelectorAll(`[${MATH_ATTRIBUTE}]`),
  )) {
    const entry = entries.get(element.getAttribute(MATH_ATTRIBUTE) ?? '');
    found = true;
    if (!entry || !entry.isEnabled() || element.localName !== 'svg') {
      element.remove();
      continue;
    }
    const display = entry.getDisplay();
    const content = rowToClipboard(entry.getRow(), display);
    if (kind === 'text') {
      element.replaceWith(delimit(content.text, display));
    } else {
      const template = document.createElement('template');
      template.innerHTML = content.html;
      element.replaceWith(template.content);
    }
  }
  return found;
};

// Elements that start and end a line of text, by their usual display. A
// paragraph (and a heading) is set off by a blank line, the way the browser's
// own copy and innerText do it.
const BLOCKS = new Set([
  'address',
  'article',
  'aside',
  'blockquote',
  'dd',
  'details',
  'div',
  'dl',
  'dt',
  'fieldset',
  'figcaption',
  'figure',
  'footer',
  'form',
  'header',
  'hr',
  'li',
  'main',
  'nav',
  'ol',
  'pre',
  'section',
  'summary',
  'table',
  'tr',
  'ul',
]);
const PARAGRAPHS = new Set(['p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6']);
const SKIPPED = new Set(['script', 'style', 'template']);
// Elements whose whitespace is kept as it is.
const PREFORMATTED = new Set(['pre', 'textarea', 'listing', 'plaintext']);

/**
 * The text of a copy of part of the page, with line breaks where the browser
 * would put them: around blocks such as paragraphs and list items, and for
 * <br>. Table cells are separated by tabs. Whitespace collapses as it does on
 * the page, except inside <pre>. A fragment that isn't in the page
 * has no layout, so this goes by each element's usual display rather than
 * its computed style.
 */
export const toText = (fragment: DocumentFragment): string => {
  let text = '';
  // How many <pre>-like elements the walk is inside. Their whitespace is
  // kept; elsewhere it collapses, as the browser does when it lays text out.
  let preformatted = 0;
  // Drops spaces at the end of the text so far, e.g. before a line break.
  const trimEnd = (): void => {
    text = text.replace(/ +$/, '');
  };
  // Ends the text so far with at least `count` line breaks, unless there's
  // no text yet.
  const breakLine = (count: number): void => {
    if (count === 0) {
      return;
    }
    trimEnd();
    if (text === '') {
      return;
    }
    let existing = 0;
    while (existing < count && text[text.length - 1 - existing] === '\n') {
      existing++;
    }
    text += '\n'.repeat(count - existing);
  };
  const visit = (node: Node): void => {
    if (node.nodeType === Node.TEXT_NODE) {
      const data = (node as Text).data;
      if (preformatted > 0) {
        text += data;
        return;
      }
      // Runs of whitespace, including line breaks in the markup, are one
      // space, and there's none at the start of a line or after a space.
      const collapsed = data.replace(/[ \t\n\r\f]+/g, ' ');
      const atLineStart = text === '' || /[ \t\n]$/.test(text);
      text += atLineStart ? collapsed.replace(/^ /, '') : collapsed;
      return;
    }
    if (!(node instanceof Element)) {
      node.childNodes.forEach(visit);
      return;
    }
    const name = node.localName;
    if (SKIPPED.has(name)) {
      return;
    }
    if (name === 'br') {
      trimEnd();
      text += '\n';
      return;
    }
    const lines = PARAGRAPHS.has(name) ? 2 : BLOCKS.has(name) ? 1 : 0;
    if ((name === 'td' || name === 'th') && node.previousElementSibling) {
      trimEnd();
      text += '\t';
    }
    const pre = PREFORMATTED.has(name);
    breakLine(lines);
    if (pre) {
      preformatted++;
    }
    node.childNodes.forEach(visit);
    if (pre) {
      preformatted--;
    }
    breakLine(lines);
  };
  visit(fragment);
  return text.replace(/[ \n]+$/, '');
};

const toHtml = (fragment: DocumentFragment): string => {
  const container = document.createElement('div');
  container.appendChild(fragment);
  return container.innerHTML;
};

const onCopy = (e: ClipboardEvent): void => {
  const selection = document.getSelection();
  if (!selection || !hasTextSelection() || !e.clipboardData) {
    return;
  }
  let text = '';
  let html = '';
  let found = false;
  // Mark the renderers' elements so that they can be found in copies of the
  // selection, and unmark them straight after. That all happens before the
  // page is next drawn, so nothing else sees the marks.
  const marked: Element[] = [];
  for (const [id, entry] of entries) {
    for (const element of entry.getElements()) {
      element.setAttribute(MATH_ATTRIBUTE, id);
      marked.push(element);
    }
  }
  try {
    for (let i = 0; i < selection.rangeCount; i++) {
      const range = selection.getRangeAt(i);
      const forText = range.cloneContents();
      const forHtml = range.cloneContents();
      found = replaceMath(forText, 'text') || found;
      replaceMath(forHtml, 'html');
      text += toText(forText);
      html += toHtml(forHtml);
    }
  } finally {
    for (const element of marked) {
      element.removeAttribute(MATH_ATTRIBUTE);
    }
  }
  // Without math in it, the browser copies the selection as usual.
  if (!found) {
    return;
  }
  e.clipboardData.setData('text/plain', text);
  e.clipboardData.setData('text/html', html);
  e.preventDefault();
};

const register = (entry: Entry): string => {
  const id = `${nextId++}`;
  if (entries.size === 0) {
    document.addEventListener('selectionchange', onSelectionChange);
    document.addEventListener('copy', onCopy);
  }
  entries.set(id, entry);
  return id;
};

const unregister = (id: string): void => {
  entries.delete(id);
  if (entries.size === 0) {
    document.removeEventListener('selectionchange', onSelectionChange);
    document.removeEventListener('copy', onCopy);
  }
};

// Whether a computed color is fully transparent, e.g. the `rgba(0, 0, 0, 0)`
// that browsers give for a `::selection` background that the page doesn't
// set.
// Only the alpha counts: the fourth of four comma-separated values, or the
// value after a slash.
const isTransparent = (color: string): boolean =>
  color === '' ||
  color === 'transparent' ||
  /^\w+\(([^,]*,){3}\s*0(\.0*)?%?\s*\)$/.test(color) ||
  /\/\s*0(\.0*)?%?\s*\)$/.test(color);

/**
 * The color that text in `element` is highlighted with when it's selected:
 * the page's own `::selection` background, if it sets one. Otherwise it's the
 * system's Highlight color, which is what browsers highlight selected text
 * with by default. (Browsers don't report their default, only the page's.)
 */
export const selectionColor = (element: Element): string => {
  const { backgroundColor } = getComputedStyle(element, '::selection');
  return isTransparent(backgroundColor) ? 'Highlight' : backgroundColor;
};

/**
 * The color to highlight a renderer's math with, so that it matches selected
 * text around it. It's a snapshot, read when `highlighted` becomes true, i.e.
 * when the renderer starts drawing a highlight, before that's drawn. A change
 * to the page's ::selection color while the highlight is up is picked up by
 * the next highlight, not this one.
 */
export const useSelectionColor = (
  svgRef: React.RefObject<Element | null>,
  highlighted: boolean,
): string => {
  const [color, setColor] = React.useState<string>('Highlight');
  React.useLayoutEffect(() => {
    const parent = svgRef.current?.parentElement;
    if (highlighted && parent) {
      setColor(selectionColor(parent));
    }
  }, [highlighted, svgRef]);
  return color;
};

type Options = {
  // Whether the renderer takes part in text selections: highlighted when one
  // covers it, and copied as TeX.
  readonly enabled: boolean;
  readonly row: Editor.types.CharRow;
  readonly display: 'block' | 'inline';
  readonly svgRef: React.RefObject<Element | null>;
  readonly mathmlRef: React.RefObject<Element | null>;
  // The element the renderer reads its CSS font settings from, which is left
  // out of what's copied, like the hidden MathML.
  readonly probeRef: React.RefObject<Element | null>;
};

/**
 * Makes a renderer part of the page's text selection. Returns whether a text
 * selection covers any of its math.
 */
export const useNativeSelection = ({
  enabled,
  row,
  display,
  svgRef,
  mathmlRef,
  probeRef,
}: Options): boolean => {
  const [covered, setCovered] = React.useState<boolean>(false);

  const latest = React.useRef({ enabled, row, display });
  latest.current = { enabled, row, display };

  // Even a renderer that isn't selectable registers, so that its hidden
  // MathML is left out of what's copied.
  React.useEffect(() => {
    const getElements = (): Element[] =>
      [svgRef.current, mathmlRef.current, probeRef.current].filter(
        (element): element is Element => element !== null,
      );
    const id = register({
      isEnabled: () => latest.current.enabled,
      getSvg: () => svgRef.current,
      getElements,
      getRow: () => latest.current.row,
      getDisplay: () => latest.current.display,
      onChange: setCovered,
    });
    // The page may already have a selection, e.g. after a rerender.
    onSelectionChange();
    return () => {
      unregister(id);
      setCovered(false);
    };
  }, [svgRef, mathmlRef, probeRef]);

  return enabled && covered;
};
