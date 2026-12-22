import { endpoints } from "../../shared/api.ts";
import { atHour } from "../bookings/bookingService.ts";
import type { Block, RoomRepository, Schedule, Selection } from "./roomService.ts";

const invalidData = "Dữ liệu lịch phòng không hợp lệ. Vui lòng thử lại.";
const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const isText = (value: unknown): value is string => typeof value === "string" && !!value.trim();
const isInteger = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value);

function validBlock(value: unknown, day: string): value is Block {
  if (!isObject(value)) return false;
  const { kind, start, end, expiresAt } = value;
  // Times arrive as Unix milliseconds. A missing expiry must never turn a hold into a free slot.
  return isInteger(start) && isInteger(end) && start >= atHour(day, 0) && start < end && end <= atHour(day, 24)
    && (kind === "booking" || kind === "maintenance" ||
        (kind === "hold" && isInteger(expiresAt) && expiresAt >= 1_000_000_000_000));
}

function schedule(value: unknown, day: string): Schedule {
  if (!isObject(value) || !isObject(value.room)) throw new Error(invalidData);
  const { id, number, floor, capacity, locked, equipment: items } = value.room;
  const { blocks } = value;
  if (!isText(id) || !isText(number) || (floor !== 1 && floor !== 2)
    || !isInteger(capacity) || capacity < 0
    || typeof locked !== "boolean" || !Array.isArray(items) || !items.every(isText)
    || !Array.isArray(blocks) || !blocks.every(item => validBlock(item, day))) {
    throw new Error(invalidData);
  }
  return { room: { id, number, floor, capacity, locked, equipment: items }, blocks };
}

export class ApiRoomRepository implements RoomRepository {
  constructor(private readonly get: (path: string) => Promise<unknown>) {}

  async list(day: string): Promise<Schedule[]> {
    const data = await this.get(endpoints.rooms(day));
    if (!Array.isArray(data)) throw new Error(invalidData);
    return data.map(item => schedule(item, day));
  }

  async read({ roomId, room, floor, day }: Selection): Promise<Schedule> {
    if (!isText(roomId)) throw new Error("Thiếu mã phòng. Hãy tìm lại phòng.");
    const result = schedule(await this.get(endpoints.room(roomId, day)), day);
    if (result.room.id !== roomId || result.room.number !== room || (floor !== undefined && result.room.floor !== floor)) {
      throw new Error("Thông tin phòng đã thay đổi. Hãy tìm lại phòng.");
    }
    return result;
  }
}
