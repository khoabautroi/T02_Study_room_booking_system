import type { Challenge, OtpRepository, Session } from "./authService";

export const students: Session[] = ["24120001", "24120002", "24120003"].map(id => ({
  id, role: "student", email: id + "@student.hcmus.edu.vn",
}));
const directory: Session[] = [
  ...students,
  { id: "LIB01", email: "thuthu@hcmus.edu.vn", role: "librarian" },
];

// Development data only. The directory supplies the role after verification.
export class FixtureAuthRepository implements OtpRepository {
  private issued = new Map<string, Challenge>();
  private lastUsed = new Map<string, Challenge>();
  private sequence = 0;
  constructor(private failNextSend = false, private readonly clock = () => Date.now()) {}

  async request(email: string): Promise<Challenge> {
    if (!directory.some(user => user.email === email)) throw new Error("Email này chưa có trong danh sách tài khoản mẫu.");
    const now = this.clock();
    const prior = this.issued.get(email);
    // Reopening the form during cooldown resumes the original challenge.
    if (prior && now < prior.resendAt) return { ...prior };
    if (this.failNextSend) {
      this.failNextSend = false;
      throw new Error("Mô phỏng lỗi gửi thư. Hãy thử gửi lại.");
    }
    const serial = this.sequence++;
    const challenge = { id: "preview-" + serial, email, resendAt: now + 60_000, expiresAt: now + 300_000,
      previewCode: String(100000 + (146810 + serial) % 900000) };
    this.issued.set(email, challenge);
    return { ...challenge };
  }

  async verify(id: string, code: string) {
    const challenge = Array.from(this.issued.values()).find(item => item.id === id);
    if (!challenge) throw new Error("Mã đã dùng hoặc đã được thay bằng mã mới.");
    if (this.clock() >= challenge.expiresAt) throw new Error("Mã đã hết hạn. Vui lòng lấy mã mới.");
    if (code !== challenge.previewCode) {
      const prior = this.lastUsed.get(challenge.email);
      if (prior?.previewCode === code && prior.expiresAt > this.clock()) {
        throw new Error("Mã này đã được sử dụng. Hãy nhập mã mới nhất.");
      }
      throw new Error("Mã chưa đúng. Kiểm tra lại 6 chữ số.");
    }
    this.lastUsed.set(challenge.email, challenge);
    this.issued.delete(challenge.email);
    return { ...directory.find(account => account.email === challenge.email)! };
  }
}
