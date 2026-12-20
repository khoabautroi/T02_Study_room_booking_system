import { authHeaders, type Session } from "../features/auth/authService.ts";
import type { RoomRepository, Selection } from "../features/rooms/roomService.ts";
import type { Hold } from "../features/bookings/checkoutService.ts";

export class ApiError extends Error {
  constructor(public status: number, public detail: unknown) {
    super(({
      401: "Phiên đã hết hạn. Hãy đăng nhập lại.",
      403: "Tài khoản không có quyền thực hiện thao tác này.",
      404: "Không tìm thấy dữ liệu. Vui lòng làm mới.",
      409: "Dữ liệu đã thay đổi, phòng bị trùng hoặc khung giờ đang bận. Vui lòng kiểm tra lại.",
      422: "Kiểm tra số phòng, ngày, giờ tròn (07–17), sức chứa và thông tin đã nhập.",
    } as Record<number,string>)[status] ?? "Máy chủ chưa thể xử lý yêu cầu.");
  }
}

export function client(origin: string, session?: Session) {
  return async function call<T>(path: string, method = "GET", body?: unknown): Promise<T> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    try {
      const response = await fetch(origin.replace(/\/+$/, "") + "/api/v1" + path, {
        signal: controller.signal, method, body: JSON.stringify(body),
        headers: { "Content-Type": "application/json", ...(session ? authHeaders(session) : {}) },
      });
      if (response.status === 204) return undefined as T;
      const data = await response.json();
      if (!response.ok) throw new ApiError(response.status, data.detail);
      return data;
    } catch (e) {
      if (e instanceof ApiError) throw e;
      throw new Error("Không nhận được phản hồi. Kiểm tra kết nối và tải lại trước khi thử lại.");
    } finally { clearTimeout(timeout); }
  };
}

export function roomApi(origin: string): RoomRepository {
  const get = client(origin);
  return {
    list: day => get("/rooms?day=" + encodeURIComponent(day)),
    read: selection => get("/rooms/" + encodeURIComponent(selection.roomId ?? selection.room)
      + "?day=" + encodeURIComponent(selection.day)),
  };
}

export function checkoutApi(origin: string, student: Session) {
  const request = client(origin, student);
  return {
    async acquire(selection: Selection): Promise<Hold> {
      const result = await request<{holdId:string; expiresAt:string}>("/bookings/hold", "POST", {
        roomId: selection.roomId ?? selection.room, day: selection.day,
        startHour: selection.start, endHour: selection.end,
      });
      return { id: result.holdId, owner: student.id, selection, expiresAt: Date.parse(result.expiresAt) };
    },
    confirm: (holdId: string, participantIds: string[]) =>
      request<{ bookingId: string }>("/bookings/confirm", "POST", {holdId, participantIds}),
    release: (id: string) => request<void>("/bookings/hold/" + encodeURIComponent(id), "DELETE"),
  };
}
