import { authHeaders, type Session } from "../features/auth/authService.ts";
import { ApiRoomRepository } from "../features/rooms/apiRoomRepository.ts";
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
      const response = await globalThis.fetch(origin.replace(/\/+$/, "") + "/api/v1" + path, {
        signal: controller.signal, method, body: JSON.stringify(body),
        headers: { "Content-Type": "application/json", ...(session ? authHeaders(session) : {}) },
      });
      if (response.status === 204) return undefined as T;
      if (!response.ok) {
        // A gateway may return an HTML error page instead of FastAPI's JSON.
        const data = await response.json().catch(() => null);
        throw new ApiError(response.status, data?.detail);
      }
      return await response.json();
    } catch (e) {
      if (e instanceof ApiError) throw e;
      if (controller.signal.aborted) throw new Error("Máy chủ phản hồi quá chậm. Vui lòng thử lại.");
      if (e instanceof SyntaxError) throw new Error("Dữ liệu máy chủ không hợp lệ. Vui lòng thử lại.");
      throw new Error("Không nhận được phản hồi. Kiểm tra kết nối và tải lại trước khi thử lại.");
    } finally { clearTimeout(timeout); }
  };
}

export function roomApi(origin: string): RoomRepository {
  const get = client(origin);
  return new ApiRoomRepository(async path => {
    try {
      return await get(path);
    } catch (error) {
      if (!(error instanceof ApiError)) throw error;
      if (error.status === 401 || error.status === 403) error.message = "Bạn không có quyền xem lịch phòng.";
      if (error.status === 404) error.message = "Không tìm thấy phòng. Hãy quay lại kết quả.";
      if (error.status === 422) error.message = "Ngày tìm phòng không hợp lệ.";
      if (error.status >= 500) error.message = "Không tải được lịch phòng. Vui lòng thử lại.";
      throw error;
    }
  });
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
