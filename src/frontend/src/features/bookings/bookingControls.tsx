import { useState } from "react";
import { theme as t } from "../../shared/theme";
import { Pressable, Text, TextInput, View, type TextInputProps } from "react-native";
import { Icon, type IconName } from "../../shared/Icon";
import { s } from "./bookingStyles";

type ActionProps = {
  icon: IconName;
  label: string;
  onPress: () => void;
  compact?: boolean;
  caption?: string;
  secondary?: boolean;
  danger?: boolean;
  disabled?: boolean;
};

export function Action({ icon, label, caption, onPress, compact, secondary, danger, disabled = false }: ActionProps) {
  const color = disabled ? "#525F74" : !secondary ? "#FFFFFF" : danger ? "#A33238" : t.primaryDark;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }}
      disabled={disabled} onPress={onPress}
      style={({ pressed }) => [
        s.button, compact && s.compact, danger && s.danger, secondary && (danger ? s.dangerSoft : s.secondary),
        disabled ? s.disabled : pressed && s.pressed,
      ]}>
      <Icon name={icon} color={color} size={compact ? 18 : 20} />
      <Text style={[s.buttonText, compact && s.compactText, { color }]}>{caption ?? label}</Text>
    </Pressable>
  );
}

export function Field({ label, caption, ...props }: TextInputProps & { label: string; caption?: string }) {
  const [focused, setFocused] = useState(false);
  return (
    <View style={s.field}>
      <Text style={s.label}>{caption ?? label}</Text>
      <TextInput accessibilityLabel={label} autoCapitalize="none" autoCorrect={false}
        placeholderTextColor={t.muted} {...props} style={[s.input, props.style, focused && s.focusedInput]}
        onFocus={event => { setFocused(true); props.onFocus?.(event); }}
        onBlur={event => { setFocused(false); props.onBlur?.(event); }} />
    </View>
  );
}
