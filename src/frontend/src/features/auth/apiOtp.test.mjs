import test from "node:test";
import assert from "node:assert/strict";
import { ApiOtpRepository, AuthService, authHeaders } from "./authService.ts";
import { initialState, navigate } from "../../shared/sessionNavigation.ts";

const origin = "https://example.test";
const email = "99000001@student.hcmus.edu.vn";
const auth = new AuthService(new ApiOtpRepository(origin));
const selection = { room: "R201", day: "2026-12-20", start: 10, end: 12 };
const login = navigate(navigate(initialState, { type: "room", selection }), { type: "continue" });

for (const role of ["student", "admin"]) {
  test("API role and pending navigation: " + role, async t => {
    const send = t.mock.method(globalThis, "fetch", async url =>
      url.endsWith("/request-otp")
        ? Response.json({ retryAfter: 60 }, { status: 202 })
        : Response.json({ tokenType: "Bearer", accessToken: "test-only", user: { id: "1", role } }));
    const challenge = await auth.request(email);
    assert.equal(challenge.previewCode, undefined);
    const session = await auth.verify(challenge, "012345");
    const [request, verify] = send.mock.calls.map(c => c.arguments);
    assert.equal(request[0], origin + "/api/v1/auth/request-otp");
    assert.deepEqual(JSON.parse(request[1].body), { email });
    assert.equal(verify[0], origin + "/api/v1/auth/verify-otp");
    assert.deepEqual(JSON.parse(verify[1].body), { email, code: "012345" });
    assert.equal(session.role, role === "admin" ? "librarian" : "student");
    assert.equal(authHeaders(session).Authorization, "Bearer test-only");
    const state = navigate(login, { type: "verified", session });
    assert.deepEqual(state.screen, role === "admin" ? { kind: "admin" } : { kind: "continue", selection });
    assert.equal(navigate(state, { type: "logout" }).session, null);
  });
}

test("no session on rejected OTP or an unsupported API role", async t => {
  const challenge = { id: email };
  const send = t.mock.method(globalThis, "fetch", async () => new Response(null, { status: 401 }));
  await assert.rejects(auth.verify(challenge, "000000"), /không đúng/);
  send.mock.mockImplementation(async () => Response.json({
    tokenType: "Bearer", accessToken: "test-only", user: { id: "1", role: "unknown" },
  }));
  await assert.rejects(auth.verify(challenge, "000000"), /xác minh/);
  assert.throws(() => authHeaders({ role: "student" }));
});
