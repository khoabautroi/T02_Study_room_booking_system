import test from "node:test";
import assert from "node:assert/strict";
import { students } from "../auth/fixtureAuth.ts";
import { atHour } from "../bookings/bookingService.ts";
import { FixtureRooms } from "../rooms/fixtureRooms.ts";
import { conflict } from "../rooms/roomService.ts";
import { emptyFilters, filterBookings, validFilterDay } from "./bookingFilters.ts";

const staff = { id: "LIB01", role: "librarian", email: "thuthu@hcmus.edu.vn" };
const [owner, member, unrelated] = students;
const members = [owner.id, member.id, "24123001", "24123002"];
const day = "2026-12-14";
const choice = { day, start: 9, end: 10, room: "101", roomId: "room-101" };
function fixture(mode = "empty") {
  const clock = { time: atHour(day, 8) };
  const rooms = new FixtureRooms(mode, undefined, () => clock.time);
  const ledger = rooms.bookings;
  const book = (slot = choice) => rooms.checkout.confirm(rooms.checkout.acquire(owner,slot).id,owner,members);
  const notices = who => ledger.notifications.forSession(who).map(e => e.kind);
  return { clock, rooms, ledger, book, notices };
}
const changes = (b, updates = {}) => ({ start: b.start, end: b.end, members: [...b.members], ...updates });

