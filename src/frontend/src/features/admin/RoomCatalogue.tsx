import { useEffect, useState } from "react";
import { Alert, Button, ScrollView, Text, TextInput, View } from "react-native";

type Room = { room_id: string; floor: number; number: string; capacity: number; equipment: string[]; status: "Active" | "Locked" };
const blank = { floor: "2", number: "", capacity: "6", equipment: "", status: "Active" as Room["status"] };

export default function RoomCatalogue({ apiUrl, onBack }: { apiUrl: string; onBack: () => void }) {
  const [rooms, setRooms] = useState<Room[]>([]);
  const [editing, setEditing] = useState<string | null>(null);
  const [form, setForm] = useState(blank);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const base = apiUrl.replace(/\/$/, "") + "/api/v1/admin/rooms";
  async function request(path = "", init?: RequestInit) {
    const response = await fetch(base + path, init);
    if (response.status === 204) return null;
    const data = await response.json();
    if (!response.ok) throw new Error(typeof data.detail === "string" ? data.detail : "Invalid room data");
    return data;
  }
  async function refresh() { setRooms(await request()); }
  async function run(action: () => Promise<void>) {
    setBusy(true); setError("");
    try { await action(); } catch (e) { setError(e instanceof Error ? e.message : "Request failed"); }
    finally { setBusy(false); }
  }
  useEffect(() => { void run(refresh); }, [base]);
  function clear() { setEditing(null); setForm(blank); }
  function edit(r: Room) { setEditing(r.room_id); setForm({ floor: String(r.floor), number: r.number, capacity: String(r.capacity), equipment: r.equipment.join(", "), status: r.status }); }
  function save() {
    if (!/^[12]$/.test(form.floor) || !/^[1-9]\d*$/.test(form.capacity) || !form.number.trim()) { setError("Enter floor 1 or 2, room number and positive capacity."); return; }
    void run(async () => {
      await request(editing ? "/" + encodeURIComponent(editing) : "", { method: editing ? "PUT" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...form, floor: Number(form.floor), capacity: Number(form.capacity), equipment: form.equipment.split(",").map(s => s.trim()).filter(Boolean) }) });
      clear(); await refresh();
    });
  }
  function remove(r: Room) { Alert.alert("Delete room?", `${r.number} will be removed.`, [{ text: "Cancel", style: "cancel" }, { text: "Delete", style: "destructive", onPress: () => { void run(async () => { await request("/" + encodeURIComponent(r.room_id), { method: "DELETE" }); if (editing === r.room_id) clear(); await refresh(); }); } }]); }
  return <ScrollView contentContainerStyle={{ padding: 24, paddingTop: 55, gap: 12, backgroundColor: "#f5f7fb" }} keyboardShouldPersistTaps="handled">
    <Button title="Back to health check" onPress={onBack} />
    <Text style={{ fontSize: 26, fontWeight: "bold", color: "#172b4d" }}>Room management</Text>
    <Text>Development fixture only — no real admin authentication or Atlas data.</Text>
    <Text accessibilityLiveRegion="polite" style={{ color: "#a32222" }}>{error}</Text>
    <View style={{ backgroundColor: "white", padding: 16, borderRadius: 12, gap: 9 }}>
      <Text style={{ fontSize: 18, fontWeight: "bold" }}>{editing ? "Edit room" : "Add room"}</Text>
      {([ ["floor", "Floor (1 or 2)"], ["number", "Room number"], ["capacity", "Capacity"], ["equipment", "Equipment (comma separated)"] ] as const).map(([key, label]) => <View key={key}>
        <Text>{label}</Text><TextInput accessibilityLabel={label} value={form[key]} editable={!busy} onChangeText={value => setForm(old => ({ ...old, [key]: value }))} keyboardType={key === "floor" || key === "capacity" ? "number-pad" : "default"} style={{ padding: 10, borderColor: "#aab5c5", borderWidth: 1, borderRadius: 6 }} />
      </View>)}
      <Button title={`Status: ${form.status} (tap to change)`} disabled={busy} onPress={() => setForm(old => ({ ...old, status: old.status === "Active" ? "Locked" : "Active" }))} />
      <Button title={editing ? "Save changes" : "Add room"} disabled={busy} onPress={save} />
      {editing && <Button title="Cancel edit" disabled={busy} onPress={clear} />}
    </View>
    <Button title="Refresh catalogue" disabled={busy} onPress={() => { void run(refresh); }} />
    {rooms.map(r => <View key={r.room_id} style={{ backgroundColor: "white", padding: 16, borderRadius: 12, gap: 8 }}>
      <Text style={{ fontWeight: "bold", fontSize: 17 }}>Floor {r.floor} · Room {r.number}</Text><Text>{r.room_id} · Capacity {r.capacity} · {r.status}</Text><Text>{r.equipment.join(", ") || "No equipment"}</Text>
      <Button title="Edit" disabled={busy} onPress={() => edit(r)} /><Button title="Delete" color="#b42318" disabled={busy} onPress={() => remove(r)} />
    </View>)}
  </ScrollView>;
}
