/**
 * @vitest-environment jsdom
 */
// The page's own text selection across text and MathRenderer's math: the
// math it covers is highlighted, and copying puts each expression's TeX in
// place of the math, in order.
import fs from 'fs';
import path from 'path';
import React from 'react';
import ReactDOMServer from 'react-dom/server';
import { act, fireEvent, render } from '@testing-library/react';
// In the jsdom environment, Vitest resolves 'buffer' to the npm polyfill, which
// has no Blob, so ask for Node's module.
import { Blob } from 'node:buffer';

import * as Editor from '@math-blocks/editor';
import { getFontData, parse } from '@math-blocks/opentype';
import type { FontData } from '@math-blocks/opentype';
import { parse as parseTex } from '@math-blocks/tex';
import * as Typesetter from '@math-blocks/typesetter';

import MathRenderer from '../math-renderer';
import { FontDataContext } from '@math-blocks/react-common';
import { selectionColor, toText } from '../native-selection';

let fontData: FontData;

beforeAll(async () => {
  const fontPath = path.join(__dirname, '../../../../assets/STIX2Math.otf');
  const font = await parse(new Blob([fs.readFileSync(fontPath)]));
  fontData = getFontData(font, 'STIX2');
});

afterEach(() => {
  document.getSelection()?.removeAllRanges();
});

const MATH_NS = 'xmlns="http://www.w3.org/1998/Math/MathML"';

type MathProps = Partial<React.ComponentProps<typeof MathRenderer>>;

const quadratic = parseTex('x^2+1=0');

// "Solve x^2+1=0 for x, then y-1." with text-style (inline) math.
const renderPage = (
  first: MathProps = {},
  second: MathProps = {},
): HTMLElement =>
  render(
    <FontDataContext.Provider value={fontData}>
      <p>
        Solve{' '}
        <MathRenderer
          row={quadratic}
          mathStyle={Typesetter.MathStyle.Text}
          {...first}
        />{' '}
        for x, then{' '}
        <MathRenderer
          row={parseTex('y-1')}
          mathStyle={Typesetter.MathStyle.Text}
          {...second}
        />
        .
      </p>
      <p>Not this.</p>
    </FontDataContext.Provider>,
  ).container;

/**
 * Selects from `offset` characters into the start node's text to `endOffset`
 * characters into the end node's text, and tells the page, as the browser
 * would. jsdom doesn't fire `selectionchange` itself.
 */
const select = (
  start: Node,
  offset: number,
  end: Node,
  endOffset: number,
): void => {
  act(() => {
    const range = document.createRange();
    range.setStart(start, offset);
    range.setEnd(end, endOffset);
    const selection = document.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
    document.dispatchEvent(new Event('selectionchange'));
  });
};

const textNodes = (container: HTMLElement): Text[] => {
  const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  while (walker.nextNode()) {
    nodes.push(walker.currentNode as Text);
  }
  return nodes;
};

// The text node that starts with `text`, outside the hidden MathML.
const textNode = (container: HTMLElement, text: string): Text => {
  const node = textNodes(container).find(
    (n) => n.data.startsWith(text) && !n.parentElement?.closest('math'),
  );
  if (!node) {
    throw new Error(`no text node starts with ${text}`);
  }
  return node;
};

const copy = (): Map<string, string> | null => {
  const data = new Map<string, string>();
  const event = new Event('copy', {
    bubbles: true,
    cancelable: true,
  }) as ClipboardEvent;
  Object.defineProperty(event, 'clipboardData', {
    value: {
      setData: (type: string, value: string) => data.set(type, value),
    },
  });
  document.body.dispatchEvent(event);
  return event.defaultPrevented ? data : null;
};

// Whether any of the math in the SVG is highlighted.
const highlighted = (svg: Element): boolean =>
  svg.querySelectorAll('rect').length > 0;

