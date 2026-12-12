---
'@math-blocks/react-native': patch
---

The selection handles keep up with a scroll: they're moved to where the editor is on the UI thread, in the same frame, with Reanimated, rather than measured on the JavaScript thread a few frames late. `react-native-reanimated` and `react-native-worklets` are new peer dependencies.
