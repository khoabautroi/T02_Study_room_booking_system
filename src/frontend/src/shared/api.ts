// Clients (including OTP and My Bookings) append /api/v1 to this origin.
export function apiOrigin(value: string | undefined, platform: string) {
  const base = (value?.trim() || "http://127.0.0.1:8000").replace(/\/+$/, "").replace(/\/api\/v1$/, "");
  return platform === "android"
    ? base.replace(/^(https?:\/\/)(?:localhost|127\.0\.0\.1)(?=[:/]|$)/i, (_, protocol) => protocol + "10.0.2.2")
    : base;
}

export const endpoints = {
  rooms: (day: string) => "/rooms?day=" + encodeURIComponent(day),
  room: (id: string, day: string) => "/rooms/" + encodeURIComponent(id) + "?day=" + encodeURIComponent(day),
};