describe('highlighting', () => {
  test('math inside a text selection is highlighted, all of it', () => {
    const container = renderPage();
    const [first, second] = Array.from(container.querySelectorAll('svg'));

    select(textNode(container, 'Solve'), 2, textNode(container, 'for x'), 3);

    expect(highlighted(first)).toBe(true);
    expect(highlighted(second)).toBe(false);

    // One highlight, over the whole SVG, padding and all, so that it meets
    // the highlight of the selected text on either side.
    const rects = first.querySelectorAll('rect');
    expect(rects).toHaveLength(1);
    const [rect] = Array.from(rects);
    const [x, , width, height] = (first.getAttribute('viewBox') ?? '')
      .split(' ')
      .map(Number);
    const yAdjust = Number(
      /translate\([^,]*,([^)]*)\)/.exec(
        first.querySelector('svg > g')?.getAttribute('transform') ?? '',
      )?.[1],
    );
    expect({
      x: Number(rect.getAttribute('x')),
      y: Number(rect.getAttribute('y')) + yAdjust,
      width: Number(rect.getAttribute('width')),
      height: Number(rect.getAttribute('height')),
      fill: rect.getAttribute('fill'),
    }).toEqual({ x, y: 0, width, height, fill: 'Highlight' });
  });

  test('a selection that only touches the hidden MathML leaves the math out', () => {
    const container = renderPage();
    const [first] = Array.from(container.querySelectorAll('svg'));
    const mathText = textNodes(container).find((n) =>
      n.parentElement?.closest('math'),
    ) as Text;

    // The hidden MathML isn't drawn and can't be selected with the mouse, so
    // only a script or a stray keyboard selection could start a selection
    // inside it, after the SVG. That's not a selection of the math, so the
    // math is neither highlighted nor copied, and the MathML's text, which
    // isn't TeX, is left out too.
    select(mathText, 0, textNode(container, 'for x'), 3);

    expect(highlighted(first)).toBe(false);
    expect(copy()?.get('text/plain')).toBe('for');
  });

  test('a selection of text alone highlights nothing', () => {
    const container = renderPage();

    select(textNode(container, 'Not this'), 0, textNode(container, 'Not'), 3);

    for (const svg of Array.from(container.querySelectorAll('svg'))) {
      expect(highlighted(svg)).toBe(false);
    }
  });

  test('the highlight goes when the selection does', () => {
    const container = renderPage();
    const [first] = Array.from(container.querySelectorAll('svg'));
    select(textNode(container, 'Solve'), 0, textNode(container, 'for x'), 3);

    act(() => {
      document.getSelection()?.removeAllRanges();
      document.dispatchEvent(new Event('selectionchange'));
    });

    expect(highlighted(first)).toBe(false);
  });

  test('a selection that shrinks off the math stops highlighting it', () => {
    const container = renderPage();
    const [first] = Array.from(container.querySelectorAll('svg'));
    // E.g. dragging past the math, then back before it without letting go.
    select(textNode(container, 'Solve'), 0, textNode(container, 'for x'), 3);
    expect(highlighted(first)).toBe(true);

    select(textNode(container, 'Solve'), 0, textNode(container, 'Solve'), 3);

    expect(highlighted(first)).toBe(false);
    expect(copy()).toBe(null);
  });

  test('math that is not selectable is not highlighted', () => {
    const container = renderPage({ selectable: false });
    const [first] = Array.from(container.querySelectorAll('svg'));

    select(textNode(container, 'Solve'), 0, textNode(container, 'for x'), 3);

    expect(highlighted(first)).toBe(false);
  });

  test('highlighting leaves the MathML for screen readers unchanged', () => {
    const container = renderPage();
    const before = Array.from(container.querySelectorAll('svg')).map(
      (svg) => svg.nextElementSibling?.outerHTML,
    );

    select(textNode(container, 'Solve'), 0, textNode(container, '.'), 1);

    expect(
      Array.from(container.querySelectorAll('svg')).map(
        (svg) => svg.nextElementSibling?.outerHTML,
      ),
    ).toEqual(before);
    for (const svg of Array.from(container.querySelectorAll('svg'))) {
      expect(highlighted(svg)).toBe(true);
      expect(svg.getAttribute('aria-hidden')).toBe('true');
    }
  });
});

