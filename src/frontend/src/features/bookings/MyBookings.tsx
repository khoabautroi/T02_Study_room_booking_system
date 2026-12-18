import { BackScreen } from "../../shared/BackScreen";
import { useCallback, useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";
import { type Booking, type Changes, type Group, type Student } from "./bookingService";
import { preview } from "../../shared/preview";
import { BookingList, type ListState } from "./BookingList";
import { BookingDetails } from "./BookingDetails";
import { s } from "./bookingStyles";

type Route = { page: "list" } | { page: "details" | "edit"; id: string };
function reason(error: unknown) {
  return error instanceof Error ? error.message : "Không thể cập nhật lịch đặt. Vui lòng thử lại.";
}

export function MyBookings({ student, onExit, onChanged, initialBookingId }: {
  student: Student; initialBookingId?: string; onExit: () => void; onChanged: () => void;
}) {
  const [route, setRoute] = useState<Route>({ page: "list" });
  const [group, setGroup] = useState<Group>("current");
  const [state, setState] = useState<ListState>({ kind: "loading" });
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [now, setNow] = useState(Date.now);
  const pending = useRef(false);
  const initialTarget = useRef(initialBookingId);
  useEffect(() => {
    if (!preview) { setState({ kind: "error", message: "Dịch vụ lịch đặt chưa được kết nối." }); return; }
    let active = true;
    setState({ kind: "loading" });
    preview.list(student).then(rows => {
      if (active) {
        setState({ kind: "ready", rows });
        if (initialTarget.current) {
          const target = rows.find(row => row.id === initialTarget.current && row.owner === student.id);
          initialTarget.current = undefined;
          if (target) {
            setGroup(target.cancelled || target.end <= Date.now() ? "previous" : "current");
            setRoute({page:"details",id:target.id});
          } else setNotice("Lịch này không có trong danh sách của bạn.");
        }
      }
    }).catch(err => {
      if (active) setState({ kind: "error", message: reason(err) });
    });
    return () => { active = false; };
  }, [student, revision]);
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
    ? state.rows.find(b => b.id === route.id && b.owner === student.id) : undefined;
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
      setNotice(cancelled ? "Đã hủy lịch đặt mẫu." : "Đã cập nhật lịch đặt mẫu.");
      setRoute({ page: "list" });
      setRevision(n => n + 1);
    } catch (err) { setError(reason(err)); }
    finally { pending.current = false; setBusy(false); }
  }
  function cancel(warned: boolean) {
    const service = preview;
    if (student && service && selected) void commit(() => service.cancel(student, selected, warned), true);
  }
  function save(changes: Changes) {
    const service = preview;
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
