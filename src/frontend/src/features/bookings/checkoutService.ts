import { atHour, type Booking } from "./bookingService.ts";
import { conflict, type Block, type Schedule, type Selection } from "../rooms/roomService.ts";
import type { Session } from "../auth/authService";

export type Hold = { id: string; owner: string; selection: Selection; expiresAt: number };
export const expiredMessage = "Đã hết 5 phút giữ chỗ. Hãy kiểm tra lịch phòng rồi chọn lại.";
export class HoldUnavailable extends Error {}

export function checkMembers(values: string[], owner: string) {
  const members = values.map(value => value.trim());
  const counts = new Map<string, number>();
  for (const id of members) counts.set(id, (counts.get(id) ?? 0) + 1);
  const errors = members.map(id => {
    if (!id) return "Nhập MSSV cho dòng này.";
    if (!/^\d+$/.test(id)) return "MSSV chỉ gồm chữ số.";
    if (counts.get(id)! > 1) return "MSSV bị trùng.";
    return null;
  });
  const groupError = members.length < 4 ? "Cần ít nhất 4 thành viên."
    : !members.includes(owner) ? "Danh sách phải có MSSV của người tạo: " + owner : null;
  return { members, errors, groupError, valid: !groupError && errors.every(error => !error) };
}

// The fixture checks and writes synchronously, so overlapping requests in the
// same app session cannot both acquire the same hours.
export class CheckoutService {
  private holds = new Map<string, Hold>();
  private sequence = 0;
  constructor(private read: (selection: Selection) => Schedule, private save: (booking: Booking) => void,
    private clock = () => Date.now()) {}

  activeHolds(): Hold[] {
    const now = this.clock();
    const active: Hold[] = [];
    for (const hold of this.holds.values()) {
      if (now >= hold.expiresAt) { this.holds.delete(hold.id); continue; }
      active.push({ ...hold, selection: { ...hold.selection } });
    }
    return active;
  }
  blocks(room: string, day: string, roomId?: string): Block[] {
    return this.activeHolds().filter(({ selection }) => selection.day === day &&
      (roomId ? selection.roomId === roomId : selection.room === room))
      .map(({ selection, expiresAt }) => ({ kind: "hold", start: atHour(day, selection.start), end: atHour(day, selection.end), expiresAt }));
  }
  seedHold(hold: Hold) {
    this.holds.set(hold.id, { ...hold, selection: { ...hold.selection } });
  }
  acquire(student: Session, selection: Selection): Hold {
    if (student.role !== "student") throw new HoldUnavailable("Hãy đăng nhập bằng tài khoản sinh viên.");
    const schedule = this.read(selection);
    const now = this.clock();
    const room = schedule.room;
    const reason = conflict({ room, blocks: [...schedule.blocks, ...this.blocks(room.number, selection.day, room.id)] }, selection, now);
    if (reason) throw new HoldUnavailable(reason);
    const hold = { id: String(++this.sequence), owner: student.id,
      selection: { ...selection, room: room.number, roomId: room.id }, expiresAt: now + 300_000 };
    this.holds.set(hold.id, hold);
    return { ...hold, selection: { ...hold.selection } };
  }
  release(id: string, owner: string) {
    if (this.holds.get(id)?.owner === owner) this.holds.delete(id);
  }
  confirm(id: string, student: Session, values: string[]): Booking {
    const hold = this.holds.get(id);
    if (!hold || hold.owner !== student.id || student.role !== "student") throw new HoldUnavailable("Lượt giữ chỗ không còn hiệu lực.");
    const now = this.clock();
    if (now >= hold.expiresAt) { this.holds.delete(id); throw new HoldUnavailable(expiredMessage); }
    const selection = hold.selection;
    const schedule = this.read(selection);
    const reason = conflict(schedule, selection, now);
    if (reason) { this.holds.delete(id); throw new HoldUnavailable(reason); }
    const group = checkMembers(values, student.id);
    if (!group.valid) throw new Error(group.groupError ?? group.errors.find(error => error !== null)!);
    const booking: Booking = { id: "SS-N" + id.padStart(4, "0"), room: schedule.room.number, floor: schedule.room.floor,
      owner: student.id, members: group.members, start: atHour(selection.day, selection.start),
      end: atHour(selection.day, selection.end), cancelled: false };
    this.save(booking);
    this.holds.delete(id);
    return { ...booking, members: [...booking.members] };
  }
}