describe('the highlight’s color', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  // The color of the highlight over the first renderer's math.
  const fill = (container: HTMLElement): string | null =>
    container.querySelector('svg rect')?.getAttribute('fill') ?? null;

  test('is the system’s Highlight color by default', () => {
    const container = renderPage();

    select(textNode(container, 'Solve'), 0, textNode(container, 'for x'), 3);

    expect(fill(container)).toBe('Highlight');
  });

  // Stubs the page's ::selection background for the paragraph around the
  // math.
  const stubSelectionColor = (container: HTMLElement, color: string): void => {
    const paragraph = container.querySelector('p') as HTMLElement;
    const getComputedStyle = window.getComputedStyle.bind(window);
    vi.spyOn(window, 'getComputedStyle').mockImplementation(
      (element, pseudoElement) => {
        if (element === paragraph && pseudoElement === '::selection') {
          const style = document.createElement('div').style;
          style.backgroundColor = color;
          return style;
        }
        return getComputedStyle(element, pseudoElement);
      },
    );
  };

  test('is the page’s own ::selection color, where it sets one', () => {
    const container = renderPage();
    stubSelectionColor(container, 'rgba(255, 170, 0, 0.45)');

    select(textNode(container, 'Solve'), 0, textNode(container, 'for x'), 3);

    expect(fill(container)).toBe('rgba(255, 170, 0, 0.45)');
  });

  test('is the page’s own ::selection color for a selection inside the math too', () => {
    const container = renderPage();
    stubSelectionColor(container, 'rgba(255, 170, 0, 0.45)');
    const svg = container.querySelector('svg') as SVGSVGElement;

    // Double-clicking the math selects all of it, as the math's own selection
    // rather than the page's.
    fireEvent.doubleClick(svg);

    expect(document.getSelection()?.isCollapsed ?? true).toBe(true);
    expect(fill(container)).toBe('rgba(255, 170, 0, 0.45)');
  });

  // Stubs the page's ::selection background for every element, from the
  // start.
  const stubPageSelectionColor = (color: string): void => {
    const getComputedStyle = window.getComputedStyle.bind(window);
    vi.spyOn(window, 'getComputedStyle').mockImplementation(
      (element, pseudoElement) => {
        if (pseudoElement === '::selection') {
          const style = document.createElement('div').style;
          style.backgroundColor = color;
          return style;
        }
        return getComputedStyle(element, pseudoElement);
      },
    );
  };

  const renderWithSelection = (props: MathProps = {}): HTMLElement =>
    render(
      <FontDataContext.Provider value={fontData}>
        <p>
          <MathRenderer
            row={quadratic}
            selection={Editor.SelectionUtils.selectAll(quadratic)}
            {...props}
          />
        </p>
      </FontDataContext.Provider>,
    ).container;

  test('is the page’s for a selection passed as a prop too', () => {
    stubPageSelectionColor('rgba(255, 170, 0, 0.45)');

    const container = renderWithSelection();

    expect(fill(container)).toBe('rgba(255, 170, 0, 0.45)');
  });

  test('is the selectionColor prop, where it’s given, for a selection passed as a prop', () => {
    stubPageSelectionColor('rgba(255, 170, 0, 0.45)');

    const container = renderWithSelection({ selectionColor: 'rebeccapurple' });

    expect(fill(container)).toBe('rebeccapurple');
  });

  test('is the selectionColor prop, where it’s given, for a text selection', () => {
    const container = renderPage({ selectionColor: 'rebeccapurple' });
    stubSelectionColor(container, 'rgba(255, 170, 0, 0.45)');

    select(textNode(container, 'Solve'), 0, textNode(container, 'for x'), 3);

    expect(fill(container)).toBe('rebeccapurple');
  });
});

