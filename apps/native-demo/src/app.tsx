import * as React from 'react';
import { Platform, StatusBar, StyleSheet, Text, View } from 'react-native';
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
import { InputPage } from './pages/input-page';
import { UnstyledPage } from './pages/unstyled-page';
import { ViewPage } from './pages/view-page';
import { Chip, Choice, useStyles, useTheme } from './ui';

const PAGES = ['view', 'input', 'unstyled'] as const;
type Page = (typeof PAGES)[number];

const PAGE_NAMES: Record<Page, string> = {
  view: 'MathView',
  input: 'MathInput',
  unstyled: 'Unstyled',
};

// On the web, the page is in the URL's hash, such as `#input`, so that a
// link or a reload opens it.
const getInitialPage = (): Page => {
  if (Platform.OS !== 'web') {
    return 'view';
  }
  const hash = globalThis.location?.hash.slice(1);
  return PAGES.find((page) => page === hash) ?? 'view';
};

const Demo = (): React.ReactElement => {
  const [page, setPage] = React.useState(getInitialPage);
  const [folder, setFolder] = React.useState<FontFolder>('stix-two-math');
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

  // The page, its controls, the inputs and the keypad all follow the
  // system's light or dark color scheme.
  const theme = useTheme();
  const ui = useStyles();

  const content = (
    <MathScrollView
      style={[styles.screen, { backgroundColor: theme.background }]}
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
      <StatusBar
        barStyle={theme.scheme === 'dark' ? 'light-content' : 'dark-content'}
      />
      <Text style={[styles.heading, { color: theme.muted }]}>
        @math-blocks/react-native
      </Text>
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
      <View style={[styles.divider, { backgroundColor: theme.divider }]} />
      {fontData === null ? (
        <Text style={ui.text}>Loading font…</Text>
      ) : (
        <>
          {page === 'view' && <ViewPage />}
          {page === 'input' && <InputPage />}
          {page === 'unstyled' && <UnstyledPage />}
        </>
      )}
    </MathScrollView>
  );

  // The keypad slides up over the bottom of the page when an editor gets the
  // focus. It draws its labels in the font the page uses.
  const keypad = (
    <MathProvider
      keypadStyle={MATH_KEYPAD_STYLES[theme.scheme]}
      insets={insets}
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
  // The background is the theme's, set where it's used.
  screen: { flex: 1 },
  page: { padding: PAGE_PADDING, gap: 8, maxWidth: MAX_PAGE_WIDTH },
  heading: { fontSize: 14, fontFamily: 'monospace' },
  tabs: { marginBottom: 4 },
  divider: { height: 1, marginVertical: 8 },
});
