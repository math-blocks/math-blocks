---
name: rn-performance
description: How to find and fix slow rendering, dropped frames and memory growth in @math-blocks/react-native (MathInput and its internal MathEditor, MathView, loupe, selection handles, keypad), and how to measure it on the web demo and on a phone. Use it before optimizing or profiling anything in packages/react-native or apps/native-demo, or when a phone test reports low JS fps.
---

# React Native performance

What we learned making the editor, loupe and selection handles smooth on long math. The stress test is the native demo's "Every kind of node" input (`testID="input-everything"` on the MathInput page): dragging the cursor or a selection handle across it once ran the JS thread at 1 to 5 fps on a phone, and now doesn't drop.

## How to measure

Measure before and after every change, and report numbers, not impressions.

- **On a phone** (the maintainer tests in Expo Go): React Native's Performance Monitor shows JS and UI fps and memory. Ask for the same gesture before and after, on the stress input. Say plainly when a change hasn't been tried on a phone.
- **On the web demo**, in this container. `pnpm --filter @math-blocks/native-demo build:web` exports `apps/native-demo/dist`. Serve it with any static server and drive it with Playwright:
  - Slow the CPU with CDP `Emulation.setCPUThrottlingRate` (4x is a fair stand-in for a phone).
  - Make touches with CDP `Input.dispatchTouchEvent`: a gesture-handler drag on a touch screen needs real touch events, not the mouse. Measure where things are again after a tap, since the keypad scrolls the page.
  - Profile with CDP `Profiler.start`/`stop` around a fixed gesture, for example 60 moves of a handle, and compare total JS time and the time in Skia's drawing.
  - Count renders by wrapping a component or logging from one, to find what renders on each finger move.
  - Read `Performance.getMetrics` (`ScriptDuration`, `JSHeapUsedSize` after `HeapProfiler.collectGarbage`) for load and memory.
- **In headless Skia**, for drawing alone: `LoadSkiaWeb()` then `@shopify/react-native-skia/lib/module/headless` (`makeOffscreenSurface`, `drawOffscreen`), as `draw-scene.test.tsx` does. Time many iterations after a warm-up.
- For a quick comparison, put a throwaway page in the demo (a hash route), build twice (before and after), and serve both. Don't commit it.

## What made it slow, and what fixed it

### Rendering too much on each move

A drag applies an editor action on every finger move. Each new state renders `MathEditor`, which typesets and draws the math.

- **Return the same state when nothing changed.** `MathEditor`'s reducer returns the old state when an action leaves the row, selection and `selecting` as they were, so most moves don't render at all.
- **Memoize the typeset scene and the drawing** on what they really depend on. Never put a callback prop in those deps: it's new on every render. For example, missing glyphs are recorded into a map made inside the typeset `useMemo` and reported afterwards with `useReportMissingGlyphs` (`@math-blocks/react-common`), so `onMissingGlyph` doesn't force a re-typeset.
- **Keep fast-changing values out of React state at the top.** The finger's position (`FingerStore` in `loupe.tsx`) and the overlay's entries (`MathProvider`'s overlay store) are small external stores read with `useSyncExternalStore`, so a finger move renders only the loupe, not `MathProvider` and its keypad.
- **Act on one move a frame.** `useFrameThrottle` (`frame-throttle.ts`) runs the first move in a frame at once and the last at the frame's end. Moves can arrive at 120 Hz, or queue up while the JS thread is busy. Flush on the gesture's end. Cancel a waiting move when a tap or double tap fires, or it lands after them and undoes them (a double tap on the caret lost its selection this way).
- **Keep gesture configs stable.** gesture-handler 3 sends a gesture's config to the native side whenever the config object is new, which a config written out in a component is on every render. Wrap each `usePanGesture`/`useTapGesture` config in `useStableConfig` (`use-stable-config.ts`). The gesture-handler `ScrollView` still re-sends its config each render.

### Drawing too much

- **Draw a scene as one `SkPicture`, not an element per glyph.** Skia's React elements are diffed and recorded on the JS thread: hundreds for long math. `drawSceneToPicture` (`draw-scene-to-picture.ts`) makes the same drawing with canvas calls in a `PictureRecorder`, which is about 3 times quicker to build and draw (the recording alone is about 20 times quicker than building the elements). `drawScene` and `MathEditor` both draw that picture, and the loupe reuses the editor's picture rather than making its own.
- **Don't use `drawAsPicture` or `drawAsImage` on a hot path.** Each call renders the elements in a new React root. On the web `drawAsImage` also makes a WebGL context per image. Off-screen images on the web are drawn on the CPU (`Surface.Make`), like the keypad's key images.
- **Reuse paints within a recording.** `drawSceneToPicture` keeps one `SkPaint` per color and stroke for the recording and disposes of them at its end. A picture keeps its own copy of each paint.
- **Glyph paths are built once per font** (`getPath`) and shared, so pictures don't copy them.
- One idea not done yet: the caret and selection are part of the scene, so every cursor move typesets and records the whole scene. #1508 is investigating drawing them separately.

### Things that move with scrolling

- Something drawn over the math that has to follow a scroll exactly, like the selection handles, belongs inside the editor's content, moved by a native-driven `Animated.event` of the scroll offset. Measuring positions on the JS thread and moving an overlay lags a frame or two behind a page scroll. Reanimated's `useFrameCallback` + `measure` didn't fix that on iOS either.
- Invisible touch targets can stay in the overlay and lag a little: nobody drags a handle while the page scrolls.

## Memory

- **Dispose of Skia objects you replace.** On the web, CanvasKit objects live in WebAssembly memory with no finalizer: a picture that isn't disposed of is never freed. On phones a picture reports its size to Hermes, but is only freed when the GC collects its JS object. `useScenePicture` disposes of a replaced picture a frame later (by then the canvases that drew it have drawn the new one), and of the last one a frame after unmounting.
- Don't dispose of a picture in the same commit that replaces it. Another canvas, such as the loupe's in the overlay, may still draw it until it renders.

## Limits of the web build

The web build is for developing and testing. Each Skia `Canvas` takes its own WebGL context, and browsers keep only about 16 on a page. Past that, canvases fail to draw (#1510). Keep benchmark pages under that, or measure drawing in headless Skia instead.

## Testing performance work

- Pin each fix with a test that fails without it: same picture kept for equal options, a picture disposed of a frame later, one `Skia.Paint` for a row of black glyphs, a waiting move dropped by a double tap.
- Jest (`*.native.test.tsx`): React Native's preset makes `requestAnimationFrame` a `setTimeout(0)`, which can fire inside an async `act()`. To test a move waiting for the frame, mock `requestAnimationFrame` to queue the callback and stub `cancelAnimationFrame`, then run the frame yourself.
- Vitest in Node has no `requestAnimationFrame`. Stub it with `vi.stubGlobal`, and use a jsdom environment for `renderHook`.
- Drawing changes must keep the PNG snapshots in `draw-scene.test.tsx` and `loupe.test.tsx` exactly the same (no pixel tolerance). The text snapshots list the canvas calls from `drawSceneOnCanvas`.
