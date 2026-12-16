import { listMode } from "../features/auth/config";
import { BookingService } from "../features/bookings/bookingService";
import { FixtureRooms } from "../features/rooms/fixtureRooms";
import { RoomService } from "../features/rooms/roomService";

declare const process: { env: { EXPO_PUBLIC_ROOM_SCENARIO?: string } };
const rooms = new FixtureRooms(listMode, __DEV__ ? process.env.EXPO_PUBLIC_ROOM_SCENARIO : undefined);
export const checkout = rooms.checkout;
export const admin = rooms.admin;
export const roomService = new RoomService(rooms);
export const preview = rooms.bookings && new BookingService(rooms.bookings);
export const bookingData = rooms.bookings;
export const lateCancellations = () => rooms.bookings?.lateCancellations() ?? [];
