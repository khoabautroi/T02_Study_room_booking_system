import { useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { Action } from "../features/bookings/bookingControls";
import { navy, s } from "../features/bookings/bookingStyles";
import { Icon } from "./Icon";
import { Choice } from "./Choice";

const pad = (n: number) => String(n).padStart(2, "0");
type Props = { label: string; value: string; onChange: (value: string) => void; mode: "date" | "time"; error?: string };
export function DateTimePicker({ label, value, onChange, mode, error }: Props) {
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState(value.slice(0, 7));
  const [draft, setDraft] = useState(value);
  function show() { setDraft(value); setMonth(value.slice(0,7)); setOpen(true); }
  function shift(offset: number) {
    const [year, m] = month.split("-").map(Number);
    const d = new Date(Date.UTC(year, m - 1 + offset, 1));
    setMonth(String(d.getUTCFullYear()).padStart(4,"0") + "-" + pad(d.getUTCMonth() + 1));
  }
  const [year, m] = month.split("-").map(Number);
  const count = mode === "date" ? new Date(Date.UTC(year, m, 0)).getUTCDate() : 0;
  const leading = mode === "date" ? (new Date(Date.UTC(year,m-1,1)).getUTCDay()+6)%7 : 0;
  return <View style={s.field}>
    <Text style={s.label}>{label}</Text>
    <Pressable accessibilityRole="button" accessibilityLabel={label + " " + value} onPress={show}
      style={({pressed}) => [s.input, p.field, !!error && p.invalid, pressed && s.pressed]}>
      <Text style={[s.label,p.value]}>{mode === "date" ? value.split("-").reverse().join("/") : value}</Text>
      <Icon name={mode === "date" ? "bookings" : "time"} size={18} />
    </Pressable>
    {!!error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}
    {open && <Modal visible transparent animationType="fade" onRequestClose={() => setOpen(false)}>
      <View style={p.backdrop}>
        <View style={p.dialog} accessibilityViewIsModal>
          <Text accessibilityRole="header" style={s.formTitle}>{label}</Text>
          <ScrollView style={p.scroll} contentContainerStyle={p.inner} keyboardShouldPersistTaps="handled">
            {mode === "date" ? <>
              <View style={p.month}>
                <Pressable accessibilityRole="button" accessibilityLabel="Tháng trước" onPress={() => shift(-1)} style={p.arrow}><Text style={p.arrowText}>‹</Text></Pressable>
                <Text style={s.date}>Tháng {m}/{year}</Text>
                <Pressable accessibilityRole="button" accessibilityLabel="Tháng sau" onPress={() => shift(1)} style={p.arrow}><Text style={p.arrowText}>›</Text></Pressable>
              </View>
              <View style={p.grid}>
                {["T2","T3","T4","T5","T6","T7","CN"].map(day => <View key={day} style={p.cell}><Text style={s.body}>{day}</Text></View>)}
                {Array.from({length: leading},(_,i) => <View key={"empty"+i} style={p.cell}/>)}
                {Array.from({length: count},(_,i) => {
                  const day = month + "-" + pad(i+1), selected = day === draft;
                  return <Pressable key={day} accessibilityRole="button" accessibilityLabel={day} accessibilityState={{selected}}
                    style={[p.cell, selected && p.selected]} onPress={() => setDraft(day)}>
                    <Text style={[s.label, selected && s.white]}>{i+1}</Text>
                  </Pressable>;
                })}
              </View>
            </> : <>
              <Text style={s.date}>{draft} · UTC+7</Text>
              <Text style={s.label}>Giờ</Text>
              <View style={p.wrap}>{Array.from({length:24},(_,i) => pad(i)).map(h =>
                <Choice key={h} label={h} selected={draft.slice(0,2) === h} onPress={() => setDraft(h + draft.slice(2))}/>)}</View>
              <Text style={s.label}>Phút</Text>
              <View style={p.wrap}>{Array.from({length:60},(_,i) => pad(i)).map(min =>
                <Choice key={min} label={min} selected={draft.slice(3) === min} onPress={() => setDraft(draft.slice(0,3) + min)}/>)}</View>
            </>}
          </ScrollView>
          <View style={s.pair}>
            <Action compact icon="close" label="Hủy" secondary onPress={() => setOpen(false)}/>
            <Action compact icon="check" label="Chọn" onPress={() => { onChange(draft); setOpen(false); }}/>
          </View>
        </View>
      </View>
    </Modal>}
  </View>;
}
const p = StyleSheet.create({
  field: { flexDirection:"row", alignItems:"center", justifyContent:"space-between", gap:4 },
  value: {flexShrink:1}, invalid: {borderColor:"#A33238"},
  backdrop: {flex:1,justifyContent:"center",alignItems:"center",backgroundColor:"rgba(15,23,48,0.55)",padding:14},
  dialog: {width:"100%",maxWidth:440,maxHeight:"88%",backgroundColor:"white",borderRadius:20,padding:16,gap:12},
  scroll: {flexGrow:0,flexShrink:1}, inner:{gap:12,paddingBottom:4},
  month:{flexDirection:"row",justifyContent:"space-between",alignItems:"center"},
  arrow:{width:48,height:48,backgroundColor:"#EDF3FF",borderRadius:12,alignItems:"center",justifyContent:"center"},
  arrowText:{fontSize:27,color:navy,fontWeight:"700"},
  grid:{flexDirection:"row",flexWrap:"wrap"},
  cell:{width:"14.2857%",minHeight:44,alignItems:"center",justifyContent:"center",borderRadius:10},
  selected:{backgroundColor:navy},
  wrap:{flexDirection:"row",flexWrap:"wrap",gap:5},
});
