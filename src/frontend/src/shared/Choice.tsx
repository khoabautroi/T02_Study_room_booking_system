import { theme as t } from "./theme";
import { Pressable, StyleSheet, Text } from "react-native";
import { Icon, type IconName } from "./Icon";

type ChoiceProps = {
  label: string;
  selected: boolean;
  onPress: () => void;
  icon?: IconName;
};

export function Choice({ label, selected, onPress, icon }: ChoiceProps) {
  const mark = selected ? "check" : icon;
  const color = selected ? "#FFFFFF" : "#45546C";
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label}
      accessibilityState={{ selected }} aria-pressed={selected} onPress={onPress}
      style={({ pressed }) => [
        styles.chip, mark && styles.withMark, selected && styles.selected, pressed && styles.pressed,
      ]}>
      {mark && <Icon name={mark} size={16} color={color} active={selected} />}
      <Text style={[styles.label, { color }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: {
    flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 4,
    minHeight: 48, minWidth: 48, maxWidth: "100%", paddingHorizontal: 14, paddingVertical: 6,
    borderRadius: 14, backgroundColor: t.surface,borderWidth:1,borderColor:t.line,
  },
  // Reserve the same width before and after the 16 dp check and its 4 dp gap appear.
  withMark: { paddingHorizontal: 4 },
  selected: { backgroundColor: t.primary,borderColor:t.primary },
  pressed: { opacity: 0.8 },
  label: { flexShrink: 1, fontWeight: "700", fontSize: 13, textAlign: "center" },
});
