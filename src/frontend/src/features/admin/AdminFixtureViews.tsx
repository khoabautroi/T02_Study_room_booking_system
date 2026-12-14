import { useState } from 'react';
import { Button, ScrollView, Text, TextInput, View } from 'react-native';
import { DATE, ROOMS, applyBlock, cancelBooking, conflicts, editBooking, seed, validSlot } from './adminFixtures';
import type { Block, Booking, Fixture, Scenario, Slot } from './adminFixtures';

type Tab = 'maintenance' | 'bookings';
const card = { backgroundColor: '#fff', borderRadius: 12, padding: 16, gap: 9 };
const title = { fontSize: 20, fontWeight: 'bold' as const, color: '#172b4d' };
const inputStyle = { borderWidth: 1, borderColor: '#aab5c5', borderRadius: 6, padding: 10 };
const defaultSlot: Slot = { room:'R201', date:DATE, start:'10:00', end:'12:00' };
function Field({ label,value,onChange }: {label:string;value:string;onChange:(s:string)=>void}) {
  return <View><Text>{label}</Text><TextInput accessibilityLabel={label} style={inputStyle} value={value} onChangeText={onChange} autoCorrect={false}/></View>;
}
function SlotFields({slot,setSlot}: {slot:Slot;setSlot:(s:Slot)=>void}) {
  return <>
    <Text>Room</Text><View style={{flexDirection:'row',gap:8}}>{ROOMS.map(room=><View key={room} style={{flex:1}}><Button title={room===slot.room?`${room} ✓`:room} onPress={()=>setSlot({...slot,room})}/></View>)}</View>
    <Field label="Date (YYYY-MM-DD)" value={slot.date} onChange={date=>setSlot({...slot,date})}/>
    <Field label="Start (HH:00)" value={slot.start} onChange={start=>setSlot({...slot,start})}/>
    <Field label="End (HH:00)" value={slot.end} onChange={end=>setSlot({...slot,end})}/>
  </>;
}
function label(s:Slot) { return `${s.room} · ${s.date} · ${s.start}–${s.end}`; }
export default function AdminFixtureViews({initialTab,onBack}:{initialTab:Tab;onBack:()=>void}) {
  const [tab,setTab]=useState<Tab>(initialTab);
  const [scenario,setScenario]=useState<Scenario>('Confirmed');
  const [fixture,setFixture]=useState<Fixture>(()=>seed('Confirmed'));
  const [slot,setSlot]=useState<Slot>(defaultSlot);
  const [reason,setReason]=useState('');
  const [kind,setKind]=useState<Block['kind']>('Planned');
  const [pending,setPending]=useState<Block|null>(null);
  const [message,setMessage]=useState('');
  const [search,setSearch]=useState('');
  const [date,setDate]=useState('');
  const [status,setStatus]=useState<'All'|Booking['status']>('All');
  const [selected,setSelected]=useState<string|null>(null);
  const [edit,setEdit]=useState<Booking|null>(null);
  const [roster,setRoster]=useState('');
  const [cancel,setCancel]=useState<string|null>(null);
  function reset(s:Scenario) {setScenario(s);setFixture(seed(s));setPending(null);setSelected(null);setEdit(null);setCancel(null);setMessage('Fixture reset.');}
  function changeTab(t:Tab) {setTab(t);setPending(null);setEdit(null);setCancel(null);setMessage('');}
  function commitBlock(b:Block, confirmed:boolean) {try {setFixture(applyBlock(fixture,b,confirmed));setPending(null);setReason('');setMessage('Maintenance saved in fixture only. No notifications sent.');} catch(e){setMessage(String(e));}}
  function previewBlock() {
    if (!validSlot(slot)||!reason.trim()) {setMessage('Use fixture week 7–13 Dec, whole hours 07:00–17:00, end after start, and enter a reason.');return;}
    const b:Block={...slot,reason:reason.trim(),kind,id:`M-${fixture.blocks.length+1}`};
    const c=conflicts(fixture,b);
    if(c.blocks.length){setMessage('Overlapping maintenance already exists.');return;}
    if(c.bookings.length||c.holds.length){setPending(b);setMessage('');}else commitBlock(b,false);
  }
  const conflict=pending?conflicts(fixture,pending):null;
  const results=fixture.bookings.filter(b=>(!search.trim()||[b.id,b.room,b.owner,...b.roster].some(x=>x.toLowerCase().includes(search.trim().toLowerCase())))&&(!date||b.date===date)&&(status==='All'||b.status===status));
  const detail=fixture.bookings.find(b=>b.id===selected);
  return <ScrollView contentContainerStyle={{padding:24,paddingTop:55,gap:12,backgroundColor:'#f5f7fb'}} keyboardShouldPersistTaps="handled">
    <Button title="Back to health check" onPress={onBack}/>
    <Text style={{fontSize:26,fontWeight:'bold',color:'#172b4d'}}>{tab==='maintenance'?'Maintenance & closures':'Admin booking management'}</Text>
    <Text>Development fixtures only — local simulated actions, no real authorization, Atlas or notifications. Independent scenarios use the 11 Dec 2026 fixture clock (UTC+7): Held before 09:05, Free after expiry, Confirmed after 09:03.</Text>
    <View style={{flexDirection:'row',gap:8}}><View style={{flex:1}}><Button title="Maintenance" onPress={()=>changeTab('maintenance')}/></View><View style={{flex:1}}><Button title="Bookings" onPress={()=>changeTab('bookings')}/></View></View>
    <View style={card}><Text style={title}>Reset independent scenario</Text><Text>Initial scenario: R201 {scenario} at 10:00–12:00 on 12 Dec. R202 has a booking owned by B. Reset clears simulated changes.</Text>{(['Free','Confirmed','Held'] as const).map(s=><Button key={s} title={`Reset: ${s}`} onPress={()=>reset(s)}/>)}</View>
    <Text accessibilityLiveRegion="polite">{message}</Text>
    {tab==='maintenance'?<>
      <View style={card}><Text style={title}>Schedule maintenance</Text><SlotFields slot={slot} setSlot={s=>{setSlot(s);setPending(null);}}/><Field label="Reason" value={reason} onChange={v=>{setReason(v);setPending(null);}}/><Button title={`Type: ${kind} (tap to change)`} onPress={()=>{setKind(kind==='Planned'?'Urgent':'Planned');setPending(null);}}/><Button title="Check and save" onPress={previewBlock}/></View>
      {pending&&conflict&&<View style={card}><Text style={title}>Conflict warning</Text><Text>{label(pending)}</Text>{conflict.bookings.map(b=><Text key={b.id}>Booking {b.id} · Owner {b.owner}</Text>)}{conflict.holds.map(h=><Text key={h.id}>Active hold {h.id} · Owner {h.owner}</Text>)}<Text>Confirm simulates cancellation/invalidation and maintenance save. Dismiss makes no changes.</Text><Button title="Dismiss" onPress={()=>{setPending(null);setMessage('Dismissed. Fixture unchanged.');}}/><Button title="Confirm maintenance (fixture)" color="#b42318" onPress={()=>commitBlock(pending,true)}/></View>}
      <View style={card}><Text style={title}>Maintenance schedule</Text>{fixture.blocks.length===0&&<Text>No maintenance blocks.</Text>}{fixture.blocks.map(b=><View key={b.id}><Text>{label(b)}</Text><Text>{b.kind} · {b.reason}</Text></View>)}</View>
    </>:<>
      <View style={card}><Text style={title}>Search all bookings</Text><Field label="Booking ID / MSSV / room" value={search} onChange={setSearch}/><Field label="Date filter (YYYY-MM-DD, optional)" value={date} onChange={setDate}/><Button title={`Status: ${status}`} onPress={()=>setStatus(status==='All'?'Confirmed':status==='Confirmed'?'Cancelled':'All')}/><Button title="Clear filters" onPress={()=>{setSearch('');setDate('');setStatus('All');}}/></View>
      {results.length===0&&<Text>No matching bookings.</Text>}
      {results.map(b=><View key={b.id} style={card}><Text style={title}>{b.id} · {b.status}</Text><Text>Owner: {b.owner}</Text><Text>{label(b)}</Text><Button title="View details" onPress={()=>{setSelected(b.id);setEdit(null);setCancel(null);}}/></View>)}
      {detail&&<View style={card}><Text style={title}>Booking details: {detail.id}</Text><Text>Owner: {detail.owner} · {detail.status}</Text><Text>{label(detail)}</Text><Text>Participants: {detail.roster.join(', ')}</Text>{detail.status==='Confirmed'&&<><Button title="Edit booking" onPress={()=>{setEdit({...detail});setRoster(detail.roster.join(', '));setCancel(null);}}/><Button title="Cancel booking" color="#b42318" onPress={()=>{setCancel(detail.id);setEdit(null);}}/></>}
        {edit&&<><SlotFields slot={edit} setSlot={s=>setEdit({...edit,...s})}/><Field label="Participant MSSVs (comma separated)" value={roster} onChange={setRoster}/><Button title="Save changes (fixture)" onPress={()=>{try{setFixture(editBooking(fixture,{...edit,roster:roster.split(',').map(s=>s.trim()).filter(Boolean)}));setEdit(null);setMessage('Fixture booking updated.');}catch(e){setMessage(String(e));}}}/><Button title="Discard edit" onPress={()=>setEdit(null)}/></>}
        {cancel===detail.id&&<><Text>Cancel {detail.id}? This changes fixture data only.</Text><Button title="Keep booking" onPress={()=>setCancel(null)}/><Button title="Confirm cancellation (fixture)" color="#b42318" onPress={()=>{setFixture(cancelBooking(fixture,detail.id));setCancel(null);setMessage('Fixture booking cancelled.');}}/></>}
      </View>}
    </>}
  </ScrollView>;
}
