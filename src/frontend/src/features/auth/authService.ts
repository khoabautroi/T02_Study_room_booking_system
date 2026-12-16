export type Session = { id: string; email: string; role: "student" | "librarian" };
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
