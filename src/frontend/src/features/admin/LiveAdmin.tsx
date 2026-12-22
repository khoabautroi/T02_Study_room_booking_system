import { useEffect, useMemo, useState } from "react";
import { Alert, ScrollView, Text, View } from "react-native";
import { BackScreen } from "../../shared/BackScreen";
import { ApiError, client, roomApi } from "../../shared/live";
import { origin } from "../auth/config";
import type { Session } from "../auth/authService";
import { BookingDetails } from "../bookings/BookingDetails";
import { Action, Field } from "../bookings/bookingControls";
import { bookingStatus, clockTime, libraryDay, type Booking, type Changes } from "../bookings/bookingService";
import { s } from "../bookings/bookingStyles";
import type { Schedule } from "../rooms/roomService";
import { RoomForm, MaintenanceForm } from "./AdminForms";
import type { CatalogRoom, Review } from "./adminService";
import { a } from "./adminControls";
import { Choice } from "../../shared/Choice";
import { filterBookings, validFilterDay, type BookingFilters } from "./bookingFilters";
import { loadAdminBookings } from "./liveAdminBookings";

type Page = "list" | "add" | "room" | "edit" | "maintenance" | "bookings";
const statuses = ["", "Đã xác nhận", "Đang diễn ra", "Đã kết thúc", "Đã hủy"] as const;
export function LiveAdmin({session,onLogout}:{session:Session;onLogout:()=>void}) {
  const api = useMemo(() => client(origin, session), [session]);
  const [page, setPage] = useState<Page>("list");
  const [rooms, setRooms] = useState<Schedule[]>([]);
  const [room, select] = useState<CatalogRoom>();
  const [search, setSearch] = useState("");
  const [day, setDay] = useState(libraryDay(Date.now()));
  const [dateDraft, setDateDraft] = useState(day);
  const [dateError, setDateError] = useState("");
  const [rows, setRows] = useState<Booking[]>([]);
  const [term, setTerm] = useState("");
  const [status, setStatus] = useState<BookingFilters["status"]>("");
  const [selected, open] = useState<Booking>();
  const [editing, edit] = useState(false);
  const [review, setReview] = useState<Review|null>(null);
  const [revision, refresh] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  function go(to: Page, message="") {
    setError(""); setNotice(message); setReview(null); setPage(to); open(undefined); edit(false);
  }
  function startBookings(scope?: CatalogRoom) {
    select(scope);
    setRows([]);
    setTerm(""); setStatus(""); setDateError("");
    setDateDraft(day);
    go("bookings");
  }
  function applyDay() {
    const next = dateDraft.trim();
    if (!next || !validFilterDay(next)) {
      setDateError("Nhập ngày hợp lệ theo dạng YYYY-MM-DD.");
      return;
    }
    setDateError(""); setDateDraft(next);
    setRows([]);
    if (next === day) refresh(n=>n+1);
    else setDay(next);
  }
  function resetFilters() {
    const today = libraryDay(Date.now());
    setTerm(""); setStatus(""); setDateError(""); setDateDraft(today);
    if (day !== today) { setRows([]); setDay(today); }
  }
  useEffect(() => {
    let active = true;
    if (page !== "list" && page !== "bookings") return;
    setError(""); setBusy(true);
    async function load() {
      if (page === "list") {
        const results = await roomApi(origin).list(libraryDay(Date.now()));
        if (active) setRooms(results);
      } else {
        setRows([]);
        if (!day || !validFilterDay(day)) throw new Error("Nhập ngày hợp lệ theo dạng YYYY-MM-DD.");
        const items = await loadAdminBookings(api, roomApi(origin), day, room);
        if (active) setRows(items);
      }
    }
    load().catch(e=>{if(active){if(e instanceof ApiError && e.status===401) onLogout(); else setError(e.message)}}).finally(()=>{if(active)setBusy(false)});
    return ()=>{active=false};
  },[api,page,revision,room,day,onLogout]);

  async function change(path:string, method:string, body?:object, movedDay?:string) {
    if (busy) return;
    setError(""); setBusy(true);
    try {
      await api(path,method,body);
      if(page==="bookings") {
        if (movedDay) { setDay(movedDay); setDateDraft(movedDay); setDateError(""); }
        // Make the changed booking visible even if its old status no longer matches.
        setStatus(""); setTerm(""); setRows([]);
        go("bookings",method === "DELETE" ? "Đã hủy lịch đặt." : "Đã cập nhật lịch đặt.");
        refresh(n=>n+1);
      } else go("list","Đã cập nhật danh mục phòng.");
    } catch(e) {if(e instanceof ApiError && e.status===401) onLogout(); else setError((e as Error).message)}
    finally {setBusy(false)}
  }
  function back() {
    if(editing) edit(false);
    else if(selected) open(undefined);
    else if(review) setReview(null);
    else go(page==="room" || page==="add" || (page==="bookings" && !room) ? "list" : "room");
    setError("");
  }
  if (selected) {
    const path="/bookings/"+encodeURIComponent(selected.id);
    const save=(c:Changes)=>void change(path,"PATCH",{day:libraryDay(c.start),
      startHour:Number(clockTime(c.start).slice(0,2)),endHour:Number(clockTime(c.end).slice(0,2)),participantIds:c.members},libraryDay(c.start));
    return <BackScreen onBack={back} disabled={busy}>
      <BookingDetails booking={selected} student={session} staff now={Date.now()} editing={editing}
        error={error} busy={busy} onEdit={()=>edit(true)} onSave={save}
        onClearError={()=>setError("")} onCancel={()=>void change(path,"DELETE")} />
    </BackScreen>;
  }
  const path="/admin/rooms/"+encodeURIComponent(room?.id??"");
  const now=Date.now();
  const filtered = filterBookings(rows, {term, day, status}, now);
  const locked=rooms.filter(x=>x.room.locked).length;
  const maintenance=rooms.filter(x=>x.blocks.some(b=>b.kind==="maintenance"&&b.start<=now&&now<b.end)).length;
  return <BackScreen onBack={page==="list"?undefined:back} disabled={busy}>
    <ScrollView key={page} style={a.page} contentContainerStyle={a.content} keyboardShouldPersistTaps="handled">
      {!!notice && <Text style={s.notice}>{notice}</Text>}
      {!!error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}
      {busy && <Text style={s.body}>Đang cập nhật…</Text>}
      {page==="list" && <>
        <View style={a.hero}>
          <Text style={a.heroMeta}>StudySpace · Thủ thư</Text>
          <Text style={a.heroTitle}>Bảng điều hành thư viện</Text>
          <Text style={a.heroMeta}>{rooms.length} phòng · {locked} đã khóa · {maintenance} đang bảo trì</Text>
        </View>
        <Action icon="add" label="Thêm phòng" disabled={busy} onPress={()=>go("add")} />
        <Action icon="bookings" label="Quản lý tất cả lịch đặt" disabled={busy} onPress={()=>startBookings()} />
        <Field label="Tìm số phòng" value={search} onChangeText={setSearch} />
        {rooms.filter(x=>x.room.number.includes(search.trim())).map(({room:r})=>
          <Action key={r.id} icon="bookings" secondary disabled={busy}
            label={`Phòng ${r.number} · Tầng ${r.floor} · ${r.locked?"Đã khóa":r.capacity+" chỗ"}`}
            onPress={()=>{if(r.id){select({...r,id:r.id});go("room")}}} />)}
        <Action secondary icon="inspect" label="Làm mới" disabled={busy} onPress={()=>refresh(n=>n+1)}/>
        <Action icon="logout" label="Đăng xuất" onPress={onLogout} />
      </>}
      {page==="room" && room && <>
        <Text style={s.formTitle}>Phòng {room.number} · Tầng {room.floor}</Text>
        <Text style={s.body}>{room.capacity} chỗ · {room.equipment.join(", ")}</Text>
        <Action icon="bookings" label="Quản lý lịch đặt" disabled={busy} onPress={()=>startBookings(room)} />
        <Action icon="inspect" label="Lập lịch bảo trì" disabled={busy} onPress={()=>go("maintenance")} />
        <Action icon="edit" label="Sửa thông tin" secondary disabled={busy} onPress={()=>go("edit")} />
        <Action icon="lock" label={room.locked?"Mở khóa":"Khóa phòng"} secondary disabled={busy}
          onPress={()=>void change(path,"PUT",{floor:room.floor,number:room.number,capacity:room.capacity,
            equipment:room.equipment,status:room.locked?"Active":"Locked"})}/>
        <Action icon="remove" label="Xóa phòng" danger disabled={busy}
          onPress={()=>Alert.alert("Xóa phòng "+room.number+"?","Thao tác này sẽ xóa phòng khỏi danh mục.",
          [{text:"Quay lại",style:"cancel"},{text:"Xóa",style:"destructive",onPress:()=>void change(path,"DELETE")}])}/>
      </>}
      {(page==="edit"||page==="add") && <RoomForm session={session} room={page==="edit"?room:undefined}
        onSaved={()=>go("list","Đã lưu phòng.")}/>}
      {page==="maintenance" && room && <MaintenanceForm session={session} room={room} review={review}
        onReview={setReview} onSaved={()=>go("list","Đã lưu lịch bảo trì.")}/>}
      {page==="bookings" && <>
        <Text style={s.formTitle}>{room ? "Lịch đặt phòng "+room.number : "Quản lý tất cả lịch đặt"}</Text>
        <View style={a.section}>
          <Text style={s.label}>Ngày đang xem: {day}</Text>
          <Field label="Ngày (YYYY-MM-DD)" value={dateDraft} onChangeText={value=>{setDateDraft(value);setDateError("")}}/>
          {!!dateError && <Text accessibilityRole="alert" style={s.error}>{dateError}</Text>}
          <Action icon="inspect" label="Áp dụng ngày" disabled={busy} onPress={applyDay}/>
        <Field label="Mã lịch, MSSV hoặc số phòng" value={term} onChangeText={setTerm}/>
        <View style={a.row}>{statuses.map(value=><Choice key={value} label={value || "Tất cả"} selected={status===value} onPress={()=>setStatus(value)}/>)}</View>
        <Action icon="clearFilters" label="Xóa bộ lọc" secondary disabled={busy||(!term&&!status&&dateDraft===libraryDay(now)&&day===libraryDay(now)&&!dateError)} onPress={resetFilters}/>
        </View>
        <Action icon="inspect" label="Làm mới" onPress={()=>refresh(n=>n+1)} disabled={busy}/>
        {!busy&&!error&&<Text style={s.date}>{filtered.length} lịch đặt</Text>}
        {!busy&&!error&&!filtered.length&&<Text style={s.body}>Không có lịch đặt phù hợp.</Text>}
        {!busy&&!error&&filtered.map(b=><Action key={b.id} secondary icon="bookings" disabled={busy}
          label={`${b.id} · Phòng ${b.room} · ${clockTime(b.start)}–${clockTime(b.end)} · ${b.owner} · ${bookingStatus(b,now)}`}
          onPress={()=>{setError("");open(b)}}/>)}
      </>}
    </ScrollView>
  </BackScreen>;
}

