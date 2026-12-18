import { theme as t } from "../../shared/theme";
import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { atHour } from "../bookings/bookingService";
import { BackScreen } from "../../shared/BackScreen";
import { Icon } from "../../shared/Icon";
import { Action } from "../bookings/bookingControls";
import { blue, s } from "../bookings/bookingStyles";
import { roomService } from "../../shared/preview";
import { activeBlocks, blockLabels, conflict, dateText, rangeText, type Schedule, type Selection } from "./roomService";
import { r } from "./RoomSearch";

type State = { kind: "loading" } | { kind: "error"; message: string } | { kind: "ready"; schedule: Schedule };
function dayRows(schedule: Schedule, day: string, now: number) {
  const rows: { start: number; end: number; label: string }[] = [];
  const blocks = activeBlocks(schedule, now);
  for (let hour = 7; hour < 17; hour++) {
    const from = atHour(day, hour), to = atHour(day, hour + 1);
    const labels = blocks.filter(b => b.start < to && from < b.end).map(b => blockLabels[b.kind]);
    const label = schedule.room.locked ? "Đã khóa" : [...new Set(labels)].join(" · ") || (to <= now ? "Đã qua" : "Trống");
    const last = rows.at(-1);
    if (last?.label === label) last.end = hour + 1;
    else rows.push({ start: hour, end: hour + 1, label });
  }
  return rows;
}

export function RoomDetails({ selection, notice, onBack, onContinue }: { selection: Selection; notice?: string; onBack: () => void; onContinue: () => void }) {
  const [state, setState] = useState<State>({ kind: "loading" });
  const [revision, setRevision] = useState(0);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    let active = true;
    roomService.details(selection).then(schedule => {
      if (active) { setNow(Date.now()); setState({ kind: "ready", schedule }); }
    }).catch(err => {
      if (active) setState({ kind: "error", message: err instanceof Error ? err.message : "Không tải được lịch phòng." });
    });
    return () => { active = false; };
  }, [selection, revision]);
  useEffect(() => {
    const clock = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(clock);
  }, []);
  function refresh() {
    setState({ kind: "loading" });
    setRevision(n => n + 1);
  }
  const reason = state.kind === "ready" ? conflict(state.schedule, selection, now) : null;
  function proceed() {
    if (state.kind === "ready" && !conflict(state.schedule, selection, Date.now())) onContinue();
    else setNow(Date.now());
  }
  return <BackScreen onBack={onBack} backLabel="Về kết quả" primary={
    <Action icon="reserve" label="Tiếp tục đặt phòng" disabled={state.kind !== "ready" || !!reason} onPress={proceed} />
  }>
    <ScrollView contentContainerStyle={s.form}>
      <View style={detail.hero}><View style={detail.roomIcon}><Icon name="bookings" size={25} color="white"/></View><View style={{flex:1,gap:5}}><Text accessibilityRole="header" style={detail.title}>Phòng {selection.room}</Text>{state.kind === "ready" && <Text style={detail.meta}>Tầng {state.schedule.room.floor} · {state.schedule.room.capacity} chỗ</Text>}</View></View>
      {!!notice && <Text accessibilityLiveRegion="polite" style={s.body}>{notice}</Text>}
      <View style={r.card}><Text style={r.caption}>Khoảng giờ đã chọn · {dateText(selection.day)}</Text>
        <Text style={s.formTitle}>{rangeText(selection)}</Text>
        {state.kind === "ready" && <Text accessibilityLiveRegion="polite" style={reason ? s.error : r.available}>{reason ?? "Còn trống"}</Text>}
      </View>
      {state.kind === "loading" && <View style={r.center}><ActivityIndicator color={blue} /><Text style={s.body}>Đang tải lịch phòng…</Text></View>}
      {state.kind === "error" && <><Text accessibilityRole="alert" style={s.error}>{state.message}</Text>
        <Action icon="refresh" secondary label="Thử lại" onPress={refresh} /></>}
      {state.kind === "ready" && <>
        <View style={r.card}><Text style={s.date}>Trang thiết bị</Text><View style={r.wrap}>{state.schedule.room.equipment.map(item=><View key={item} style={detail.equipment}><Icon name="check" size={15} color={t.primary}/><Text style={s.label}>{item}</Text></View>)}</View>{!state.schedule.room.equipment.length && <Text style={s.body}>Chưa có thiết bị.</Text>}</View>
        <View style={r.filterToggle}>
          <Text style={[s.date, r.shrink]}>Lịch ngày {dateText(selection.day)}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Làm mới lịch" onPress={refresh}
            style={({ pressed }) => [r.link, pressed && s.pressed]}>
            <Icon name="refresh" color="#244FB6" size={17} /><Text style={r.linkText}>Làm mới</Text>
          </Pressable>
        </View>
        <View style={r.card}>{dayRows(state.schedule, selection.day, now).map(row => (
          <View key={row.start} style={[r.filterToggle,detail.scheduleRow]}><Text style={s.label}>{rangeText(row)}</Text>
            <View style={[statusStyles.badge, row.label === "Trống" ? statusStyles.free
              : row.label.includes("Bảo trì") ? statusStyles.maintenance : row.label.includes("giữ chỗ") ? statusStyles.held
              : row.label.includes("Đã đặt") ? statusStyles.booked : statusStyles.neutral]}>
              <Text style={[statusStyles.label, row.label === "Trống" ? statusStyles.freeText : row.label.includes("Bảo trì") ? statusStyles.maintenanceText
                : row.label.includes("giữ chỗ") ? statusStyles.heldText : row.label.includes("Đã đặt") ? statusStyles.bookedText : statusStyles.neutralText]}>{row.label}</Text>
            </View></View>
        ))}</View>
      </>}
    </ScrollView>
  </BackScreen>;
}

const detail=StyleSheet.create({
  hero:{flexDirection:"row",alignItems:"center",gap:14,padding:19,borderRadius:22,backgroundColor:t.ink},
  roomIcon:{width:54,height:54,borderRadius:16,backgroundColor:"#345181",alignItems:"center",justifyContent:"center"},
  title:{color:"white",fontSize:28,fontWeight:"800"},meta:{color:"#DCE8FF",fontSize:15},
  equipment:{flexDirection:"row",alignItems:"center",gap:5,padding:9,borderRadius:10,backgroundColor:t.soft},
  scheduleRow:{borderBottomWidth:1,borderColor:t.line,paddingVertical:4},
});

const statusStyles = StyleSheet.create({
  badge: {borderRadius:10,paddingHorizontal:9,paddingVertical:6,maxWidth:"58%"},
  label:{fontSize:13,fontWeight:"700",textAlign:"right"},free:{backgroundColor:"#E8F8EF"},freeText:{color:"#216941"},
  booked:{backgroundColor:"#FDEBEC"},bookedText:{color:"#982E36"},
  held:{backgroundColor:"#E8EEFF"},heldText:{color:"#24448D"},
  maintenance:{backgroundColor:"#FFF2DF"},maintenanceText:{color:"#854500"},
  neutral:{backgroundColor:"#F0F3F8"},neutralText:{color:"#45546C"}
});
