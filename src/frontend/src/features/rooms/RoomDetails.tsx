import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, Text, View } from "react-native";
import { atHour } from "../bookings/bookingService";
import { BackScreen } from "../../shared/BackScreen";
import { Icon } from "../../shared/Icon";
import { Action } from "../bookings/bookingControls";
import { blue, s } from "../bookings/bookingStyles";
import { roomPreviewOnly, roomService } from "../../shared/preview";
import { activeBlocks, blockLabels, conflict, dateText, rangeText, type Schedule, type Selection } from "./roomService";
import { r } from "./RoomSearch";

type State = { kind: "loading" } | { kind: "error"; message: string } | { kind: "ready"; schedule: Schedule };
function dayRows(schedule: Schedule, day: string, now: number) {
  const rows: { start: number; end: number; label: string }[] = [];
  const blocks = activeBlocks(schedule, now);
  for (let hour = 7; hour < 17; hour++) {
    const from = atHour(day, hour), to = atHour(day, hour + 1);
    const labels = blocks.filter(b => b.start < to && from < b.end).map(b => blockLabels[b.kind]);
    const label = schedule.room.locked ? "Đã khóa" : [...new Set(labels)].join(" · ") || "Trống";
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
  const reason = state.kind === "ready"
    ? conflict(state.schedule, selection, now) ?? (roomPreviewOnly ? "Phòng mẫu chỉ dùng để xem lịch." : null)
    : null;
  function proceed() {
    if (!roomPreviewOnly && state.kind === "ready" && !conflict(state.schedule, selection, Date.now())) onContinue();
    else setNow(Date.now());
  }
  return <BackScreen onBack={onBack} backLabel="Về kết quả" primary={
    <Action icon="reserve" label="Tiếp tục đặt phòng" disabled={state.kind !== "ready" || !!reason} onPress={proceed} />
  }>
    <ScrollView contentContainerStyle={s.form}>
      <Text accessibilityRole="header" style={r.title}>Phòng {selection.room}</Text>
      {!!notice && <Text accessibilityLiveRegion="polite" style={s.body}>{notice}</Text>}
      <View style={r.card}><Text style={r.caption}>Khoảng giờ đã chọn · {dateText(selection.day)}</Text>
        <Text style={s.formTitle}>{rangeText(selection)}</Text>
        {state.kind === "ready" && <Text accessibilityLiveRegion="polite" style={reason ? s.error : r.available}>{reason ?? "Còn trống"}</Text>}
      </View>
      {state.kind === "loading" && <View style={r.center}><ActivityIndicator color={blue} /><Text style={s.body}>Đang tải lịch phòng…</Text></View>}
      {state.kind === "error" && <><Text accessibilityRole="alert" style={s.error}>{state.message}</Text>
        <Action icon="refresh" secondary label="Thử lại" onPress={refresh} /></>}
      {state.kind === "ready" && <>
        <Text style={s.date}>Tầng {state.schedule.room.floor} · {state.schedule.room.capacity} chỗ tham khảo</Text>
        <Text style={s.body}>{state.schedule.room.equipment.join(" · ")}</Text>
        <View style={r.filterToggle}>
          <Text style={[s.date, r.shrink]}>Lịch ngày {dateText(selection.day)}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Làm mới lịch" onPress={refresh}
            style={({ pressed }) => [r.link, pressed && s.pressed]}>
            <Icon name="refresh" color="#244FB6" size={17} /><Text style={r.linkText}>Làm mới</Text>
          </Pressable>
        </View>
        <View style={r.card}>{dayRows(state.schedule, selection.day, now).map(row => (
          <View key={row.start} style={r.filterToggle}><Text style={s.label}>{rangeText(row)}</Text>
            <Text style={row.label === "Trống" ? r.available : s.body}>{row.label}</Text></View>
        ))}</View>
      </>}
    </ScrollView>
  </BackScreen>;
}
