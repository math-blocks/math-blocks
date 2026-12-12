---
'@math-blocks/react-native': minor
---

`MathProvider`'s keypad gets a layout for a phone turned sideways: three
wider, shorter rows of keys instead of five, so that it leaves more of the
screen for the app, and it scrolls the focused editor above the keypad again
when the screen turns. New `leftInset` and `rightInset` props keep the keys
clear of a notch. Upright, the navigation keys move from the bottom row into
two columns beside the palette. Undo and redo keys replace the previous and
next slot keys, a new trigonometry tab has θ, π, sec, csc, cot and the
inverse and hyperbolic functions, and the calculus tab gains 𝑒.
`MathKeypadStyle` has new `landscapeKeyHeight` and `landscapeMaxWidth`
fields.
