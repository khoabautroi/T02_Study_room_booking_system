import test from "node:test";
import assert from "node:assert/strict";
import { atHour, BookingService, bookingStatus, canChange, DAY, groupBookings } from "./bookingService.ts";
import { FixtureRooms } from "../rooms/fixtureRooms.ts";
import { RoomService } from "../rooms/roomService.ts";
import { students } from "../auth/fixtureAuth.ts";

const [owner, member] = students;
const group = [owner.id, member.id, "24120003", "24120004"];
const day = "2026-12-14";
const monday = atHour(day, 8);
function fixture(mode = "empty") {
  const clock = { time: monday };
  const now = () => clock.time;
  const rooms = new FixtureRooms(mode, undefined, now);
  const repo = rooms.bookings;
  const bookings = new BookingService(repo, now);
  const search = new RoomService(rooms, now);
  const choice = { room: "201", day, start: 9, end: 11 };
  function create(selection = choice, student = owner) {
    const hold = rooms.checkout.acquire(student, selection);
    return rooms.checkout.confirm(hold.id, student, group);
  }
  return { clock, rooms, repo, bookings, search, choice, create };
}
const changes = (b, start = b.start, end = b.end) => ({ start, end, members: b.members });

test("TC-09/10: find, book, view, cancel and find the entire interval again", async () => {
  const { search, bookings, repo, create, choice } = fixture();
  const query = { ...choice, equipment: [], minSeats: 0 };
  async function available() {
    return (await search.search(query)).offers.some(offer =>
      offer.room.number === choice.room && offer.selection.end === choice.end);
  }
  assert.ok(await available());
  const booking = create();
  assert.equal(await available(), false);
  assert.deepEqual(await bookings.list(owner), [booking]);
  assert.deepEqual(await bookings.list(member), [booking]);
  await bookings.cancel(owner, booking, true);
  assert.deepEqual(await bookings.list(member), [{ ...booking, cancelled: true }]);
  assert.ok(await available());
  const rows = await bookings.list(owner);
  assert.deepEqual(groupBookings(rows, "current", monday), []);
  assert.deepEqual(groupBookings(rows, "previous", monday).map(b => b.id), [booking.id]);
  assert.equal(repo.lateCancellations()[0].id, booking.id);
});

test("FR-16: edits check the entire schedule and retain the saved interval and members on failure", async () => {
  const { rooms, repo, bookings, create, choice, clock } = fixture();
  const booking = create({ ...choice, start: 9, end: 10 });
  const other = create({ ...choice, start: 13, end: 14 }, member);
  const held = rooms.checkout.acquire(member, { ...choice, start: 15, end: 16 });
  for (const [start, end, reason] of [[10,12,/Bảo trì/], [13,15,/Đã đặt/], [14,16,/giữ chỗ/]]) {
    await assert.rejects(repo.update(owner, booking.id, {
      start: atHour(day,start), end: atHour(day,end), members: [...group,"24120005"],
    }), reason);
    assert.deepEqual(await bookings.list(owner), [booking, other]);
  }
  assert.equal(repo.slots(day, choice.room).length, 2);
  await repo.update(owner, booking.id, { ...changes(booking, booking.start, atHour(day,11)), members: [...group,"24120005"] });
  assert.equal((await bookings.list(owner))[0].members.length, 5);
  clock.time = held.expiresAt;
  await repo.update(owner, booking.id, changes(booking, atHour(day,14), atHour(day,16)));
  assert.equal((await bookings.list(owner))[0].end, atHour(day,16));
  assert.deepEqual(await bookings.list(member), await bookings.list(owner));
});

test("edits reject locked rooms, invalid member lists, invalid hours and dates outside the week", async () => {
  const { repo, create, bookings } = fixture();
  const b = create();
  for (const bad of [
    { members: group.slice(1) }, { members: [...group.slice(1), member.id] },
    { members: [...group.slice(1), "24120005"] }, { members: [...group,""] },
    { start: atHour(day,9) + 1 }, { end: atHour(day,18) }, { start: monday },
    { start: atHour("2026-12-21",9), end: atHour("2026-12-21",11) },
  ]) {
    await assert.rejects(repo.update(owner,b.id,{ ...changes(b), ...bad }));
  }
  const locked = { ...b, id: "test-locked", room: "203" };
  repo.insertConfirmed(locked);
  await assert.rejects(repo.update(owner,locked.id,changes(locked)), /khóa/);
  assert.deepEqual((await bookings.list(owner)).find(row=>row.id===b.id), b);
});

