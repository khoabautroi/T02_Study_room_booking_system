import { DAY, libraryDay } from "../bookings/bookingService.ts";
import type { CatalogRoom, Period, Review } from "./adminService.ts";

export const roomFilters = ["Tất cả trạng thái", "Hoạt động", "Đã khóa", "Đang bảo trì", "Sắp bảo trì"] as const;
export type RoomFilter = typeof roomFilters[number];
export function roomMaintenance(periods: Period[], now: number) {
  const ordered = [...periods].sort((a,b) => a.start - b.start);
  return { current: ordered.find(p => p.start <= now && now < p.end),
    upcoming: ordered.find(p => p.start > now) };
}
export function matchesRoomStatus(room: CatalogRoom, periods: Period[], now: number, status: RoomFilter) {
  const { current, upcoming } = roomMaintenance(periods, now);
  switch (status) {
    case "Tất cả trạng thái": return true;
    case "Hoạt động": return !room.locked && !current;
    case "Đã khóa": return room.locked;
    case "Đang bảo trì": return !!current;
    case "Sắp bảo trì": return !!upcoming;
  }
}
export function localTime(day: string, time: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return NaN;
  const parsed = Date.parse(day + "T" + time + ":00+07:00");
  return Number.isFinite(parsed) && libraryDay(parsed) === day ? parsed : NaN;
}
export function maintenanceErrors(startDay: string, from: string, endDay: string, to: string, reason: string, now: number) {
  const start = localTime(startDay, from), end = localTime(endDay, to);
  return { start: Number.isFinite(start) ? "" : "Chọn ngày và giờ bắt đầu hợp lệ.",
    end: !Number.isFinite(end) ? "Chọn ngày và giờ kết thúc hợp lệ."
      : end <= start ? "Kết thúc phải sau bắt đầu." : end <= now ? "Kết thúc phải còn ở tương lai." : "",
    reason: reason.trim() ? "" : "Nhập lý do bảo trì." };
}
export function impactSummary(review: Review, now: number) {
  const bookings = review.affected.filter(item => item.kind === "booking");
  const holds = review.affected.filter(item => item.kind === "hold");
  const owners = [...new Set(bookings.map(item => item.owner))];
  const timing = review.period.urgent ? "Ngay sau khi lưu (khẩn cấp)"
    : review.period.start - now >= DAY ? "Ngay sau khi lưu, trước ít nhất 24 giờ"
    : "Ngay sau khi lưu — không còn đủ 24 giờ báo trước";
  return { bookings: bookings.length, holds: holds.length, owners, timing };
}
