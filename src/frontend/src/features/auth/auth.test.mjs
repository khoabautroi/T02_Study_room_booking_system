import test from "node:test";
import assert from "node:assert/strict";
import { AuthService } from "./authService.ts";
import { FixtureAuthRepository } from "./fixtureAuth.ts";
import { initialState, navigate } from "../../shared/sessionNavigation.ts";

const email = "24120001@student.hcmus.edu.vn";

test("FR-01: invalid email, send failure and retry", async () => {
  const auth = new AuthService(new FixtureAuthRepository(true));
  for (const invalid of ["", "abc", "a@example.net", "a@@hcmus.edu.vn"]) {
    await assert.rejects(auth.request(invalid), /email|địa chỉ/);
  }
  await assert.rejects(auth.request(email), /lỗi gửi thư/);
  assert.equal((await auth.request("  " + email.toUpperCase())).email, email);
  await assert.rejects(new AuthService(null).request(email), /chưa được kết nối/);
});

test("FR-01/02: 60s resend boundary, replacement, expiry and one use", async () => {
  let now = 0;
  const auth = new AuthService(new FixtureAuthRepository(false, () => now));
  const first = await auth.request(email);
  now = 59_999;
  assert.equal((await auth.request(email)).id, first.id);
  now = 60_000;
  const second = await auth.request(email);
  assert.notEqual(second.id, first.id);
  await assert.rejects(auth.verify(first, first.previewCode), /thay bằng/);
  await assert.rejects(auth.verify(second, first.previewCode), /chưa đúng/);
  await assert.rejects(auth.verify(second, "12a456"), /6 chữ số/);
  now = second.expiresAt;
  await assert.rejects(auth.verify(second, second.previewCode), /hết hạn/);
  const third = await auth.request(email);
  now = third.expiresAt - 1;
  const attempts = await Promise.allSettled([auth.verify(third, third.previewCode), auth.verify(third, third.previewCode)]);
  assert.deepEqual(attempts.map(a => a.status), ["fulfilled", "rejected"]);
  assert.equal(attempts[0].value.role, "student");
  const next = await auth.request(email);
  await assert.rejects(auth.verify(next, third.previewCode), /đã được sử dụng/);
  assert.equal((await auth.verify(next, next.previewCode)).id, "24120001");
});

test("FR-02/03: exact booking selection survives cancel and login; logout clears private destination", async () => {
  const auth = new AuthService(new FixtureAuthRepository());
  const challenge = await auth.request(email);
  const session = await auth.verify(challenge, challenge.previewCode);
  const selection = { room: "201", day: "2026-12-13", start: 14, end: 15 };
  const room = navigate(initialState, { type: "room", selection });
  const login = navigate(room, { type: "continue" });
  assert.equal(login.session, null);
  assert.deepEqual(navigate(login, { type: "back" }).screen, room.screen);
  const resumed = navigate(login, { type: "verified", session });
  assert.deepEqual(resumed.screen, { kind: "continue", selection });
  assert.deepEqual(navigate(resumed, { type: "logout" }), initialState);
  assert.equal(navigate(initialState, { type: "verified", session }), initialState);
});

test("FR-03: verified staff reaches dashboard even from My Bookings; guest cannot enter it", async () => {
  const auth = new AuthService(new FixtureAuthRepository());
  const staff = await auth.request("thuthu@hcmus.edu.vn");
  const session = await auth.verify(staff, staff.previewCode);
  const login = navigate(initialState, { type: "tab", tab: "Lịch đặt" });
  assert.equal(login.screen.kind, "login");
  assert.equal(navigate(login, { type: "verified", session }).screen.kind, "admin");
  await assert.rejects(auth.request("someone@hcmus.edu.vn"), /tài khoản mẫu/);
});

test("FR-03: a student cannot reach the admin dashboard from any sign-in destination", async () => {
  const auth = new AuthService(new FixtureAuthRepository());
  const otp = await auth.request(email);
  const session = await auth.verify(otp, otp.previewCode);
  const room = navigate(initialState, { type: "room", selection: { room: "201", day: "2026-12-13", start: 14, end: 15 } });
  const profile = navigate(initialState, { type: "tab", tab: "Hồ sơ" });
  const profileLogin = navigate(profile, { type: "login" });
  assert.deepEqual(navigate(profileLogin, { type: "back" }).screen, profile.screen);
  const entries = [
    [navigate(initialState, { type: "login" }), { kind: "tab", tab: "Khám phá" }],
    [profileLogin, { kind: "tab", tab: "Khám phá" }],
    [navigate(initialState, { type: "tab", tab: "Lịch đặt" }), { kind: "tab", tab: "Lịch đặt" }],
    [navigate(initialState, { type: "tab", tab: "Thông báo" }), { kind: "tab", tab: "Thông báo" }],
    [navigate(room, { type: "continue" }), { kind: "continue", selection: room.screen.selection }],
  ];
  for (const [entry, expected] of entries) {
    const signedIn = navigate(entry, { type: "verified", session });
    assert.equal(signedIn.session.role, "student");
    assert.deepEqual(signedIn.screen, expected);
    assert.equal(navigate(signedIn, { type: "logout" }).session, null);
  }
});

test("Back retraces distinct tabs and never reopens login or a previous account", () => {
  const login = navigate(initialState, { type: "tab", tab: "Lịch đặt" });
  const session = { id: "24120001", role: "student", email: "24120001@student.hcmus.edu.vn" };
  let state = navigate(login, { type: "verified", session });
  for (const tab of ["Thông báo", "Hồ sơ", "Thông báo"]) {
    state = navigate(state, { type: "tab", tab });
  }
  for (const tab of ["Hồ sơ", "Lịch đặt", "Khám phá"]) {
    state = navigate(state, { type: "back" });
    assert.deepEqual(state.screen, { kind: "tab", tab });
  }
  const profile = navigate(state, { type: "tab", tab: "Hồ sơ" });
  assert.deepEqual(navigate(navigate(profile, { type: "logout" }), { type: "back" }), initialState);
});
