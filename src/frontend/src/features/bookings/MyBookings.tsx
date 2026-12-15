import { useEffect, useState } from "react";
import { Alert, Button, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";

import { authHeaders, type Session } from "../auth/SignIn";

type Booking = {
  bookingId: string;
  roomId: string;
  day: string;
  startHour: number;
  endHour: number;
  ownerId: string;
  participantIds: string[];
  status: "confirmed" | "cancelled";
  editable: boolean;
  lateCancellation: boolean;
};

type Schedule = { current: Booking[]; history: Booking[] };
type Props = {
  apiUrl: string;
  session: Session;
  onBack: () => void;
  onExpired: () => void;
};

function hour(value: number) {
  return String(value).padStart(2, "0") + ":00";
}

function bookingSummary(item: Booking) {
  return item.roomId + " · " + item.day.split("-").reverse().join("/") +
    " · " + hour(item.startHour) + "–" + hour(item.endHour);
}

export function MyBookings({ apiUrl, session, onBack, onExpired }: Props) {
  const [schedule, setSchedule] = useState<Schedule>({ current: [], history: [] });
  const [tab, setTab] = useState<keyof Schedule>("current");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);
  const [editing, setEditing] = useState<Booking | null>(null);
  const base = apiUrl.replace(/\/$/, "") + "/api/v1/bookings";

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);
    async function load() {
      setLoading(true);
      setError("");
      try {
        const response = await fetch(base + "/mine", {
          headers: authHeaders(session), signal: controller.signal,
        });
        if (!active) return;
        if (response.status === 401) return onExpired();
        if (!response.ok) throw new Error();
        const data: Schedule = await response.json();
        if (active) setSchedule(data);
      } catch {
        if (active) {
          setSchedule({ current: [], history: [] });
          setError("Chưa tải được lịch. Hãy kiểm tra kết nối rồi thử lại.");
        }
      } finally {
        clearTimeout(timeout);
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
      clearTimeout(timeout);
      controller.abort();
    };
  }, [base, session, reload, onExpired]);

  async function change(item: Booking, updates?: object) {
    if (saving) return;
    setSaving(true);
    setError("");
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);
    try {
      const response = await fetch(base + "/" + encodeURIComponent(item.bookingId), {
        method: updates ? "PATCH" : "DELETE",
        headers: { ...authHeaders(session), "Content-Type": "application/json" },
        body: updates ? JSON.stringify(updates) : undefined,
        signal: controller.signal,
      });
      if (response.status === 401) return onExpired();
      if (!response.ok) {
        const messages: Record<number, string> = {
          403: "Bạn chỉ có thể thay đổi lịch của mình.",
          404: "Không tìm thấy phòng hoặc lịch đặt.",
          409: "Khung giờ đã bận hoặc lịch không còn sửa được. Hãy tải lại lịch.",
          422: "Kiểm tra ngày trong tuần hiện tại, giờ từ 07–17 và danh sách MSSV.",
        };
        setError(messages[response.status] ?? "Chưa lưu được thay đổi. Vui lòng thử lại.");
        return;
      }
      setEditing(null);
      setReload(value => value + 1);
      Alert.alert(updates ? "Đã cập nhật lịch" : "Đã hủy lịch", item.roomId);
    } catch {
      setError("Mất kết nối. Hãy tải lại lịch để kiểm tra kết quả.");
    } finally {
      clearTimeout(timeout);
      setSaving(false);
    }
  }

  function cancel(item: Booking) {
    const warning = item.lateCancellation
      ? "\nCòn dưới 24 giờ. Thủ thư sẽ nhận thông báo khi bạn hủy."
      : "";
    Alert.alert("Hủy lịch đặt phòng?", bookingSummary(item) + warning, [
      { text: "Giữ lịch", style: "cancel" },
      { text: "Hủy lịch", style: "destructive", onPress: () => void change(item) },
    ]);
  }

  return (
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.page}>
      <Text style={styles.title}>Lịch đặt của tôi</Text>
      {error !== "" && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
      {editing ? (
        <EditForm item={editing} saving={saving}
          onClose={() => { setEditing(null); setError(""); }}
          onSave={updates => void change(editing, updates)} />
      ) : (
        <>
          <View style={styles.actions}>
            <Button title="Hiện tại" disabled={tab === "current" || saving} onPress={() => setTab("current")} />
            <Button title="Lịch sử" disabled={tab === "history" || saving} onPress={() => setTab("history")} />
          </View>
          {loading && <Text>Đang tải lịch…</Text>}
          {!loading && !error && schedule[tab].length === 0 &&
            <Text>{tab === "current" ? "Bạn chưa có lịch đang diễn ra hoặc sắp tới." : "Chưa có lịch sử đặt phòng."}</Text>}
          {!loading && schedule[tab].map(item => (
            <View key={item.bookingId} style={styles.card}>
              <Text style={styles.heading}>{bookingSummary(item)}</Text>
              <Text>{item.status === "cancelled" ? "Đã hủy" :
                tab === "history" ? "Đã kết thúc" : item.editable ? "Sắp tới" : "Đang diễn ra"}</Text>
              <Text selectable>MSSV: {item.participantIds.join(", ")}</Text>
              {item.editable && <View style={styles.actions}>
                <Button title="Chỉnh sửa" disabled={saving}
                  onPress={() => { setError(""); setEditing(item); }} />
                <Button title="Hủy lịch" color="#ac2828" disabled={saving} onPress={() => cancel(item)} />
              </View>}
            </View>
          ))}
          <Button title="Tải lại lịch" disabled={loading || saving} onPress={() => setReload(value => value + 1)} />
          <Button title="Về trang chủ" disabled={saving} onPress={onBack} />
        </>
      )}
    </ScrollView>
  );
}

