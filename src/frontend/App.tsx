import { theme as t } from "./src/shared/theme";
import { useCallback, useEffect, useReducer } from "react";
import { RoomSearch } from "./src/features/rooms/RoomSearch";
import { RoomDetails } from "./src/features/rooms/RoomDetails";
import { useRoomSearch } from "./src/features/rooms/useRoomSearch";
import { BookingCheckout } from "./src/features/bookings/BookingCheckout";
import { MyBookings } from "./src/features/bookings/MyBookings";
import { AdminDashboard } from "./src/features/admin/AdminDashboard";
import { NotificationsScreen, useUnreadCount } from "./src/features/bookings/NotificationsScreen";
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
  AppState,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from "react-native";

export default function App() {
  return <SafeAreaProvider><StudySpace /></SafeAreaProvider>;
}

function StudySpace() {
  const [{ screen, session }, dispatch] = useReducer(navigate, initialState);
  const activeTab = screen.kind === "tab" ? screen.tab : "Khám phá";
  const inBookings = activeTab === "Lịch đặt";
  const searchModel = useRoomSearch();
  const unread = useUnreadCount(session);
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
    dispatch({ type: "back" });
  }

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
        {screen.kind === "admin" && session?.role === "librarian" && <AdminDashboard session={session} onLogout={logout} />}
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
        {inBookings && session?.role === "student" && <MyBookings student={session} initialBookingId={screen.kind === "tab" ? screen.bookingId : undefined}
          onChanged={() => { void searchModel.refresh(); }} onExit={() => dispatch({ type: "back" })} />}
        {activeTab === "Thông báo" && session && <BackScreen onBack={back}>
          <NotificationsScreen session={session} onBooking={id => dispatch({type:"notification-booking",id})} />
        </BackScreen>}
        {activeTab === "Hồ sơ" && <BackScreen onBack={back}>
          <ProfileScreen session={session} onLogin={() => dispatch({ type: "login" })} onLogout={logout}
            onNavigate={tab => dispatch({ type: "tab", tab })} />
        </BackScreen>}
        {screen.kind === "tab" && <BottomNavigation activeTab={activeTab} unread={unread} onChange={tab => dispatch({ type: "tab", tab })} />}
      </View>
    </InsetView>
  );
}

function ProfileScreen({ session, onLogin, onLogout, onNavigate }: {
  session: Session | null; onLogin: () => void; onLogout: () => void; onNavigate: (tab: Tab) => void;
}) {
  if (!session) return <View style={s.form}>
    <Text style={s.formTitle}>Tài khoản</Text>
    <Action icon="login" label="Đăng nhập" onPress={onLogin} />
  </View>;
  return <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
    <Text accessibilityRole="header" style={s.sectionHeader}>Hồ sơ</Text>
    <View style={styles.profileHero}><View style={styles.avatar}><Icon name="profile" color="white" size={30}/></View><Text style={styles.profileName}>{session.id}</Text><Text style={styles.profileEmail}>{session.email}</Text><View style={styles.studentPill}><Text style={styles.studentPillText}>Sinh viên</Text></View></View>
    <View style={s.pair}>
      <Action compact icon="bookings" label="Lịch đặt" secondary onPress={() => onNavigate("Lịch đặt")} />
      <Action compact icon="notifications" label="Thông báo" secondary onPress={() => onNavigate("Thông báo")} />
    </View>
    <View style={s.panel}><Text style={s.label}>Thông tin phiên</Text><Text style={s.body}>Bản UI thử nghiệm. Thông báo và lịch đặt chỉ lưu trong phiên hiện tại.</Text></View>
    <Action icon="logout" secondary label="Đăng xuất" onPress={onLogout} />
  </ScrollView>;
}

const tabs: { label: Tab; icon: IconName }[] = [
  { label: "Khám phá", icon: "discover" },
  { label: "Lịch đặt", icon: "bookings" },
  { label: "Thông báo", icon: "notifications" },
  { label: "Hồ sơ", icon: "profile" },
];

function BottomNavigation({ activeTab, onChange, unread }: { activeTab: Tab; unread: number; onChange: (tab: Tab) => void }) {
  return (
    <View accessibilityRole="tablist" style={styles.bottomNav}>
      {tabs.map(({ label, icon }) => {
        const selected = activeTab === label;
        const color = selected ? t.primaryDark : t.muted;
        return (
          <Pressable key={label} accessibilityRole="tab" accessibilityLabel={label === "Thông báo" && unread ? label + ", " + unread + " chưa đọc" : label}
            accessibilityState={{ selected }} aria-selected={selected} onPress={() => onChange(label)}
            style={({ pressed }) => [styles.navItem, pressed && s.pressed]}>
            <View style={[styles.navIconWrap, selected && styles.navIconWrapSelected]}>
              <Icon name={icon} size={22} color={color} active={selected} />
              {label === "Thông báo" && unread > 0 && <View style={styles.unreadBadge}><Text style={styles.unreadText}>{unread > 99 ? "99+" : unread}</Text></View>}
            </View>
            <Text style={[styles.navLabel, { color }, selected && styles.navSelected]}>{label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: t.canvas },
  screen: { flex: 1, backgroundColor: t.canvas },
  content: { width: "100%", maxWidth: 600, alignSelf: "center", padding: 18, gap: 14 },
  bottomNav: {
    flexDirection: "row",
    paddingVertical: 4, backgroundColor: t.surface, borderTopWidth: 1, borderColor: t.line,
  },
  navItem: { flex: 1, alignItems: "center", justifyContent: "center", minHeight: 60, gap: 3 },
  navIconWrap: { width: 52, height: 32, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  navIconWrapSelected: { backgroundColor: t.soft },
  navLabel: { fontSize: 12, lineHeight: 17, fontWeight: "600", textAlign: "center" },
  navSelected: { fontWeight: "800" },
  profileHero: { alignItems: "center", padding: 22, borderRadius: 22, backgroundColor: t.surface, borderWidth: 1, borderColor: t.line, ...t.shadow },
  avatar:{width:68,height:68,borderRadius:24,backgroundColor:t.primary,alignItems:"center",justifyContent:"center"},
  profileName: { color: t.ink, fontWeight: "800", fontSize: 22, marginTop: 12 },
  profileEmail: { color: t.muted, fontSize: 14, marginTop: 4 },
  studentPill: { backgroundColor: t.soft, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 9, marginTop: 10 },
  studentPillText: { color: t.primaryDark, fontWeight: "700", fontSize: 12 },
  unreadBadge: {position:"absolute",right:0,top:0,minWidth:20,height:20,paddingHorizontal:4,borderRadius:10,backgroundColor:"#A33238",alignItems:"center",justifyContent:"center"},
  unreadText:{color:"white",fontSize:10,fontWeight:"800"},

});
