import test from "node:test";
import assert from "node:assert/strict";
import { roomMaintenance, matchesRoomStatus, maintenanceErrors, impactSummary, localTime } from "./adminUi.ts";
const now = Date.parse("2026-12-18T09:00:00+07:00");
const room = {id:"room-201",number:"201",floor:2,capacity:6,equipment:[],locked:false};
const p = (id,start,end) => ({id,roomId:room.id,start,end,reason:"Repair",urgent:false,version:1});
test("UI maintenance filters distinguish active, locked, current and upcoming at boundaries",()=>{
  const current=p("1", now, now+3_600_000), future=p("2",now+7_200_000,now+10_800_000);
  assert.deepEqual(roomMaintenance([future,current],now),{current,upcoming:future});
  assert.equal(matchesRoomStatus(room,[current,future],now,"Hoạt động"),false);
  assert.equal(matchesRoomStatus(room,[current,future],now,"Đang bảo trì"),true);
  assert.equal(matchesRoomStatus(room,[current,future],now,"Sắp bảo trì"),true);
  assert.equal(matchesRoomStatus(room,[current],current.end,"Đang bảo trì"),false);
  assert.equal(matchesRoomStatus(room,[current],current.end,"Hoạt động"),true);
  assert.equal(matchesRoomStatus({...room,locked:true},[],now,"Hoạt động"),false);
  assert.equal(matchesRoomStatus({...room,locked:true},[],now,"Đã khóa"),true);
});
test("UI date/time validation rejects equal, reversed, expired, invalid dates and empty reason",()=>{
  assert.equal(localTime("2026-12-18","09:00"),now);
  assert.ok(Number.isNaN(localTime("2026-02-30","09:00")));
  assert.ok(Number.isNaN(localTime("2026-12-18","24:00")));
  const errors=(from,to,reason="Repair")=>maintenanceErrors("2026-12-18",from,"2026-12-18",to,reason,now);
  assert.ok(errors("11:00","11:00").end);
  assert.ok(errors("12:00","11:00").end);
  assert.ok(errors("07:00","08:00").end);
  assert.ok(errors("09:00","10:00"," ").reason);
  assert.deepEqual(errors("09:00","10:00"),{start:"",end:"",reason:""});
  assert.deepEqual(maintenanceErrors("2026-12-18","16:00","2026-12-19","09:00","Repair",now),{start:"",end:"",reason:""});
});
test("UI impact summary counts unique owners, holds independently, exact 24h and urgent",()=>{
  const period=p("3",now+86_400_000,now+90_000_000);
  const affected=[{kind:"booking",id:"b1",owner:"a"},{kind:"booking",id:"b2",owner:"a"},
    {kind:"booking",id:"b3",owner:"b"},{kind:"hold",id:"h1",owner:"c"}];
  const review={period,previousVersion:0,affected};
  const summary=impactSummary(review,now);
  assert.deepEqual([summary.bookings,summary.holds,summary.owners],[3,1,["a","b"]]);
  assert.match(summary.timing,/ít nhất 24/);
  assert.match(impactSummary(review,now+1).timing,/không còn đủ 24/);
  assert.match(impactSummary({...review,period:{...period,urgent:true}},now).timing,/khẩn cấp/);
});
