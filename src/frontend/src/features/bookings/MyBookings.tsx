import { BackScreen } from "../../shared/BackScreen";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Text, View } from "react-native";
import { type Booking, type Changes, type Group, BookingService, type BookingRepository, atHour, canView, clockTime, libraryDay } from "./bookingService";
import { authHeaders } from "../auth/authService";
import { authPreview } from "../auth/config";
import type { Session } from "../auth/authService";
import { preview } from "../../shared/preview";
import { BookingList, type ListState } from "./BookingList";
import { BookingDetails } from "./BookingDetails";
import { s } from "./bookingStyles";

type Route = { page: "list" } | { page: "details" | "edit"; id: string };
function reason(error: unknown) {
  return error instanceof Error ? error.message : "Không thể cập nhật lịch đặt. Vui lòng thử lại.";
}

export function MyBookings({ student, onExit, onChanged, onExpired, apiUrl }: {
  apiUrl: string; student: Session; onExpired: () => void; onExit: () => void; onChanged: () => void;
}) {
  const service = useMemo(() => authPreview ? preview
    : new BookingService(apiBookings(apiUrl, student, onExpired)), [apiUrl, student, onExpired]);
  const [route, setRoute] = useState<Route>({ page: "list" });
  const [group, setGroup] = useState<Group>("current");
  const [state, setState] = useState<ListState>({ kind: "loading" });
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [now, setNow] = useState(Date.now);
  const pending = useRef(false);
  useEffect(() => {
    if (!service) { setState({ kind: "error", message: "Dịch vụ lịch đặt chưa được kết nối." }); return; }
    let active = true;
    setState({ kind: "loading" });
    service.list(student).then(rows => {
      if (active) setState({ kind: "ready", rows });
    }).catch(err => {
      if (active) setState({ kind: "error", message: reason(err) });
    });
    return () => { active = false; };
  }, [service, student, revision]);
  useEffect(() => {
    if (!student) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [student]);
  const back = useCallback(() => {
    if (pending.current) return;
    setError("");
    if (route.page === "edit") setRoute({ page: "details", id: route.id });
    else if (route.page === "details") setRoute({ page: "list" });
    else onExit();
  }, [route, onExit]);
  const selected = student && state.kind === "ready" && route.page !== "list"
    ? state.rows.find(b => b.id === route.id && canView(b, student)) : undefined;
  function open(booking: Booking) {
    setError(""); setNotice(""); setRoute({ page: "details", id: booking.id });
  }
  async function commit(action: () => Promise<void>, cancelled: boolean) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true); setError("");
    try {
      await action();
      onChanged();
      if (cancelled) setGroup("previous");
      setNotice(cancelled ? "Đã hủy lịch đặt." : "Đã cập nhật lịch đặt.");
      setRoute({ page: "list" });
      setRevision(n => n + 1);
    } catch (err) { setError(reason(err)); }
    finally { pending.current = false; setBusy(false); }
  }
  function cancel(warned: boolean) {
    if (student && service && selected) void commit(() => service.cancel(student, selected, warned), true);
  }
  function save(changes: Changes) {
    if (student && service && selected) void commit(() => service.update(student, selected, changes), false);
  }
  const title = route.page === "edit" ? "Sửa lịch đặt" : selected ? "Chi tiết lịch đặt" : "Lịch đặt của tôi";
  return <BackScreen onBack={back} backLabel={selected ? "Trở lại" : undefined} disabled={busy}>
    <View style={s.page}>
      <View style={s.header}>
        <Text accessibilityRole="header" style={s.headerTitle}>{title}</Text>
      </View>
      <View style={s.sheet}>
        {selected ? <BookingDetails key={selected.id + route.page} booking={selected} student={student}
            now={now} editing={route.page === "edit"} busy={busy} error={error}
            onEdit={() => { setError(""); setRoute({ page: "edit", id: selected.id }); }}
            onCancel={cancel} onSave={save} onClearError={() => setError("")} />
          : <BookingList state={state} now={now} group={group} notice={notice} onGroup={key => { setNotice(""); setGroup(key); }}
            onOpen={open} onRetry={() => setRevision(n => n + 1)} />}
      </View>
    </View>
  </BackScreen>;
}

type Row = {
  bookingId: string; ownerId: string; participantIds: string[]; roomId: string;
  day: string; startHour: number; endHour: number; status: "confirmed" | "cancelled";
  editable: boolean;
};

type RoomInfo = { id: string; number: string; floor: number };
function toBooking(row: Row, rooms: Map<string, RoomInfo>): Booking {
  const room = rooms.get(row.roomId);
  return {
    id: row.bookingId, owner: row.ownerId, members: row.participantIds,
    room: room?.number ?? row.roomId, floor: room?.floor ?? 0,
    start: atHour(row.day, row.startHour), end: atHour(row.day, row.endHour),
    cancelled: row.status === "cancelled",
  };
}

function apiBookings(origin: string, session: Session, onExpired: () => void): BookingRepository {
  const base = origin + "/api/v1";
  async function request(path: string, method: string, body?: object) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    try {
      const response = await fetch(base + path, {
        method, headers: { ...authHeaders(session), "Content-Type": "application/json" },
        body: JSON.stringify(body), signal: controller.signal,
      });
      if (response.status === 401) onExpired();
      if (!response.ok) {
        const messages: Record<number, string> = {
          401: "Vui lòng đăng nhập lại.",
          403: "Bạn chỉ có thể thay đổi lịch của mình.",
          404: "Không tìm thấy phòng hoặc lịch đặt.",
          409: "Khung giờ đã bận hoặc lịch không còn sửa được. Hãy tải lại lịch.",
          422: "Kiểm tra ngày trong tuần hiện tại, giờ từ 07–17 và danh sách MSSV.",
        };
        throw new Error(messages[response.status] ?? "Không thể cập nhật lịch. Vui lòng thử lại.");
      }
      if (method === "GET") return await response.json();
    } finally {
      clearTimeout(timer);
    }
  }
  return {
    async mine() {
      const data: { current: Row[]; history: Row[] } = await request("/bookings/mine", "GET");
      const rows = [...data.current, ...data.history];
      if (!rows.length) return [];
      // The schedule omits room metadata. Read the catalogue just once per list.
      const rooms: { room: RoomInfo }[] = await request("/rooms?day=" + libraryDay(Date.now()), "GET").catch(() => []);
      const byId = new Map(rooms.map(({ room }) => [room.id, room]));
      return rows.map(row => toBooking(row, byId));
    },
    async update(_, id, changes) {
      await request("/bookings/" + encodeURIComponent(id), "PATCH", {
        day: libraryDay(changes.start), startHour: Number(clockTime(changes.start).slice(0, 2)),
        endHour: Number(clockTime(changes.end).slice(0, 2)), participantIds: changes.members,
      });
    },
    async cancel(_, id) {
      await request("/bookings/" + encodeURIComponent(id), "DELETE");
    },
  };
}
