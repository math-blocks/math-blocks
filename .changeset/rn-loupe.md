---
'@math-blocks/react-native': patch
---

`MathEditor` and `MathInput` show a loupe above the editor, with the math under the finger magnified, while a finger moves the cursor, drags to select, or drags a selection handle. On a focused editor with nothing selected, a drag that starts on the cursor now moves it straight away, without a long press, instead of scrolling. The loupe is drawn in the `MathProvider`'s overlay, which keeps clear of its top, left and right `insets`. `MathProvider` takes its insets as one `insets` prop, such as `useSafeAreaInsets()` passed as it is, in place of `bottomInset`, `leftInset` and `rightInset`.
