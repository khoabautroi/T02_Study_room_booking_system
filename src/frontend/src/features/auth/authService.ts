export type Session = { id: string; email: string; role: "student" | "librarian"; accessToken?: string };
export type Challenge = {
  id: string;
  email: string;
  resendAt: number;
  expiresAt: number;
  previewCode?: string;
};

export interface OtpRepository {
  request(email: string): Promise<Challenge>;
  verify(id: string, code: string): Promise<Session>;
}

export function schoolEmail(input: string) {
  const email = input.trim().toLowerCase();
  if (!email) throw new Error("Nhập email trường của bạn.");
  if (!/^[a-z0-9_+%-]+(?:\.[a-z0-9_+%-]+)*@(?:student\.)?hcmus\.edu\.vn$/.test(email)) {
    throw new Error("Dùng địa chỉ @student.hcmus.edu.vn hoặc @hcmus.edu.vn.");
  }
  return email;
}

export class AuthService {
  constructor(private readonly repository: OtpRepository | null) {}

  async request(email: string) {
    const address = schoolEmail(email);
    if (!this.repository) throw new Error("Dịch vụ OTP chưa được kết nối. Vui lòng thử lại sau.");
    return this.repository.request(address);
  }

  async verify(challenge: Challenge, code: string) {
    if (!/^\d{6}$/.test(code)) throw new Error("Nhập đủ 6 chữ số.");
    if (!this.repository) throw new Error("Dịch vụ OTP chưa được kết nối.");
    return this.repository.verify(challenge.id, code);
  }
}

export function authHeaders(session: Session) {
  if (!session.accessToken) throw new Error("Vui lòng đăng nhập lại.");
  return { Authorization: "Bearer " + session.accessToken };
}

export class ApiOtpRepository implements OtpRepository {
  constructor(private readonly origin: string) {}

  private async post(path: string, body: Record<string, string>) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    try {
      const response = await fetch(this.origin.replace(/\/+$/, "") + "/api/v1/auth/" + path, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
      const data = response.ok ? await response.json() : null;
      return { status: response.status, data };
    } catch {
      throw new Error("Không kết nối được dịch vụ OTP. Hãy thử lại.");
    } finally {
      clearTimeout(timer);
    }
  }

  async request(email: string): Promise<Challenge> {
    const now = Date.now();
    const { status, data } = await this.post("request-otp", { email });
    if (status === 422) throw new Error("Kiểm tra lại email trường.");
    // A second request during cooldown keeps the original code valid.
    if (status !== 202 && status !== 429) throw new Error("Không gửi được mã. Vui lòng thử lại.");
    const retry = Number.isInteger(data?.retryAfter) ? data.retryAfter : 60;
    return { id: email, email, resendAt: now + retry * 1000, expiresAt: now + 300000 };
  }

  async verify(email: string, code: string): Promise<Session> {
    const { status, data } = await this.post("verify-otp", { email, code });
    if (status === 401 || status === 422) throw new Error("Mã không đúng hoặc đã hết hạn.");
    const user = data?.user;
    if (status !== 200 || data?.tokenType !== "Bearer" ||
        typeof data.accessToken !== "string" || !data.accessToken ||
        typeof user?.id !== "string" || !user.id ||
        (user.role !== "student" && user.role !== "admin")) {
      throw new Error("Không thể xác minh phiên đăng nhập. Vui lòng thử lại.");
    }
    return { id: user.id, email, role: user.role === "admin" ? "librarian" : "student",
      accessToken: data.accessToken };
  }
}
