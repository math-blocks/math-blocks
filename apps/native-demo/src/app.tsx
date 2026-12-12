import * as React from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import {
  SafeAreaProvider,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';

import type { FontFolder } from '@math-blocks/fonts';
import { FontDataContext } from '@math-blocks/react-common';
import {
  MATH_KEYPAD_STYLES,
  MathProvider,
  MathScrollView,
} from '@math-blocks/react-native';

import { FONTS, useFont } from './fonts';
import { EditorPage } from './pages/editor-page';
import { InputPage } from './pages/input-page';
import { RendererPage } from './pages/renderer-page';
import { Chip, Choice, styles as ui } from './ui';

const PAGES = ['renderer', 'editor', 'input'] as const;
type Page = (typeof PAGES)[number];

const PAGE_NAMES: Record<Page, string> = {
  renderer: 'MathRenderer',
  editor: 'MathEditor',
  input: 'MathInput',
};

// On the web, the page is in the URL's hash, such as `#input`, so that a
// link or a reload opens it.
const getInitialPage = (): Page => {
  if (Platform.OS !== 'web') {
    return 'renderer';
  }
  const hash = globalThis.location?.hash.slice(1);
  return PAGES.find((page) => page === hash) ?? 'renderer';
};

const KEYPAD_THEMES = ['light', 'dark'] as const;
type KeypadTheme = (typeof KEYPAD_THEMES)[number];

const Demo = (): React.ReactElement => {
  const [page, setPage] = React.useState(getInitialPage);
  const [folder, setFolder] = React.useState<FontFolder>('stix-two-math');
  const [keypadTheme, setKeypadTheme] = React.useState<KeypadTheme>('light');
  const fontData = useFont(folder);

  const openPage = (next: Page): void => {
    setPage(next);
    if (Platform.OS === 'web') {
      globalThis.history?.replaceState(null, '', `#${next}`);
    }
  };

  // Keeps the page clear of the notch or Dynamic Island, the status bar and
  // the home indicator.
  const insets = useSafeAreaInsets();

  const content = (
    <MathScrollView
      style={styles.screen}
      contentContainerStyle={[
        styles.page,
        {
          paddingTop: PAGE_PADDING + insets.top,
          paddingBottom: PAGE_PADDING + insets.bottom,
          marginLeft: insets.left,
          marginRight: insets.right,
        },
      ]}
      // Taps on the controls go through while an editor has the focus,
      // rather than only dismissing the keyboard. A tap on the page outside
      // them takes the focus from the editor, which hides the keypad.
      keyboardShouldPersistTaps="handled"
    >
      <Text style={styles.heading}>@math-blocks/react-native</Text>
      <View style={[ui.row, styles.tabs]} accessibilityRole="tablist">
        {PAGES.map((name) => (
          <Chip
            key={name}
            label={PAGE_NAMES[name]}
            selected={page === name}
            onPress={() => openPage(name)}
          />
        ))}
      </View>
      <Choice
        label="Font"
        options={FONTS.map((font) => font.folder)}
        value={folder}
        onChange={setFolder}
        format={(value) =>
          FONTS.find((font) => font.folder === value)?.name ?? value
        }
      />
      <Choice
        label="Keypad"
        options={KEYPAD_THEMES}
        value={keypadTheme}
        onChange={setKeypadTheme}
        format={(theme) => (theme === 'light' ? 'Light' : 'Dark')}
      />
      <View style={styles.divider} />
      {fontData === null ? (
        <Text>Loading font…</Text>
      ) : (
        <>
          {page === 'renderer' && <RendererPage />}
          {page === 'editor' && <EditorPage />}
          {page === 'input' && <InputPage />}
        </>
      )}
    </MathScrollView>
  );

  // The keypad slides up over the bottom of the page when an editor gets the
  // focus. It draws its labels in the font the page uses.
  const keypad = (
    <MathProvider
      keypadStyle={MATH_KEYPAD_STYLES[keypadTheme]}
      bottomInset={insets.bottom}
      topInset={insets.top}
      leftInset={insets.left}
      rightInset={insets.right}
      testID="keypad-provider"
    >
      {content}
    </MathProvider>
  );
  return fontData === null ? (
    keypad
  ) : (
    <FontDataContext.Provider value={fontData}>
      {keypad}
    </FontDataContext.Provider>
  );
};

export const App = (): React.ReactElement => (
  <SafeAreaProvider>
    <Demo />
  </SafeAreaProvider>
);

const MAX_PAGE_WIDTH = 960;
const PAGE_PADDING = 16;

const styles = StyleSheet.create({
  // An explicit background, since Expo Go's own is dark when the phone is in
  // dark mode, and the math and text are drawn in dark colors.
  screen: { flex: 1, backgroundColor: 'white' },
  page: { padding: PAGE_PADDING, gap: 8, maxWidth: MAX_PAGE_WIDTH },
  heading: { fontSize: 14, color: '#555', fontFamily: 'monospace' },
  tabs: { marginBottom: 4 },
  divider: { height: 1, backgroundColor: '#e2e2e2', marginVertical: 8 },
});
