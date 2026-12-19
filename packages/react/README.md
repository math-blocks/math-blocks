# @math-blocks/react

A set of React components for rendering and editing math expressions.

## Styles

`MathEditor`, `MathInput` and `MathKeypad` are styled by a stylesheet that ships with the
package. The components don't load it themselves, so import it once in your
app, for example next to where you render them:

```js
import '@math-blocks/react/index.css';
```

Without it, the editor has no border or focus outline and the keypad isn't laid
out as a grid. `MathView` doesn't need the stylesheet.

The class names in the stylesheet are generated and can change between
releases, so don't target them from your own CSS. To restyle `MathEditor`, pass
it a `className` or `style` prop. `MathInput` has CSS variables, data
attributes and named parts for restyling (see below).

## MathView

### Selecting

Users can select math by dragging across it. The selection follows the math's
structure, the way it does in `MathEditor`: part of a row, a whole fraction,
and so on. It's highlighted the way the editor highlights a selection, and a
mouse down anywhere else clears it. Double-clicking the math selects all of
it.

Copying a selection puts it on the clipboard twice:

- as TeX in `text/plain`, from `print` in `@math-blocks/tex`, e.g. `x^{2}+1`,
  for calculators, documents and messages;
- as MathML in `text/html`, for apps that paste real math, such as Word.

There are two kinds of selection, and only one is active at a time:

- **The math's own selection** is what you get by dragging inside one
  expression. It can stop partway through the math, as described above,
  which the browser's selection can't, since an SVG has no text to select.
- **The page's text selection** is used for everything that involves text
  around the math: a drag that starts in the text, a selection made with the
  keyboard, or one made by a script. The browser is best at selecting text,
  so this is left to it. Math in it is all or nothing.

A drag that starts in the math and leaves it for the text around it turns
into a text selection. Making a text selection clears the math's own
selection, and starting one in the math clears the text selection.

A text selection across text and math highlights all of each expression it
covers, and copying it gives the text with each expression's TeX in its
place, in order, set off by `$…$` (or `$$…$$` for display-style math):
`Solve $x^{2}+1=0$ for x`. The HTML gets each expression's MathML. A
selection has to reach the drawn math to take it in: one that only reaches
the hidden MathML for screen readers (see below) leaves the math out.

The MathML for screen readers can't be selected, so a text selection never
copies its text (e.g. `x2+1` for x² + 1), even before the page is hydrated.
Until then, the math is left out of what's copied.

Math inside a link, button, label or draggable element isn't selected by a
mouse down there, which is left to the element. Pass `selectable={false}` to
turn selecting off anywhere else, e.g. for decorative math; it's then left
out of what's copied. Pass `selection` to draw a selection of your own; the
user then can't select anything.

Selected math is highlighted in the page's `::selection` background color,
where the page sets one, so that it matches selected text, and in the
system's `Highlight` color otherwise. That's the color of the element around
the math, read when the highlight starts. Pass `selectionColor` to highlight
it in a color of your own instead.

### Accessibility

`MathView` draws math as an SVG of glyph outlines, which screen readers
can't read. So next to the SVG it renders the same math as Presentation
MathML, hidden visually but not from assistive technology, and marks the SVG
`aria-hidden` so the math is read once:

```tsx
<MathView math={row} />
// <svg aria-hidden="true" ...>...</svg>
// <span style="position: absolute; width: 1px; height: 1px; ...">
//   <math display="block"><mfrac>...</mfrac></math>
// </span>
```

The MathML is built from `math`, the same tree that's drawn, so it works for
incomplete input such as an empty fraction slot.

