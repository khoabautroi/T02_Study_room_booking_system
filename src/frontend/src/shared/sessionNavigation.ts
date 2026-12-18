import type { Session } from "../features/auth/authService";

export type Tab = "Khám phá" | "Lịch đặt" | "Thông báo" | "Hồ sơ";
import type { Selection } from "../features/rooms/roomService";
type Destination = { kind: "home" | "bookings" | "notifications" } | { kind: "booking"; selection: Selection };
type Screen = { kind: "tab"; tab: Tab; bookingId?: string } | { kind: "admin" } |
  { kind: "login"; next: Destination; origin: Tab } | { kind: "room" | "continue"; selection: Selection; notice?: string };
type State = { session: Session | null; screen: Screen; history: Tab[] };
type Event = { type: "notification-booking"; id: string } | { type: "tab"; tab: Tab } | { type: "room"; selection: Selection } |
  { type: "login" | "continue" | "logout" } | { type: "back"; notice?: string } | { type: "verified"; session: Session };
export const initialState: State = { session: null, screen: { kind: "tab", tab: "Khám phá" }, history: [] };
const home: Screen = { kind: "tab", tab: "Khám phá" };
function destination(next: Destination, session: Session): Screen {
  if (session.role === "librarian") return { kind: "admin" };
  if (next.kind === "booking") return { kind: "continue", selection: next.selection };
  if (next.kind === "bookings") return { kind: "tab", tab: "Lịch đặt" };
  if (next.kind === "notifications") return { kind: "tab", tab: "Thông báo" };
  return home;
}

export function navigate(state: State, event: Event): State {
  const { screen, session } = state;
  const tab = screen.kind === "tab" ? screen.tab : "Khám phá";
  switch (event.type) {
    case "logout": return initialState;
    case "verified": {
      if (screen.kind !== "login") return state;
      const target = destination(screen.next, event.session);
      return {
        session: event.session, screen: target,
        history: target.kind === "tab" && target.tab !== "Khám phá" ? [...state.history, screen.origin] : [],
      };
    }
    case "back":
      if (screen.kind === "login") {
        return { ...state, screen: screen.next.kind === "booking"
          ? { kind: "room", selection: screen.next.selection } : { kind: "tab", tab: screen.origin } };
      }
      if (screen.kind === "continue") return { ...state, screen: { kind: "room", selection: screen.selection, notice: event.notice } };
      if (screen.kind === "admin") return state;
      if (screen.kind === "room") return { ...state, screen: home };
      return { ...state, screen: { kind: "tab", tab: state.history.at(-1) ?? "Khám phá" },
        history: state.history.slice(0, -1) };
    case "login":
      if (session) return state;
      return { ...state, screen: { kind: "login", origin: tab, next: { kind: "home" } } };
    case "room":
      if (session?.role === "librarian") return state;
      return { ...state, screen: { kind: "room", selection: event.selection } };
    case "continue": {
      if (screen.kind !== "room") return state;
      const next: Destination = { kind: "booking", selection: screen.selection };
      return { ...state, screen: session ? destination(next, session) : { kind: "login", origin: tab, next } };
    }
    case "notification-booking":
      if (session?.role !== "student" || screen.kind !== "tab" || screen.tab !== "Thông báo") return state;
      return { ...state, history: [...state.history.filter(t => t !== "Lịch đặt" && t !== "Thông báo"), "Thông báo"],
        screen: { kind: "tab", tab: "Lịch đặt", bookingId: event.id } };
    case "tab": {
      if (session?.role === "librarian" || tab === event.tab) return state;
      if (!session && (event.tab === "Lịch đặt" || event.tab === "Thông báo")) {
        return { ...state, screen: { kind: "login", origin: tab, next: { kind: event.tab === "Lịch đặt" ? "bookings" : "notifications" } } };
      }
      // Reopening a tab moves it to the front instead of creating a back-and-forth loop.
      const history = event.tab === "Khám phá" ? [] : [...state.history.filter(t => t !== event.tab && t !== tab), tab];
      return { ...state, history, screen: { kind: "tab", tab: event.tab } };
    }
  }
}
