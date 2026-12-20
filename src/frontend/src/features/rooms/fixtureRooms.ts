import { atHour, DAY, libraryDay, type Booking } from "../bookings/bookingService.ts";
import { PreviewRepository, type BookingScenario } from "../bookings/previewRepository.ts";
import { CheckoutService } from "../bookings/checkoutService.ts";
import { AdminService, type CatalogRoom, type Occupant } from "../admin/adminService.ts";
import { remainingDays, type Block, type Room, type RoomRepository, type Selection } from "./roomService.ts";

const catalog: Room[] = [
  { number: "101", floor: 1, capacity: 4, equipment: ["Bảng trắng"], locked: false },
  { number: "104", floor: 1, capacity: 8, equipment: ["Bảng trắng", "Màn hình"], locked: false },
  { number: "201", floor: 2, capacity: 6, equipment: ["Máy chiếu", "Bảng trắng"], locked: false },
  { number: "202", floor: 2, capacity: 8, equipment: ["Máy chiếu"], locked: false },
  { number: "203", floor: 2, capacity: 10, equipment: ["Máy chiếu", "Bảng trắng"], locked: true },
  { number: "102", floor: 1, capacity: 4, equipment: ["Bảng trắng"], locked: false },
];
const wait = () => new Promise(resolve => setTimeout(resolve, 180));

export class FixtureRooms implements RoomRepository {
  readonly bookings: PreviewRepository | null;
  readonly checkout: CheckoutService;
  readonly admin: AdminService;
  private readonly ledger: PreviewRepository;
  constructor(mode: BookingScenario | undefined, private scenario?: string, now: () => number = Date.now) {
    const days = remainingDays(now());
    const rooms = catalog.map(room => ({ ...room, id: "room-" + room.number }));
    this.ledger = new PreviewRepository(mode ?? "empty", (choice, exceptId, floor) =>
      this.withHolds(this.resolve(choice, floor), choice.day, exceptId), now);
    this.bookings = mode ? this.ledger : null;
    this.checkout = new CheckoutService(choice => this.checkoutSchedule(choice), booking => {
      if (!this.bookings) throw new Error("Chưa bật dữ liệu đặt phòng mẫu.");
      this.bookings.insertConfirmed(booking);
    }, now);
    this.admin = new AdminService(rooms, days.map(day => ({
      id: "BT-201-" + day, roomId: "room-201", start: atHour(day, 11), end: atHour(day, 13),
      reason: "Kiểm tra thiết bị phòng học", urgent: false, version: 1,
    })), {
      list: room => this.occupants(room),
      rename: (room, next) => this.ledger.renameRoom(room.number, room.floor, next),
      cancel: affected => {
        this.ledger.cancelForMaintenance(new Set(affected.filter(x => x.kind === "booking").map(x => x.id)));
        for (const item of affected) if (item.kind === "hold") this.checkout.release(item.id, item.owner);
      },
    }, now);
    const nextMorning = atHour(days[0],10) > now() ? days[0] : libraryDay(now() + DAY);
    this.addExampleBooking({ room: "202", roomId: "room-202", day: nextMorning, start: 8, end: 10 }, "SS-202-" + nextMorning);
    for (const day of days) {
      if (atHour(day, 14) > now()) this.checkout.seedHold({ id: "H-104-" + day, owner: "24129998",
        selection: { room: "104", roomId: "room-104", day, start: 14, end: 15 }, expiresAt: now() + 300_000 });
    }
  }
  private resolve(choice: Selection, floor?: number) {
    if (choice.roomId) return this.admin.room(choice.roomId);
    const matches = this.admin.catalog().filter(r => r.number === choice.room && (floor === undefined || r.floor === floor));
    if (matches.length !== 1) throw new Error("Hãy chọn lại đúng tầng và số phòng.");
    return matches[0];
  }
  private occupants(room: CatalogRoom): Occupant[] {
    const bookings = this.ledger.activeForRoom(room.number, room.floor)
      .map(({ id, owner, start, end }) => ({ kind: "booking" as const, id, owner, start, end }));
    const holds = this.checkout.activeHolds().filter(h => h.selection.roomId === room.id)
      .map(({ id, owner, selection }) => ({ kind: "hold" as const, id, owner,
        start: atHour(selection.day, selection.start), end: atHour(selection.day, selection.end) }));
    return [...bookings, ...holds];
  }
  private addExampleBooking(choice: Selection, id: string) {
    const room = this.resolve(choice);
    const booking: Booking = { id, owner: "24120003", members: ["24120003","24129996","24129995","24129994"],
      room: room.number, floor: room.floor, start: atHour(choice.day, choice.start), end: atHour(choice.day, choice.end), cancelled: false };
    this.ledger.insertConfirmed(booking, false);
  }
  private schedule(room: CatalogRoom, day: string, exceptId?: string) {
    const slots = this.ledger.slots(day, room.number, exceptId, room.floor);
    const blocks: Block[] = slots.map(slot => ({ ...slot, kind: "booking" }));
    const from = atHour(day, 0), to = atHour(day, 24);
    for (const p of this.admin.periodsFor(room.id)) {
      if (p.start < to && from < p.end) blocks.push({ kind: "maintenance", start: Math.max(p.start, from), end: Math.min(p.end, to) });
    }
    return { room, blocks: blocks.sort((a,b) => a.start - b.start) };
  }
  private checkoutSchedule(choice: Selection) {
    if (this.scenario === "hold-conflict") { this.scenario = undefined; this.addExampleBooking(choice, "SS-CONFLICT"); }
    return this.schedule(this.resolve(choice), choice.day);
  }
  private withHolds(room: CatalogRoom, day: string, exceptId?: string) {
    const schedule = this.schedule(room, day, exceptId);
    return { room, blocks: [...schedule.blocks, ...this.checkout.blocks(room.number, day, room.id)] };
  }
  async list(day: string) {
    await wait();
    if (this.scenario === "search-error") { this.scenario = undefined; throw new Error("Không tải được danh sách phòng mẫu."); }
    return this.admin.catalog().map(room => this.withHolds(room, day));
  }
  async read(choice: Selection) {
    await wait();
    if (this.scenario === "detail-error") { this.scenario = undefined; throw new Error("Không tải được lịch phòng mẫu."); }
    if (this.scenario === "conflict") { this.scenario = undefined; this.addExampleBooking(choice, "SS-CONFLICT"); }
    return this.withHolds(this.resolve(choice), choice.day);
  }
}
