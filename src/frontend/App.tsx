import { LiveAdmin } from "./src/features/admin/LiveAdmin";
import { useCallback, useEffect, useReducer, useState, useMemo } from "react";
import { CancellationInbox } from "./src/features/bookings/CancellationInbox";
import { authPreview } from "./src/features/auth/config";
import { RoomSearch } from "./src/features/rooms/RoomSearch";
import { RoomDetails } from "./src/features/rooms/RoomDetails";
import { useRoomSearch } from "./src/features/rooms/useRoomSearch";
import { BookingCheckout } from "./src/features/bookings/BookingCheckout";
import { MyBookings } from "./src/features/bookings/MyBookings";
import { AdminDashboard } from "./src/features/admin/AdminDashboard";
import { NotificationsScreen } from "./src/features/bookings/NotificationsScreen";
import { bookingData } from "./src/shared/preview";
import { AuthScreen } from "./src/features/auth/AuthScreen";
import type { Session } from "./src/features/auth/authService";
import { initialState, navigate, type Tab } from "./src/shared/sessionNavigation";
import { Action } from "./src/features/bookings/bookingControls";
import { navy, s } from "./src/features/bookings/bookingStyles";
import { BackScreen } from "./src/shared/BackScreen";
import { Icon, type IconName } from "./src/shared/Icon";
import { SafeAreaProvider, SafeAreaView as InsetView } from "react-native-safe-area-context";
import {
  AppState, Platform,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from "react-native";

declare const process: { env: { EXPO_PUBLIC_API_URL?: string } };
const apiUrl = (process.env.EXPO_PUBLIC_API_URL ??
  (Platform.OS === "android" ? "http://10.0.2.2:8000" : "http://127.0.0.1:8000")).replace(/\/+$/, "");

export default function App() {
  return <SafeAreaProvider><StudySpace /></SafeAreaProvider>;
}

function StudySpace() {
  const [{ screen, session }, dispatch] = useReducer(navigate, initialState);
  const activeTab = screen.kind === "tab" ? screen.tab : "Khám phá";
  const inBookings = activeTab === "Lịch đặt";
  const searchModel = useRoomSearch();
  const returnToRoom = useCallback((notice: string) => dispatch({ type: "back", notice }), []);
  useEffect(() => {
    if (!bookingData) return;
    const check = () => { if (AppState.currentState !== "background") bookingData?.refreshReminders(); };
    check();
    const timer = setInterval(check, 15000);
    const sub = AppState.addEventListener("change", state => { if (state === "active") check(); });
    return () => { clearInterval(timer); sub.remove(); };
  }, []);
  function back() {
    if (screen.kind === "room") void searchModel.refresh();
    dispatch({ type: "back" });
  }

  const renewBookings = useCallback(() => {
    dispatch({ type: "logout" });
    dispatch({ type: "tab", tab: "Lịch đặt" });
  }, []);
  const [showInbox, setShowInbox] = useState(false);
  const expireAdmin = useCallback(() => {
    setShowInbox(false);
    dispatch({ type: "logout" });
  }, []);
  const adminSession = useMemo(() => session?.role === "librarian" && session.accessToken
    ? { accessToken: session.accessToken, user: { id: session.id, role: "admin" as const } }
    : null, [session]);
  function logout() {
    dispatch({ type: "logout" });
    searchModel.reset();
  }

  return (
    <InsetView style={[styles.safeArea, inBookings && { backgroundColor: navy }]}>
      <StatusBar barStyle={inBookings ? "light-content" : "dark-content"} />
      <View style={styles.screen}>
        {screen.kind === "login" && <AuthScreen
          destination={screen.next.kind === "booking" ? "Xác minh email để tiếp tục với phòng và giờ đã chọn."
            : screen.next.kind === "bookings" ? "Xác minh email để xem lịch đặt của bạn." : "Dùng email trường để tiếp tục."}
          onCancel={() => dispatch({ type: "back" })}
          onVerified={user => dispatch({ type: "verified", session: user })} />}
        {screen.kind === "admin" && session?.role === "librarian" && <>
          {adminSession && <Action icon="notifications" label={showInbox ? "Về bảng điều hành" : "Thông báo hủy sát giờ"}
            onPress={() => setShowInbox(open => !open)} />}
          {adminSession && showInbox
            ? <CancellationInbox session={adminSession} apiUrl={apiUrl} onExpired={expireAdmin} />
            : adminSession ? <LiveAdmin session={session} onLogout={expireAdmin} /> : <AdminDashboard session={session} onLogout={expireAdmin} />}
        </>}
        {screen.kind === "continue" && session?.role === "student" && <BookingCheckout student={session}
          selection={screen.selection} onReturn={returnToRoom} onBookings={() => {
            dispatch({ type: "tab", tab: "Lịch đặt" });
            void searchModel.refresh();
          }} />}
        {screen.kind === "tab" && activeTab === "Khám phá" && <RoomSearch model={searchModel} account={!!session}
          onAccount={() => session ? dispatch({ type: "tab", tab: "Hồ sơ" }) : dispatch({ type: "login" })}
          onOpen={selection => dispatch({ type: "room", selection })} />}
        {screen.kind === "room" && <RoomDetails selection={screen.selection} notice={screen.notice}
          onBack={back} onContinue={() => dispatch({ type: "continue" })} />}
        {inBookings && session?.role === "student" && <MyBookings apiUrl={apiUrl} student={session} onExpired={renewBookings}
          onChanged={() => { void searchModel.refresh(); }} onExit={() => dispatch({ type: "back" })} />}
        {activeTab === "Thông báo" && session && <BackScreen onBack={back}>
          <NotificationsScreen session={session} />
        </BackScreen>}
        {activeTab === "Hồ sơ" && <BackScreen onBack={back}>
          <ProfileScreen session={session} onLogin={() => dispatch({ type: "login" })} onLogout={logout}
            onNavigate={tab => dispatch({ type: "tab", tab })} />
        </BackScreen>}
        {screen.kind === "tab" && <BottomNavigation activeTab={activeTab} onChange={tab => dispatch({ type: "tab", tab })} />}
      </View>
    </InsetView>
  );
}

function ApiStatus() {
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState("Đang kết nối…");
  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    setStatus("Đang kết nối…");
    fetch(apiUrl.replace(/\/+$/, "") + "/api/v1/health", { signal: controller.signal })
      .then(async response => response.ok && (await response.json()).status === "ok")
      .then(ok => { if (active) setStatus(ok ? "Đã kết nối máy chủ" : "Chưa kết nối được máy chủ"); })
      .catch(() => { if (active) setStatus("Chưa kết nối được máy chủ"); })
      .finally(() => clearTimeout(timer));
    return () => { active = false; clearTimeout(timer); controller.abort(); };
  }, [attempt]);
  return <View>
    <Text accessibilityLiveRegion="polite">{status}</Text>
    <Pressable accessibilityRole="button" onPress={() => setAttempt(value => value + 1)}>
      <Text style={{ paddingVertical: 12 }}>Kiểm tra lại</Text>
    </Pressable>
  </View>;
}

