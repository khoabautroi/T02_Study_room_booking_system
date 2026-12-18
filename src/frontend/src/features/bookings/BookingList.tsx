import { Icon } from "../../shared/Icon";
import { ActivityIndicator, FlatList, Pressable, Text, View } from "react-native";
import { bookingStatus, clockTime, dayLabel, groupBookings, type Booking, type Group } from "./bookingService";
import { Action } from "./bookingControls";
import { blue, muted, s } from "./bookingStyles";

export type ListState =
  | { kind: "loading" } | { kind: "error"; message: string } | { kind: "ready"; rows: Booking[] };

type Props = {
  state: ListState; group: Group; now: number; notice: string;
  onGroup: (group: Group) => void; onOpen: (booking: Booking) => void; onRetry: () => void;
};

export function BookingList({ state, group, now, notice, onGroup, onOpen, onRetry }: Props) {
  if (state.kind === "loading") return <View style={s.state}>
    <ActivityIndicator color={blue} /><Text style={s.body}>Đang tải lịch đặt…</Text>
  </View>;
  if (state.kind === "error") return <View style={s.state}>
    <Text accessibilityRole="alert" style={s.error}>{state.message}</Text>
    <Action icon="refresh" label="Thử lại" onPress={onRetry} />
  </View>;
  const rows = groupBookings(state.rows, group, now);
  const upcoming = state.rows.filter(b => !b.cancelled && b.start > now).length;
  return <>
    <View style={s.controls}>
      <Text style={s.summary}>Bạn có <Text style={s.count}>{upcoming}</Text> lượt đặt sắp tới</Text>
      <View accessibilityRole="tablist" style={s.tabs}>
        {(["current", "previous"] as const).map(key => (
          <Pressable key={key} accessibilityRole="tab" accessibilityState={{ selected: key === group }} aria-selected={key === group}
            onPress={() => onGroup(key)} style={({ pressed }) => [s.tab, key === group && s.selectedTab, pressed && s.pressed]}>
            <Icon name={key === "current" ? "bookings" : "history"} color={key === group ? "white" : muted} size={17} />
            <Text style={[s.tabText, key === group && s.white]}>
              {key === "current" ? "Hiện tại / Sắp tới" : "Lịch sử"}
            </Text>
          </Pressable>
        ))}
      </View>
      {!!notice && <Text accessibilityLiveRegion="polite" style={s.notice}>{notice}</Text>}
    </View>
    <FlatList key={group} data={rows} keyExtractor={item => item.id} contentContainerStyle={s.list}
      ListEmptyComponent={<View style={s.state}><View style={s.emptyIcon}><Icon name="bookings" size={29} color={blue}/></View><Text style={s.date}>{group === "current" ? "Chưa có lịch đặt" : "Chưa có lịch sử"}</Text><Text style={[s.body,s.centered]}>
        {group === "current" ? "Bạn chưa có lịch hiện tại hoặc sắp tới." : "Chưa có lịch đặt trước đây."}
      </Text></View>}
      renderItem={({ item }) => {
        const history = group === "previous";
        return (
          <Pressable accessibilityRole="button"
            accessibilityLabel={`Phòng ${item.room}, tầng ${item.floor}, ${dayLabel(item.start)}, ${clockTime(item.start)} – ${clockTime(item.end)}, ${item.members.length} thành viên, ${bookingStatus(item, now)}`}
            onPress={() => onOpen(item)} style={({ pressed }) => [s.row, pressed && s.pressed]}>
            <View style={[s.tile, item.floor === 1 && s.tileWarm]}>
              <Text style={s.tileLabel}>Phòng</Text><Text style={s.room}>{item.room}</Text>
              <Text style={s.tileLabel}>Tầng {item.floor}</Text>
            </View>
            <View style={s.rowBody}>
              <Text style={s.date}>{dayLabel(item.start)}</Text>
              <Text style={s.body}>{item.id}</Text>
              <Text style={s.body}>{clockTime(item.start)} – {clockTime(item.end)}</Text>
              <Text style={s.body}>{item.members.length} thành viên</Text>
              <View style={[s.badge, history && s.quietBadge, item.cancelled && s.cancelledBadge]}>
                <Text style={[s.badgeText, history && s.quietText, item.cancelled && s.cancelledText]}>{bookingStatus(item, now)}</Text>
              </View>
            </View>
            <Icon name="open" size={22} />
          </Pressable>
        );
      }} />
  </>;
}
