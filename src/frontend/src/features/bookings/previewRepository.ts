import {
  atHour, canChange, clockTime, DAY, isLate, libraryDay, validateChanges,
  type Booking, type BookingRepository, type Changes, type Student,
} from "./bookingService.ts";

import { students as accounts } from "../auth/fixtureAuth.ts";
import type { Session } from "../auth/authService";
import { occupiedInterval, type Schedule, type Selection } from "../rooms/roomService.ts";
import { BookingNotifications } from "./bookingNotifications.ts";
export type BookingScenario = "data" | "empty" | "error" | "cancel-error";
type LateCancellation = Pick<Booking, "id" | "room" | "floor" | "start" | "end" | "owner">;

function seed(now: number): Booking[] {
  const today = libraryDay(now);
  const earliest = [8, 10, 13, 15].map(hour => atHour(today, hour)).find(start => start > now)
    ?? atHour(libraryDay(now + DAY), 9);
  function make(id: string, room: string, start: number, owner = accounts[0].id): Booking {
    return { id, room, floor: Number(room[0]), owner, start, end: start + 3_600_000,
      members: [owner, "24121011", "24121012", "24121013"], cancelled: false };
  }
  const sunday = libraryDay(now + ((7 - new Date(today).getUTCDay()) % 7) * DAY);
  const rows = ["201", "104", "203", "102"].map((room, i) => {
    const start = Math.min(earliest + i * DAY, atHour(sunday, 16));
    return make("SS-30" + (i + 1), room, start);
  }).filter(row => row.start > now);
  for (let i = 1; i <= 8; i++) {
    rows.push({ ...make("SS-20" + i, i % 2 ? "201" : "104", atHour(libraryDay(now - i * DAY), 9)), cancelled: i % 3 === 0 });
  }
  const other = make("SS-401", "201", earliest + 3_600_000, accounts[1].id);
  other.members[1] = accounts[0].id; // A participant must never see this in their own list.
  return libraryDay(other.start) <= sunday ? [...rows, other] : rows;
}

