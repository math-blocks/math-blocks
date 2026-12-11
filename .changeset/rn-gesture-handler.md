---
'@math-blocks/react-native': minor
---

`MathEditor` and `MathInput` recognize taps, double taps and long press then drag with react-native-gesture-handler instead of React Native's gesture responder system, so they share touches with scroll views natively. `react-native-gesture-handler` 3.3 or later is now a peer dependency: install it with `npx expo install react-native-gesture-handler` in an Expo app. The editors wrap themselves in a `GestureHandlerRootView`, so apps don't need to add one.
