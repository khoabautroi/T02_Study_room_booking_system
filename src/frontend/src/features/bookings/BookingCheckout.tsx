import { theme as t } from "../../shared/theme";
import { BackScreen } from "../../shared/BackScreen";
import { Icon } from "../../shared/Icon";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, AppState, Modal, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import type { Session } from "../auth/authService";
import { checkout } from "../../shared/preview";
import { dateText, rangeText, type Selection } from "../rooms/roomService";
import { Action, Field } from "./bookingControls";
import { clockTime, dayLabel, type Booking } from "./bookingService";
import { blue, navy, s } from "./bookingStyles";
import { checkMembers, expiredMessage, HoldUnavailable, type Hold } from "./checkoutService";

type Props = { student: Session; selection: Selection; onReturn: (notice: string) => void; onBookings: () => void };
type Row = { key: number; value: string; touched: boolean };

export function BookingCheckout({ student, selection, onReturn, onBookings }: Props) {
  const [leaving, setLeaving] = useState(false);
  const [hold, setHold] = useState<Hold | null>(null);
  const [receipt, setReceipt] = useState<Booking | null>(null);
  const [rows, setRows] = useState<Row[]>(() => [student.id, "", "", ""].map((value, key) => ({ key, value, touched: false })));
  const nextKey = useRef(4);
  const finished = useRef(false);
  const [now, setNow] = useState(Date.now);
  const [error, setError] = useState("");
  const group = checkMembers(rows.map(row => row.value), student.id);
  const remaining = hold ? Math.max(0, Math.ceil((hold.expiresAt - now) / 1000)) : 0;
  const countdown = [Math.floor(remaining / 60), remaining % 60].map(value => String(value).padStart(2, "0")).join(":");

  useEffect(() => {
    let acquired: Hold;
    try {
      acquired = checkout.acquire(student, selection);
      setNow(Date.now());
      setHold(acquired);
    } catch (err) {
      onReturn(err instanceof Error ? err.message : "Không thể giữ khung giờ đã chọn.");
      return;
    }
    return () => checkout.release(acquired.id, student.id);
  }, [student, selection, onReturn]);

  const leave = useCallback((notice: string) => {
    if (finished.current) return;
    finished.current = true;
    if (hold) checkout.release(hold.id, student.id);
    onReturn(notice);
  }, [hold, student.id, onReturn]);
  useEffect(() => {
    if (!hold || receipt) return;
    const tick = () => {
      const current = Date.now();
      setNow(current);
      if (current >= hold.expiresAt) leave(expiredMessage);
    };
    tick();
    const timer = setInterval(tick, 250);
    const app = AppState.addEventListener("change", state => { if (state === "active") tick(); });
    return () => { clearInterval(timer); app.remove(); };
  }, [hold, receipt, leave]);


  function confirm() {
    if (!hold || finished.current || !group.valid) return;
    try {
      const booking = checkout.confirm(hold.id, student, group.members);
      finished.current = true;
      setReceipt(booking);
    } catch (err) {
      if (err instanceof HoldUnavailable) leave(err.message);
      else setError(err instanceof Error ? err.message : "Không thể xác nhận lịch đặt mẫu.");
    }
  }
  function editRow(key: number, patch: Partial<Pick<Row, "value" | "touched">>) {
    setRows(current => current.map(row => row.key === key ? { ...row, ...patch } : row));
    setError("");
  }
  if (receipt) return <BackScreen onBack={onBookings}><ScrollView contentContainerStyle={c.layout}>
    <View style={[c.summary,c.confirmed]}><View style={c.successIcon}><Icon name="confirmBooking" color="white" size={30}/></View><Text style={c.overline}>BIÊN NHẬN MẪU</Text>
      <Text accessibilityRole="header" style={c.heading}>Đã xác nhận đặt phòng</Text>
      <Text selectable style={c.light}>Mã đặt phòng · {receipt.id}</Text></View>
    <View style={s.panel}><Text style={s.formTitle}>Phòng {receipt.room} · Tầng {receipt.floor}</Text>
      <Text style={s.body}>{dayLabel(receipt.start)} · {clockTime(receipt.start)} – {clockTime(receipt.end)}</Text>
      <Text style={s.body}>Người tạo · {receipt.owner}</Text></View>
    <Text style={s.date}>Thành viên ({receipt.members.length})</Text>
    <View style={s.members}>{receipt.members.map(id => <Text key={id} style={s.member}>{id}</Text>)}</View>
    <Action icon="bookings" label="Xem lịch đặt của tôi" onPress={onBookings} />
  </ScrollView></BackScreen>;
  if (!hold) return <View style={s.state}><ActivityIndicator color={blue} /><Text style={s.body}>Đang kiểm tra khung giờ…</Text></View>;
  return <BackScreen onBack={() => setLeaving(true)} disabled={leaving}>
    <KeyboardAvoidingView style={c.page} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={c.layout}>
        <Text accessibilityRole="header" style={s.formTitle}>Đặt phòng nhóm</Text>
        <View style={c.summary}>
          <View style={c.roomAndTimer}>
            <Text style={[c.heading, c.grow]}>Phòng {selection.room}</Text>
            <View style={c.timer}>
              <Text style={c.overline}>GIỮ CHỖ MẪU</Text>
              <Text style={c.clock} accessibilityLabel={`Còn ${remaining} giây giữ chỗ`}>{countdown}</Text>
            </View>
          </View>
          <Text style={c.light}>{dateText(selection.day)} · {rangeText(selection)}</Text>
        </View>
        <View style={c.roomAndTimer}>
          <Text style={[s.date, c.grow]}>Thành viên ({rows.length})</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Thêm thành viên" style={({ pressed }) => [c.add, pressed && s.pressed]}
            onPress={() => {
              const key = nextKey.current++;
              setRows(current => [...current, { key, value: "", touched: false }]);
            }}>
            <Icon name="addMember" size={18} color="#244FB6" /><Text style={c.addLabel}>Thêm bạn</Text>
          </Pressable>
        </View>
        <Text style={s.body}>Nhập ít nhất 4 MSSV khác nhau, gồm cả MSSV của bạn ({student.id}).</Text>
        <View style={[s.pair,c.fields]}>
          {rows.map((row, i) => <View key={row.key} style={[c.member, rows.length <= 4 ? s.column : c.expanded]}>
            <View style={c.grow}>
              <Field label={`MSSV thành viên ${i + 1}`} caption={`MSSV ${i + 1}`} value={row.value} keyboardType="number-pad"
                onChangeText={value => editRow(row.key, { value, touched: true })}
                onBlur={() => editRow(row.key, { touched: true })} />
              {group.errors[i] && (row.touched || row.value !== "") &&
                <Text accessibilityRole="alert" style={s.error}>{group.errors[i]}</Text>}
            </View>
            {rows.length > 4 && <Pressable accessibilityRole="button" accessibilityLabel={`Xóa dòng ${i + 1}`}
              style={({ pressed }) => [c.remove, pressed && s.pressed]} onPress={() => setRows(current => current.length > 4 ? current.filter(r => r.key !== row.key) : current)}>
              <Icon name="remove" color="#A33238" size={18} /><Text style={s.error}>Xóa</Text></Pressable>}
          </View>)}
        </View>
        {group.groupError && <Text accessibilityRole="alert" style={s.error}>{group.groupError}</Text>}
        {!!error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}
        <View style={s.pair}>
          <Action compact icon="release" secondary danger label="Hủy và nhả chỗ" onPress={() => leave("Đã nhả khung giờ vừa giữ.")} />
          <Action compact icon="confirmBooking" label="Xác nhận đặt phòng" caption="Xác nhận" disabled={!group.valid || !remaining} onPress={confirm} />
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
    {leaving && <Modal transparent onRequestClose={() => setLeaving(false)}>
      <View style={c.backdrop}>
        <View style={c.dialog} accessibilityViewIsModal onAccessibilityEscape={() => setLeaving(false)}>
          <Text accessibilityRole="header" style={s.formTitle}>Rời trang đặt phòng?</Text>
          <Text style={s.body}>Nếu quay lại, bạn sẽ nhả chỗ phòng {selection.room} và mất danh sách vừa nhập.</Text>
          <View style={s.pair}>
            <Action compact icon="edit" secondary label="Tiếp tục nhập" onPress={() => setLeaving(false)} />
            <Action compact icon="release" danger label="Nhả chỗ" onPress={() => leave("Đã nhả khung giờ vừa giữ.")} />
          </View>
        </View>
      </View>
    </Modal>}
  </BackScreen>;
}
const c = StyleSheet.create({
  page: { flex: 1 }, layout: { padding: 20, paddingBottom: 32, gap: 13, width: "100%", maxWidth: 640, alignSelf: "center" },
  roomAndTimer: { flexDirection: "row", alignItems: "center", gap: 8 },
  timer: { alignItems: "flex-end", backgroundColor:"#304A76", paddingHorizontal:12,paddingVertical:8,borderRadius:13 },
  add: { minHeight: 48, flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 10, borderRadius: 12, backgroundColor: "#EDF3FF" },
  addLabel: { fontSize: 14, color: "#244FB6", fontWeight: "700" },
  backdrop: { flex: 1, backgroundColor: "rgba(15,23,48,0.55)", justifyContent: "center", alignItems: "center", padding: 18 },
  dialog: { backgroundColor: "white", borderRadius: 20, padding: 16, gap: 12, width: "100%", maxWidth: 420 },
  summary: { padding: 20, backgroundColor: navy, borderRadius: 22, gap: 9 },
  confirmed:{backgroundColor:"#165638"},successIcon:{width:58,height:58,borderRadius:19,backgroundColor:"#28754D",alignItems:"center",justifyContent:"center"},
  fields:{backgroundColor:t.surface,borderColor:t.line,borderWidth:1,borderRadius:18,padding:14},
  overline: { color: "#BED1FE", fontSize: 12, fontWeight: "700", letterSpacing: 1 },
  heading: { color: "white", fontSize: 21, fontWeight: "800" }, light: { color: "#D8E3FF", fontSize: 15 },
  clock: { color: "white", fontSize: 27, fontWeight: "800", fontVariant: ["tabular-nums"] },
  expanded: { flexBasis: 220, flexGrow: 1 },
  member: { flexDirection: "row", gap: 10, alignItems: "center" }, grow: { flex: 1 },
  remove: { alignSelf: "flex-start", marginTop: 23, minHeight: 48, minWidth: 64, paddingHorizontal: 7, gap: 5, flexDirection: "row", borderRadius: 12, backgroundColor: "#FFF0F0", alignItems: "center", justifyContent: "center" },
});
