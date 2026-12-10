// Controls the demo's pages share.
import * as React from 'react';
import { Pressable, StyleSheet, Switch, Text, View } from 'react-native';

export const Chip = (props: {
  readonly label: string;
  readonly selected: boolean;
  readonly onPress: () => void;
}): React.ReactElement => (
  <Pressable
    onPress={props.onPress}
    accessibilityRole="button"
    accessibilityState={{ selected: props.selected }}
    style={[styles.chip, props.selected && styles.chipSelected]}
  >
    <Text style={props.selected ? styles.chipTextSelected : undefined}>
      {props.label}
    </Text>
  </Pressable>
);

/** A row of chips that picks one of `options`. */
export const Choice = <T extends string | number>(props: {
  readonly label: string;
  readonly options: readonly T[];
  readonly value: T;
  readonly onChange: (value: T) => void;
  readonly format?: (value: T) => string;
}): React.ReactElement => (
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

export const Toggle = (props: {
  readonly label: string;
  readonly value: boolean;
  readonly onChange: (value: boolean) => void;
}): React.ReactElement => (
  <Pressable
    style={styles.toggle}
    onPress={() => props.onChange(!props.value)}
    accessibilityRole="switch"
    accessibilityState={{ checked: props.value }}
  >
    <Switch value={props.value} onValueChange={props.onChange} />
    <Text>{props.label}</Text>
  </Pressable>
);

export const styles = StyleSheet.create({
  title: { fontSize: 24, fontWeight: '600' },
  subtitle: { color: '#555', marginBottom: 8 },
  label: { fontWeight: '600', marginTop: 8 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: {
    borderWidth: 1,
    borderColor: '#ccc',
    borderRadius: 14,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  chipSelected: { backgroundColor: '#2f6fdf', borderColor: '#2f6fdf' },
  chipTextSelected: { color: 'white' },
  toggle: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 8 },
  input: {
    borderWidth: 1,
    borderColor: '#ccc',
    borderRadius: 6,
    padding: 8,
    fontFamily: 'monospace',
    color: 'black',
    minHeight: 40,
  },
  code: { fontFamily: 'monospace', color: '#333' },
  preview: {
    marginTop: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: '#e2e2e2',
    borderRadius: 8,
    minHeight: 120,
    justifyContent: 'center',
  },
  error: { color: '#b00020' },
  note: { color: '#555', fontSize: 12 },
});
