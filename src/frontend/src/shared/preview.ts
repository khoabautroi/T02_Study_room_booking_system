import { origin, authPreview, listMode } from "../features/auth/config";
import { roomApi } from "./live";
import { BookingService } from "../features/bookings/bookingService";
import { FixtureRooms } from "../features/rooms/fixtureRooms";
import { RoomService } from "../features/rooms/roomService";

declare const process: { env: { EXPO_PUBLIC_ROOM_SCENARIO?: string } };
const scenario = __DEV__ ? process.env.EXPO_PUBLIC_ROOM_SCENARIO : undefined;
// A room-only preview must never submit fixture IDs to real checkout.
export const roomPreviewOnly = !authPreview && !!scenario &&
  ["data", "search-error", "detail-error", "conflict", "hold-conflict"].includes(scenario);
const rooms = new FixtureRooms(listMode, scenario);
export const checkout = rooms.checkout;
export const admin = rooms.admin;
export const roomService = new RoomService(authPreview || roomPreviewOnly ? rooms : roomApi(origin));
export const preview = rooms.bookings && new BookingService(rooms.bookings);
export const bookingData = rooms.bookings;
export const lateCancellations = () => rooms.bookings?.lateCancellations() ?? [];
