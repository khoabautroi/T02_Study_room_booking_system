import { Icon } from "../../shared/Icon";
import { Pressable, StyleSheet, Text } from "react-native";
import { navy } from "../bookings/bookingStyles";

export function FilterButton({ count, open, onPress }: { count: number; open: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" aria-expanded={open} onPress={onPress}
      style={({ pressed }) => [a.newPeriod, (open || count > 0) && a.filterOn, pressed && { opacity: 0.8 }]}>
      <Icon name="filters" size={18} color="#244FB6" />
      <Text style={a.link}>Lọc{count > 0 ? ` (${count})` : ""}</Text>
      <Icon name={open ? "collapse" : "expand"} size={16} color="#244FB6" />
    </Pressable>
  );
}

export const a = StyleSheet.create({
  page: { flex: 1, backgroundColor: "#FAFBFD" },
  content: { width: "100%", maxWidth: 680, alignSelf: "center", padding: 18, paddingBottom: 24, gap: 12 },
  hero: { padding: 16, borderRadius: 20, backgroundColor: navy, gap: 8 },
  heroTitle: { fontSize: 22, fontWeight: "800", color: "white" },
  heroMeta: { fontSize: 13, fontWeight: "600", color: "#DBE6FF" },
  metrics: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 8 },
  metric: { flex: 1, minWidth: 65, gap: 3 }, value: { fontSize: 24, fontWeight: "800", color: "white" },
  caption: { color: "#D6E2FF", fontSize: 12 },
  section: { backgroundColor: "white", borderColor: "#E0E6EF", borderWidth: 1, borderRadius: 16, padding: 14, gap: 10 },
  tools: { flexDirection: "row", gap: 9 },
  tool: {
    flex: 1, minHeight: 76, justifyContent: "center", alignItems: "center", gap: 7,
    backgroundColor: "#EDF3FF", borderRadius: 15, paddingVertical: 10, paddingHorizontal: 3,
  },
  toolText: { fontSize: 13, fontWeight: "700", textAlign: "center" },
  sectionTitle: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  status: { color: "#FFFFFF", backgroundColor: "#344574", paddingHorizontal: 10, paddingVertical: 6, fontSize: 13, borderRadius: 12 },
  filters: { flexDirection: "row", alignItems: "flex-end", gap: 10 },
  filterBody: { gap: 8 },
  filterOn: { backgroundColor: "#DFEAFF" },
  newPeriod: {
    flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 5, minHeight: 48,
    paddingHorizontal: 11, borderRadius: 12, backgroundColor: "#EDF3FF",
  },
  row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 },
  roomRow: { flexDirection: "row", gap: 12, alignItems: "center", minHeight: 68, borderTopWidth: 1, borderColor: "#E5EAF2", paddingVertical: 8 },
  tile: { minWidth: 58, maxWidth: 98, minHeight: 44, padding: 8, justifyContent: "center", borderRadius: 12, backgroundColor: "#EAF1FF" },
  number: { fontSize: 18, fontWeight: "800", color: navy, textAlign: "center" },
  grow: { flex: 1, gap: 3 }, link: { color: "#244FB6", fontWeight: "700" }, edit: { flexDirection: "row", alignItems: "center", gap: 4 },
  warning: { padding: 15, gap: 10, borderRadius: 14, backgroundColor: "#FFF2DF" },
});
