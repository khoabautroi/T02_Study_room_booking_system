import assert from "node:assert/strict";
import test from "node:test";
import { FixtureRooms } from "../rooms/fixtureRooms.ts";
import { RoomService } from "../rooms/roomService.ts";
import { atHour, DAY } from "../bookings/bookingService.ts";
import { students } from "../auth/fixtureAuth.ts";

const staff = { role: "librarian", id: "LIB01" };
const [owner, other] = students;
const day = "2026-12-14";
const choice = { room: "101", roomId: "room-101", day, start: 9, end: 10 };
const group = [owner.id, other.id, "24120003", "24120004"];
const input = { number: "101", floor: 2, equipment: ["Máy chiếu"], capacity: 5 };
function setup() {
  const clock = { value: atHour(day, 8) };
  const now = () => clock.value;
  const source = new FixtureRooms("empty", undefined, now);
  const admin = source.admin, checkout = source.checkout, repo = source.bookings;
  const book = (slot, student = owner) => checkout.confirm(checkout.acquire(student,slot).id,student,group);
  const draft = { roomId: choice.roomId, start: atHour(day,9), end: atHour(day,11), reason: "Sửa máy lạnh", urgent: true };
  return { source, admin, checkout, repo, book, draft, clock, search: new RoomService(source,now) };
}
test("TC-11/19: librarian-only catalog, unique floor/number, positive capacity and live counts", async () => {
  const { admin, search, checkout, book, repo } = setup();
  for (const user of [owner,null]) {
    assert.throws(() => admin.dashboard(user),/thủ thư/);
    assert.throws(() => admin.saveRoom(user,input),/thủ thư/);
    assert.throws(() => admin.removeRoom(user,choice.roomId),/thủ thư/);
    assert.throws(() => admin.setLocked(user,choice.roomId,true),/thủ thư/);
  }
  assert.equal(admin.dashboard(staff).total,6);
  assert.throws(() => admin.saveRoom(staff,{ ...input, floor:1 }),/cùng số/);
  assert.throws(() => admin.saveRoom(staff,{ ...input, capacity:0 }),/sức chứa/);
  const added = admin.saveRoom(staff,input);
  const query = { ...choice,equipment:[],minSeats:0 };
  const twins = (await search.search(query)).offers.filter(o => o.room.number === "101");
  assert.deepEqual(twins.map(o => o.selection.roomId),[choice.roomId,added.id]);
  assert.equal((await search.details(twins[1].selection)).room.floor,2);
  const booked = book(twins[1].selection);
  const held = checkout.acquire(other, { ...twins[1].selection,start:10,end:11 });
  admin.saveRoom(staff,{ ...input,number:"A-12",floor:1 },added.id);
  assert.equal((await repo.mine(owner))[0].room,"A-12");
  assert.equal(checkout.confirm(held.id,other,group).room,"A-12");
  assert.equal(booked.floor,2);
  admin.setLocked(staff,choice.roomId,true);
  assert.equal(admin.dashboard(staff).locked,2);
  assert.ok(!(await search.search(query)).offers.some(o=>o.room.id===choice.roomId));
  assert.throws(() => checkout.acquire(owner,choice), /khóa/);
  admin.setLocked(staff,choice.roomId,false);
  admin.removeRoom(staff,choice.roomId);
  assert.throws(() => checkout.acquire(owner,choice), /danh mục/);
  assert.equal(admin.dashboard(staff).total,6);
});
test("TC-11: outstanding bookings and live holds block delete/lock; expired holds do not", () => {
  const { admin, book, checkout, clock } = setup();
  const hold = checkout.acquire(owner,choice);
  assert.throws(() => admin.removeRoom(staff,choice.roomId),/giữ chỗ/);
  assert.throws(() => admin.setLocked(staff,choice.roomId,true),/giữ chỗ/);
  clock.value = hold.expiresAt;
  admin.setLocked(staff,choice.roomId,true);
  admin.setLocked(staff,choice.roomId,false);
  book(choice);
  assert.throws(() => admin.removeRoom(staff,choice.roomId),/booking/);
  assert.throws(() => admin.setLocked(staff,choice.roomId,true),/booking/);
});
test("TC-12–14: preview is read-only; confirmed closure cancels only overlaps and directs one notice per owner", async () => {
  const { admin, checkout, book, draft, repo, clock, search } = setup();
  const first = book(choice);
  const hold = checkout.acquire(other,{...choice,start:10,end:11});
  const adjacent = book({...choice,start:11,end:12});
  const twin = admin.saveRoom(staff,input);
  const differentFloor = book({...choice,roomId:twin.id},other);
  const check = admin.review(staff,draft);
  assert.deepEqual(check.affected.map(x=>x.id),[first.id,hold.id]);
  assert.equal(admin.periodsFor(choice.roomId).length,0);
  assert.equal((await repo.mine(owner)).find(b=>b.id===first.id).cancelled,false);
  assert.ok(checkout.activeHolds().some(h=>h.id===hold.id));
  assert.deepEqual(admin.notifications(owner),[]);
  assert.throws(() => admin.commit(other,check),/thủ thư/);
  admin.commit(staff,check);
  assert.throws(() => admin.commit(staff,check),/thay đổi/);
  assert.throws(() => checkout.confirm(hold.id,other,group),/hiệu lực/);
  const rows = await repo.mine(owner);
  assert.equal(rows.find(b=>b.id===first.id).cancelled,true);
  assert.equal(rows.find(b=>b.id===adjacent.id).cancelled,false);
  assert.equal((await repo.mine(other)).find(b=>b.id===differentFloor.id).cancelled,false);
  const [notice] = admin.notifications(owner);
  assert.equal(admin.notifications(owner).length,1);
  assert.deepEqual([notice.floor,notice.room,notice.start,notice.end,notice.urgent,notice.createdAt],
    [1,"101",draft.start,draft.end,true,clock.value]);
  assert.deepEqual(admin.notifications(other),[]);
  assert.throws(() => checkout.acquire(owner,choice),/Bảo trì/);
  const query = { ...choice,equipment:[],minSeats:0 };
  assert.ok(!(await search.search(query)).offers.some(o=>o.room.id===choice.roomId));
  assert.ok(checkout.acquire(owner,{...choice,start:12,end:13}));
});
test("TC-13: occupancy changes between preview and commit require a fresh review", () => {
  const {admin,checkout,book,draft} = setup();
  const review = admin.review(staff,draft);
  const hold = checkout.acquire(owner,choice);
  assert.throws(() => admin.commit(staff,review),/xung đột đã thay đổi/);
  assert.equal(admin.periodsFor(choice.roomId).length,0);
  checkout.release(hold.id,owner.id); book(choice);
  const fresh = admin.review(staff,draft); assert.equal(fresh.affected.length,1);
  admin.commit(staff,fresh);
  assert.equal(admin.periodsFor(choice.roomId).length,1);
});

