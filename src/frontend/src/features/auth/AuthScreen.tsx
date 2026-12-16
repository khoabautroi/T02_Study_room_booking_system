import { useEffect, useRef, useState } from "react";
import { BackScreen } from "../../shared/BackScreen";
import { AppState, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from "react-native";
import { Action, Field } from "../bookings/bookingControls";
import { s } from "../bookings/bookingStyles";
import type { Challenge, Session } from "./authService";
import { auth, authPreview } from "./config";

type Props = { destination: string; onCancel: () => void; onVerified: (session: Session) => void };

export function AuthScreen({ destination, onCancel, onVerified }: Props) {
  const [email, setEmail] = useState("");
  const [challenge, setChallenge] = useState<Challenge | null>(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState<{ action: "request" | "verify"; message: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(Date.now);
  const active = useRef(true);
  const pending = useRef(false);
  const retryIn = challenge ? Math.max(0, Math.ceil((challenge.resendAt - now) / 1000)) : 0;
  const expired = !!challenge && now >= challenge.expiresAt;
  const message = expired && error?.action !== "request"
    ? "Mã đã hết hạn. Vui lòng lấy mã mới." : error?.message;

  useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);
  function cancel() {
    active.current = false;
    onCancel();
  }
  useEffect(() => {
    if (!challenge) return;
    const refreshClock = () => setNow(Date.now());
    const timer = setInterval(refreshClock, 500);
    const listener = AppState.addEventListener("change", state => {
      if (state === "active") refreshClock();
    });
    return () => { clearInterval(timer); listener.remove(); };
  }, [challenge]);

  async function submit(action: "request" | "verify") {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError(null);
    try {
      if (action === "request") {
        const next = await auth.request(email);
        if (active.current) { setChallenge(next); setCode(""); setNow(Date.now()); }
      } else if (challenge) {
        const session = await auth.verify(challenge, code);
        if (active.current) onVerified(session);
      }
    } catch (err) {
      if (active.current) {
        setNow(Date.now());
        setError({ action, message: err instanceof Error ? err.message : "Có lỗi kết nối. Vui lòng thử lại." });
      }
    } finally {
      pending.current = false;
      if (active.current) setBusy(false);
    }
  }
  return <BackScreen onBack={cancel} backLabel="Hủy đăng nhập">
    <KeyboardAvoidingView style={styles.page} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.scroll}>
        <View style={styles.brand}><Text style={styles.brandText}>StudySpace</Text></View>
        <View style={styles.form}>
          <Text accessibilityRole="header" style={styles.title}>{challenge ? "Xác minh email" : "Đăng nhập"}</Text>
          <Text style={s.body}>{challenge ? challenge.email : destination}</Text>
          {challenge ? <>
            <Field label="Mã OTP (6 chữ số)" value={code} onChangeText={value => { setCode(value.replace(/\D/g, "")); setError(null); }}
              keyboardType="number-pad" autoComplete="one-time-code" maxLength={6} editable={!busy} />
            {challenge.previewCode && <Text style={s.body}>Mã thử nghiệm: {challenge.previewCode}</Text>}
          </> : <Field label="Email trường" placeholder="MSSV@student.hcmus.edu.vn" value={email}
            onChangeText={value => { setEmail(value); setError(null); }} keyboardType="email-address"
            autoComplete="email" returnKeyType="go" onSubmitEditing={() => void submit("request")} editable={!busy} />}
          {!!message && <Text accessibilityRole="alert" style={s.error}>{message}</Text>}
          {challenge ? <>
            <Action icon="verify" label="Xác minh" disabled={busy || expired || code.length !== 6} onPress={() => void submit("verify")} />
            <View style={s.pair}>
              <Action compact icon="refresh" secondary label={retryIn ? `Gửi lại (${retryIn}s)` : "Gửi lại mã"} disabled={busy || retryIn > 0}
                onPress={() => void submit("request")} />
              <Action compact icon="edit" secondary label="Đổi email" disabled={busy} onPress={() => { setChallenge(null); setCode(""); setError(null); }} />
            </View>
          </> : <Action icon="email" label="Lấy mã OTP" disabled={busy} onPress={() => void submit("request")} />}
          {authPreview && <Text style={styles.hint}>Bản thử nghiệm · Mã OTP hiển thị trong ứng dụng.</Text>}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  </BackScreen>;
}
const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: "white" },
  scroll: { flexGrow: 1 },
  brand: { paddingHorizontal: 26, paddingVertical: 23, backgroundColor: "#17203F" },
  brandText: { color: "white", fontSize: 18, fontWeight: "800" },
  form: { width: "100%", maxWidth: 480, alignSelf: "center", padding: 20, paddingTop: 26, gap: 14 },
  title: { fontSize: 29, color: "#17203F", fontWeight: "800" },
  hint: { color: "#596277", fontSize: 12, lineHeight: 18 },
});
