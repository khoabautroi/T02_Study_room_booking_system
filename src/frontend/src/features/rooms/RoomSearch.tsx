import { useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { theme as t } from "../../shared/theme";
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
  const [daysOpen, setDaysOpen] = useState(false);
  const days = remainingDays(Date.now());
  const filterCount = query.equipment.length + Number(query.minSeats > 0);
  return <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={r.search}>
    <View style={r.top}>
      <View style={r.brandRow}><View style={r.brandMark}><Icon name="bookings" size={20} color="white"/></View><Text style={r.brand}>StudySpace</Text></View>
      <Pressable accessibilityRole="button" onPress={onAccount} style={({ pressed }) => [r.accountButton, pressed && s.pressed]}>
        <Icon name={account ? "profile" : "login"} size={19} color="#244FB6" />
        <Text style={r.linkText}>{account ? "Tài khoản" : "Đăng nhập"}</Text>
      </Pressable>
    </View>
    <View style={r.hero}>
      <View style={r.heroCopy}><Text accessibilityRole="header" style={r.heroTitle}>Tìm phòng học</Text>
        <Text style={r.heroSubtitle}>Chọn ngày và giờ để tìm phòng phù hợp với nhóm của bạn.</Text></View>
      <View style={r.heroIcon}><Icon name="group" size={29} color="#DCE8FF"/></View>
    </View>
    <View style={[r.card, r.searchCard]}>
      <Pressable accessibilityRole="button" accessibilityLabel={"Ngày trong tuần " + dateText(query.day)}
        aria-expanded={daysOpen} onPress={() => {setDaysOpen(!daysOpen); setHours(null);}} style={r.dayControl}>
        <View style={r.inline}><Icon name="bookings" size={18} color={navy}/><Text style={s.label}>Ngày</Text></View>
        <Text style={s.date}>{dateText(query.day)}</Text><Icon name={daysOpen ? "collapse" : "expand"} size={18}/>
      </Pressable>
      {daysOpen && <View style={r.wrap}>{days.map((day, i) => <Choice key={day} label={(i === 0 ? "Hôm nay · " : "") + dateText(day).slice(0, 5)}
        selected={day === query.day} onPress={() => {change({ ...query, day }); setDaysOpen(false);}} />)}</View>}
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
          onPress={() => { setHours(null); setDaysOpen(false); setFilters(false); void search(); }} />
      </View>
    </View>
    {state.kind === "loading" && <View style={r.center}><ActivityIndicator color={blue} /><Text style={s.body}>Đang tìm phòng…</Text></View>}
    {state.kind === "error" && <View style={r.card}><Text accessibilityRole="alert" style={s.error}>{state.message}</Text>
      <Action icon="refresh" secondary label="Thử lại" onPress={() => void search()} /></View>}
    {state.kind === "ready" && <>
      <View style={r.resultsHeader}><Text accessibilityRole="header" style={[s.formTitle,r.shrink]}>{state.results.shorter ? "Khung giờ ngắn hơn" : "Phòng phù hợp"}</Text><Text style={r.counter}>{state.results.offers.length} phòng</Text></View>
      {state.results.shorter && <Text style={s.body}>Các phòng sau trống từ {hourText(query.start)} và kết thúc sớm hơn giờ bạn chọn.</Text>}
      {!state.results.offers.length && <View style={[r.card,s.state]}><View style={s.emptyIcon}><Icon name="search" color={blue} size={28}/></View><Text style={s.date}>Không tìm thấy phòng phù hợp</Text><Text style={[s.body,s.centered]}>Hãy thử đổi giờ hoặc bộ lọc.</Text></View>}
      {state.results.offers.map(({ room, selection }) => <Pressable key={room.id ?? room.number} accessibilityRole="button"
        accessibilityLabel={`Phòng ${room.number}, tầng ${room.floor}, ${dateText(selection.day)}, ${rangeText(selection)}, ${room.capacity} chỗ, còn trống`}
        onPress={() => onOpen(selection)} style={({ pressed }) => [r.offer, pressed && s.pressed]}>
        <View style={r.tile}><Text style={r.tileNumber}>{room.number}</Text><Text style={r.caption}>Tầng {room.floor}</Text></View>
        <View style={r.offerBody}><Text style={s.date}>{rangeText(selection)}</Text>
          <Text style={s.body}>{dateText(selection.day)} · {room.capacity} chỗ</Text>
          {!!room.equipment.length && <Text numberOfLines={2} style={r.equipment}>{room.equipment.join(" · ")}</Text>}
          <View style={r.availableBadge}><Icon name="check" size={13} color={t.success}/><Text style={r.available}>Còn trống</Text></View></View>
        <Icon name="open" size={22} />
      </Pressable>)}
    </>}
  </ScrollView>;
}
export const r = StyleSheet.create({
  search: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 24, gap: 12, width: "100%", maxWidth: 640, alignSelf: "center" },
  dayControl: {minHeight:48,flexDirection:"row",alignItems:"center",justifyContent:"space-between",gap:8,borderWidth:1,borderColor:t.line,backgroundColor:t.canvas,borderRadius:12,paddingHorizontal:12},
  top: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  brandRow: {flexDirection:"row",alignItems:"center",gap:8,flexShrink:1},
  brandMark: {width:36,height:36,borderRadius:12,backgroundColor:t.primary,alignItems:"center",justifyContent:"center"},
  accountButton:{minHeight:44,flexDirection:"row",alignItems:"center",gap:6,paddingHorizontal:10,borderRadius:13,backgroundColor:t.surface,borderWidth:1,borderColor:t.line},
  hero:{backgroundColor:t.ink,borderRadius:22,padding:16,flexDirection:"row",alignItems:"center",gap:10},
  heroCopy:{flex:1,gap:6},heroTitle:{color:"white",fontWeight:"800",fontSize:26,letterSpacing:-0.6},heroSubtitle:{color:"#DCE8FF",fontSize:13,lineHeight:19},
  heroIcon:{width:58,height:58,borderRadius:18,backgroundColor:"#2D4877",alignItems:"center",justifyContent:"center"},
  brand: { fontWeight: "800", fontSize: 19, color: navy, letterSpacing:-0.5 }, link: { minHeight: 48, alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 7 },
  linkText: { fontWeight: "700", color: t.primaryDark, fontSize: 14 },
  title: { fontSize: 29, fontWeight: "800", color: navy, letterSpacing:-0.6 },
  card: { padding: 14, borderWidth: 1, borderColor: t.line, borderRadius: 18, backgroundColor: t.surface, gap: 10 },
  searchCard:{...t.shadow},
  resultsHeader:{flexDirection:"row",alignItems:"center",justifyContent:"space-between",gap:8},
  counter:{color:t.primaryDark,backgroundColor:t.soft,paddingHorizontal:10,paddingVertical:5,borderRadius:9,fontWeight:"700",fontSize:13},
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: 7 },
  inline: { flexDirection: "row", alignItems: "center", gap: 7 },
  timeValue: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 4 },
  shrink: { flexShrink: 1 },
  filterButton: {
    minHeight: 48, flexDirection: "row", alignItems: "center", justifyContent: "center",
    gap: 5, paddingHorizontal: 10, backgroundColor: t.soft, borderRadius: 14,
  },
  filterActive: { backgroundColor: "#D9E5FF" },
  times: { flexDirection: "row", flexWrap: "wrap", gap: 10 }, time: { flex: 1, backgroundColor:t.canvas,borderColor:t.line, borderWidth: 1, borderRadius: 12, padding: 10, gap: 5 },
  outline: { borderColor: blue }, caption: { color: muted, fontSize: 13 },
  filterToggle: { minHeight: 48, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  center: { padding: 12, flexDirection: "row", alignItems: "center", gap: 10 },
  offer: { backgroundColor: t.surface, borderWidth: 1, borderColor: t.line, borderRadius: 18, padding: 12, gap: 12, flexDirection: "row", alignItems: "center", ...t.shadow },
  tile: { width: 72, minHeight: 82, backgroundColor: t.soft, borderRadius: 16, justifyContent: "center", alignItems: "center" },
  tileNumber: { color: navy, fontSize: 22, fontWeight: "800" }, offerBody: { flex: 1, gap: 2 },
  equipment:{color:muted,fontSize:12,lineHeight:17},
  availableBadge:{flexDirection:"row",alignItems:"center",gap:4,backgroundColor:t.successSoft,paddingHorizontal:8,paddingVertical:4,borderRadius:8,alignSelf:"flex-start",marginTop:3},
  available: { color: t.success, fontWeight: "700", fontSize: 13 },
});
