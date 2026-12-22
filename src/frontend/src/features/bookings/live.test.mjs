import test from "node:test";
import assert from "node:assert/strict";
import { checkoutApi, roomApi, client } from "../../shared/live.ts";

const session = { id: "99000001", role: "student", accessToken: "test-only" };
const slot = {room: "201", roomId: "R201", day: "2026-12-18", start: 10, end: 12};
const origin = "http://localhost:8000/";
test("public room lookup and authenticated checkout use the same room id", async t => {
  const calls = [];
  const schedule = {
    room: { id: slot.roomId, number: slot.room, floor: 2, capacity: 6, equipment: [], locked: false },
    blocks: [],
  };
  const results = [[schedule], schedule, {holdId:"hold1",expiresAt:"2026-12-18T01:05:00Z"}, {bookingId:"b1"}, null];
  t.mock.method(globalThis,"fetch",async (url,options)=>{
    calls.push({url,...options});
    const result = results.shift();
    return result ? Response.json(result) : new Response(null,{status:204});
  });
  assert.deepEqual(await roomApi(origin).list(slot.day), [schedule]);
  assert.deepEqual(await roomApi(origin).read(slot), schedule);
  const api = checkoutApi(origin,session);
  const hold = await api.acquire(slot);
  assert.equal(hold.expiresAt,Date.parse("2026-12-18T08:05:00+07:00"));
  const ids = [session.id,"99000002","99000003","99000004"];
  assert.equal((await api.confirm(hold.id,ids)).bookingId,"b1");
  await api.release("hold2");
  assert.deepEqual(calls.map(c=>c.method+" "+new URL(c.url).pathname),[
    "GET /api/v1/rooms","GET /api/v1/rooms/R201","POST /api/v1/bookings/hold",
    "POST /api/v1/bookings/confirm","DELETE /api/v1/bookings/hold/hold2"]);
  assert.deepEqual(JSON.parse(calls[2].body),{roomId:"R201",day:slot.day,startHour:10,endHour:12});
  assert.deepEqual(JSON.parse(calls[3].body),{holdId:"hold1",participantIds:ids});
  for(const [i,c] of calls.entries()) assert.equal(c.headers.Authorization,i<2?undefined:"Bearer test-only");
});
test("surface maintenance rejection without silently switching to fixtures",async t=>{
  t.mock.method(globalThis,"fetch",async ()=>Response.json({detail:"Forbidden"},{status:403}));
  await assert.rejects(client(origin,session)("/admin/maintenance/review","POST",{}),{status:403});
});
