import assert from "node:assert/strict";
import test from "node:test";
import { apiOrigin } from "../../shared/api.ts";
import { roomApi } from "../../shared/live.ts";
import { initialState, navigate } from "../../shared/sessionNavigation.ts";
import { atHour } from "../bookings/bookingService.ts";
import { ApiRoomRepository } from "./apiRoomRepository.ts";
import { conflict, RoomService } from "./roomService.ts";

const day = "2026-12-12";
const now = atHour(day, 8);
const origin = "https://studyspace.test";
const url = origin + "/api/v1";
const query = { day, start: 9, end: 12, minSeats: 6, equipment: ["Máy chiếu"] };
const room = { id: "R201", number: "201", floor: 2, capacity: 6, equipment: query.equipment, locked: false };
const selected = { day, start: 9, end: 12, room: "201", roomId: "R201", floor: 2 };
const slot = (kind, hour) => ({ kind, start: atHour(day, hour), end: atHour(day, hour + 1) });
const repo = payload => new ApiRoomRepository(async () => payload);

test("Expo API setting accepts an origin or versioned prefix and preserves a phone's LAN host", () => {
  assert.equal(apiOrigin(" https://studyspace.test/ ", "ios"), origin);
  assert.equal(apiOrigin(undefined, "android"), "http://10.0.2.2:8000");
  assert.equal(apiOrigin(url + "/", "android"), origin);
  assert.equal(apiOrigin("http://localhost:8000/api/v1", "android"), "http://10.0.2.2:8000");
  assert.equal(apiOrigin("http://192.168.1.9:8000", "android"), "http://192.168.1.9:8000");
});

test("OTP navigation keeps the real room ID and the offered interval on cancel or verification", async () => {
  const service = new RoomService(repo([{ room, blocks: [slot("maintenance", 11)] }]), () => now);
  const { offers } = await service.search(query);
  const choice = { ...selected, end: 11 };
  const details = navigate(initialState, { type: "room", selection: offers[0].selection });
  const pending = navigate(details, { type: "continue" });
  assert.deepEqual(pending.screen.next, { kind: "booking", selection: choice });
  assert.deepEqual(navigate(pending, { type: "back" }).screen.selection, choice);
  const session = { id: "99000001", email: "99000001@student.hcmus.edu.vn", role: "student", accessToken: "test-only" };
  const resumed = navigate(pending, { type: "verified", session });
  assert.deepEqual(resumed.screen, { kind: "continue", selection: choice });
  assert.equal(resumed.session, session);
});

test("default fetch preserves the browser's global receiver", async t => {
  t.mock.method(globalThis, "fetch", async function () {
    assert.equal(this, globalThis);
    return Response.json([]);
  });
  assert.deepEqual(await roomApi(origin).list(day), []);
});

test("guest search, details and refresh only GET schedules, using the exact id, day and shorter interval", async t => {
  const requests = [];
  const schedule = { room, blocks: [slot("maintenance", 11)] };
  const api = roomApi(origin);
  t.mock.method(globalThis, "fetch", async (path, options) => {
    requests.push([options.method, path]);
    return Response.json(requests.length === 1 ? [schedule] : schedule);
  });
  const service = new RoomService(api, () => now);
  const results = await service.search(query);
  assert.equal(results.shorter, true);
  const choice = results.offers[0].selection;
  assert.deepEqual(choice, { ...selected, end: 11 });
  assert.deepEqual(await service.details(choice), schedule);
  schedule.blocks.push(slot("booking", 9));
  assert.match(conflict(await service.details(choice), choice, now), /Đã đặt/);
  assert.deepEqual(requests, [
    ["GET", url + "/rooms?day=" + day],
    ["GET", url + "/rooms/R201?day=" + day],
    ["GET", url + "/rooms/R201?day=" + day],
  ]);
});

test("locked rooms, bookings, maintenance and unexpired holds exclude a room, expired holds release it", async () => {
  const rows = [
    { room: { ...room, id: "A", locked: true }, blocks: [] },
    { room: { ...room, id: "B" }, blocks: [slot("booking", 9)] },
    { room: { ...room, id: "C" }, blocks: [slot("maintenance", 9)] },
    { room: { ...room, id: "D" }, blocks: [{ ...slot("hold", 9), expiresAt: now + 1 }] },
    { room, blocks: [{ ...slot("hold", 9), expiresAt: now }] },
  ];
  const result = await new RoomService(repo(rows), () => now).search(query);
  assert.deepEqual(result.offers.map(o => o.selection), [selected]);
});

test("an empty list stays empty and malformed schedules cannot become free rooms", async t => {
  assert.deepEqual(await repo([]).list(day), []);
  for (const payload of [{}, [{ room }], [{ room, blocks: [slot("hold", 9)] }],
    [{ room, blocks: [{ ...slot("booking", 9), start: 0 }] }], [{ room: { ...room, id: "" }, blocks: [] }]]) {
    await assert.rejects(repo(payload).list(day), /không hợp lệ/);
  }
  t.mock.method(globalThis, "fetch", async () => new Response("<html>"));
  await assert.rejects(roomApi(origin).list(day), /không hợp lệ/);
});

test("details reject missing or changed identity, even if the displayed room number matches", async () => {
  const api = repo({ room, blocks: [] });
  await assert.rejects(api.read({ ...selected, roomId: undefined }), /Thiếu mã/);
  await assert.rejects(api.read({ ...selected, roomId: "R301" }), /thay đổi/);
  await assert.rejects(api.read({ ...selected, room: "301" }), /thay đổi/);
  await assert.rejects(api.read({ ...selected, floor: 1 }), /thay đổi/);
});

test("catalogue equipment beyond the filter options stays visible and room IDs are URL encoded", async t => {
  const updated = { ...room, id: "new id", equipment: [...room.equipment, "Loa"] };
  t.mock.method(globalThis, "fetch", async path => {
    assert.equal(path, url + "/rooms/new%20id?day=" + day);
    return Response.json({ room: updated, blocks: [] });
  });
  assert.deepEqual((await roomApi(origin).read({ ...selected, roomId: updated.id })).room, updated);
});

test("network and HTTP errors surface without switching to fixtures", async t => {
  const request = t.mock.method(globalThis, "fetch", async () => { throw new TypeError("Network request failed"); });
  const api = roomApi(origin);
  await assert.rejects(api.list(day), /kết nối/);
  for (const [status, message] of [[404, /Không tìm thấy phòng/], [401, /quyền/], [403, /quyền/], [422, /Ngày/], [503, /Không tải/]]) {
    request.mock.mockImplementation(async () => new Response(null, { status }));
    await assert.rejects(api.read(selected), { status, message });
  }
});

test("the shared timeout aborts a stalled room request", async t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  t.mock.method(globalThis, "fetch", (_, { signal }) => new Promise((_, reject) => {
    signal.addEventListener("abort", () => reject(new Error("abort")), { once: true });
  }));
  const pending = roomApi(origin).list(day);
  t.mock.timers.tick(15000);
  await assert.rejects(pending, /quá chậm/);
});