describe('selectionColor', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  const withSelectionBackground = (backgroundColor: string): string => {
    vi.spyOn(window, 'getComputedStyle').mockReturnValue({
      backgroundColor,
    } as CSSStyleDeclaration);
    return selectionColor(document.body);
  };

  test.each([
    '',
    'transparent',
    'rgba(0, 0, 0, 0)',
    'rgb(0 0 0 / 0)',
    'rgba(255, 170, 0, 0.0)',
    'rgb(0 0 0 / 0%)',
    'rgba(0, 0, 0, 0%)',
  ])('a transparent background, %j, means the page sets none', (color) => {
    expect(withSelectionBackground(color)).toBe('Highlight');
  });

  test.each([
    'rgb(255, 170, 0)',
    'rgb(0, 0, 0)',
    'rgb(255 170 0)',
    'rgba(255, 170, 0, 0.45)',
    'rgb(255 170 0 / 0.5)',
    'rgba(0, 0, 0, 0.05)',
    'rgb(0 0 0 / 50%)',
  ])('any other background, %j, is the page’s', (color) => {
    expect(withSelectionBackground(color)).toBe(color);
  });
});

describe('copying', () => {
  test('the text and each expression’s TeX, in order', () => {
    const container = renderPage();

    select(textNode(container, 'Solve'), 0, textNode(container, '.'), 1);

    expect(copy()?.get('text/plain')).toBe(
      'Solve $x^{2}+1=0$ for x, then $y-1$.',
    );
  });

  test('keeps the line break between paragraphs', () => {
    const container = renderPage();

    select(textNode(container, 'for x'), 0, textNode(container, 'Not this'), 3);

    expect(copy()?.get('text/plain')).toBe('for x, then $y-1$.\n\nNot');
  });

  test('part of the text around the math', () => {
    const container = renderPage();

    select(textNode(container, 'Solve'), 2, textNode(container, 'for x'), 3);

    expect(copy()?.get('text/plain')).toBe('lve $x^{2}+1=0$ for');
  });

  test('display math is set off with two dollar signs', () => {
    const container = renderPage({ mathStyle: Typesetter.MathStyle.Display });

    select(textNode(container, 'Solve'), 0, textNode(container, 'for x'), 3);

    expect(copy()?.get('text/plain')).toBe('Solve $$x^{2}+1=0$$ for');
  });

  test('MathML in place of the math in the HTML', () => {
    const container = renderPage();

    select(textNode(container, 'Solve'), 0, textNode(container, 'for x'), 3);

    expect(copy()?.get('text/html')).toBe(
      `Solve <math ${MATH_NS} display="inline"><msup><mi>x</mi><mn>2</mn></msup>` +
        '<mo>+</mo><mn>1</mn><mo>=</mo><mn>0</mn></math> for',
    );
  });

  test('a selection that ends in the hidden MathML copies the TeX once', () => {
    const container = renderPage();
    const mathText = textNodes(container).find((n) =>
      n.parentElement?.closest('math'),
    ) as Text;

    select(textNode(container, 'Solve'), 0, mathText, 1);

    expect(copy()?.get('text/plain')).toBe('Solve $x^{2}+1=0$');
  });

  test('math without hidden MathML', () => {
    const container = renderPage({ 'aria-hidden': true });

    select(textNode(container, 'Solve'), 0, textNode(container, 'for x'), 3);

    expect(copy()?.get('text/plain')).toBe('Solve $x^{2}+1=0$ for');
  });

  test('math that is not selectable is left out', () => {
    const container = renderPage({ selectable: false });

    select(textNode(container, 'Solve'), 0, textNode(container, '.'), 1);

    // The spaces either side of the math collapse into one, as they do on
    // the page.
    expect(copy()?.get('text/plain')).toBe('Solve for x, then $y-1$.');
  });

  test('a selection of text alone is left to the browser', () => {
    const container = renderPage();

    select(textNode(container, 'Not this'), 0, textNode(container, 'Not'), 3);

    expect(copy()).toBe(null);
  });

  test('the math as it is now, after it changes', () => {
    const page = (row: Editor.types.CharRow): React.ReactElement => (
      <FontDataContext.Provider value={fontData}>
        <p>
          Solve <MathRenderer row={row} /> now.
        </p>
      </FontDataContext.Provider>
    );
    const { container, rerender } = render(page(parseTex('x')));
    rerender(page(parseTex('y')));

    select(textNode(container, 'Solve'), 0, textNode(container, ' now'), 4);

    expect(copy()?.get('text/plain')).toBe('Solve $$y$$ now');
  });

  test('nothing after the renderers unmount', () => {
    const { container, unmount } = render(
      <FontDataContext.Provider value={fontData}>
        <p>
          Solve <MathRenderer row={parseTex('x')} /> now.
        </p>
      </FontDataContext.Provider>,
    );
    const p = container.querySelector('p') as Element;
    const detached = p.cloneNode(true);
    unmount();
    document.body.appendChild(detached);

    select(detached, 0, detached, detached.childNodes.length);

    expect(copy()).toBe(null);
    detached.parentNode?.removeChild(detached);
  });

  test('the marks used while copying are gone afterwards', () => {
    const container = renderPage();
    select(textNode(container, 'Solve'), 0, textNode(container, '.'), 1);
    const before = container.innerHTML;

    copy();

    expect(container.innerHTML).toEqual(before);
    expect(container.querySelector('[data-math-blocks-copy]')).toBe(null);
  });
});

