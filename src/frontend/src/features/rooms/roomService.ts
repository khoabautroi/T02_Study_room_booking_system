import { atHour, clockTime, DAY, libraryDay } from "../bookings/bookingService.ts";

export const equipment = ["Máy chiếu", "Bảng trắng", "Màn hình"] as const;
export type Equipment = typeof equipment[number];
// The catalogue may include more device names than the selectable filters.
export type Room = { id?: string; number: string; floor: number; capacity: number; equipment: string[]; locked: boolean };
export type Selection = { room: string; floor?: number; roomId?: string; day: string; start: number; end: number };
export type Query = Omit<Selection, "room"> & { equipment: Equipment[]; minSeats: number };
export type Block = { kind: "booking" | "hold" | "maintenance"; start: number; end: number; expiresAt?: number };
export type Schedule = { room: Room; blocks: Block[] };
export type Offer = { room: Room; selection: Selection };
export type Results = { offers: Offer[]; shorter: boolean };
export interface RoomRepository {
  list(day: string): Promise<Schedule[]>;
  read(selection: Selection): Promise<Schedule>;
}

export function remainingDays(now: number) {
  const today = libraryDay(now);
  const untilSunday = (7 - new Date(today).getUTCDay()) % 7;
  return Array.from({ length: untilSunday + 1 }, (_, i) => libraryDay(now + i * DAY));
}

export function initialQuery(now: number): Query {
  const days = remainingDays(now);
  const nextHour = Math.max(7, Math.ceil((now - atHour(days[0], 0)) / 3_600_000));
  const start = nextHour < 17 ? nextHour : 9;
  return { day: (nextHour >= 17 && days[1]) || days[0], start, end: start + 1, equipment: [], minSeats: 0 };
}
export const hourText = (hour: number) => String(hour).padStart(2, "0") + ":00";
export const rangeText = (range: { start: number; end: number }) => hourText(range.start) + " – " + hourText(range.end);
export const dateText = (day: string) => day.split("-").reverse().join("/");
export function invalidRange(range: Pick<Query, "day" | "start" | "end">, now: number) {
  if (!remainingDays(now).includes(range.day)) return "Chọn một ngày trong tuần này, từ hôm nay đến Chủ nhật.";
  if (![range.start, range.end].every(Number.isInteger) || range.start < 7 || range.end > 17 || range.start >= range.end) {
    return "Chọn giờ tròn từ 07:00 đến 17:00, với giờ kết thúc sau giờ bắt đầu.";
  }
  if (atHour(range.day, range.start) < now) return "Giờ bắt đầu đã qua. Hãy chọn giờ hoặc ngày khác.";
  return null;
}

export const blockLabels = { booking: "Đã đặt", hold: "Đang giữ chỗ", maintenance: "Bảo trì" } as const;
export function activeBlocks(schedule: Schedule, now: number) {
  return schedule.blocks.filter(b => b.kind !== "hold" || (b.expiresAt ?? 0) > now);
}
export function conflict(schedule: Schedule, selection: Selection, now: number) {
  if (schedule.room.locked) return "Phòng đang khóa.";
  const invalid = invalidRange(selection, now);
  if (invalid) return invalid;
  return occupiedInterval(schedule, atHour(selection.day, selection.start), atHour(selection.day, selection.end), now);
}
export function occupiedInterval(schedule: Schedule, start: number, end: number, now: number) {
  if (schedule.room.locked) return "Phòng đang khóa.";
  const busy = activeBlocks(schedule, now).find(b => b.start < end && start < b.end);
  return busy ? `${blockLabels[busy.kind]} · ${clockTime(busy.start)} – ${clockTime(busy.end)}` : null;
}

export class RoomService {
  constructor(private repository: RoomRepository, private clock = () => Date.now()) {}

  async search(query: Query): Promise<Results> {
    const validate = (now: number) => {
      const error = invalidRange(query, now);
      if (error) throw new Error(error);
    };
    validate(this.clock());
    const schedules = await this.repository.list(query.day);
    const now = this.clock();
    validate(now);
    const exact: Offer[] = [], shorter: Offer[] = [];
    for (const { room, blocks } of schedules) {
      if (room.locked || room.capacity < query.minSeats || !query.equipment.every(item => room.equipment.includes(item))) continue;
      const active = activeBlocks({ room, blocks }, now);
      let end = query.start;
      while (end < query.end) {
        const from = atHour(query.day, end), to = atHour(query.day, end + 1);
        if (active.some(b => b.start < to && from < b.end)) break;
        end++;
      }
      if (end === query.start) continue;
      const offer = { room, selection: { room: room.number, ...(room.id && { roomId: room.id, floor: room.floor }), day: query.day, start: query.start, end } };
      (end === query.end ? exact : shorter).push(offer);
    }
    return exact.length ? { offers: exact, shorter: false } : { offers: shorter, shorter: shorter.length > 0 };
  }
  details(selection: Selection) { return this.repository.read(selection); }
}
