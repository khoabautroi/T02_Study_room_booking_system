import { BackScreen } from "../../shared/BackScreen";
import { Icon } from "../../shared/Icon";
import { useEffect, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { admin, lateCancellations } from "../../shared/preview";
import type { Session } from "../auth/authService";
import { Action, Field } from "../bookings/bookingControls";
import { s } from "../bookings/bookingStyles";
import { Choice } from "../../shared/Choice";
import { a, FilterButton } from "./adminControls";
import { AdminBookings } from "./AdminBookings";
import { MaintenanceForm, RoomForm } from "./AdminForms";
import { matchesRoomStatus, roomFilters, roomMaintenance, type RoomFilter } from "./adminUi";
import { periodRange, type Period, type Review } from "./adminService";

type Page = { kind: "list" | "add" | "bookings" } | { kind: "room" | "edit"; id: string } | { kind: "maintenance"; id: string; period?: Period };

export function AdminDashboard({ session, onLogout }: { session: Session; onLogout: () => void }) {
  const [page, setPage] = useState<Page>({ kind: "list" });
  const [search, setSearch] = useState("");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [floor, setFloor] = useState(0);
  const [status, setStatus] = useState<RoomFilter>("Tất cả trạng thái");
  const [review, setReview] = useState<Review | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [now, setNow] = useState(Date.now);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 15000); return () => clearInterval(t); }, []);
  const model = admin.dashboard(session);
  const room = "id" in page ? model.rooms.find(r => r.id === page.id) : undefined;
  const periods = room ? admin.periodsFor(room.id).filter(p => p.end > now) : [];
  const notices = lateCancellations();
  function go(next: Page, notice = "") {
    setPage(next); setReview(null); setDeleting(false); setMessage(notice); setError("");
  }
  function back() {
    if (review) { setReview(null); return; }
    if (deleting) { setDeleting(false); setError(""); return; }
    if ((page.kind === "edit" || page.kind === "maintenance") && room) go({ kind: "room", id: room.id });
    else go({ kind: "list" });
  }
  function toggle() {
    if (!room) return;
    try {
      admin.setLocked(session, room.id, !room.locked);
      go({ kind: "room", id: room.id }, room.locked ? "Đã mở phòng." : "Đã khóa phòng.");
    } catch (err) { setError((err as Error).message); }
  }
  function remove() {
    if (!room) return;
    try { admin.removeRoom(session,room.id); go({ kind: "list" }, "Đã xóa phòng " + room.number + "."); }
    catch (err) { setDeleting(false); setError((err as Error).message); }
  }
  const statusFor = (id: string) => roomMaintenance(admin.periodsFor(id), now);
  const active = model.rooms.filter(r => matchesRoomStatus(r, admin.periodsFor(r.id), now, "Hoạt động")).length;
  const filtered = model.rooms.filter(r => (!floor || r.floor === floor) && r.number.toLowerCase().includes(search.trim().toLowerCase()) &&
    matchesRoomStatus(r, admin.periodsFor(r.id), now, status));
  if (page.kind === "bookings") return <AdminBookings session={session} onExit={() => go({ kind: "list" })} />;
  const filterCount = Number(floor !== 0) + Number(status !== "Tất cả trạng thái");
  const backLabel = review ? "Quay lại chỉnh sửa" : "Trở lại";
  return <BackScreen onBack={page.kind === "list" ? undefined : back} backLabel={backLabel}>
    <ScrollView key={page.kind + (room?.id ?? "")} style={a.page} contentContainerStyle={a.content} keyboardShouldPersistTaps="handled">
      {!!message && <Text accessibilityLiveRegion="polite" style={s.notice}>{message}</Text>}
      {!!error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}
      {page.kind === "list" && <>
        <View style={a.hero}><Text style={a.heroMeta}>StudySpace · Thủ thư</Text>
          <Text accessibilityRole="header" style={a.heroTitle}>Bảng điều hành thư viện</Text>
          <View style={a.metrics}>{[["Tổng phòng",model.total],["Hoạt động",active],["Đã khóa",model.locked],["Đang bảo trì",model.maintenance]].map(([label,value]) =>
            <View key={label} style={a.metric}><Text style={a.value}>{value}</Text><Text style={a.caption}>{label}</Text></View>)}</View>
        </View>
        <View style={s.pair}>
          <Action compact icon="add" label="Thêm phòng" onPress={() => go({ kind: "add" })} />
          <Action compact icon="bookings" label="Quản lý lịch đặt" secondary onPress={() => go({ kind: "bookings" })} />
        </View>
        <View style={a.filters}>
          <View style={a.grow}><Field label="Tìm số phòng" value={search} onChangeText={setSearch} /></View>
          <FilterButton count={filterCount} open={filtersOpen} onPress={() => setFiltersOpen(!filtersOpen)} />
        </View>
        {filtersOpen && <View style={a.filterBody}>
          <View style={a.row}>{[0,1,2].map(n => <Choice key={n} label={n ? "Tầng " + n : "Cả hai tầng"} selected={floor === n} onPress={() => setFloor(n)} />)}</View>
          <View style={a.row}>{roomFilters.map(st => <Choice key={st} label={st} selected={status === st} onPress={() => setStatus(st)} />)}</View>
        </View>}
        {[1,2].map(level => {
          const rows = filtered.filter(r => r.floor === level);
          return !!rows.length && <View key={level} style={a.section}><Text style={s.date}>Tầng {level}</Text>
            {rows.map(r => { const { current, upcoming } = statusFor(r.id); return <Pressable key={r.id} accessibilityRole="button" accessibilityLabel={"Phòng " + r.number + ", tầng " + level}
              style={({ pressed }) => [a.roomRow, pressed && s.pressed]} onPress={() => go({ kind: "room", id: r.id })}>
              <View style={a.tile}><Text style={a.number}>{r.number}</Text></View><View style={a.grow}>
                <Text style={s.label}>{r.locked ? "Đã khóa" : current ? "Đang bảo trì" : "Hoạt động"} · {r.capacity} chỗ</Text>
                {current && <Text style={s.warning}>Đang bảo trì · {periodRange(current.start,current.end)}</Text>}
                {upcoming && <Text style={s.body}>Sắp bảo trì · {periodRange(upcoming.start,upcoming.end)}</Text>}
                <Text style={s.body}>{r.equipment.join(" · ") || "Chưa có thiết bị"}</Text></View><Icon name="open" size={22} />
            </Pressable>; })}</View>;
        })}
        {!filtered.length && <Text style={s.body}>Không có phòng phù hợp.</Text>}
        {!!notices.length && <View style={a.section}>{notices.map(item => <View key={item.id}>
          <Text style={s.date}>Hủy sát giờ · Phòng {item.room}</Text><Text style={s.body}>{periodRange(item.start,item.end)}</Text>
          <Text style={s.body}>{item.id} · MSSV {item.owner}</Text></View>)}</View>}
        <Action icon="logout" label="Đăng xuất" secondary onPress={onLogout} />
      </>}
      {(page.kind === "add" || page.kind === "edit") && <RoomForm session={session} room={room}
        onSaved={updated => go({ kind: "room", id: updated.id }, "Đã lưu thông tin phòng.")} />}
      {page.kind === "room" && room && <>
        <View style={a.hero}>
          <View style={a.sectionTitle}>
            <Text accessibilityRole="header" style={[a.heroTitle, a.grow]}>Phòng {room.number}</Text>
            <Text style={a.status}>{room.locked ? "Đã khóa" : statusFor(room.id).current ? "Đang bảo trì" : "Hoạt động"}</Text>
          </View>
          <Text style={a.heroMeta}>Tầng {room.floor} · {room.capacity} chỗ</Text>
          <Text style={a.heroMeta}>{room.equipment.join(" · ") || "Chưa có thiết bị"}</Text>
        </View>
        {deleting ? <View style={a.warning}>
          <Text style={s.date}>Xóa phòng {room.number} ở tầng {room.floor}?</Text>
          <View style={s.pair}>
            <Action compact icon="close" label="Giữ phòng" secondary onPress={back} />
            <Action compact icon="remove" label="Xác nhận xóa" danger onPress={remove} />
          </View>
        </View> : <View style={a.tools}>
          <RoomTool icon="edit" text="Chỉnh sửa" label="Sửa thông tin phòng" onPress={() => go({ kind: "edit", id: room.id })} />
          <RoomTool icon={room.locked ? "unlock" : "lock"} text={room.locked ? "Mở khóa" : "Khóa phòng"}
            label={room.locked ? "Mở khóa phòng" : "Khóa phòng"} onPress={toggle} />
          <RoomTool icon="remove" text="Xóa phòng" label="Xóa phòng" onPress={() => { setError(""); setDeleting(true); }} />
        </View>}
        <View style={a.section}>
          <View style={a.sectionTitle}>
            <Text style={[s.date, a.grow]}>Lịch bảo trì</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Lập lịch bảo trì"
              style={({ pressed }) => [a.newPeriod, pressed && s.pressed]}
              onPress={() => go({ kind: "maintenance", id: room.id })}>
              <Icon name="add" color="#244FB6" size={18} /><Text style={a.link}>Thêm lịch</Text>
            </Pressable>
          </View>
          {!periods.length && <Text style={s.body}>Chưa có lịch bảo trì hiện tại hoặc sắp tới.</Text>}
          {periods.map(p => <Pressable key={p.id} accessibilityRole="button" accessibilityLabel={"Sửa bảo trì " + periodRange(p.start,p.end)}
            style={({ pressed }) => [a.roomRow, pressed && s.pressed]} onPress={() => go({ kind: "maintenance", id: room.id, period: p })}><View style={a.grow}>
              <Text style={s.label}>{periodRange(p.start,p.end)}</Text>
              <Text style={s.body}>{p.start <= now ? "Đang bảo trì" : "Sắp bảo trì"} · {p.urgent ? "Khẩn cấp" : "Có kế hoạch"} · {p.reason}</Text></View><View style={a.edit}><Icon name="edit" color="#244FB6" size={17} /><Text style={a.link}>Sửa</Text></View></Pressable>)}</View>
      </>}
      {page.kind === "maintenance" && room && <MaintenanceForm session={session} room={room} period={page.period} review={review}
        onReview={setReview} onSaved={() => go({ kind: "room", id: room.id }, "Đã lưu lịch bảo trì.")} />}
    </ScrollView>
  </BackScreen>;
}

function RoomTool({ icon, label, text, onPress }: {
  icon: "edit" | "lock" | "unlock" | "remove"; label: string; text: string; onPress: () => void;
}) {
  const color = icon === "remove" ? "#A33238" : "#244FB6";
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress}
      style={({ pressed }) => [a.tool, icon === "remove" && s.dangerSoft, pressed && s.pressed]}>
      <Icon name={icon} size={21} color={color} />
      <Text style={[a.toolText, { color }]}>{text}</Text>
    </Pressable>
  );
}
