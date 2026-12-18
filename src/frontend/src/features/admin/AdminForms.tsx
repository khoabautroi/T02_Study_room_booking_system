import { useEffect, useState } from "react";
import { Text, View } from "react-native";
import type { Session } from "../auth/authService";
import { Action, Field } from "../bookings/bookingControls";
import { atHour, clockTime, DAY, libraryDay } from "../bookings/bookingService";
import { s } from "../bookings/bookingStyles";
import { equipment, type Equipment } from "../rooms/roomService";
import { admin } from "../../shared/preview";
import { DateTimePicker } from "../../shared/DateTimePicker";
import { impactSummary, localTime, maintenanceErrors } from "./adminUi";
import { Choice } from "../../shared/Choice";
import { a } from "./adminControls";
import { periodRange, type CatalogRoom, type Period, type Review } from "./adminService";

export function RoomForm({ room, session, onSaved }: { room?: CatalogRoom; session: Session; onSaved: (room: CatalogRoom) => void }) {
  const [floor, setFloor] = useState(room?.floor ?? 1);
  const [number, setNumber] = useState(room?.number ?? "");
  const [capacity, setCapacity] = useState(room ? String(room.capacity) : "");
  const [items, setItems] = useState<Equipment[]>(room?.equipment ?? []);
  const [error, setError] = useState("");
  function save() {
    try { onSaved(admin.saveRoom(session, { floor, number, capacity: Number(capacity), equipment: items }, room?.id)); }
    catch (err) { setError((err as Error).message); }
  }
  return <>
    <Text accessibilityRole="header" style={s.formTitle}>{room ? "Sửa thông tin phòng" : "Thêm phòng"}</Text>
    <View style={a.section}>
      <Text style={s.label}>Tầng</Text>
      <View style={a.row}>{[1,2].map(n => <Choice key={n} label={"Tầng " + n} selected={floor === n} onPress={() => setFloor(n)} />)}</View>
      <View style={s.pair}>
        <View style={s.column}><Field label="Số phòng" value={number} onChangeText={setNumber} /></View>
        <View style={s.column}><Field label="Sức chứa" keyboardType="number-pad" value={capacity} onChangeText={setCapacity} /></View>
      </View>
      <Text style={s.label}>Thiết bị</Text>
      <View style={a.row}>{equipment.map(item => <Choice key={item} label={item} selected={items.includes(item)} onPress={() =>
        setItems(current => current.includes(item) ? current.filter(i => i !== item) : [...current, item])} />)}</View>
    </View>
    {!!error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}
    <Action icon="save" label="Lưu phòng" onPress={save} />
  </>;
}