export class PreviewRepository implements BookingRepository {
  readonly notifications = new BookingNotifications();
  private rows: Booking[];
  private lateNotices: LateCancellation[] = [];
  private failNext: boolean;
  private failCancel: boolean;
  constructor(scenario: BookingScenario,
    private scheduleForEdit: (selection: Selection, exceptId: string, floor: number) => Schedule,
    private now: () => number = Date.now) {
    this.rows = scenario === "empty" ? [] : seed(now());
    this.failNext = scenario === "error";
    this.failCancel = scenario === "cancel-error";
  }
  private async readRows() {
    await new Promise(resolve => setTimeout(resolve, 250));
    if (this.failNext) {
      this.failNext = false;
      throw new Error("Tải dữ liệu mẫu chưa thành công.");
    }
    return this.rows;
  }
  async mine(student: Student) {
    return (await this.readRows()).filter(row => row.owner === student.id).map(copyBooking);
  }
  async listForStaff(session: Session | null) {
    requireLibrarian(session);
    return (await this.readRows()).map(copyBooking);
  }
  private managedRow(session: Session | null, expected: Booking) {
    requireLibrarian(session);
    const row = this.rows.find(b => b.id === expected.id);
    if (!row || row.cancelled || row.end <= this.now()) throw new Error("Lịch này không còn hiệu lực.");
    if (row.start !== expected.start || row.end !== expected.end || row.floor !== expected.floor ||
        row.room !== expected.room || row.members.join(",") !== expected.members.join(",")) {
      throw new Error("Lịch vừa thay đổi. Mở lại lịch mới nhất trước khi tiếp tục.");
    }
    return row;
  }
  updateForStaff(session: Session | null, expected: Booking, changes: Changes) {
    const row = this.managedRow(session, expected);
    this.applyChanges(row, changes, row.start <= this.now() ? row : undefined);
    return copyBooking(row);
  }
  cancelForStaff(session: Session | null, expected: Booking) {
    const row = this.managedRow(session, expected);
    if (row.start <= this.now()) throw new Error("Chỉ có thể hủy lịch chưa bắt đầu.");
    this.applyCancellation(row);
    return copyBooking(row);
  }
  private editable(student: Student, id: string) {
    const booking = this.rows.find(row => row.id === id && row.owner === student.id);
    if (!booking || !canChange(booking, student, this.now())) throw new Error("Lịch này không thể thay đổi.");
    return booking;
  }
  async cancel(student: Student, id: string, warned: boolean) {
    const row = this.editable(student, id);
    const late = isLate(row.start, this.now());
    if (late && !warned) throw new Error("Lịch vừa chuyển sang mốc dưới 24 giờ. Vui lòng xem lại cảnh báo.");
    this.applyCancellation(row);
    if (late) {
      const { id, room, floor, start, end, owner } = row;
      this.lateNotices.push({ id, room, floor, start, end, owner });
    }
  }
  private applyCancellation(row: Booking) {
    if (this.failCancel) {
      this.failCancel = false;
      throw new Error("Chưa hủy được lịch đặt mẫu. Bạn có thể thử lại.");
    }
    row.cancelled = true;
    this.notifications.record("cancelled", row, this.now());
  }
  async update(student: Student, id: string, changes: Changes) {
    this.applyChanges(this.editable(student, id), changes);
  }
  private applyChanges(row: Booking, changes: Changes, ongoing?: Booking) {
    const now = this.now();
    validateChanges(changes, row.owner, now, ongoing);
    const selection = { room: row.room, day: libraryDay(changes.start),
      start: Number(clockTime(changes.start).slice(0, 2)), end: Number(clockTime(changes.end).slice(0, 2)) };
    const reason = occupiedInterval(this.scheduleForEdit(selection, row.id, row.floor), changes.start, changes.end, now);
    if (reason) throw new Error(reason.replace(/\.$/, "") + ". Lịch cũ vẫn được giữ.");
    Object.assign(row, changes, { members: [...changes.members] });
    this.notifications.collectReminders([row], now);
  }
  lateCancellations() { return this.lateNotices.map(notice => ({ ...notice })); }
  insertConfirmed(booking: Booking, announce = true) {
    if (this.rows.some(b => b.id === booking.id)) throw new Error("Mã lịch đặt đã tồn tại.");
    this.rows.push(copyBooking(booking));
    if (announce) {
      const now = this.now();
      this.notifications.record("confirmed", booking, now);
      this.notifications.collectReminders([booking], now);
    }
  }
  refreshReminders() {
    this.notifications.collectReminders(this.rows, this.now());
  }
  activeForRoom(number: string, floor: number) {
    return this.rows.filter(b => b.room === number && b.floor === floor && !b.cancelled && b.end > this.now())
      .map(b => ({ ...b, members: [...b.members] }));
  }
  renameRoom(number: string, floor: number, next: { number: string; floor: number }) {
    for (const b of this.rows) {
      if (b.room === number && b.floor === floor && !b.cancelled && b.end > this.now()) {
        b.room = next.number;
        b.floor = next.floor;
      }
    }
  }
  cancelForMaintenance(ids: Set<string>) {
    for (const b of this.rows) if (ids.has(b.id)) b.cancelled = true;
  }
  slots(day: string, room: string, exceptId?: string, floor?: number) {
    return this.rows.filter(b => !b.cancelled && b.id !== exceptId && b.room === room &&
      (floor === undefined || b.floor === floor) && libraryDay(b.start) === day)
      .map(({ start, end }) => ({ start, end }));
  }
}

function copyBooking(row: Booking): Booking { return { ...row, members: [...row.members] }; }
function requireLibrarian(session: Session | null) {
  if (session?.role !== "librarian") throw new Error("Chỉ thủ thư được quản lý tất cả lịch đặt.");
}