describe('before hydration', () => {
  test('the hidden MathML can’t be selected, so it isn’t copied as text', () => {
    const markup = ReactDOMServer.renderToStaticMarkup(
      <FontDataContext.Provider value={fontData}>
        <MathRenderer row={parseTex('x^2')} />
      </FontDataContext.Provider>,
    );

    expect(markup).toMatch(/<span style="[^"]*user-select:none[^"]*"><math/);
    // Nothing is marked for copying until the page is hydrated, and copying.
    expect(markup).not.toContain('data-math-blocks');
  });
});

describe('toText', () => {
  const textOf = (html: string): string => {
    const template = document.createElement('template');
    template.innerHTML = html;
    return toText(template.content);
  };

  test('inline text runs together', () => {
    expect(textOf('a <b>bold</b> <span>move</span>')).toBe('a bold move');
  });

  test('a paragraph is set off by a blank line', () => {
    expect(textOf('<p>one</p><p>two</p>')).toBe('one\n\ntwo');
  });

  test('other blocks start a new line', () => {
    expect(textOf('<ul><li>one</li><li>two</li></ul><div>three</div>')).toBe(
      'one\ntwo\nthree',
    );
  });

  test('nested blocks give one line break, not several', () => {
    expect(textOf('<div><div><p>one</p></div></div><div>two</div>')).toBe(
      'one\n\ntwo',
    );
  });

  test('a line break', () => {
    expect(textOf('one<br>two')).toBe('one\ntwo');
  });

  test('table cells are separated by tabs and rows by line breaks', () => {
    expect(
      textOf(
        '<table><tr><td>a</td><td>b</td></tr><tr><th>c</th><td>d</td></tr></table>',
      ),
    ).toBe('a\tb\nc\td');
  });

  test('no line breaks at the start or end', () => {
    expect(textOf('<p>one</p>')).toBe('one');
  });

  test('whitespace in the markup collapses as it does on the page', () => {
    expect(textOf('<p>\n  Solve   this\n  for x\n</p><p>\n  next\n</p>')).toBe(
      'Solve this for x\n\nnext',
    );
  });

  test('no spaces at the start or end of a line', () => {
    expect(textOf('one <br> two<div> three </div>')).toBe('one\ntwo\nthree');
  });

  test('whitespace in <pre> is kept', () => {
    expect(textOf('<pre>a  b\n  c</pre>')).toBe('a  b\n  c');
  });

  test('scripts and styles are left out', () => {
    expect(textOf('one<script>x()</script><style>p{}</style> two')).toBe(
      'one two',
    );
  });
});
