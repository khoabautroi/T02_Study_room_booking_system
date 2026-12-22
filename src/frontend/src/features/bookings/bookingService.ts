// All preview times use the library's local time (Asia/Ho_Chi_Minh, UTC+7).
const HOUR = 3_600_000;
export const DAY = 24 * HOUR;
export type Booking = {
  id: string;
  room: string;
  floor: number;
  owner: string;
  members: string[];
  start: number;
  end: number;
  cancelled: boolean;
};
export type Student = { id: string; email: string };
export type Changes = Pick<Booking, "members" | "start" | "end">;
export type Group = "current" | "previous";

export function libraryDay(time: number) {
  return new Date(time + 7 * HOUR).toISOString().slice(0, 10);
}
export function clockTime(time: number) {
  return new Date(time + 7 * HOUR).toISOString().slice(11, 16);
}
export function dayLabel(time: number) {
  return libraryDay(time).split("-").reverse().join("/");
}
export function atHour(day: string, hour: number) {
  return Date.parse(day + "T00:00:00+07:00") + hour * HOUR;
}
export function isLate(start: number, now: number) {
  return start > now && start - now < DAY;
}
export function canView(booking: Booking, student: Student) {
  return booking.owner === student.id || booking.members.includes(student.id);
}
export function canChange(booking: Booking, student: Student, now: number) {
  return booking.owner === student.id && !booking.cancelled && booking.start > now;
}
export function bookingStatus(booking: Booking, now: number) {
  if (booking.cancelled) return "Đã hủy";
  if (booking.end <= now) return "Đã kết thúc";
  if (booking.start <= now) return "Đang diễn ra";
  return "Đã xác nhận";
}
export function groupBookings(bookings: Booking[], group: Group, now: number) {
  const current = group === "current";
  return bookings.filter(b => (!b.cancelled && b.end > now) === current)
    .sort((a, b) => current ? a.start - b.start : b.start - a.start);
}

export interface BookingRepository {
  mine(student: Student): Promise<Booking[]>;
  // The data layer rechecks ownership, eligibility and conflicts at write time.
  cancel(student: Student, id: string, warned: boolean): Promise<void>;
  update(student: Student, id: string, changes: Changes): Promise<void>;
}

export function validateChanges(changes: Changes, owner: string, now: number, ongoing?: Booking) {
  const { members, start, end } = changes;
  if (members.length < 4 || members.some(id => !/^\d+$/.test(id)) ||
      new Set(members).size !== members.length || !members.includes(owner)) {
    throw new Error("Nhập ít nhất 4 MSSV bằng số, khác nhau và có MSSV người tạo.");
  }
  if (!Number.isFinite(start) || !Number.isFinite(end)) throw new Error("Ngày hoặc giờ không hợp lệ.");
  const today = libraryDay(now);
  const daysToSunday = (7 - new Date(today).getUTCDay()) % 7;
  if (ongoing && (start !== ongoing.start || end <= now)) {
    throw new Error("Giữ nguyên giờ bắt đầu của lịch đang diễn ra và chọn giờ kết thúc ở tương lai.");
  }
  if ((!ongoing && start <= now) || libraryDay(start) > libraryDay(now + daysToSunday * DAY)) {
    throw new Error("Chọn giờ sắp tới trong tuần này (đến hết Chủ nhật).");
  }
  if (libraryDay(start) !== libraryDay(end) || start >= end || start % HOUR || end % HOUR ||
      clockTime(start) < "07:00" || clockTime(end) > "17:00") {
    throw new Error("Chọn giờ tròn trong cùng ngày, từ 07:00 đến 17:00, kết thúc sau bắt đầu.");
  }
}

export class BookingService {
  private repository: BookingRepository;
  constructor(repository: BookingRepository, private now: () => number = Date.now) { this.repository = repository; }
  async list(student: Student) {
    return (await this.repository.mine(student)).filter(b => canView(b, student));
  }
  cancel(student: Student, booking: Booking, warned: boolean) {
    if (!canChange(booking, student, this.now())) throw new Error("Lịch này không thể hủy.");
    return this.repository.cancel(student, booking.id, warned);
  }
  update(student: Student, booking: Booking, changes: Changes) {
    const now = this.now();
    if (!canChange(booking, student, now)) throw new Error("Lịch này không thể sửa.");
    validateChanges(changes, student.id, now);
    return this.repository.update(student, booking.id, changes);
  }
}