test("FR-21: planned maintenance recorded at exactly 24h or with less notice reaches the owner at commit", () => {
  for (const day of ["2026-12-14", "2026-12-15"]) {
    const { admin, book, clock, draft } = setup();
    book({ ...choice, day });
    const start = atHour(day, 9);
    clock.value = atHour("2026-12-14", day === "2026-12-15" ? 9 : 8);
    const review = admin.review(staff, { ...draft, start, end: start + 3_600_000, urgent: false });
    assert.deepEqual(admin.notifications(owner), []);
    admin.commit(staff, review);
    const events = admin.notifications(owner);
    assert.equal(events.length, 1);
    assert.equal(events[0].createdAt, clock.value);
    assert.equal(start - events[0].createdAt, day === "2026-12-15" ? DAY : 3_600_000);
    assert.deepEqual(admin.notifications(other), []);
  }
});
test("TC-12: planned maintenance can span days, be edited and release the old range", async () => {
  const {admin,checkout,book,draft,clock,source} = setup();
  for (const bad of [{end:draft.start},{end:NaN},{reason:" "}]) assert.throws(()=>admin.review(staff,{...draft,...bad}));
  const tomorrow = "2026-12-15";
  book({...choice,day:tomorrow,start:13,end:14});
  book({...choice,day:tomorrow,start:14,end:15});
  const start=atHour(tomorrow,13), end=atHour("2026-12-16",10);
  const first=admin.review(staff,{...draft,start,end,urgent:false});
  admin.commit(staff,first);
  const [notice]=admin.notifications(owner);
  assert.equal(admin.notifications(owner).length,1);
  assert.equal(notice.urgent,false); assert.ok(notice.start-notice.createdAt >= DAY);
  const blocked=await source.read({...choice,day:"2026-12-16"});
  assert.ok(blocked.blocks.some(b=>b.kind==="maintenance" && b.end===end));
  const old=admin.periodsFor(choice.roomId)[0];
  const changed=admin.review(staff,{...draft,start:atHour(tomorrow,15),end:atHour(tomorrow,16)},old.id,old.version);
  admin.commit(staff,changed);
  assert.throws(()=>admin.commit(staff,changed),/thay đổi/);
  assert.ok(checkout.acquire(owner,{...choice,day:tomorrow,start:13,end:14}));
  clock.value=atHour(tomorrow,15);
  assert.equal(admin.dashboard(staff).maintenance,1);
});