function ProfileScreen({ session, onLogin, onLogout, onNavigate }: {
  session: Session | null; onLogin: () => void; onLogout: () => void; onNavigate: (tab: Tab) => void;
}) {
  if (!session) return <View style={s.form}>
    {!authPreview && <ApiStatus />}
    <Text style={s.formTitle}>Tài khoản</Text>
    <Action icon="login" label="Đăng nhập" onPress={onLogin} />
  </View>;
  return <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
    <View style={styles.profileHero}><Text style={styles.profileName}>{session.id}</Text><Text style={styles.profileEmail}>{session.email}</Text><View style={styles.studentPill}><Text style={styles.studentPillText}>Sinh viên</Text></View></View>
    <View style={s.pair}>
      <Action compact icon="bookings" label="Lịch đặt" secondary onPress={() => onNavigate("Lịch đặt")} />
      <Action compact icon="notifications" label="Thông báo" secondary onPress={() => onNavigate("Thông báo")} />
    </View>
    {!authPreview && <ApiStatus />}
    <View style={styles.settingsCard}>
      <SettingRow icon="profile" label="Thông tin cá nhân" />
      <SettingRow icon="settings" label="Cài đặt thông báo" />
      <SettingRow icon="help" label="Trợ giúp & hỗ trợ" last />
    </View>
    <Action icon="logout" secondary label="Đăng xuất" onPress={onLogout} />
  </ScrollView>;
}

