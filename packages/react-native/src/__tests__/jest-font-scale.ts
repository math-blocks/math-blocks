// React Native's Jest preset reports a window with a fontScale of 2, as if
// the user had set a very large text size. Start each test file at the
// default text size, 1, so that math is drawn at the font size it's given;
// tests of the system text size set their own with setFontScale.
import { Dimensions } from 'react-native';

export const setFontScale = (fontScale: number): void => {
  Dimensions.set({
    window: { ...Dimensions.get('window'), fontScale },
    screen: { ...Dimensions.get('screen'), fontScale },
  });
};

setFontScale(1);