function EditForm({ item, onSave, onClose, saving }: {
  item: Booking; onSave: (updates: object) => void; onClose: () => void; saving: boolean;
}) {
  const [room, setRoom] = useState(item.roomId);
  const [day, setDay] = useState(item.day);
  const [start, setStart] = useState(String(item.startHour));
  const [end, setEnd] = useState(String(item.endHour));
  const [roster, setRoster] = useState(item.participantIds.join(", "));
  const participants = roster.split(",").map(value => value.trim());
  const validHours = /^\d{1,2}$/.test(start) && /^\d{1,2}$/.test(end) &&
    Number(start) >= 7 && Number(start) < Number(end) && Number(end) <= 17;
  const valid = Boolean(room.trim()) && /^\d{4}-\d{2}-\d{2}$/.test(day) && validHours &&
    participants.length >= 4 && participants.includes(item.ownerId) && participants.every(Boolean) && new Set(participants).size === participants.length;
  const fields = [
    { label: "Phòng", value: room, update: setRoom },
    { label: "Ngày (YYYY-MM-DD)", value: day, update: setDay },
    { label: "Giờ bắt đầu (07–16)", value: start, update: setStart },
    { label: "Giờ kết thúc (08–17)", value: end, update: setEnd },
    { label: "MSSV cách nhau bằng dấu phẩy", value: roster, update: setRoster, multiline: true },
  ];
  return (
    <View style={styles.card}>
      {fields.map(field => <View key={field.label}>
        <Text>{field.label}</Text>
        <TextInput accessibilityLabel={field.label} style={styles.input} value={field.value}
          editable={!saving} onChangeText={field.update} autoCapitalize="none" autoCorrect={false}
          multiline={field.multiline} />
      </View>)}
      <Text>Cần ít nhất 4 MSSV khác nhau, bao gồm bạn.</Text>
      <Button title="Lưu thay đổi" disabled={!valid || saving} onPress={() => onSave({
        roomId: room.trim(), day, startHour: Number(start), endHour: Number(end),
        participantIds: participants,
      })} />
      <Button title="Quay lại" disabled={saving} onPress={onClose} />
    </View>
  );
}

const styles = StyleSheet.create({
  page: { paddingHorizontal: 20, paddingVertical: 48, gap: 16 },
  title: { fontSize: 24, fontWeight: "700" },
  heading: { fontSize: 17, fontWeight: "600" },
  actions: { flexDirection: "row", gap: 12, flexWrap: "wrap" },
  card: { borderWidth: 1, borderColor: "#bacbd7", borderRadius: 12, padding: 16, gap: 12 },
  input: { borderWidth: 1, borderColor: "#657788", borderRadius: 6, padding: 10, marginTop: 4 },
  error: { color: "#9a1c1c" },
});
