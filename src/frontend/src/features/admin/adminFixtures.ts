// Independent UI fixtures for 13 Dec. No real booking or notification writes.
export const DATE = '2026-12-12';
export const ROOMS = ['R201', 'R202'] as const;
export type RoomId = typeof ROOMS[number];
export type Slot = { room: RoomId; date: string; start: string; end: string };
export type Booking = Slot & { id: string; owner: string; roster: string[]; status: 'Confirmed' | 'Cancelled' };
export type Hold = Slot & { id: string; owner: string };
export type Block = Slot & { id: string; reason: string; kind: 'Planned' | 'Urgent' };
export type Scenario = 'Free' | 'Confirmed' | 'Held';
export type Fixture = { bookings: Booking[]; holds: Hold[]; blocks: Block[] };
export function seed(scenario: Scenario): Fixture {
  const a: Booking = { id: 'BK-A', owner: '99000001', roster: ['99000001','99000002','99000003','99000004'], room:'R201', date:DATE, start:'10:00', end:'12:00', status:'Confirmed' };
  const b: Booking = { ...a, id:'BK-B', owner:'99000005', room:'R202', roster:['99000005','99000002','99000003','99000004'] };
  return { bookings: scenario === 'Confirmed' ? [a,b] : [b], holds: scenario === 'Held' ? [{id:'H-A',owner:a.owner,room:a.room,date:a.date,start:a.start,end:a.end}] : [], blocks:[] };
}
export function validSlot(s: Slot): boolean {
  return ROOMS.includes(s.room) && /^2026-12-(0[7-9]|1[0-3])$/.test(s.date) && /^(0[7-9]|1[0-7]):00$/.test(s.start) && /^(0[7-9]|1[0-7]):00$/.test(s.end) && s.start < s.end;
}
export function overlaps(a: Slot, b: Slot): boolean {
  return a.room === b.room && a.date === b.date && a.start < b.end && b.start < a.end;
}
export function conflicts(f: Fixture, s: Slot, excludeId?: string) {
  return { bookings:f.bookings.filter(b=>b.id!==excludeId && b.status==='Confirmed' && overlaps(b,s)), holds:f.holds.filter(h=>overlaps(h,s)), blocks:f.blocks.filter(b=>overlaps(b,s)) };
}
export function applyBlock(f: Fixture, b: Block, confirmed: boolean): Fixture {
  if (!validSlot(b) || !b.reason.trim()) throw new Error('Enter a valid slot and reason.');
  const c = conflicts(f,b);
  if (c.blocks.length) throw new Error('Overlapping maintenance already exists.');
  if ((c.bookings.length || c.holds.length) && !confirmed) throw new Error('Confirmation required.');
  return { bookings:f.bookings.map(x=>c.bookings.some(y=>y.id===x.id)?{...x,status:'Cancelled'}:x), holds:f.holds.filter(x=>!c.holds.some(y=>y.id===x.id)), blocks:[...f.blocks,b] };
}
export function editBooking(f: Fixture, b: Booking): Fixture {
  const old=f.bookings.find(x=>x.id===b.id);
  if (!old || old.status!=='Confirmed' || old.owner!==b.owner || b.status!=='Confirmed') throw new Error('Booking cannot be edited.');
  if (!validSlot(b) || b.roster.length<4 || new Set(b.roster).size!==b.roster.length || !b.roster.includes(b.owner) || b.roster.some(x=>!/^\d{8}$/.test(x))) throw new Error('Check the interval and distinct 8-digit MSSVs, including the owner.');
  const c=conflicts(f,b,b.id);
  if (c.bookings.length || c.holds.length || c.blocks.length) throw new Error('Requested slot conflicts with existing occupancy.');
  return {...f,bookings:f.bookings.map(x=>x.id===b.id?b:x)};
}
export function cancelBooking(f: Fixture, id: string): Fixture {
  return {...f,bookings:f.bookings.map(b=>b.id===id?{...b,status:'Cancelled'}:b)};
}