function SettingRow({ icon, label, last }: { icon: IconName; label: string; last?: boolean }) {
  return (
    <View style={[styles.settingRow, !last && styles.settingBorder]} accessible
      accessibilityLabel={label + ", chưa hỗ trợ"}>
      <View style={styles.settingIcon}><Icon name={icon} color="#45629B" /></View>
      <Text style={styles.settingLabel}>{label}</Text>
      <Text style={styles.settingStatus}>Chưa hỗ trợ</Text>
    </View>
  );
}

const tabs: { label: Tab; icon: IconName }[] = [
  { label: "Khám phá", icon: "discover" },
  { label: "Lịch đặt", icon: "bookings" },
  { label: "Thông báo", icon: "notifications" },
  { label: "Hồ sơ", icon: "profile" },
];

function BottomNavigation({ activeTab, onChange }: { activeTab: Tab; onChange: (tab: Tab) => void }) {
  return (
    <View accessibilityRole="tablist" style={styles.bottomNav}>
      {tabs.map(({ label, icon }) => {
        const selected = activeTab === label;
        const color = selected ? "#244FB6" : "#536177";
        return (
          <Pressable key={label} accessibilityRole="tab" accessibilityLabel={label}
            accessibilityState={{ selected }} aria-selected={selected} onPress={() => onChange(label)}
            style={({ pressed }) => [styles.navItem, pressed && s.pressed]}>
            <View style={[styles.navIconWrap, selected && styles.navIconWrapSelected]}>
              <Icon name={icon} size={24} color={color} active={selected} />
            </View>
            <Text style={[styles.navLabel, { color }, selected && styles.navSelected]}>{label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: "#FAFBFD" },
  screen: { flex: 1, backgroundColor: "#FAFBFD" },
  content: { width: "100%", maxWidth: 600, alignSelf: "center", padding: 18, gap: 14 },
  bottomNav: {
    flexDirection: "row",
    paddingVertical: 5, backgroundColor: "white", borderTopWidth: 1, borderColor: "#DFE5EF",
  },
  navItem: { flex: 1, alignItems: "center", justifyContent: "center", minHeight: 64, gap: 3 },
  navIconWrap: { width: 56, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center" },
  navIconWrapSelected: { backgroundColor: "#E5EEFF" },
  navLabel: { fontSize: 12, lineHeight: 17, fontWeight: "600", textAlign: "center" },
  navSelected: { fontWeight: "800" },
  profileHero: { alignItems: "center", marginTop: 8, marginBottom: 8 },
  profileName: { color: "#1A2035", fontWeight: "800", fontSize: 22, marginTop: 12 },
  profileEmail: { color: "#596277", fontSize: 12, marginTop: 4 },
  studentPill: { backgroundColor: "#EDF2FF", paddingHorizontal: 10, paddingVertical: 5, borderRadius: 9, marginTop: 10 },
  studentPillText: { color: "#315FCA", fontWeight: "800", fontSize: 10 },
  settingsCard: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E6E9F0", borderRadius: 18, paddingHorizontal: 15 },
  settingRow: { minHeight: 62, flexDirection: "row", alignItems: "center" },
  settingBorder: { borderBottomWidth: 1, borderBottomColor: "#ECEEF3" },
  settingIcon: { width: 30, height: 30, backgroundColor: "#F0F4FF", borderRadius: 9, alignItems: "center", justifyContent: "center", marginRight: 12 },
  settingLabel: { flex: 1, color: "#343B50", fontSize: 14, fontWeight: "600" },
  settingStatus: { color: "#596277", fontSize: 12, marginLeft: 8 },
});
