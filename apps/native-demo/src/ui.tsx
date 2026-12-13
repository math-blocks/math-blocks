// Controls the demo's pages share, and their colors in the system's light or
// dark color scheme.
import * as React from 'react';
import {
  Pressable,
  StyleSheet,
  Switch,
  Text,
  useColorScheme,
  View,
} from 'react-native';

import { MATH_INPUT_COLORS } from '@math-blocks/react-native';
import * as Typesetter from '@math-blocks/typesetter';

/** The demo's colors for one color scheme. */
export type Theme = {
  readonly scheme: 'light' | 'dark';
  readonly background: string;
  readonly text: string;
  readonly muted: string;
  readonly border: string;
  readonly divider: string;
  readonly accent: string;
  readonly onAccent: string;
  readonly error: string;
};

const THEMES: { readonly light: Theme; readonly dark: Theme } = {
  light: {
    scheme: 'light',
    background: '#ffffff',
    text: '#1e1e1c',
    muted: '#555555',
    border: '#cccccc',
    divider: '#e2e2e2',
    accent: '#2f6fdf',
    onAccent: '#ffffff',
    error: '#b00020',
  },
  dark: {
    scheme: 'dark',
    background: '#121211',
    text: '#f3f3f0',
    muted: '#a3a39c',
    border: '#45453f',
    divider: '#34342f',
    accent: '#2f6fdf',
    onAccent: '#ffffff',
    error: '#f07466',
  },
};

/** The demo's colors for the system's color scheme. */
export const useTheme = (): Theme =>
  useColorScheme() === 'dark' ? THEMES.dark : THEMES.light;

/**
 * The colors a `MathView` takes to match a `MathInput` in the same color
 * scheme, which picks its own.
 */
export const useMathColors = (): {
  readonly color: string;
  readonly selectionColor: string;
  readonly placeholderColors: Typesetter.SceneGraph.PlaceholderColors;
} => {
  const { scheme } = useTheme();
  return {
    color: MATH_INPUT_COLORS[scheme].text,
    selectionColor: MATH_INPUT_COLORS[scheme].selection,
    placeholderColors: Typesetter.SceneGraph.PLACEHOLDER_COLORS[scheme],
  };
};

/** The pages' styles, in the system's color scheme. */
export const useStyles = (): Styles => {
  const theme = useTheme();
  return theme.scheme === 'dark' ? DARK_STYLES : LIGHT_STYLES;
};

export const Chip = (props: {
  readonly label: string;
  readonly selected: boolean;
  readonly onPress: () => void;
}): React.ReactElement => {
  const styles = useStyles();
  return (
    <Pressable
      onPress={props.onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: props.selected }}
      style={[styles.chip, props.selected && styles.chipSelected]}
    >
      <Text style={props.selected ? styles.chipTextSelected : styles.text}>
        {props.label}
      </Text>
    </Pressable>
  );
};

/** A row of chips that picks one of `options`. */
export const Choice = <T extends string | number>(props: {
  readonly label: string;
  readonly options: readonly T[];
  readonly value: T;
  readonly onChange: (value: T) => void;
  readonly format?: (value: T) => string;
}): React.ReactElement => {
  const styles = useStyles();
  return (
    <>
      <Text style={styles.label}>{props.label}</Text>
      <View style={styles.row}>
        {props.options.map((option) => (
          <Chip
            key={option}
            label={props.format ? props.format(option) : String(option)}
            selected={props.value === option}
            onPress={() => props.onChange(option)}
          />
        ))}
      </View>
    </>
  );
};

export const Toggle = (props: {
  readonly label: string;
  readonly value: boolean;
  readonly onChange: (value: boolean) => void;
}): React.ReactElement => {
  const styles = useStyles();
  return (
    <Pressable
      style={styles.toggle}
      onPress={() => props.onChange(!props.value)}
      accessibilityRole="switch"
      accessibilityState={{ checked: props.value }}
    >
      <Switch value={props.value} onValueChange={props.onChange} />
      <Text style={styles.text}>{props.label}</Text>
    </Pressable>
  );
};

const makeStyles = (theme: Theme) =>
  StyleSheet.create({
    text: { color: theme.text },
    title: { fontSize: 24, fontWeight: '600', color: theme.text },
    subtitle: { color: theme.muted, marginBottom: 8 },
    label: { fontWeight: '600', marginTop: 8, color: theme.text },
    row: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
    chip: {
      borderWidth: 1,
      borderColor: theme.border,
      borderRadius: 14,
      paddingHorizontal: 10,
      paddingVertical: 4,
    },
    chipSelected: { backgroundColor: theme.accent, borderColor: theme.accent },
    chipTextSelected: { color: theme.onAccent },
    toggle: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      marginTop: 8,
    },
    input: {
      borderWidth: 1,
      borderColor: theme.border,
      borderRadius: 6,
      padding: 8,
      fontFamily: 'monospace',
      color: theme.text,
      minHeight: 40,
    },
    code: { fontFamily: 'monospace', color: theme.text },
    preview: {
      marginTop: 16,
      padding: 16,
      borderWidth: 1,
      borderColor: theme.divider,
      borderRadius: 8,
      minHeight: 120,
      justifyContent: 'center',
    },
    error: { color: theme.error },
    note: { color: theme.muted, fontSize: 12 },
  });

type Styles = ReturnType<typeof makeStyles>;

const LIGHT_STYLES = makeStyles(THEMES.light);
const DARK_STYLES = makeStyles(THEMES.dark);
