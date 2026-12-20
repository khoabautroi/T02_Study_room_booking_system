import { useState } from "react";
import { Text, View } from "react-native";
import type { Session } from "../auth/authService";
import { Action, Field } from "../bookings/bookingControls";
import { atHour, clockTime, DAY, libraryDay } from "../bookings/bookingService";
import { s } from "../bookings/bookingStyles";
import { equipment, type Equipment } from "../rooms/roomService";
import { authPreview, origin } from "../auth/config";
import { ApiError, client } from "../../shared/live";
import { admin } from "../../shared/preview";
import { Choice } from "../../shared/Choice";
import { a } from "./adminControls";
import { periodRange, type CatalogRoom, type Period, type Review } from "./adminService";

export function RoomForm({ room, session, onSaved }: { room?: CatalogRoom; session: Session; onSaved: (room: CatalogRoom) => void }) {
  const [floor, setFloor] = useState(room?.floor ?? 1);
  const [number, setNumber] = useState(room?.number ?? "");
  const [capacity, setCapacity] = useState(room ? String(room.capacity) : "");
  const [items, setItems] = useState<Equipment[]>(room?.equipment ?? []);
  const [error, setError] = useState("");
  const [busy,setBusy] = useState(false);
  async function save() {
    if (busy) return;
    if (!authPreview) {
      setBusy(true);
      try {
        const saved = await client(origin,session)<CatalogRoom>(
          "/admin/rooms" + (room ? "/" + encodeURIComponent(room.id) : ""), room ? "PUT" : "POST",
          { floor, number, capacity: Number(capacity), equipment: items, status: room?.locked ? "Locked" : "Active" });
        onSaved(saved);
      } catch (err) { setError((err as Error).message); }
      finally { setBusy(false); }
      return;
    }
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
    <Action icon="save" disabled={busy} label="Lưu phòng" onPress={save} />
  </>;
}

function localTime(day: string, time: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return NaN;
  const parsed = Date.parse(day + "T" + time + ":00+07:00");
  return Number.isFinite(parsed) && libraryDay(parsed) === day ? parsed : NaN;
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
  const [busy,setBusy] = useState(false);
  async function submit() {
    if (busy) return;
    if (!authPreview) {
      setBusy(true);
      setError("");
      const start = localTime(startDay, from), end = localTime(endDay, to);
      try {
        if (!Number.isFinite(start) || !Number.isFinite(end) || startDay !== endDay ||
            start < Date.now() || end <= start || start % 3600000 || end % 3600000 ||
            from < "07:00" || to > "17:00" || !reason.trim())
          throw new Error("Nhập lý do và chọn giờ tròn trong tương lai, cùng ngày từ 07:00 đến 17:00.");
        const draft = {roomId: room.id, start, end, reason, urgent, id:"", version:0};
        const payload = {roomId: room.id, day:startDay, startHour:Number(from.slice(0,2)),
          endHour:Number(to.slice(0,2)), reason, urgent};
        const api = client(origin,session);
        if (!review) {
          const check = await api<Pick<Review,"affected"|"reviewKey">>("/admin/maintenance/review","POST",payload);
          onReview({period:draft,previousVersion:0,...check});
        } else {
          await api("/admin/maintenance","POST",{...payload,reviewKey: review.reviewKey});
          onSaved();
        }
      } catch (err) {
        onReview(null);
        setError(err instanceof ApiError && err.status===409 ? "Lịch đã thay đổi hoặc trùng bảo trì. Vui lòng kiểm tra lại." : (err as Error).message);
      } finally { setBusy(false); }
      return;
    }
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
      {review.affected.map(x => <View key={x.kind+x.id}><Text style={s.label}>{x.kind === "booking" ? "Booking" : "Giữ chỗ"} {x.id} · {x.owner}</Text>
        <Text style={s.body}>{periodRange(x.start,x.end)}</Text></View>)}
      {!!review.affected.length && <Text style={s.warning}>Khi lưu, các booking trên sẽ bị hủy và lượt giữ chỗ sẽ được nhả. Chủ booking sẽ thấy thông báo trong ứng dụng.</Text>}
    </View>
    <Action secondary icon="edit" label="Quay lại chỉnh sửa" disabled={busy} onPress={() => onReview(null)} />
    <Action disabled={busy} icon={review.affected.length ? "lock" : "save"} danger={review.affected.length > 0} label={review.affected.length ? "Xác nhận đóng phòng" : "Lưu bảo trì"} onPress={submit} />
  </>;
  return <>
    <Text accessibilityRole="header" style={s.formTitle}>{period ? "Sửa lịch bảo trì" : "Lập lịch bảo trì"}</Text>
    <Text style={s.body}>Phòng {room.number} · Tầng {room.floor} · Giờ thư viện (UTC+7)</Text>
    <View style={a.section} key={busy ? "busy" : "idle"} pointerEvents={busy ? "none" : "auto"}>
      <View style={s.pair}>
        <View style={s.wideColumn}><Field label="Ngày bắt đầu (YYYY-MM-DD)" caption="Ngày bắt đầu"
          placeholder="YYYY-MM-DD" value={startDay} onChangeText={setStartDay} /></View>
        <View style={s.timeColumn}><Field label="Giờ bắt đầu (HH:mm)" caption="Giờ bắt đầu"
          placeholder="HH:mm" value={from} onChangeText={setFrom} /></View>
      </View>
      <View style={s.pair}>
        <View style={s.wideColumn}><Field label="Ngày kết thúc (YYYY-MM-DD)" caption="Ngày kết thúc"
          placeholder="YYYY-MM-DD" value={endDay} onChangeText={setEndDay} /></View>
        <View style={s.timeColumn}><Field label="Giờ kết thúc (HH:mm)" caption="Giờ kết thúc"
          placeholder="HH:mm" value={to} onChangeText={setTo} /></View>
      </View>
      <Field label="Lý do bảo trì" value={reason} onChangeText={setReason} multiline />
      <View style={a.row}><Choice icon="bookings" selected={!urgent} label="Có kế hoạch" onPress={() => setUrgent(false)} />
        <Choice icon="urgent" selected={urgent} label="Khẩn cấp" onPress={() => setUrgent(true)} /></View>
    </View>
    {!!error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}
    <Action disabled={busy} icon="inspect" label="Kiểm tra xung đột" onPress={submit} />
  </>;
}
