import { theme as t } from "./theme";
import { useEffect, useLayoutEffect, useMemo, useRef, type ReactNode } from "react";
import { Animated, BackHandler, PanResponder, Pressable, StyleSheet, Text, View } from "react-native";
import { Icon } from "./Icon";

type Props = {
  children: ReactNode;
  onBack?: () => void;
  backLabel?: string;
  disabled?: boolean;
  primary?: ReactNode;
};

// Subpages share the same exit path for swipe, button, TalkBack escape and Android Back.
export function BackScreen({ children, onBack, backLabel, disabled, primary }: Props) {
  const enabled = !!onBack;
  const handler = useRef(onBack);
  useLayoutEffect(() => {
    handler.current = disabled ? undefined : onBack;
  }, [disabled, onBack]);

  useEffect(() => {
    if (!enabled) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      handler.current?.();
      return true;
    });
    return () => sub.remove();
  }, [enabled]);

  const distance = useRef(new Animated.Value(0)).current;
  const pan = useMemo(() => {
    let ignore = false;
    function reset() {
      distance.setValue(0);
      ignore = false;
    }
    return PanResponder.create({
      onStartShouldSetPanResponderCapture: (_, gesture) => {
        ignore = gesture.numberActiveTouches > 1;
        return false;
      },
      onMoveShouldSetPanResponderCapture: (_, { dx, dy, numberActiveTouches }) => {
        // Once a finger starts scrolling vertically, leave the whole gesture to the list.
        if (numberActiveTouches !== 1 || dx < -8 || Math.abs(dy) > Math.max(10, dx * 0.6)) ignore = true;
        return !ignore && !!handler.current && dx > 14 && dx > Math.abs(dy) * 1.8;
      },
      onPanResponderMove: (_, { dx, dy, numberActiveTouches }) => {
        if (numberActiveTouches > 1 || Math.abs(dy) > 50) ignore = true;
        distance.setValue(ignore ? 0 : Math.max(0, Math.min(dx, 88)));
      },
      onPanResponderRelease: (_, { dx, dy }) => {
        const goBack = !ignore && dx >= 64 && dx > Math.abs(dy) * 1.8;
        reset();
        if (goBack) handler.current?.();
      },
      onPanResponderTerminate: reset,
    });
  }, [distance]);

  return (
    <View style={styles.page} {...(enabled ? pan.panHandlers : {})}
      onAccessibilityEscape={enabled ? () => handler.current?.() : undefined}>
      {children}
      {onBack && backLabel && <View style={styles.bar}>
        <View style={styles.inner}>
          <Pressable accessibilityRole="button" accessibilityLabel={backLabel}
            accessibilityState={{ disabled: !!disabled }} disabled={disabled} onPress={onBack}
            style={({ pressed }) => [styles.back, (pressed || disabled) && styles.dim]}>
            <Icon name="back" size={17} color="#334767" />
            <Text style={styles.label}>{backLabel}</Text>
          </Pressable>
          {primary && <View style={styles.primary}>{primary}</View>}
        </View>
      </View>}
      {enabled && <Animated.View pointerEvents="none" aria-hidden accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants" style={[styles.feedback, {
          opacity: distance.interpolate({ inputRange: [0, 20, 64], outputRange: [0, 0.6, 1], extrapolate: "clamp" }),
          transform: [{ translateX: distance.interpolate({ inputRange: [0, 64], outputRange: [-44, 12], extrapolate: "clamp" }) }],
        }]}>
        <Icon name="back" color="white" active size={22} />
      </Animated.View>}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, minHeight: 0 },
  bar: { backgroundColor: "white", borderTopWidth: 1, borderColor: t.line },
  inner: {
    width: "100%", maxWidth: 680, alignSelf: "center", paddingHorizontal: 16, paddingVertical: 8,
    alignItems: "center", flexDirection: "row", flexWrap: "wrap", gap: 8,
  },
  back: { minHeight: 48, paddingHorizontal: 6, flexDirection: "row", alignItems: "center", gap: 6 },
  dim: { opacity: 0.65 },
  label: { fontSize: 14, color: "#334767", fontWeight: "600", flexShrink: 1 },
  primary: { flexGrow: 1, flexBasis: 158 },
  feedback: {
    position: "absolute", left: 0, top: "46%", width: 40, height: 40, borderRadius: 20,
    alignItems: "center", justifyContent: "center", backgroundColor: t.primary,
  },
});