test("TC-10: exactly 24h and over are ordinary cancellations; just under 24h requires a warning", async () => {
  for (const delta of [DAY+1, DAY, DAY-1]) {
    const { bookings, repo, create, clock, choice } = fixture();
    const b = create({ ...choice, day: "2026-12-15" });
    clock.time = b.start - delta;
    if (delta < DAY) {
      await assert.rejects(bookings.cancel(owner,b,false),/cảnh báo/);
      assert.deepEqual(await bookings.list(owner), [b]);
      assert.deepEqual(repo.lateCancellations(), []);
    }
    await bookings.cancel(owner,b,delta < DAY);
    await assert.rejects(repo.cancel(owner,b.id,true));
    assert.deepEqual(repo.slots("2026-12-15", b.room), []);
    const notices = repo.lateCancellations();
    assert.equal(notices.length, Number(delta < DAY));
    if (delta < DAY) assert.deepEqual(notices[0], {
      id: b.id, room: b.room, floor: b.floor, start: b.start, end: b.end, owner: owner.id,
    });
  }
});

test("TC-20: participants have read-only access, and only the owner can change an upcoming booking", async () => {
  const { bookings, repo, create, clock } = fixture();
  const b = create();
  assert.deepEqual(await bookings.list(member), [b]);
  assert.throws(() => bookings.update(member, b, changes(b)), /không thể sửa/);
  assert.throws(() => bookings.cancel(member, b, true), /không thể hủy/);
  assert.equal(canChange(b,member,clock.time),false);
  await assert.rejects(repo.cancel(member,b.id,true));
  await assert.rejects(repo.update(member,b.id,changes(b)));
  clock.time = b.start;
  assert.equal(bookingStatus(b,clock.time),"Đang diễn ra");
  assert.equal(groupBookings([b],"current",clock.time).length,1);
  await assert.rejects(repo.cancel(owner,b.id,true));
  await assert.rejects(repo.update(owner,b.id,changes(b)));
  clock.time = b.end;
  assert.equal(bookingStatus(b,clock.time),"Đã kết thúc");
  clock.time += 8*DAY;
  assert.deepEqual(groupBookings(await bookings.list(owner),"previous",clock.time),[b]);
  assert.equal(canChange(b,owner,clock.time),false);
  assert.equal(canChange({ ...b, cancelled:true },owner,monday),false);
});

test("the calendar includes invited students only while their ID is in the roster", async () => {
  const { bookings, create } = fixture();
  const b = create();
  const outsider = { ...member, id: "24129999" };
  const unfiltered = new BookingService({ mine: async () => [b] });
  assert.deepEqual(await unfiltered.list(outsider), []);
  assert.deepEqual(await unfiltered.list(member), [b]);
  const members = [owner.id, outsider.id, ...group.slice(2)];
  await bookings.update(owner, b, { ...changes(b), members });
  assert.deepEqual(await bookings.list(member), []);
  assert.deepEqual(await bookings.list(outsider), [{ ...b, members }]);
});

test("a failed cancellation retains the booking and slot until a successful retry", async () => {
  const { repo, create, bookings, choice } = fixture("cancel-error");
  const b = create({ ...choice, room: "101" });
  await assert.rejects(bookings.cancel(owner,b,true), /thử lại/);
  assert.equal((await bookings.list(owner)).find(row => row.id === b.id).cancelled,false);
  assert.deepEqual(repo.slots(day,b.room), [{ start: b.start, end: b.end }]);
  assert.deepEqual(repo.lateCancellations(),[]);
  await bookings.cancel(owner,b,true);
  assert.deepEqual(repo.slots(day,b.room),[]);
  assert.equal(repo.lateCancellations()[0].id,b.id);
});
