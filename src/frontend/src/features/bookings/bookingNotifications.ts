import type { Session } from "../auth/authService";
import type { Booking } from "./bookingService";

type Kind = "confirmed" | "cancelled" | "reminder";
export const reminderLeadMs = 30 * 60_000;
export type BookingNotice = Pick<Booking, "room" | "floor" | "start" | "end"> & {
  id: string; bookingId: string; owner: string; kind: Kind; recipient: string; createdAt: number;
};

export class BookingNotifications {
  private events = new Map<string, BookingNotice>();
  private listeners = new Set<() => void>();
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };
  getSnapshot = () => this.events.size;
  record(kind: Kind, booking: Booking, now: number) {
    const before = this.events.size;
    for (const recipient of new Set([booking.owner, ...booking.members])) {
      const id = [kind, booking.id, kind === "reminder" ? booking.start : "", recipient].join("/");
      if (!this.events.has(id)) this.events.set(id, { id, kind, bookingId: booking.id, owner: booking.owner, recipient,
        room: booking.room, floor: booking.floor, start: booking.start, end: booking.end, createdAt: now });
    }
    if (before !== this.events.size) for (const notify of this.listeners) notify();
  }
  collectReminders(rows: Booking[], now: number) {
    for (const booking of rows) {
      if (!booking.cancelled && now < booking.start && booking.start - now <= reminderLeadMs)
        this.record("reminder", booking, now);
    }
  }
  forSession(session: Session) {
    if (session.role !== "student") return [];
    return Array.from(this.events.values()).filter(n => n.recipient === session.id).map(n => ({ ...n }));
  }
}