export function MaintenanceForm({ room, session, period, review, onReview, onSaved }: {
  room: CatalogRoom; session: Session; period?: Period; review: Review | null;
  onReview: (review: Review | null) => void; onSaved: () => void;
}) {
  const next = atHour(libraryDay(Date.now() + DAY), 9);
  const [startDay, setStartDay] = useState(libraryDay(period?.start ?? next));
  const [endDay, setEndDay] = useState(libraryDay(period?.end ?? next));
  const [from, setFrom] = useState(clockTime(period?.start ?? next));
  const [to, setTo] = useState(clockTime(period?.end ?? next + 3_600_000));
  const [reason, setReason] = useState(period?.reason ?? "");
  const [urgent, setUrgent] = useState(period?.urgent ?? false);
  const [error, setError] = useState("");
  const [now, setNow] = useState(Date.now);
  const [attempted, setAttempted] = useState(false);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  const errors = maintenanceErrors(startDay, from, endDay, to, reason, now);
  const impact = review ? impactSummary(review, now) : null;
  function submit() {
    setAttempted(true);
    if (!review && Object.values(maintenanceErrors(startDay, from, endDay, to, reason, Date.now())).some(Boolean)) return;
    setError("");
    try {
      if (review) { admin.commit(session, review); onSaved(); return; }
      onReview(admin.review(session, { roomId: room.id, start: localTime(startDay, from), end: localTime(endDay, to), reason, urgent }, period?.id, period?.version));
    } catch (err) { onReview(null); setError((err as Error).message); }
  }
  if (review) return <>
    <Text accessibilityRole="header" style={s.formTitle}>Kiểm tra lịch bảo trì</Text>
    <View style={a.section}><Text style={s.date}>Phòng {room.number} · Tầng {room.floor}</Text>
      <Text style={s.body}>{periodRange(review.period.start, review.period.end)}</Text>
      <Text style={s.body}>{urgent ? "Khẩn cấp" : "Có kế hoạch"} · {reason}</Text></View>
    <View style={review.affected.length ? a.warning : a.section}>
      <Text style={s.date}>{review.affected.length ? "Lịch bị ảnh hưởng · " + review.affected.length : "Khung giờ không có xung đột"}</Text>
      {impact && <View style={s.panel}>
        <Text style={s.label}>{impact.bookings} booking bị hủy · {impact.holds} lượt giữ chỗ bị vô hiệu hóa</Text>
        <Text style={s.body}>{impact.owners.length} chủ booking nhận thông báo mẫu</Text>
        {!!impact.owners.length && <Text style={s.body}>Dự kiến ghi thông báo: {impact.timing}.</Text>}
      </View>}
      {review.affected.map(x => <View key={x.kind+x.id}><Text style={s.label}>{x.kind === "booking" ? "Booking" : "Giữ chỗ"} {x.id} · {x.owner}</Text>
        <Text style={s.body}>{periodRange(x.start,x.end)}</Text></View>)}
      {!!review.affected.length && <Text style={s.warning}>Khi lưu, các booking bị ảnh hưởng sẽ bị hủy và lượt giữ chỗ bị vô hiệu hóa. Thông báo mẫu chỉ ghi sau khi lưu thành công; chưa gửi email/push thật.</Text>}
    </View>
    <Action icon={review.affected.length ? "lock" : "save"} danger={review.affected.length > 0} label={review.affected.length ? "Xác nhận đóng phòng" : "Lưu bảo trì"} onPress={submit} />
  </>;
  return <>
    <Text accessibilityRole="header" style={s.formTitle}>{period ? "Sửa lịch bảo trì" : "Lập lịch bảo trì"}</Text>
    <Text style={s.body}>Phòng {room.number} · Tầng {room.floor} · Giờ thư viện (UTC+7)</Text>
    <View style={a.section}>
      <View style={s.pair}>
        <View style={s.wideColumn}><DateTimePicker label="Ngày bắt đầu" mode="date" value={startDay} onChange={setStartDay}/></View>
        <View style={s.timeColumn}><DateTimePicker label="Giờ bắt đầu" mode="time" value={from} onChange={setFrom}/></View>
      </View>
      {!!errors.start && <Text accessibilityRole="alert" style={s.error}>{errors.start}</Text>}
      <View style={s.pair}>
        <View style={s.wideColumn}><DateTimePicker label="Ngày kết thúc" mode="date" value={endDay} onChange={setEndDay}/></View>
        <View style={s.timeColumn}><DateTimePicker label="Giờ kết thúc" mode="time" value={to} onChange={setTo}/></View>
      </View>
      {!!errors.end && <Text accessibilityRole="alert" style={s.error}>{errors.end}</Text>}
      <Field label="Lý do bảo trì" value={reason} onChangeText={setReason} multiline />
      {attempted && !!errors.reason && <Text accessibilityRole="alert" style={s.error}>{errors.reason}</Text>}
      <View style={a.row}><Choice icon="bookings" selected={!urgent} label="Có kế hoạch" onPress={() => setUrgent(false)} />
        <Choice icon="urgent" selected={urgent} label="Khẩn cấp" onPress={() => setUrgent(true)} /></View>
    </View>
    {!!error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}
    <Action icon="inspect" label="Kiểm tra xung đột" onPress={submit} />
  </>;
}
