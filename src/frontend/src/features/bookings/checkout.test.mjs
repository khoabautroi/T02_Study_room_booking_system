import test from "node:test";
import assert from "node:assert/strict";
import { atHour } from "./bookingService.ts";
import { CheckoutService, checkMembers, expiredMessage } from "./checkoutService.ts";

const student = { id: "24120001", role: "student" };
const participant = { id: "24120002", role: "student" };
const members = [student.id, participant.id, "24120003", "24120004"];
const day = "2026-12-12";
const choice = { room: "101", day, start: 9, end: 12 };
function fixture() {
  const state = { now: atHour(day, 8), blocked: [], saved: [], failSave: false };
  const checkout = new CheckoutService(
    selection => ({
      room: { number: selection.room, floor: 1, capacity: 4, equipment: [], locked: false },
      blocks: [...state.blocked, ...state.saved.filter(b => b.room === selection.room).map(b => ({ ...b, kind: "booking" }))],
    }),
    booking => {
      if (state.failSave) throw new Error("offline");
      state.saved.push(booking);
    },
    () => state.now,
  );
  return { state, checkout };
}

test("a partial conflict rejects the full range, including competing student holds", async () => {
  const { checkout, state } = fixture();
  state.blocked = [{ kind: "maintenance", start: atHour(day, 11), end: atHour(day, 12) }];
  assert.throws(() => checkout.acquire(student, choice), /Bảo trì/);
  assert.equal(checkout.blocks(choice.room, day).length, 0);
  state.blocked = [];
  const requests = await Promise.allSettled([student, participant].map(account =>
    Promise.resolve().then(() => checkout.acquire(account, choice))));
  assert.deepEqual(requests.map(r => r.status), ["fulfilled", "rejected"]);
  assert.throws(() => checkout.acquire(participant, { ...choice, start: 11, end: 13 }), /giữ chỗ/);
  assert.equal(checkout.blocks(choice.room, day).length, 1);
  assert.ok(checkout.acquire(participant, { ...choice, start: 12, end: 13 }));
});

test("the owner can release and a different student can immediately acquire", () => {
  const { checkout } = fixture();
  assert.throws(() => checkout.acquire({ id: "LIB01", role: "librarian" }, choice), /sinh viên/);
  const hold = checkout.acquire(student, choice);
  checkout.release(hold.id, participant.id);
  assert.throws(() => checkout.confirm(hold.id, participant, members), /hiệu lực/);
  assert.equal(checkout.blocks(choice.room, day).length, 1);
  checkout.release(hold.id, student.id);
  assert.equal(checkout.blocks(choice.room, day).length, 0);
  assert.ok(checkout.acquire(participant, choice));
});

test("each MSSV is numeric, present and unique; four or more include the creator", () => {
  assert.match(checkMembers(members.slice(0, 3), student.id).groupError, /ít nhất 4/);
  assert.match(checkMembers(members.map(id => id + "0"), student.id).groupError, /người tạo/);
  const invalid = checkMembers([student.id, student.id, " ", "ABC"], student.id);
  assert.deepEqual(invalid.errors, ["MSSV bị trùng.", "MSSV bị trùng.", "Nhập MSSV cho dòng này.", "MSSV chỉ gồm chữ số."]);
  assert.equal(invalid.valid, false);
  assert.ok(checkMembers([...members, "24120005"], student.id).valid);
});

test("confirmation at 04:59.999 stores exactly one receipt and blocks that interval", () => {
  const { checkout, state } = fixture();
  const hold = checkout.acquire(student, choice);
  assert.equal(hold.expiresAt - state.now, 300000);
  state.now += 299999;
  const group = [...members, "24120005"];
  const booking = checkout.confirm(hold.id, student, group);
  assert.deepEqual(booking, { id: "SS-N0001", room: "101", floor: 1, owner: student.id, members: group,
    start: atHour(day, 9), end: atHour(day, 12), cancelled: false });
  assert.throws(() => checkout.confirm(hold.id, student, group));
  assert.equal(state.saved.length, 1);
  assert.throws(() => checkout.acquire(participant, choice), /Đã đặt/);
});

test("at 05:00 the absolute deadline expires even when no timer ticked", () => {
  const { checkout, state } = fixture();
  const hold = checkout.acquire(student, choice);
  state.now = hold.expiresAt;
  assert.throws(() => checkout.confirm(hold.id, student, members), { message: expiredMessage });
  assert.equal(state.saved.length, 0);
  assert.equal(checkout.blocks(choice.room, day).length, 0);
  assert.ok(checkout.acquire(participant, choice));
});

test("invalid groups and failed saves allow retry, while a changed schedule revokes the hold", () => {
  const { checkout, state } = fixture();
  const hold = checkout.acquire(student, choice);
  assert.throws(() => checkout.confirm(hold.id, student, members.slice(0, 3)), /ít nhất 4/);
  state.failSave = true;
  assert.throws(() => checkout.confirm(hold.id, student, members), /offline/);
  assert.equal(checkout.blocks(choice.room, day).length, 1);
  state.failSave = false;
  state.blocked = [{ kind: "maintenance", start: atHour(day, 10), end: atHour(day, 11) }];
  assert.throws(() => checkout.confirm(hold.id, student, members), /Bảo trì/);
  assert.equal(checkout.blocks(choice.room, day).length, 0);
  assert.equal(state.saved.length, 0);
});
