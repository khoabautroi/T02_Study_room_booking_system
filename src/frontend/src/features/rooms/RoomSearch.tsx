import { useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { Choice } from "../../shared/Choice";
import { Icon } from "../../shared/Icon";
import { Action } from "../bookings/bookingControls";
import { blue, muted, navy, s } from "../bookings/bookingStyles";
import { dateText, equipment, hourText, rangeText, remainingDays, type Selection } from "./roomService";
import type { useRoomSearch } from "./useRoomSearch";

export function RoomSearch({ model, onOpen, account, onAccount }: {
  model: ReturnType<typeof useRoomSearch>; onOpen: (selection: Selection) => void; account: boolean; onAccount: () => void;
}) {
  const { query, change, search, state } = model;
  const [hours, setHours] = useState<"start" | "end" | null>(null);
  const [filters, setFilters] = useState(false);
  const days = remainingDays(Date.now());
  const filterCount = query.equipment.length + Number(query.minSeats > 0);
  return <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={r.search}>
    <View style={r.top}>
      <Text style={r.brand}>StudySpace</Text>
      <Pressable accessibilityRole="button" onPress={onAccount} style={({ pressed }) => [r.link, pressed && s.pressed]}>
        <Icon name={account ? "profile" : "login"} size={19} color="#244FB6" />
        <Text style={r.linkText}>{account ? "Tài khoản" : "Đăng nhập"}</Text>
      </Pressable>
    </View>
    <Text accessibilityRole="header" style={r.title}>Tìm phòng học</Text>
    <View style={r.card}>
      <View style={r.inline}><Icon name="bookings" size={18} color={navy} /><Text style={s.label}>Ngày trong tuần</Text></View>
      <View style={r.wrap}>{days.map((day, i) => <Choice key={day} label={(i === 0 ? "Hôm nay · " : "") + dateText(day).slice(0, 5)}
        selected={day === query.day} onPress={() => change({ ...query, day })} />)}</View>
      <View style={r.times}>
        {(["start", "end"] as const).map(key => {
          const label = key === "start" ? "Bắt đầu" : "Kết thúc";
          return <Pressable key={key} accessibilityRole="button" accessibilityLabel={label + " " + hourText(query[key])}
            aria-expanded={hours === key} onPress={() => setHours(hours === key ? null : key)}
            style={({ pressed }) => [r.time, hours === key && r.outline, pressed && s.pressed]}>
            <Text style={r.caption}>{label}</Text>
            <View style={r.timeValue}>
              <Icon name="time" size={17} color={navy} />
              <Text style={[s.date, r.shrink]}>{hourText(query[key])}</Text>
              <Icon name={hours === key ? "collapse" : "expand"} size={18} />
            </View>
          </Pressable>;
        })}
      </View>
      {hours && <View style={r.wrap}>{Array.from({ length: 10 }, (_, i) => i + (hours === "start" ? 7 : 8)).map(h =>
        <Choice key={h} label={hourText(h)} selected={query[hours] === h} onPress={() => {
          change({ ...query, [hours]: h }); setHours(null);
        }} />)}</View>}
      {filters && <>
        <View style={r.inline}><Icon name="equipment" size={18} color={navy} /><Text style={s.label}>Thiết bị cần có</Text></View>
        <View style={r.wrap}>{equipment.map(item => <Choice key={item} label={item} selected={query.equipment.includes(item)}
          onPress={() => change({ ...query, equipment: query.equipment.includes(item)
            ? query.equipment.filter(value => value !== item) : [...query.equipment, item] })} />)}</View>
        <View style={r.inline}><Icon name="group" size={18} color={navy} /><Text style={s.label}>Sức chứa tối thiểu</Text></View>
        <View style={r.wrap}>{[0, 4, 6, 8, 10].map(seats => <Choice key={seats} label={seats ? seats + " chỗ" : "Bất kỳ"}
          selected={query.minSeats === seats} onPress={() => change({ ...query, minSeats: seats })} />)}</View>
        {filterCount > 0 && <Pressable accessibilityRole="button" style={({ pressed }) => [r.link, pressed && s.pressed]} onPress={() => change({ ...query, equipment: [], minSeats: 0 })}>
          <Icon name="clearFilters" size={18} color="#244FB6" />
          <Text style={r.linkText}>Xóa bộ lọc</Text></Pressable>}
      </>}
      <View style={r.times}>
        <Pressable accessibilityRole="button" aria-expanded={filters} onPress={() => { setHours(null); setFilters(!filters); }}
          style={({ pressed }) => [r.filterButton, (filters || !!filterCount) && r.filterActive, pressed && s.pressed]}>
          <Icon name="filters" size={18} color="#244FB6" />
          <Text style={r.linkText}>Bộ lọc{filterCount ? ` (${filterCount})` : ""}</Text>
          <Icon name={filters ? "collapse" : "expand"} size={16} color="#244FB6" />
        </Pressable>
        <Action compact icon="search" label="Tìm phòng" disabled={state.kind === "loading"}
          onPress={() => { setHours(null); void search(); }} />
      </View>
    </View>
    {state.kind === "loading" && <View style={r.center}><ActivityIndicator color={blue} /><Text style={s.body}>Đang tìm phòng…</Text></View>}
    {state.kind === "error" && <View style={r.card}><Text accessibilityRole="alert" style={s.error}>{state.message}</Text>
      <Action icon="refresh" secondary label="Thử lại" onPress={() => void search()} /></View>}
    {state.kind === "ready" && <>
      <Text accessibilityRole="header" style={s.formTitle}>{state.results.shorter ? "Khung giờ ngắn hơn" : "Phòng phù hợp"} · {state.results.offers.length}</Text>
      {state.results.shorter && <Text style={s.body}>Các phòng sau trống từ {hourText(query.start)} và kết thúc sớm hơn giờ bạn chọn.</Text>}
      {!state.results.offers.length && <Text style={s.body}>Chưa có phòng trống từ một giờ theo tiêu chí này. Hãy đổi giờ hoặc bộ lọc.</Text>}
      {state.results.offers.map(({ room, selection }) => <Pressable key={room.id ?? room.number} accessibilityRole="button"
        accessibilityLabel={`Phòng ${room.number}, tầng ${room.floor}, ${dateText(selection.day)}, ${rangeText(selection)}, ${room.capacity} chỗ, còn trống`}
        onPress={() => onOpen(selection)} style={({ pressed }) => [r.offer, pressed && s.pressed]}>
        <View style={r.tile}><Text style={r.tileNumber}>{room.number}</Text><Text style={r.caption}>Tầng {room.floor}</Text></View>
        <View style={r.offerBody}><Text style={s.date}>{rangeText(selection)}</Text>
          <Text style={s.body}>{dateText(selection.day)} · {room.capacity} chỗ</Text>
          <Text style={r.available}>Còn trống</Text></View>
        <Icon name="open" size={22} />
      </Pressable>)}
    </>}
  </ScrollView>;
}
export const r = StyleSheet.create({
  search: { paddingHorizontal: 20, paddingTop: 8, paddingBottom: 22, gap: 12, width: "100%", maxWidth: 640, alignSelf: "center" },
  top: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  brand: { fontWeight: "800", fontSize: 18, color: navy }, link: { minHeight: 48, alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 7 },
  linkText: { fontWeight: "700", color: "#244FB6", fontSize: 14 },
  title: { fontSize: 29, fontWeight: "800", color: navy },
  card: { padding: 14, borderWidth: 1, borderColor: "#E3E7EE", borderRadius: 20, backgroundColor: "white", gap: 10 },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: 7 },
  inline: { flexDirection: "row", alignItems: "center", gap: 7 },
  timeValue: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 4 },
  shrink: { flexShrink: 1 },
  filterButton: {
    minHeight: 48, flexDirection: "row", alignItems: "center", justifyContent: "center",
    gap: 5, paddingHorizontal: 10, backgroundColor: "#EDF3FF", borderRadius: 14,
  },
  filterActive: { backgroundColor: "#DFEAFF" },
  times: { flexDirection: "row", flexWrap: "wrap", gap: 10 }, time: { flex: 1, borderColor: "#DFE4ED", borderWidth: 1, borderRadius: 12, padding: 10, gap: 5 },
  outline: { borderColor: blue }, caption: { color: muted, fontSize: 13 },
  filterToggle: { minHeight: 48, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  center: { padding: 12, flexDirection: "row", alignItems: "center", gap: 10 },
  offer: { backgroundColor: "white", borderWidth: 1, borderColor: "#E3E7EE", borderRadius: 16, padding: 12, gap: 13, flexDirection: "row", alignItems: "center" },
  tile: { width: 65, minHeight: 66, backgroundColor: "#EAF1FF", borderRadius: 12, justifyContent: "center", alignItems: "center" },
  tileNumber: { color: navy, fontSize: 22, fontWeight: "800" }, offerBody: { flex: 1, gap: 2 },
  available: { color: "#216941", fontWeight: "700", fontSize: 13 },
});
