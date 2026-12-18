import { BackScreen } from "../../shared/BackScreen";
import { Icon } from "../../shared/Icon";
import { useEffect, useState } from "react";
import { ActivityIndicator, FlatList, Pressable, Text, View } from "react-native";
import { bookingData } from "../../shared/preview";
import type { Session } from "../auth/authService";
import { BookingDetails } from "../bookings/BookingDetails";
import { Action, Field } from "../bookings/bookingControls";
import { bookingStatus, type Booking, type Changes } from "../bookings/bookingService";
import { s } from "../bookings/bookingStyles";
import { Choice } from "../../shared/Choice";
import { a, FilterButton } from "./adminControls";
import { periodRange } from "./adminService";
import { emptyFilters, filterBookings, validFilterDay, type BookingFilters } from "./bookingFilters";

type Route = { kind: "list" } | { kind: "details" | "edit"; id: string };
type Results = { kind: "loading" } | { kind: "error"; message: string } | { kind: "ready"; rows: Booking[] };
const statuses = ["", "Đã xác nhận", "Đang diễn ra", "Đã kết thúc", "Đã hủy"] as const;

export function AdminBookings({ session, onExit }: { session: Session; onExit: () => void }) {
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [filters, setFilters] = useState<BookingFilters>(emptyFilters);
  const [results, setResults] = useState<Results>({ kind: "loading" });
  const [revision, setRevision] = useState(0);
  const [route, setRoute] = useState<Route>({ kind: "list" });
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    let active = true;
    setResults({ kind: "loading" });
    if (!bookingData) { setResults({ kind: "error", message: "Chưa kết nối dịch vụ quản lý lịch đặt." }); return; }
    bookingData.listForStaff(session).then(rows => {
      if (active) setResults({ kind: "ready", rows });
    }).catch((err: Error) => { if (active) setResults({ kind: "error", message: err.message }); });
    return () => { active = false; };
  }, [session, revision]);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  function back() {
    setError(""); setNotice("");
    if (route.kind === "edit") setRoute({ kind: "details", id: route.id });
    else if (route.kind === "details") setRoute({ kind: "list" });
    else onExit();
  }
  const selected = results.kind === "ready" && route.kind !== "list" ? results.rows.find(b => b.id === route.id) : undefined;
  function commit(changes?: Changes) {
    if (!selected || !bookingData || results.kind !== "ready") return;
    try {
      const updated = changes ? bookingData.updateForStaff(session, selected, changes) : bookingData.cancelForStaff(session, selected);
      setResults({ kind: "ready", rows: results.rows.map(b => b.id === updated.id ? updated : b) });
      setNotice(changes ? "Đã cập nhật giờ và danh sách thành viên." : "Đã hủy lịch và nhả khung giờ.");
      setError(""); setRoute({ kind: "details", id: updated.id });
    } catch (err) { setError((err as Error).message); }
  }
  function reload() {
    setRoute({ kind: "list" }); setError(""); setNotice(""); setRevision(n => n + 1);
  }
  if (selected) return <BackScreen onBack={back} backLabel="Trở lại">
    <View style={s.panel}>
      <Text accessibilityRole="header" style={s.formTitle}>{route.kind === "edit" ? "Sửa lịch đặt" : "Chi tiết lịch đặt"}</Text>
      {!!notice && <Text accessibilityLiveRegion="polite" style={s.notice}>{notice}</Text>}
    </View>
    <BookingDetails key={selected.id + route.kind} booking={selected} student={session} staff
      now={now} editing={route.kind === "edit"} busy={false} error={error}
      onEdit={() => { setNotice(""); setError(""); setRoute({ kind: "edit", id: selected.id }); }}
      onClearError={() => setError("")} onSave={commit} onCancel={() => commit()} />
    {!!error && <Action icon="refresh" secondary label="Tải lại danh sách" onPress={reload} />}
  </BackScreen>;
  const validDate = validFilterDay(filters.day);
  const rows = results.kind === "ready" && validDate ? filterBookings(results.rows, filters, now) : [];
  return <BackScreen onBack={back} backLabel="Bảng điều hành">
    <FlatList style={a.page} contentContainerStyle={a.content} keyboardShouldPersistTaps="handled" data={rows}
      keyExtractor={b => b.id} ListHeaderComponent={<View style={{ gap: 12 }}>
        <View style={a.hero}><Text style={a.heroMeta}>StudySpace · Thủ thư</Text>
          <Text accessibilityRole="header" style={a.heroTitle}>Quản lý lịch đặt</Text></View>
        <View style={a.filters}>
          <View style={a.grow}>
            <Field label="Mã lịch, MSSV hoặc số phòng" caption="Mã lịch, MSSV, phòng" value={filters.term}
              onChangeText={term => setFilters(f => ({ ...f, term }))} />
          </View>
          <FilterButton count={Number(!!filters.day) + Number(!!filters.status)}
            open={filtersOpen} onPress={() => setFiltersOpen(!filtersOpen)} />
        </View>
        {filtersOpen && <>
          <Field label="Ngày sử dụng phòng (YYYY-MM-DD)" placeholder="YYYY-MM-DD" value={filters.day} onChangeText={day => setFilters(f => ({ ...f, day }))} />
          <View style={a.row}>{statuses.map(status => <Choice key={status} label={status || "Tất cả"}
            selected={filters.status === status} onPress={() => setFilters(f => ({ ...f, status }))} />)}</View>
          <Action icon="clearFilters" secondary label="Xóa bộ lọc" disabled={!filters.term && !filters.day && !filters.status} onPress={() => setFilters(emptyFilters)} />
        </>}
        {!validDate && <Text accessibilityRole="alert" style={s.error}>Mở bộ lọc và nhập ngày hợp lệ dạng YYYY-MM-DD.</Text>}
        {results.kind === "ready" && validDate && <Text style={s.date}>{rows.length} lịch đặt</Text>}
      </View>}
      ListEmptyComponent={results.kind === "loading" ? <ActivityIndicator accessibilityLabel="Đang tải lịch đặt" /> :
        results.kind === "error" ? <View style={s.panel}><Text accessibilityRole="alert" style={s.error}>{results.message}</Text>
          <Action icon="refresh" label="Thử lại" onPress={reload} /></View> : validDate ? <Text style={s.body}>Không tìm thấy lịch đặt phù hợp.</Text> : null}
      renderItem={({ item }) => <Pressable accessibilityRole="button" accessibilityLabel={"Mở lịch " + item.id}
        style={({ pressed }) => [a.section, a.row, pressed && s.pressed]} onPress={() => { setNotice(""); setError(""); setRoute({ kind: "details", id: item.id }); }}>
        <View style={a.grow}>
          <Text style={s.date}>{item.id} · Phòng {item.room}</Text>
          <Text style={s.body}>Tầng {item.floor} · {periodRange(item.start, item.end)}</Text>
          <Text style={s.label}>MSSV {item.owner} · {bookingStatus(item, now)}</Text>
        </View>
        <Icon name="open" size={22} />
      </Pressable>} />
  </BackScreen>;
}
