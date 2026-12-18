import { theme as t } from "../../shared/theme";
import { useState, useSyncExternalStore } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { admin, bookingData } from "../../shared/preview";
import type { Session } from "../auth/authService";
import { periodRange } from "../admin/adminService";
import { clockTime, dayLabel } from "./bookingService";
import { s } from "./bookingStyles";
import { Action } from "./bookingControls";
import { Choice } from "../../shared/Choice";
import { notificationReads } from "./notificationReads";
import { Icon } from "../../shared/Icon";

const titles = { confirmed: "Đã xác nhận đặt phòng", cancelled: "Đã hủy lịch đặt", reminder: "Sắp đến giờ đặt phòng" };
const noEvents = () => 0;
const noSubscription = () => () => {};
function notificationsFor(session: Session | null) {
  if (!session) return [];
  const maintenance = admin.notifications(session).map(n => ({ id: "maintenance/" + n.id, createdAt: n.createdAt,
    title: (n.urgent ? "Bảo trì khẩn cấp" : "Bảo trì có kế hoạch") + " · Phòng " + n.room,
    range: "Tầng " + n.floor + " · " + periodRange(n.start, n.end),
    body: n.reason, detail: "Lịch đặt trùng khoảng bảo trì của bạn đã được hủy.",
    bookingIds: n.bookingIds }));
  const bookings = (bookingData?.notifications.forSession(session) ?? []).map(n => ({
    id: "booking/" + n.id, createdAt: n.createdAt,
    title: titles[n.kind] + " · Phòng " + n.room, range: "Tầng " + n.floor + " · " + periodRange(n.start, n.end),
    body: "Mã lịch: " + n.bookingId, detail: n.owner === session.id ? "" : "Bạn là thành viên của lịch đặt này.",
    bookingIds: n.owner === session.id ? [n.bookingId] : [] }));
  return [...maintenance, ...bookings].sort((a,b) => b.createdAt - a.createdAt);
}
function useNotices(session: Session | null) {
  useSyncExternalStore(bookingData?.notifications.subscribe ?? noSubscription,
    bookingData?.notifications.getSnapshot ?? noEvents, noEvents);
  useSyncExternalStore(notificationReads.subscribe, notificationReads.getSnapshot, noEvents);
  const items = notificationsFor(session);
  return {items, unread: items.filter(n => !notificationReads.isRead(session?.id ?? "",n.id)).length};
}
export function useUnreadCount(session: Session | null) { return useNotices(session).unread; }

export function NotificationsScreen({ session, onBooking }: { session: Session; onBooking: (id: string) => void }) {
  const {items,unread} = useNotices(session);
  const [onlyUnread, setOnlyUnread] = useState(false);
  const [expanded, setExpanded] = useState<string|null>(null);
  const visible = onlyUnread ? items.filter(n => !notificationReads.isRead(session.id,n.id) || expanded === n.id) : items;
  return <ScrollView contentContainerStyle={s.form}>
    <View style={ns.titleRow}><Text accessibilityRole="header" style={[s.sectionHeader,{flexShrink:1}]}>Thông báo</Text><Text style={ns.count}>{unread} chưa đọc</Text></View>
    <View style={s.pair}>
      <Choice label="Tất cả" selected={!onlyUnread} onPress={() => {setOnlyUnread(false);setExpanded(null);}}/>
      <Choice label="Chưa đọc" selected={onlyUnread} onPress={() => {setOnlyUnread(true);setExpanded(null);}}/>
    </View>
    <Action icon="check" secondary label="Đánh dấu tất cả đã đọc" disabled={!unread} onPress={() => {notificationReads.mark(session.id,items.map(n=>n.id));setExpanded(null);}}/>
    {visible.map(item => {
      const read = notificationReads.isRead(session.id,item.id), open = expanded === item.id;
      return <View key={item.id} style={[s.panel, !read && ns.unread]}>
        <Pressable accessibilityRole="button" accessibilityLabel={item.title + (read ? ", đã đọc" : ", chưa đọc")}
          accessibilityState={{expanded:open}} onPress={() => {notificationReads.mark(session.id,[item.id]);setExpanded(open ? null : item.id);}}
          style={ns.header}>
          <View style={[ns.icon,!read && ns.activeIcon]}><Icon name={item.id.startsWith("maintenance/") ? "maintenance" : "notifications"} color={read?t.muted:t.primary} size={21}/></View>
          <View style={ns.content}>
            <Text style={s.date}>{item.title}</Text>
            <Text style={s.body}>{item.range}</Text>
            <Text style={read ? ns.readLabel : ns.newLabel}>{read ? "Đã đọc" : "Chưa đọc"}</Text>
          </View>
          <Icon name={open ? "collapse" : "expand"} size={20}/>
        </Pressable>
        {open && <>
          <Text style={s.body}>{item.body}</Text>{!!item.detail && <Text style={s.body}>{item.detail}</Text>}
          <Text style={s.label}>Ghi nhận mẫu · {dayLabel(item.createdAt)} {clockTime(item.createdAt)}</Text>
          {item.bookingIds.map(id => <Action key={id} icon="bookings" secondary label={"Xem lịch " + id} onPress={()=>onBooking(id)}/>)}
        </>}
      </View>;
    })}
    {!visible.length && <View style={s.state}><View style={s.emptyIcon}><Icon name="notifications" color={t.primary} size={28}/></View><Text style={s.date}>{onlyUnread ? "Đã đọc hết thông báo" : "Chưa có thông báo"}</Text><Text style={[s.body,s.centered]}>Thông tin về lịch đặt phòng sẽ xuất hiện tại đây.</Text></View>}
  </ScrollView>;
}
const ns = StyleSheet.create({
  unread:{backgroundColor:"#F0F5FF",borderWidth:1,borderColor:"#ADC1ED"},
  titleRow:{flexDirection:"row",alignItems:"center",justifyContent:"space-between",gap:8},
  count:{backgroundColor:t.soft,paddingHorizontal:10,paddingVertical:6,borderRadius:10,color:t.primaryDark,fontWeight:"700",fontSize:13},
  icon:{alignSelf:"flex-start",width:40,height:40,borderRadius:13,backgroundColor:t.canvas,alignItems:"center",justifyContent:"center"},
  activeIcon:{backgroundColor:"#DCE7FF"},newLabel:{fontSize:12,color:t.primaryDark,fontWeight:"700"},readLabel:{fontSize:12,color:t.muted},
  header:{flexDirection:"row",alignItems:"center",gap:10,minHeight:48},content:{flex:1,gap:4}
});
