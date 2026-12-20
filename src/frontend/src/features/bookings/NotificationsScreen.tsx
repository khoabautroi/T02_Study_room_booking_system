import { authPreview, origin } from "../auth/config";
import { client } from "../../shared/live";
import { useState, useEffect, useSyncExternalStore } from "react";
import { ScrollView, Text, View } from "react-native";
import { admin, bookingData } from "../../shared/preview";
import type { Session } from "../auth/authService";
import { periodRange } from "../admin/adminService";
import { clockTime, dayLabel } from "./bookingService";
import { s } from "./bookingStyles";

const titles = { confirmed: "Đã xác nhận đặt phòng", cancelled: "Đã hủy lịch đặt", reminder: "Sắp đến giờ đặt phòng" };
const noEvents = () => 0;
const noSubscription = () => () => {};
export function NotificationsScreen({ session }: { session: Session }) {
  useSyncExternalStore(bookingData?.notifications.subscribe ?? noSubscription,
    bookingData?.notifications.getSnapshot ?? noEvents, noEvents);
  type Notices = ReturnType<typeof admin.notifications>;
  const [messages, setMessages] = useState<Notices>([]);
  const [status, setStatus] = useState(authPreview ? "" : "Đang tải…");
  useEffect(() => {
    if (authPreview) return;
    let active = true;
    setMessages([]);
    setStatus("Đang tải…");
    client(origin, session)<Notices>("/bookings/maintenance-notices").then(data => {
      if (active) { setMessages(data); setStatus(""); }
    }).catch(e => { if (active) setStatus(e.message); });
    return () => { active = false; };
  }, [session]);
  const maintenance = (authPreview ? admin.notifications(session) : messages).map(n => ({ id: n.id, createdAt: n.createdAt,
    title: (n.urgent ? "Bảo trì khẩn cấp" : "Bảo trì có kế hoạch") + " · Phòng " + n.room,
    range: "Tầng " + n.floor + " · " + periodRange(n.start, n.end),
    body: n.reason, detail: "Lịch đặt trùng khoảng bảo trì của bạn đã được hủy." }));
  const bookings = (bookingData?.notifications.forSession(session) ?? []).reverse().map(n => ({ id: n.id, createdAt: n.createdAt,
    title: titles[n.kind] + " · Phòng " + n.room, range: "Tầng " + n.floor + " · " + periodRange(n.start, n.end),
    body: n.bookingId, detail: "" }));
  const items = [...maintenance, ...bookings].sort((a,b) => b.createdAt - a.createdAt);
  return <ScrollView contentContainerStyle={s.form}>
    <Text accessibilityRole="header" style={s.formTitle}>Thông báo</Text>
    {items.map(item => <View key={item.id} style={s.panel}>
      <Text style={s.date}>{item.title}</Text><Text style={s.body}>{item.range}</Text>
      <Text style={s.body}>{item.body}</Text>{!!item.detail && <Text style={s.body}>{item.detail}</Text>}
      <Text style={s.label}>{dayLabel(item.createdAt)} {clockTime(item.createdAt)}</Text>
    </View>)}
    {!!status && <Text style={s.body}>{status}</Text>}
    {!status && !items.length && <Text style={s.body}>Bạn chưa có thông báo.</Text>}
  </ScrollView>;
}
