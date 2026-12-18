import type { Session } from "../auth/authService";
import { clockTime, dayLabel } from "../bookings/bookingService.ts";
import type { Equipment, Room } from "../rooms/roomService";

export type CatalogRoom = Room & { id: string };
export type RoomInput = { number: string; floor: number; capacity: number; equipment: Equipment[] };
export type Period = { id: string; roomId: string; start: number; end: number; reason: string; urgent: boolean; version: number };
export type PeriodInput = Omit<Period, "id" | "version">;
export type Occupant = { kind: "booking" | "hold"; id: string; owner: string; start: number; end: number };
export type Review = { period: Period; previousVersion: number; affected: Occupant[] };
type Notice = PeriodInput & { id: string; room: string; floor: number; owner: string; bookingIds: string[]; createdAt: number };
type Occupancy = {
  list: (room: CatalogRoom) => Occupant[];
  rename: (room: CatalogRoom, next: RoomInput) => void;
  cancel: (affected: Occupant[]) => void;
};
const overlaps = (a: {start: number; end: number}, b: {start: number; end: number}) => a.start < b.end && b.start < a.end;
const copyRoom = (room: CatalogRoom) => ({ ...room, equipment: [...room.equipment] });
export function periodRange(start: number, end: number) {
  const lastDay = dayLabel(start) === dayLabel(end) ? "" : dayLabel(end) + " · ";
  return dayLabel(start) + " · " + clockTime(start) + " – " + lastDay + clockTime(end);
}
export class AdminService {
  private rooms: CatalogRoom[];
  private periods: Period[];
  private notices: Notice[] = [];
  private sequence = 0;
  constructor(rooms: CatalogRoom[], periods: Period[], private occupancy: Occupancy, private now: () => number = Date.now) {
    this.rooms = rooms.map(copyRoom);
    this.periods = periods.map(p => ({ ...p }));
  }
  private authorize(session: Session | null) {
    if (session?.role !== "librarian") throw new Error("Chỉ thủ thư có quyền quản lý phòng.");
  }
  catalog() { return this.rooms.map(copyRoom); }
  room(id: string) {
    const found = this.rooms.find(room => room.id === id);
    if (!found) throw new Error("Phòng này không còn trong danh mục.");
    return copyRoom(found);
  }
  periodsFor(roomId: string) {
    return this.periods.filter(p => p.roomId === roomId).sort((a,b) => a.start - b.start).map(p => ({ ...p }));
  }
  notifications(session: Session) {
    return this.notices.filter(n => session.role === "student" && n.owner === session.id).map(n => ({ ...n, bookingIds: [...n.bookingIds] }));
  }
  dashboard(session: Session) {
    this.authorize(session);
    const now = this.now();
    const rooms = this.catalog().sort((a,b) => a.floor - b.floor || a.number.localeCompare(b.number, "vi", { numeric: true }));
    const active = new Set(this.periods.filter(p => p.start <= now && now < p.end).map(p => p.roomId));
    return { rooms, total: rooms.length, locked: rooms.filter(r => r.locked).length, maintenance: active.size,
      active: rooms.filter(r => !r.locked).length };
  }
  saveRoom(session: Session, input: RoomInput, id?: string) {
    this.authorize(session);
    const number = input.number.trim();
    if (!number || ![1,2].includes(input.floor) || !Number.isSafeInteger(input.capacity) || input.capacity <= 0)
      throw new Error("Nhập số phòng, chọn tầng 1 hoặc 2 và sức chứa nguyên dương.");
    if (this.rooms.some(r => r.id !== id && r.floor === input.floor && r.number.toLowerCase() === number.toLowerCase()))
      throw new Error("Tầng này đã có phòng cùng số.");
    const old = id ? this.room(id) : undefined;
    const room = { ...input, number, equipment: [...new Set(input.equipment)], id: old?.id ?? "new-" + ++this.sequence, locked: old?.locked ?? false };
    if (old) {
      this.occupancy.rename(old, room);
      this.rooms = this.rooms.map(r => r.id === id ? room : r);
    } else this.rooms.push(room);
    return copyRoom(room);
  }
  private requireFree(room: CatalogRoom) {
    const occupied = this.occupancy.list(room);
    if (occupied.length) throw new Error("Phòng còn booking hoặc lượt giữ chỗ có hiệu lực: " + occupied.map(x => x.id).join(", ") + ".");
  }
  setLocked(session: Session, id: string, locked: boolean) {
    this.authorize(session);
    const room = this.room(id);
    if (room.locked === locked) return;
    if (locked) this.requireFree(room);
    this.rooms = this.rooms.map(r => r.id === id ? { ...r, locked } : r);
  }
  removeRoom(session: Session, id: string) {
    this.authorize(session);
    this.requireFree(this.room(id));
    this.rooms = this.rooms.filter(r => r.id !== id);
    this.periods = this.periods.filter(p => p.roomId !== id);
  }
  private inspect(period: Period) {
    const room = this.room(period.roomId);
    if (!Number.isFinite(period.start) || !Number.isFinite(period.end) || period.start >= period.end || period.end <= this.now())
      throw new Error("Kiểm tra ngày giờ. Kết thúc phải sau bắt đầu và còn ở tương lai.");
    if (!period.reason.trim()) throw new Error("Nhập lý do bảo trì.");
    if (this.periods.some(p => p.id !== period.id && p.roomId === period.roomId && overlaps(p, period)))
      throw new Error("Khoảng này trùng lịch bảo trì đã lưu.");
    return this.occupancy.list(room).filter(item => overlaps(item, period)).sort((a,b) => a.kind.localeCompare(b.kind) || a.id.localeCompare(b.id));
  }
  review(session: Session, input: PeriodInput, editingId?: string, expectedVersion?: number): Review {
    this.authorize(session);
    const old = this.periods.find(p => p.id === editingId);
    if (editingId && (!old || old.roomId !== input.roomId || (expectedVersion !== undefined && old.version !== expectedVersion)))
      throw new Error("Lịch bảo trì đã thay đổi. Hãy mở lại.");
    const period = { ...input, reason: input.reason.trim(), id: old?.id ?? "BT-" + ++this.sequence, version: (old?.version ?? 0) + 1 };
    return { period, previousVersion: old?.version ?? 0, affected: this.inspect(period) };
  }
  commit(session: Session, review: Review) {
    this.authorize(session);
    const { period } = review;
    const existing = this.periods.find(p => p.id === period.id);
    if ((existing?.version ?? 0) !== review.previousVersion) throw new Error("Lịch bảo trì đã thay đổi. Hãy kiểm tra lại.");
    const affected = this.inspect(period);
    if (JSON.stringify(affected) !== JSON.stringify(review.affected)) throw new Error("Danh sách xung đột đã thay đổi. Hãy kiểm tra lại trước khi lưu.");
    const room = this.room(period.roomId);
    const owners = new Set(affected.filter(x => x.kind === "booking").map(x => x.owner));
    const createdAt = this.now();
    // All fixture writes below are synchronous; no observer can see a partially applied closure.
    this.periods = [...this.periods.filter(p => p.id !== period.id), { ...period }];
    this.occupancy.cancel(affected);
    for (const owner of owners) this.notices.unshift({ ...period, room: room.number, floor: room.floor, owner, createdAt, bookingIds: affected.filter(x => x.kind === "booking" && x.owner === owner).map(x => x.id),
      id: period.id + "-" + period.version + "-" + owner });
  }
}
