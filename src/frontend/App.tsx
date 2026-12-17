import { useCallback, useEffect, useState } from "react";
import { Button, Platform, Text, View } from "react-native";

import { CancellationInbox } from "./src/features/bookings/CancellationInbox";
import { MyBookings } from "./src/features/bookings/MyBookings";
import { SignIn, type Session, type Destination } from "./src/features/auth/SignIn";

declare const process: { env: { EXPO_PUBLIC_API_URL?: string } };

const apiUrl = process.env.EXPO_PUBLIC_API_URL ??
  (Platform.OS === "android" ? "http://10.0.2.2:8000" : "http://127.0.0.1:8000");

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [pending, setPending] = useState<Destination | null>(null);
  const [screen, setScreen] = useState<Destination>({screen: "Home"});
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

  const renewSession = useCallback(() => {
    setSession(null);
    setScreen({screen: "Home"});
    setPending(screen);
  }, [screen]);

  if (session?.user.role === "student" && screen.screen === "My Bookings") {
    return <MyBookings session={session} apiUrl={apiUrl} onExpired={renewSession}
      onBack={() => setScreen({screen: "Home"})} />;
  }

  return (
    <View style={{ flex: 1, justifyContent: "center", padding: 24, gap: 16 }}>
      <Text style={{ fontSize: 24 }}>StudySpace</Text>
      <Text accessibilityLiveRegion="polite">
        {status === "ok" ? "Đã kết nối máy chủ" :
          status === "loading" ? "Đang kết nối…" : "Chưa kết nối được máy chủ"}
      </Text>
      <Button title="Kiểm tra lại" disabled={status === "loading"} onPress={() => {
        setStatus("loading");
        setAttempt(value => value + 1);
      }} />
      {session ? <>
        <Text>Đã đăng nhập · {session.user.id} · {session.user.role}</Text>
        <Text>{screen.screen === "Admin" ? "Quản trị thư viện" :
          screen.screen === "My Bookings" ? "Lịch đặt của tôi" : "Trang chủ"}</Text>
        {session.user.role === "admin" &&
          <CancellationInbox session={session} apiUrl={apiUrl} onExpired={renewSession} />}
        {session.user.role === "student" &&
          <Button title="Lịch đặt của tôi" onPress={() => setScreen({screen: "My Bookings"})} />}
        <Button title="Đăng xuất" onPress={() => {
          setSession(null);
          setScreen({screen: "Home"});
        }} />
      </> : <>
        <Button title="Đăng nhập" onPress={() => setPending({screen: "Home"})} />
        <Button title="Lịch đặt của tôi" onPress={() => setPending({screen: "My Bookings"})} />
      </>}
      {pending && <SignIn apiUrl={apiUrl} pending={pending} onCancel={() => setPending(null)}
        onSuccess={(userSession, target) => {
          setSession(userSession);
          setScreen(target);
          setPending(null);
        }} />}
    </View>
  );
}
