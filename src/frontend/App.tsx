import { useEffect, useState } from "react";
import { Button, Platform, Text, View } from "react-native";

import RoomCatalogue from "./src/features/admin/RoomCatalogue";
import AdminFixtureViews from "./src/features/admin/AdminFixtureViews";

declare const process: { env: { EXPO_PUBLIC_API_URL?: string; EXPO_PUBLIC_ADMIN_FIXTURE?: string } };

const apiUrl = process.env.EXPO_PUBLIC_API_URL ??
  (Platform.OS === "android" ? "http://10.0.2.2:8000" : "http://127.0.0.1:8000");

export default function App() {
  const [showAdmin, setShowAdmin] = useState(false);
  const [fixtureTab, setFixtureTab] = useState<"maintenance" | "bookings" | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState<"loading" | "ok" | "error">("loading");

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    const timeout = setTimeout(() => controller.abort(), 8000);
    async function checkHealth() {
      try {
        const response = await fetch(apiUrl.replace(/\/$/, "") + "/api/v1/health", {
          signal: controller.signal,
        });
        const healthy = response.ok && (await response.json()).status === "ok";
        if (active) setStatus(healthy ? "ok" : "error");
      } catch {
        if (active) setStatus("error");
      } finally {
        clearTimeout(timeout);
      }
    }
    void checkHealth();
    return () => {
      active = false;
      clearTimeout(timeout);
      controller.abort();
    };
  }, [attempt]);

  if (fixtureTab && process.env.EXPO_PUBLIC_ADMIN_FIXTURE === "1") {
    return <AdminFixtureViews initialTab={fixtureTab} onBack={() => setFixtureTab(null)} />;
  }

  if (showAdmin && process.env.EXPO_PUBLIC_ADMIN_FIXTURE === "1") {
    return <RoomCatalogue apiUrl={apiUrl} onBack={() => setShowAdmin(false)} />;
  }

  return (
    <View style={{ flex: 1, justifyContent: "center", padding: 24, gap: 16 }}>
      <Text style={{ fontSize: 24 }}>StudySpace</Text>
      <Text accessibilityLiveRegion="polite">
        {status === "ok" ? "Đã kết nối máy chủ" :
          status === "loading" ? "Đang kết nối…" : "Chưa kết nối được máy chủ"}
      </Text>
      {process.env.EXPO_PUBLIC_ADMIN_FIXTURE === "1" && status === "ok" &&
        <Button title="Room management (fixture)" onPress={() => setShowAdmin(true)} />}
      {process.env.EXPO_PUBLIC_ADMIN_FIXTURE === "1" && <>
        <Button title="Maintenance (fixture)" onPress={() => setFixtureTab("maintenance")} />
        <Button title="Admin bookings (fixture)" onPress={() => setFixtureTab("bookings")} />
      </>}
      <Button title="Kiểm tra lại" disabled={status === "loading"} onPress={() => {
        setStatus("loading");
        setAttempt(value => value + 1);
      }} />
    </View>
  );
}
