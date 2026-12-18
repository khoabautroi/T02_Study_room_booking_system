import test from "node:test";
import assert from "node:assert/strict";
import { NotificationReads } from "./notificationReads.ts";
import { navigate, initialState } from "../../shared/sessionNavigation.ts";
test("read state is isolated by account, idempotent, and publishes changes",()=>{
  const reads=new NotificationReads(); let calls=0;
  const unsubscribe=reads.subscribe(()=>calls++);
  reads.mark("A",["n1","n1"]);
  assert.equal(reads.isRead("A","n1"),true);
  assert.equal(reads.isRead("B","n1"),false);
  assert.equal(reads.isRead("A","n2"),false);
  reads.mark("A",["n1"]); assert.equal(calls,1);
  reads.mark("A",["n1","n2"]); assert.equal(calls,2);
  assert.equal(reads.getSnapshot(),2);
  unsubscribe(); reads.mark("B",["n1"]); assert.equal(calls,2);
});
test("notification link enters My Bookings only for signed-in student; back and logout clear target",()=>{
  const event={type:"notification-booking",id:"SS-301"};
  assert.equal(navigate(initialState,event),initialState);
  const auth=navigate(initialState,{type:"tab",tab:"Thông báo"});
  const student=navigate(auth,{type:"verified",session:{role:"student",id:"A",email:"a@student.hcmus.edu.vn"}});
  const next=navigate(student,event);
  assert.equal(next.screen.tab,"Lịch đặt"); assert.equal(next.screen.bookingId,"SS-301");
  assert.deepEqual(navigate(next,{type:"back"}).screen,{kind:"tab",tab:"Thông báo"});
  assert.deepEqual(navigate(next,{type:"logout"}),initialState);
  const staff=navigate(auth,{type:"verified",session:{role:"librarian",id:"L",email:"l@hcmus.edu.vn"}});
  assert.equal(navigate(staff,event),staff);
});
