// Works around a bug in React Native Skia 2.14, which Expo Go ships: after
// the JavaScript reloads in the same app, such as on `r` in Expo's CLI, a
// canvas that mounts with something to draw stays blank until it draws again.
// Skia numbers its canvases from 1000 again on each reload, but its native
// side still holds on to the numbers from before the reload, and the first
// drawing goes to the old, discarded view. Starting the numbers somewhere
// random keeps them apart. Skia 2.15.2 fixes it; see
// https://github.com/wcandillon/react-native-skia/issues/4313.
//
// It reaches into Skia's source, which Metro bundles on iOS and Android, so
// it has to be imported before anything draws. The web reloads the whole page,
// so it doesn't need this; see skia-reload-fix.web.ts.
import { SkiaViewNativeId } from '@shopify/react-native-skia/src/views/SkiaViewNativeId';

// Skia starts at 1000 and adds 1 for each canvas. Anything under 10,000 is
// still Skia's own numbering, which is moved past 10,000 to a random start, so
// it isn't moved again if this runs twice. The native side reads the numbers
// as 32-bit ints, so the start stays below 2^31.
if (SkiaViewNativeId.current < 10_000) {
  SkiaViewNativeId.current = 10_000 + Math.floor(Math.random() * 1_000_000_000);
}
