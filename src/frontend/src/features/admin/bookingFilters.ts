import { atHour, bookingStatus, libraryDay, type Booking } from "../bookings/bookingService.ts";

export type BookingFilters = { term: string; day: string; status: "" | ReturnType<typeof bookingStatus> };
export const emptyFilters: BookingFilters = { term: "", day: "", status: "" };

export function validFilterDay(day: string) {
  if (!day) return true;
  const start = atHour(day, 0);
  return /^\d{4}-\d{2}-\d{2}$/.test(day) && Number.isFinite(start) && libraryDay(start) === day;
}
export function filterBookings(rows: Booking[], filters: BookingFilters, now: number) {
  const term = filters.term.trim().toLowerCase();
  const priority = (b: Booking) => !b.cancelled && b.end > now ? 0 : 1;
  return rows.filter(row => (!filters.status || bookingStatus(row, now) === filters.status) &&
    (!filters.day || libraryDay(row.start) === filters.day) && [row.id, row.room, "R" + row.room, row.owner, ...row.members]
      .some(value => value.toLowerCase().includes(term)))
    .sort((a,b) => priority(a) - priority(b) || (priority(a) === 0 ? a.start - b.start : b.start - a.start) || a.id.localeCompare(b.id));
}