Screen readers with MathML support read the math, let users move through its
parts (a fraction's numerator, an exponent, ...), and can show it in braille:
VoiceOver with Safari, NVDA with MathCAT, and JAWS. Support is weaker
elsewhere, notably TalkBack on Android. An `aria-label` mode for those
cases is planned in
[#878](https://github.com/math-blocks/math-blocks/issues/878).

Pass `aria-hidden` when the math is decorative, or when the page provides
its own accessible alternative. The SVG stays hidden and the MathML is left
out.

The `<math>` element follows the SVG in the DOM, so `MathView` renders two
elements: the SVG (which a forwarded `ref` points at) and the visually hidden
`<span>`. The `<span>` is absolutely positioned, so it takes up no space.

## MathInput

`MathInput` is a `MathEditor` packaged as a form input: a box with a
placeholder, a focus ring, three sizes, three variants, and disabled,
read-only and invalid states. Use it where the editor is an answer field, a
quiz blank or part of a form. Use `MathEditor` itself for a bare editing
surface that the app frames itself, such as a large canvas.

```tsx
<label id="answer-label">Answer</label>
<MathInput
  aria-labelledby="answer-label"
  aria-describedby="answer-help"
  placeholder="x = …"
  onChange={(state) => setAnswer(state.row)}
/>
<p id="answer-help">Separate the two roots with a comma.</p>
```

Labels and help or error text are the app's: name the textbox with
`aria-label`, or with `aria-labelledby` pointing at a visible label, and point
`aria-describedby` at the help or error text.

A click on the box outside the math, such as on its padding, focuses the
editor with the cursor at the nearer end of the math, as a click beside the
text in a text input does. A click on the math is left to the editor, which
puts the cursor where it was clicked. Pass a `ref` to get the editor's
`MathEditorHandle`.

### Props

| Prop | Description |
| --- | --- |
| `math` | The math it starts with. Defaults to empty math. |
| `placeholder` | Text or any React node, shown in the page's font while the row is empty. A string is also the textbox's `aria-placeholder`. |
| `size` | `'small'`, `'medium'` (the default) or `'large'`: the padding, minimum height, radius and math font size (16, 22 or 30 px). |
| `variant` | `'outlined'` (the default), `'filled'` or `'underlined'`. |
| `inline` | A small input that sits on a line of text, e.g. a blank in a sentence. Its math is 18 px and it ignores `size`. |
| `disabled` | Can't be changed or focused, and is drawn muted. Sets `aria-disabled`. |
| `readonly` | Can be selected and copied, not changed. Sets `aria-readonly`. |
| `invalid` | Marks the math as wrong. Sets `aria-invalid`. |
| `unstyled` | Drops the built-in look and keeps the behaviour (see below). |
| `fontSize` | The math's font size in pixels, in place of the size's. Only the math changes: the size's padding and minimum height stay as they are, and the box grows to fit the math. To change the spacing too, pick the size closest to the font size you want, or set `--math-input-padding` and `--math-input-min-height`. |
| `suffix` | Shown in the box after the math, e.g. a badge or a unit. |
| `emptyRowPlaceholders` | How empty rows inside the math are drawn, as for `MathEditor` (see [Empty rows](#empty-rows)). |
| `onChange`, `onSubmit` | As on `MathEditor`. `onSubmit` is called on Enter. |
| `onFocus`, `onBlur` | Called when the input gains or loses focus. |
| `aria-label`, `aria-labelledby`, `aria-describedby`, `aria-placeholder` | Set on the textbox. |
| `id`, `className`, `style` | Set on the root. |
| `classNames` | Classes for the parts: `{ root, math, placeholder, suffix }`. |

### Restyling

There are four ways to restyle `MathInput`, from the lightest touch to the
most control. The built-in rules are wrapped in `:where()`, which gives them
no specificity, so an app's own rules win whatever order the stylesheets load
in.

**CSS variables.** Set them on the input, or on any element around it to
restyle every input inside:

| Variable | What it sets |
| --- | --- |
| `--math-input-background` | The box's background. |
| `--math-input-filled-background` | The background of the `filled` variant. |
| `--math-input-color` | The math's colour. Defaults to the inherited colour. |
| `--math-input-border-color` | The border's colour. |
| `--math-input-border-width` | The border's width (the bottom border's, for `filled` and `underlined`). |
| `--math-input-radius` | The corner radius. |
| `--math-input-padding` | The padding, in place of the size's. |
| `--math-input-min-height` | The minimum height, in place of the size's. |
| `--math-input-focus-color` | The border's colour while focused. |
| `--math-input-focus-ring` | The `box-shadow` while focused (`outlined` only). |
| `--math-input-placeholder-color` | The placeholder's colour. |
| `--math-input-invalid-color` | The border's colour while invalid. |
| `--math-input-readonly-background` | The background while read-only. |
| `--math-input-disabled-background` | The background while disabled. |
| `--math-input-disabled-color` | The math's colour while disabled. |
| `--math-input-disabled-border-color` | The border's colour while disabled. |

The default colours follow the system's light or dark setting. An element
around the input with `data-theme="light"` or `data-theme="dark"` overrides
it, as for `MathKeypad`. The math's font size isn't a variable, because the
math is laid out in JavaScript: use `size` or `fontSize`.

Only the `--math-input-*` variables above are public. The stylesheet also
sets variables that start with `--_math-input-` on the input, for its own
defaults. They're internal and can change in any release, so don't set or
read them; set the matching `--math-input-*` variable instead.

**Data attributes.** The root carries the state, so app CSS can style it
without the generated class names, e.g. `.my-input[data-invalid] { … }`:

| Attribute | Present |
| --- | --- |
| `data-focused` | While the input has focus. |
| `data-empty` | While the row is empty. |
| `data-invalid`, `data-disabled`, `data-readonly`, `data-inline` | When the prop is set. |
| `data-size`, `data-variant` | Always, set to the prop's value. |

**Parts.** Each element has `data-scope="math-input"` and a `data-part`
attribute, and takes a class from `classNames`. Other libraries put attributes
such as `data-invalid` and `data-part` on their own elements too, so a rule
that doesn't use your own class should include `data-scope`, e.g.
`[data-scope="math-input"][data-part="root"][data-invalid] { … }`. This
follows the convention of Zag.js and Ark UI.

| Part | Element |
| --- | --- |
| `root` | The box, with the data attributes. `className` and `style` go here too. |
| `math` | The element around the editor. It also holds the placeholder. |
| `placeholder` | The placeholder, while the row is empty. |
| `suffix` | The element around `suffix`. |

**`unstyled`.** Leaves out every built-in rule, including the placeholder's
position over the empty editor, and keeps the behaviour: the placeholder,
click to focus, the states, the data attributes and the ARIA attributes. The
editor's own border and padding stay off either way, since the box is its
frame.

The Math input page in the demo restyles an input both ways: once with only
the variables, and once with `unstyled` and the page's own classes.

## MathEditor

`MathEditor` is the bare editor. Its default border is for trying it out; for
a form field, use `MathInput`, which frames the editor and adds a placeholder,
the states and click to focus.

Name its `role="textbox"` element with `aria-label` or `aria-labelledby`, and
point `aria-describedby` at help or error text.

If you draw your own frame around the editor, such as a box with padding,
pass it as `frameRef`. A mouse down on the frame outside the math then
focuses the editor with the cursor at the nearer end of the math, and dragging
from there into the math selects, as in `MathInput`. Leave it out otherwise:
`MathInput` sets it for its own box.

Double-clicking the editor, on the math or on empty space beside it, selects
all of the math, as it does in a `MathView`. A read-only editor selects
too, so its math can be copied.

TODO:
- Selection
- Click to position cursor

### Empty rows

An empty row inside the math, such as an empty numerator or denominator, an
empty subscript or superscript, the empty limits of a ∑, an empty radicand or
root index, an empty matrix cell, the inside of empty brackets or an accent's
empty base, gets a placeholder box, so that the user can see where the row is
and what's left to fill in. The box is as wide as a digit and as tall as the
cursor, in the row's font size, so it's smaller in scripts and limits, and the
cursor fits inside it without changing size when the first character is typed.
Its width comes from the font's "0", so it lines up in every font. The empty
row is as big as the box.
Clicking the box puts the cursor in its row.

The `emptyRowPlaceholders` prop picks how the boxes look:

| Value | Every empty row | The empty row the cursor is in |
| --- | --- | --- |
| `'solid'` (the default) | A light gray filled box, as in MathQuill. | Nothing but the cursor. |
| `'dashed'` | A dashed gray outline with no fill. | A blue outline, filled light blue, with the cursor inside. |
| `'none'` | Nothing, as before placeholders. | Nothing but the cursor. |

The placeholders show whether or not the editor has focus. The row the cursor
is in only looks different while the editor has focus, and never in a
read-only editor, whose rows can't be filled in. The editor's top-level row
never gets a placeholder: `MathInput` shows its `placeholder` text when the
whole editor is empty.

`MathView` takes the same prop, but defaults to `'none'`, since rendered
math is usually complete. Its placeholders are never drawn as active.

Placeholders are only drawn: they aren't in the MathML that screen readers
read, and they aren't copied.

Set these CSS variables on the editor, or on any element around it, to change
the colours:

| Variable | What it sets | Default |
| --- | --- | --- |
| `--math-placeholder-border-color` | The outline of a `dashed` placeholder. | `#9a9fa8` |
| `--math-placeholder-background` | The fill of a `dashed` placeholder. | none |
| `--math-placeholder-active-border-color` | The outline of the active `dashed` placeholder. | `#2f6fdf` |
| `--math-placeholder-active-background` | The fill of the active `dashed` placeholder. | `#eaf1fd` |
| `--math-placeholder-solid-background` | The fill of a `solid` placeholder. | `#cfcfcf` |
| `--math-placeholder-border-width` | The width of a `dashed` placeholder's outline. | `1.5px` |

With the package's stylesheet, the default colours follow the system's light
or dark setting, and an element around the math with `data-theme="light"` or
`data-theme="dark"` overrides it, as for `MathInput`. Without it, the light
colours above are used.

### Copying, cutting and pasting

Copying a selection in the editor (Ctrl+C, or Cmd+C on macOS) puts it on the
clipboard the way `MathView` does: as TeX in `text/plain` and as MathML in
`text/html`. Cutting (Ctrl+X or Cmd+X) copies the selection and then deletes
it, as Backspace would, in one undo step. A read-only editor can be copied
from but not cut from.

Pasting (Ctrl+V or Cmd+V) reads the clipboard's text as TeX, with `parse`
from `@math-blocks/tex`, and puts its math at the cursor, or in place of the
selection, in one undo step. Delimiters around the whole text, such as
`$…$`, `$$…$$`, `\(…\)` and `\[…\]`, are dropped, so math copied from a
`MathView`, from another editor or from a document pastes as math. Text
that isn't TeX the parser understands changes nothing, and a read-only editor
can't be pasted into.

### Selection color

A selection is highlighted in the page's `::selection` background color,
where the page sets one, the way selected text in an input is, and in the
system's `Highlight` color otherwise. The color is read when the selection
starts. Pass `selectionColor` to use a color of your own instead.

The color comes from an element inside the editor, around its SVG, not from
the element `className` goes on. So to set a color for the editor alone,
write the rule for the editor's descendants, with a space before
`::selection`:

```css
/* Works in every browser. */
.my-editor ::selection { background: … }

/* Only works in Chrome and Safari, which pass ::selection styles down
   to descendants. Firefox doesn't, so there the editor keeps Highlight. */
.my-editor::selection { background: … }
```

A page-wide `::selection` rule works everywhere.

### Keyboard shortcuts

`MathEditor` has keyboard shortcuts that follow the platform's own text
fields. A part of the math, such as a numerator, exponent or root, works like
a word, and everything in the editor works like the line.

| Action | macOS | Windows and Linux |
| --- | --- | --- |
| Start / end of the current part | | `Home` / `End` |
| Start / end of the current part, then the previous / next part | `Option+←` / `Option+→` | `Ctrl+←` / `Ctrl+→` |
| Start / end of everything | `Cmd+←` / `Cmd+→`, `Cmd+↑` / `Cmd+↓`, `Ctrl+A` / `Ctrl+E` | `Ctrl+Home` / `Ctrl+End` |
| Move out of the current part, forward / backward | `Tab` / `Shift+Tab` | `Tab` / `Shift+Tab` |
| Extend the selection left / right | `Shift+←` / `Shift+→` | `Shift+←` / `Shift+→` |
| Select to the start / end of the current part | | `Shift+Home` / `Shift+End` |
| Select by part, like selecting by word | `Option+Shift+←` / `Option+Shift+→` | `Ctrl+Shift+←` / `Ctrl+Shift+→` |
| Select to the start / end of everything | `Cmd+Shift+←` / `Cmd+Shift+→`, `Cmd+Shift+↑` / `Cmd+Shift+↓` | `Ctrl+Shift+Home` / `Ctrl+Shift+End` |
| Select all | `Cmd+A` | `Ctrl+A` |
| Undo / redo | `Cmd+Z` / `Cmd+Shift+Z` | `Ctrl+Z` / `Ctrl+Shift+Z` or `Ctrl+Y` |

`Option+←/→` and `Ctrl+←/→` move like moving by word: pressed at the start
(or end) of a part, they keep going into the previous (or next) part, so
pressing one repeatedly visits each part in turn. `Home` and `End` stop at the
edge of the current part.

As in a macOS text field, `Home`, `End` and `Cmd+Y` do nothing on macOS, and
`Alt+←/→` do nothing on Windows and Linux, where the browser uses them for
Back and Forward. The platform is detected from the browser.

They only fire while the editor has focus, so they don't clash with the page's
own shortcuts. `Tab` and `Shift+Tab` only apply while the cursor is inside a
part of the math, so otherwise they move focus out of the editor as usual.
A read-only editor has no shortcuts.

Undo and redo step through changes to the math. Moving the cursor isn't a
step, and undo puts the cursor back where it was before the change. Passing a
new `math` starts a new history.

#### Changing them

Pass `shortcuts={false}` to turn them all off. To rebind or turn off some of
them, pass an object keyed by command. A value is a hotkey, a list of hotkeys,
or `null` to turn that shortcut off. Commands you leave out keep their
defaults.

```tsx
<MathEditor
  math={row}
  readonly={false}
  shortcuts={{
    redo: ['Mod+Shift+Z'], // only Cmd+Shift+Z or Ctrl+Shift+Z
    selectAll: null, // turn Select All off
    undo: ['Mod+Z', 'Mod+U'], // add a second binding
  }}
/>
```

The commands are `moveToRowStart`, `moveToRowEnd`, `moveByRowBackward`,
`moveByRowForward`, `moveToStart`, `moveToEnd`, `exitRowForward`,
`exitRowBackward`, `extendLeft`, `extendRight`, `extendToRowStart`,
`extendToRowEnd`, `extendByRowBackward`, `extendByRowForward`,
`extendToStart`, `extendToEnd`, `selectAll`, `undo` and `redo`.
`getDefaultShortcuts(platform?)` returns the default hotkeys for each, for
`'mac'`, `'windows'` or `'linux'`.

A hotkey is modifiers and a key joined by `+`, such as `Mod+Shift+Z`. The
modifiers are `Mod` (Cmd on macOS, Ctrl elsewhere), `Control`, `Alt` (Option
on macOS), `Shift` and `Meta` (Cmd on macOS), and the key is a character or a
`KeyboardEvent.key` name such as `Home` or `ArrowLeft`. A rebound command
uses the same hotkeys on every platform, so use `Mod` for one that should be
Cmd on macOS and Ctrl elsewhere.

#### Listing them

`getShortcuts` lists the active shortcuts for a help screen or cheatsheet.
Pass it the same value as the `shortcuts` prop:

```tsx
const shortcuts = getShortcuts(myShortcuts);
// [{command: 'undo', description: 'Undo', hotkeys: ['Mod+Z'], labels: ['⌘ Z']}, ...]
```

`labels` are formatted for the user's platform. Pass `{platform: 'mac'}` (or
`'windows'` or `'linux'`) as the second argument to pick one, for example when
rendering on the server.

The shortcuts are built on [TanStack Hotkeys](https://tanstack.com/hotkeys),
but none of its types are part of this package's API.

## Variable fonts

`MathView` and `MathEditor` draw a variable font at its Regular instance.
To draw it somewhere else, set its axes, by tag, with the `fontVariations`
prop:

```tsx
<MathEditor math={row} readonly={false} fontVariations={{ wght: 600 }} />
```

Axes the prop leaves out take the font's Regular instance. Static fonts and
axes the font doesn't have ignore it. Changing it redraws the math, without
losing the editor's cursor, selection or undo history. Use the prop for
anything that changes often, such as a slider.

The components can also take the axes from CSS `font-variation-settings` on
the component or any ancestor, if their `cssFontSettings` prop asks them to:

```css
.heavy-math {
  font-variation-settings: 'wght' 800, 'MLNT' 0;
}
```

```tsx
<MathView math={row} cssFontSettings="observe" />
```

Glyphs are drawn as SVG paths, which the browser doesn't apply
`font-variation-settings` to, so the components read it themselves, which
costs a read of computed styles each time. `cssFontSettings` takes:

- `'off'`, the default: only the props. Computed styles are never read.
- `'read'`: also CSS, read when the component mounts, when the font or font
  size changes, on `refresh()` on a `MathEditor`'s handle, and on
  `refreshFontSettings()`, which re-reads it for every such component on the
  page.
- `'observe'`: as `'read'`, and also whenever it changes, for example when a
  class changes on an ancestor, in browsers
  [`style-observer`](https://observe.style) supports. `style-observer` is
  loaded only once a component asks for it, and one observer serves every
  component. For changes it misses, such as a CSS animation, call
  `refreshFontSettings()`.

The prop wins axis by axis, then CSS, then the font's Regular instance. The
components don't read `font-weight`.

## GlyphDefsProvider

Wrap a page with lots of math on it in a `GlyphDefsProvider`. Every
`MathView` and `MathEditor` inside it then shares one hidden `<svg>` that
holds the outline of each glyph once, instead of each SVG storing its own copy.

```tsx
<FontDataContext.Provider value={fontData}>
  <GlyphDefsProvider>
    <App />
  </GlyphDefsProvider>
</FontDataContext.Provider>
```

Without a provider, and when rendering on the server, each SVG keeps its own
`<defs>`, so it works on its own. The hidden `<svg>` must be in the same
document tree as the renderers: IDs don't resolve across a shadow root.

An SVG rendered under the provider contains only `<use>` references, so to
copy, download or draw one as an image, pass it to `getStandaloneSvg`. It
returns a copy with the definitions that SVG uses inlined:

```tsx
const svg = getStandaloneSvg(svgRef.current);
const url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
  svg.outerHTML,
)}`;
```

## MathKeypad

`MathKeypad` is an on-screen keypad for math. Each key is a `<button>` named
for what it does, such as "Fraction" or "Backspace". By default the keys type
into whichever `MathEditor` has focus, and pressing one doesn't take the focus
from the editor. Pass `editor`, the same ref as a `MathEditor`'s, to tie the
keypad to that editor.

By default it has tabs for operators, structures such as fractions and roots,
Greek letters, calculus, matrices, and style. Pass `palettes` for other keys.
`ALGEBRA_KEYPAD_PALETTE` has what solving an equation needs: digits, `x` and
`y`, `+ − ⋅ ÷`, `=`, fractions, exponents, parentheses, square roots, the
arrow keys and Backspace. With one palette, the keypad has no tabs.

```tsx
<MathKeypad palettes={[ALGEBRA_KEYPAD_PALETTE]} />
```

Make palettes of your own from `KeypadKeys`, which has ready-made keys such as
`KeypadKeys.fraction` and `KeypadKeys.backspace`, and makes keys that type
text or run an editor command:

```tsx
const palette: KeypadPalette = {
  id: 'linear',
  name: 'Linear equations',
  icon: 'x',
  sections: [
    {
      columns: 4,
      keys: [
        KeypadKeys.insert('x', 'x'),
        KeypadKeys.insert('=', 'Equals'),
        KeypadKeys.fraction,
        KeypadKeys.command('undo', 'Undo', <UndoIcon />),
        // A key is a name, a label and what pressing it does.
        { name: 'One half', label: '½', press: (editor) => editor.insert('1/2') },
      ],
    },
  ],
};
```

A string label is drawn in the math font from `FontDataContext`, like the math
in the editor. If that character's glyph group isn't loaded, it's drawn as
text instead, rather than as a placeholder box. Any other label, such as an
icon, is drawn as it is.

The keypad follows the system's light or dark setting, and an element around
it with `data-theme="light"` or `data-theme="dark"` overrides that. `className`
and `style` go on its root. The `--keypad-*` custom properties, such as
`--keypad-accent`, `--keypad-key` and `--keypad-surface`, change its colors.

On a touch screen, quick taps on its keys type rather than zoom the page.
