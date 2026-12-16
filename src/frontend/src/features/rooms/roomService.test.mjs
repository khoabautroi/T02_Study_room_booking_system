import assert from "node:assert/strict";
import test from "node:test";
import { atHour } from "../bookings/bookingService.ts";
import { conflict, initialQuery, invalidRange, remainingDays, RoomService } from "./roomService.ts";

const day = "2026-12-12";
const now = atHour(day, 8);
const query = { day, start: 9, end: 12, minSeats: 6, equipment: ["Máy chiếu", "Bảng trắng"] };
const selection = { day, start: 9, end: 12, room: "201" };
const block = (start, end, kind = "booking", expiresAt) => ({ start: atHour(day, start), end: atHour(day, end), kind, expiresAt });
function schedule(number, blocks = [], options = {}) {
  return { room: { number, floor: 2, capacity: 6, equipment: query.equipment, locked: false, ...options }, blocks };
}
function service(schedules) {
  return new RoomService({ list: async () => schedules, read: async selected => schedules.find(s => s.room.number === selected.room) }, () => now);
}
test("date window follows the library week and opening hours", () => {
  assert.deepEqual(remainingDays(now), [day, "2026-12-13"]);
  assert.equal(remainingDays(atHour("2026-12-14", 8)).length, 7);
  assert.equal(initialQuery(atHour(day, 18)).day, "2026-12-13");
  for (const range of [{day:"2026-12-14"}, {day:"2026-12-11"}, {start:7}, {start:9.5}, {end:18}, {end:9}]) {
    assert.ok(invalidRange({ ...query, ...range }, now));
  }
  assert.equal(invalidRange({ ...query, start:16, end:17 }, now), null);
});
test("exact matches take priority; filters use all equipment and minimum capacity", async () => {
  const source = [schedule("201", [block(11,12)]), schedule("202", [block(12,14)]),
    schedule("203", [], { locked:true }), schedule("204", [], {capacity:5}), schedule("205", [], {equipment:["Máy chiếu"]})];
  const result = await service(source).search(query);
  assert.deepEqual(result.offers.map(o => o.selection), [{ ...selection, room:"202" }]);
  assert.equal(result.shorter, false);
});
test("fallback keeps start, truncates at first conflict and excludes rooms busy at the start", async () => {
  const result = await service([schedule("201",[block(11,12,"maintenance")]),schedule("202",[block(8,10)]),
    schedule("203",[block(10,11,"hold",now+1)])]).search(query);
  assert.deepEqual(result.offers.map(o => o.selection), [{ ...selection, end:11 }, { ...selection, room:"203", end:10 }]);
  assert.equal(result.shorter,true);
  assert.deepEqual((await service([schedule("201",[block(9,10)])]).search(query)).offers, []);
});
test("expired holds and adjacent bookings are free; live holds, locks and maintenance block details", async () => {
  for (const b of [block(9,10,"hold",now),block(7,9),block(12,15)]) {
    const s = schedule("201",[b]);
    assert.equal(conflict(s, selection, now), null);
    assert.equal((await service([s]).search(query)).shorter, false);
  }
  assert.match(conflict(schedule("201",[block(10,11,"hold",now+1)]),selection,now), /giữ chỗ/);
  assert.match(conflict(schedule("201",[block(10,11,"maintenance")]),selection,now), /Bảo trì/);
  assert.match(conflict(schedule("201",[],{locked:true}),selection,now), /khóa/);
});
test("details reread the selected day without mutating it; read failures stay distinguishable from empty", async () => {
  const source=[schedule("201")], rooms=service(source);
  const [offer]=(await rooms.search(query)).offers;
  assert.equal(conflict(await rooms.details(offer.selection),offer.selection,now),null);
  source[0].blocks.push(block(9,10));
  assert.match(conflict(await rooms.details(offer.selection),offer.selection,now),/Đã đặt/);
  assert.equal(source[0].blocks.length,1);
  const failed = new RoomService({list:async()=>{throw Error("offline");}},()=>now);
  await assert.rejects(failed.search(query), /offline/);
});
