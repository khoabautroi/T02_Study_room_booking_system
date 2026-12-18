import { Icon } from "../../shared/Icon";
import { theme as t } from "../../shared/theme";
import { useState } from "react";
import { Modal, ScrollView, StyleSheet, Text, View } from "react-native";
import {
  bookingStatus, canChange, clockTime, dayLabel, isLate, libraryDay,
  type Booking, type Changes, type Student,
} from "./bookingService";
import { Action, Field } from "./bookingControls";
import { s } from "./bookingStyles";

type Props = {
  booking: Booking; student: Student; staff?: boolean; now: number; editing: boolean; busy: boolean; error: string;
  onEdit: () => void; onCancel: (warned: boolean) => void; onSave: (changes: Changes) => void; onClearError: () => void;
};

export function BookingDetails({ booking, student, staff = false, now, editing, busy, error, onEdit, onCancel, onSave, onClearError }: Props) {
  const [confirming, setConfirming] = useState(false);
  const [date, setDate] = useState(libraryDay(booking.start));
  const [start, setStart] = useState(clockTime(booking.start));
  const [end, setEnd] = useState(clockTime(booking.end));
  const [members, setMembers] = useState(booking.members.join("\n"));
  const [inputError, setInputError] = useState("");
  const editable = staff ? !booking.cancelled && booking.end > now : canChange(booking, student, now);
  const cancellable = editable && booking.start > now;
  const ongoing = booking.start <= now;
  const late = !staff && isLate(booking.start, now);
  const range = dayLabel(booking.start) + " · " + clockTime(booking.start) + " – " + clockTime(booking.end);
  function dismiss() {
    if (busy) return;
    setConfirming(false);
    onClearError();
  }
  function save() {
    const from = Date.parse(date + "T" + start + ":00+07:00");
    const to = Date.parse(date + "T" + end + ":00+07:00");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || ![start, end].every(t => /^([01]\d|2[0-3]):00$/.test(t)) ||
      !Number.isFinite(from) || libraryDay(from) !== date) {
      setInputError("Nhập ngày hợp lệ và giờ theo định dạng HH:00."); return;
    }
    setInputError("");
    onSave({ start: from, end: to, members: members.split("\n").map(id => id.trim()) });
  }
  return (
    <ScrollView contentContainerStyle={s.form} keyboardShouldPersistTaps="handled">
      <View style={styles.summary}>
        <View style={styles.summaryIcon}><Icon name="bookings" size={23} color="white"/></View>
        <Text style={styles.summaryTitle}>Phòng {booking.room} · Tầng {booking.floor}</Text>
        <Text style={styles.summaryMeta}>{booking.id}</Text>
        <View style={[s.badge, (booking.cancelled || booking.end <= now) && s.quietBadge, booking.cancelled && s.cancelledBadge]}><Text style={[s.badgeText,(booking.cancelled || booking.end <= now) && s.quietText,booking.cancelled && s.cancelledText]}>{bookingStatus(booking,now)}</Text></View>
        <Text style={styles.summaryMeta}>{range}</Text><Text style={styles.summaryMeta}>Người tạo · {booking.owner}</Text>
      </View>
      {editing && editable ? <>
        <Field label="Ngày (YYYY-MM-DD)" value={date} onChangeText={setDate} editable={!busy && !ongoing} />
        <View style={s.pair}>
          <View style={s.column}><Field label="Giờ bắt đầu (HH:00)" caption="Giờ bắt đầu" value={start} onChangeText={setStart} editable={!busy && !ongoing} /></View>
          <View style={s.column}><Field label="Giờ kết thúc (HH:00)" caption="Giờ kết thúc" value={end} onChangeText={setEnd} editable={!busy} /></View>
        </View>
        <Field label="MSSV thành viên (mỗi dòng một MSSV)" multiline value={members}
          style={[s.input, styles.memberList]} textAlignVertical="top"
          onChangeText={setMembers} editable={!busy} />
        <Action icon="save" label="Lưu thay đổi" disabled={busy} onPress={save} />
      </> : <>
        <View style={s.panel}>
          <Text style={s.label}>Thành viên ({booking.members.length})</Text>
          <View style={s.members}>{booking.members.map(id => <Text key={id} style={s.member}>{id}</Text>)}</View>
        </View>
        {editable && <View style={s.pair}>
          <Action compact icon="edit" label="Sửa lịch đặt" onPress={onEdit} />
          {cancellable && <Action compact icon="cancelBooking" danger label="Hủy lịch đặt" secondary onPress={() => setConfirming(true)} />}
        </View>}
      </>}
      {!(confirming && cancellable) && !!(inputError || error) && <Text accessibilityRole="alert" style={s.error}>{inputError || error}</Text>}
      {confirming && cancellable && <Modal transparent visible onRequestClose={dismiss}>
        <View style={styles.backdrop}>
          <View accessibilityViewIsModal style={styles.card} onAccessibilityEscape={dismiss}>
            <Text accessibilityRole="header" style={s.formTitle}>Hủy lịch phòng {booking.room}?</Text>
            <Text style={s.body}>{range}</Text>
            {late && <Text style={s.warning}>Còn dưới 24 giờ. Khi xác nhận, app sẽ nhả chỗ và ghi thông báo mẫu cho thủ thư.</Text>}
            {!!error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}
            <View style={s.pair}>
              <Action compact icon="confirmBooking" label="Giữ lịch đặt" secondary disabled={busy} onPress={dismiss} />
              <Action compact icon="cancelBooking" label="Xác nhận hủy" danger disabled={busy} onPress={() => onCancel(late)} />
            </View>
          </View>
        </View>
      </Modal>}
    </ScrollView>
  );
}
const styles = StyleSheet.create({
  summary:{backgroundColor:t.ink,borderRadius:20,padding:18,gap:8},
  summaryIcon:{width:38,height:38,borderRadius:12,backgroundColor:"#345181",alignItems:"center",justifyContent:"center"},
  summaryTitle:{color:"white",fontSize:23,fontWeight:"800"},summaryMeta:{color:"#DCE8FF",fontSize:14,lineHeight:21},
  memberList: { minHeight: 120 },
  backdrop: { flex: 1, justifyContent: "center", alignItems: "center", backgroundColor: "rgba(15, 23, 48, 0.55)", padding: 22 },
  card: { width: "100%", maxWidth: 420, padding: 16, gap: 14, borderRadius: 20, backgroundColor: "white" },
});
