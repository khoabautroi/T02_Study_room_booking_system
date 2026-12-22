import test from "node:test";
import assert from "node:assert/strict";
import { loadAdminBookings } from "./liveAdminBookings.ts";
import { filterBookings } from "./bookingFilters.ts";
import { atHour } from "../bookings/bookingService.ts";

const day = "2026-12-09";
const rooms = [
  { id:"R201", number:"201", floor:2, capacity:6, equipment:[], locked:false },
  { id:"R202", number:"202", floor:2, capacity:6, equipment:[], locked:false },
];
const repo = { list: async d => { assert.equal(d, day); return rooms.map(room=>({room,blocks:[]})); } };
const data = [
  { bookingId:"A1", ownerId:"99000001", participantIds:["99000001","99000002","99000003","99000004"], roomId:"R201", day,startHour:10,endHour:12,status:"confirmed" },
  { bookingId:"B1", ownerId:"99000002", participantIds:["99000002","99000003","99000004","99000005"], roomId:"R202", day,startHour:10,endHour:12,status:"cancelled" },
];
test("TC-15 live: reads across rooms and owners, supports booking ID and combined filters", async () => {
  const calls=[];
  const api=async path=>{
    const query=new URL("http://test"+path);
    calls.push(query.pathname);
    assert.equal(query.searchParams.get("day"),day);
    return data.filter(b=>b.roomId===query.searchParams.get("roomId"));
  };
  const rows=await loadAdminBookings(api,repo,day);
  assert.deepEqual(rows.map(b=>b.id),["A1","B1"]);
  assert.deepEqual(calls,["/admin/bookings","/admin/bookings"]);
  assert.deepEqual(filterBookings(rows,{term:"A1",day,status:"Đã xác nhận"},atHour(day,9)).map(b=>b.id),["A1"]);
  assert.deepEqual(filterBookings(rows,{term:"202",day,status:"Đã hủy"},atHour(day,9)).map(b=>b.id),["B1"]);
  assert.deepEqual((await loadAdminBookings(api,repo,day,rooms[1])).map(b=>b.id),["B1"]);
});
test("TC-15 live: failed protected room query propagates instead of hiding bookings", async () => {
  await assert.rejects(loadAdminBookings(async ()=>{throw new Error("Forbidden");},repo,day), /Forbidden/);
});
test("TC-15 live: supports creator, participant, room code and case-insensitive booking ID", async () => {
  const rows = await loadAdminBookings(async path => data.filter(b => b.roomId === new URL("http://test"+path).searchParams.get("roomId")),repo,day);
  const match = (term,status="") => filterBookings(rows,{term,day,status},atHour(day,9)).map(b=>b.id);
  assert.deepEqual(match("99000001"),["A1"]);
  assert.deepEqual(match("99000005"),["B1"]);
  assert.deepEqual(match(" r202 "),["B1"]);
  assert.deepEqual(match(" a1 "),["A1"]);
  assert.deepEqual(match("99000003","Đã hủy"),["B1"]);
  assert.deepEqual(match("not-found"),[]);
});
test("TC-15 live: invalid date never calls API or catalogue", async () => {
  for (const invalid of ["","2026-02-30","2026-13-01","bad"]) {
    await assert.rejects(loadAdminBookings(async()=>assert.fail("must not query API"),{list:async()=>assert.fail("must not query catalogue")},invalid),/ngày hợp lệ/);
  }
});
test("TC-15 live: rejects mismatched room/day and does not show a partial list", async () => {
  await assert.rejects(loadAdminBookings(async()=>data,repo,day),/không khớp/);
  await assert.rejects(loadAdminBookings(async path=>{
    if(path.includes("R202"))throw new Error("unavailable");
    return [data[0]];
  },repo,day),/unavailable/);
});
