import { atHour, type Booking } from "../bookings/bookingService.ts";
import type { Room, RoomRepository } from "../rooms/roomService.ts";
import { validFilterDay } from "./bookingFilters.ts";
import type { client } from "../../shared/live.ts";

type Row = {
  bookingId: string; ownerId: string; participantIds: string[]; roomId: string;
  day: string; startHour: number; endHour: number; status: string;
};
type Read = ReturnType<typeof client>;
export async function loadAdminBookings(api: Read, rooms: Pick<RoomRepository, "list">, day: string, room?: Room): Promise<Booking[]> {
  // The existing protected API is scoped to room + day. Reuse it for all current
  // catalogue rooms when no room filter is selected; never read student /mine.
  if (!day || !validFilterDay(day)) throw new Error("Nhập ngày hợp lệ theo dạng YYYY-MM-DD.");
  const catalogue = room ? [room] : (await rooms.list(day)).map(s => s.room);
  const batches = await Promise.all(catalogue.map(async r => {
    if (!r.id) throw new Error("Thiếu mã phòng. Vui lòng tải lại danh mục.");
    const rows = await api<Row[]>("/admin/bookings?roomId=" + encodeURIComponent(r.id) + "&day=" + encodeURIComponent(day));
    return rows.map(b => {
      if (b.roomId !== r.id || b.day !== day) throw new Error("Dữ liệu lịch đặt không khớp phòng hoặc ngày.");
      return ({
      id: b.bookingId, owner: b.ownerId, members: b.participantIds,
      room: r.number, floor: r.floor,
      start: atHour(b.day, b.startHour), end: atHour(b.day, b.endHour),
      cancelled: b.status === "cancelled",
      });
    });
  }));
  return batches.flat();
}