test("TC-15: ID, creator, participant, room, date and status filters combine and reset", async () => {
  const { book, ledger, clock } = fixture();
  const first = book();
  const next = book({ ...choice, day: "2026-12-15" });
  ledger.cancelForStaff(staff,next);
  const rows = await ledger.listForStaff(staff);
  for (const term of [" " + first.id.toLowerCase() + " ", owner.id, member.id, "101"]) {
    assert.deepEqual(filterBookings(rows,{ term,day,status:"Đã xác nhận" },clock.time).map(b=>b.id),[first.id]);
  }
  assert.deepEqual(filterBookings(rows,{term:"",day,status:"Đã hủy"},clock.time),[]);
  assert.deepEqual(filterBookings(rows,{term:"",day:"2026-12-15",status:"Đã hủy"},clock.time).map(b=>b.id),[next.id]);
  assert.equal(filterBookings(rows,emptyFilters,clock.time).length, rows.length);
  for (const invalid of ["2026-02-30","2026-13-01","abcd"]) assert.equal(validFilterDay(invalid),false);
  assert.ok(validFilterDay(day) && validFilterDay(""));
});
test("TC-19/20: guests and both student roles (creator/participant) cannot use staff reads or writes", async () => {
  const {book,ledger}=fixture();
  const b=book();
  for (const actor of [null,owner,member]) {
    await assert.rejects(ledger.listForStaff(actor),/thủ thư/);
    assert.throws(()=>ledger.cancelForStaff(actor,b),/thủ thư/);
    assert.throws(()=>ledger.updateForStaff(actor,b,changes(b)),/thủ thư/);
  }
  assert.deepEqual(await ledger.mine(member),[]);
  assert.deepEqual(await ledger.mine(owner),[b]);
});
test("staff edit is atomic, uses the original owner and current room occupancy, and refuses stale detail", async () => {
  const {book,ledger,rooms,clock}=fixture();
  const b=book();
  const hold = rooms.checkout.acquire(member,{...choice,start:11,end:12});
  assert.throws(()=>ledger.updateForStaff(staff,b,changes(b,{ end:atHour(day,12) })),/giữ chỗ/);
  assert.throws(()=>ledger.updateForStaff(staff,b,changes(b,{ members:[member.id,"11","12","13"] })),/MSSV/);
  assert.deepEqual((await ledger.mine(owner))[0],b);
  rooms.checkout.release(hold.id,member.id);
  const edited=ledger.updateForStaff(staff,b,changes(b,{start:atHour(day,11),end:atHour(day,12)}));
  assert.equal(conflict(await rooms.read(choice),choice,clock.time),null);
  const moved={...choice,start:11,end:12};
  assert.match(conflict(await rooms.read(moved),moved,clock.time),/Đã đặt/);
  assert.throws(()=>ledger.cancelForStaff(staff,b),/vừa thay đổi/);
  ledger.cancelForStaff(staff,edited);
  assert.equal(conflict(await rooms.read(moved),moved,clock.time),null);
  assert.equal(ledger.lateCancellations().length,0);
});
test("ongoing staff edits preserve actual start; ended and cancelled records are read-only", () => {
  const {book,ledger,clock}=fixture();
  const b=book(); clock.time=b.start+60000;
  assert.throws(()=>ledger.updateForStaff(staff,b,changes(b,{start:atHour(day,10),end:atHour(day,12)})),/bắt đầu/);
  assert.throws(()=>ledger.cancelForStaff(staff,b),/chưa bắt đầu/);
  const edited=ledger.updateForStaff(staff,b,changes(b,{end:atHour(day,11)}));
  clock.time=edited.end;
  assert.throws(()=>ledger.updateForStaff(staff,edited,changes(edited)),/hiệu lực/);
});
test("AC-22: confirmed/reminder/cancel events go once to each current recipient; failed cancellation emits nothing", () => {
  const {book,ledger,clock,notices}=fixture("cancel-error");
  const b=book(); clock.time=b.start-30*60000-1;
  ledger.refreshReminders();
  assert.deepEqual(notices(owner),["confirmed"]);
  clock.time++; ledger.refreshReminders(); ledger.refreshReminders();
  assert.throws(()=>ledger.cancelForStaff(staff,b),/thử lại/);
  assert.deepEqual(notices(member),["confirmed","reminder"]);
  ledger.cancelForStaff(staff,b);
  assert.throws(()=>ledger.cancelForStaff(staff,b));
  for (const who of [owner,member]) assert.deepEqual(notices(who),["confirmed","reminder","cancelled"]);
  assert.ok(ledger.notifications.forSession(unrelated).every(n=>n.bookingId!==b.id));
  assert.deepEqual(notices(staff),[]);
});
test("reminder uses the edited time and group, skips cancelled or elapsed bookings", () => {
  const {book,ledger,clock,notices}=fixture();
  const b=book();
  const later=ledger.updateForStaff(staff,b,changes(b,{ start:atHour(day,12),end:atHour(day,13),
    members:[owner.id,unrelated.id,"24123001","24123002"] }));
  clock.time=b.start-60000; ledger.refreshReminders();
  assert.deepEqual(notices(owner),["confirmed"]);
  clock.time=later.start-60000; ledger.refreshReminders();
  assert.deepEqual(notices(owner),["confirmed","reminder"]); assert.deepEqual(notices(member),["confirmed"]);
  assert.deepEqual(notices(unrelated),["reminder"]);
  const future=book({...choice,start:14,end:15});
  ledger.cancelForStaff(staff,future);
  clock.time=future.start-60000; ledger.refreshReminders();
  assert.ok(!ledger.notifications.forSession(owner).some(n=>n.bookingId===future.id && n.kind==="reminder"));
  const missed=book({...choice,start:16,end:17});
  clock.time=missed.start; ledger.refreshReminders();
  assert.ok(!ledger.notifications.forSession(owner).some(n=>n.bookingId===missed.id && n.kind==="reminder"));
});

test("TC-14/AC-25: a maintenance cancellation records maintenance only for affected owners, once after commit", async () => {
  const {rooms,book,ledger,notices,clock}=fixture();
  const b=book({...choice,day:"2026-12-15"});
  const draft={ roomId:choice.roomId,start:b.start,end:b.end,reason:"Sửa đèn",urgent:false };
  const review=rooms.admin.review(staff,draft);
  assert.deepEqual(rooms.admin.notifications(owner),[]);
  rooms.admin.commit(staff,review);
  assert.throws(()=>rooms.admin.commit(staff,review));
  const [event]=rooms.admin.notifications(owner);
  assert.equal(rooms.admin.notifications(owner).length,1);
  assert.deepEqual([event.floor,event.room,event.start,event.end,event.createdAt],[1,"101",b.start,b.end,clock.time]);
  assert.deepEqual(event.bookingIds,[b.id]);
  assert.equal(ledger.notifications.forSession(member).find(n=>n.bookingId===b.id).owner,owner.id);
  assert.deepEqual(rooms.admin.notifications(member),[]);
  assert.deepEqual(notices(member),["confirmed"]);
  assert.deepEqual(notices(owner),["confirmed"]);
  assert.equal((await ledger.mine(owner))[0].cancelled,true);
});
