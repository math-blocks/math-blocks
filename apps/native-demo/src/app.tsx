import * as React from 'react';
import {
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import {
  SafeAreaProvider,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';

import type { FontFolder } from '@math-blocks/fonts';
import { FontDataContext } from '@math-blocks/react-common';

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
  const window = useWindowDimensions();
  const contentWidth =
    Math.min(window.width - insets.left - insets.right, MAX_PAGE_WIDTH) -
    2 * PAGE_PADDING;

  return (
    <ScrollView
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
      // Taps on the keypad and the controls go through while an editor has
      // the focus, rather than only dismissing the keyboard.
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
      <View style={styles.divider} />
      {fontData === null ? (
        <Text>Loading font…</Text>
      ) : (
        <FontDataContext.Provider value={fontData}>
          {page === 'renderer' && <RendererPage />}
          {page === 'editor' && (
            <EditorPage fontData={fontData} contentWidth={contentWidth} />
          )}
          {page === 'input' && <InputPage />}
        </FontDataContext.Provider>
      )}
    </ScrollView>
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
