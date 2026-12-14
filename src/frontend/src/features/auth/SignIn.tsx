import { useEffect, useState } from "react";
import { Button, Modal, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";

export type Session = {
  accessToken: string;
  user: {id: string; role: "student" | "admin"};
};

export type Destination = {screen: "Home" | "My Bookings" | "Admin"} |
  {screen: "Booking"; roomId: string; day: string; startHour: number; endHour: number};

export function authHeaders(session: Session) {
  return {Authorization: "Bearer " + session.accessToken};
}

type Props = {
  apiUrl: string;
  pending: Destination;
  onCancel: () => void;
  onSuccess: (session: Session, target: Destination) => void;
};

export function SignIn({apiUrl, pending, onCancel, onSuccess}: Props) {
  const [address, setAddress] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [seconds, setSeconds] = useState(0);
  const email = address.trim().toLowerCase();
  const valid = /^[a-z0-9][a-z0-9._+-]{0,63}@[a-z0-9.-]+\.edu\.vn$/.test(email);
  useEffect(() => {
    if (seconds <= 0) return;
    const timer = setTimeout(() => setSeconds(s => s - 1), 1000);
    return () => clearTimeout(timer);
  }, [seconds]);

  async function submit(verify: boolean) {
    if (busy) return;
    setBusy(true);
    setError("");
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 20000);
    try {
      const path = verify ? "verify-otp" : "request-otp";
      const response = await fetch(apiUrl.replace(/\/$/, "") + "/api/v1/auth/" + path, {
        method: "POST", headers: {"Content-Type": "application/json"},
        body: JSON.stringify(verify ? {email, code} : {email}), signal: controller.signal,
      });
      if (response.status === 429) {
        setSent(true);
        setSeconds(Number(response.headers.get("Retry-After")) || 60);
        setError("Hãy dùng mã đã nhận hoặc chờ để gửi lại.");
      } else if (!response.ok) {
        setError(response.status === 401 ? "Mã sai, đã dùng hoặc hết hạn." :
          response.status === 422 ? "Kiểm tra địa chỉ email trường và mã OTP." :
          "Dịch vụ đăng nhập chưa sẵn sàng. Vui lòng thử lại.");
      } else if (!verify) {
        setCode("");
        setSent(true);
        setSeconds(60);
      } else {
        const session: Session = await response.json();
        onSuccess(session, session.user.role === "admin" ? {screen: "Admin"} : pending);
      }
    } catch {
      setError("Không thể kết nối máy chủ. Vui lòng thử lại.");
    } finally {
      clearTimeout(timeout);
      setBusy(false);
    }
  }

  return <Modal visible onRequestClose={() => { if (!busy) onCancel(); }}>
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.panel}>
      <Text style={styles.title}>Đăng nhập StudySpace</Text>
      <Text>Email trường</Text>
      <TextInput accessibilityLabel="Email trường" style={styles.input} value={address}
        editable={!sent && !busy} onChangeText={setAddress} keyboardType="email-address"
        autoCapitalize="none" autoCorrect={false} maxLength={254} />
      {!valid && address.length > 0 && <Text style={styles.error}>Nhập email trường hợp lệ.</Text>}
      {sent && <View style={{gap: 10}}>
        <Text>Nếu tài khoản đã được cấp, hãy nhập 6 số trong email. Mã có hiệu lực 5 phút.</Text>
        <TextInput accessibilityLabel="Mã OTP" style={styles.input} keyboardType="number-pad"
          maxLength={6} autoComplete="one-time-code" value={code} editable={!busy}
          onChangeText={value => setCode(value.replace(/[^0-9]/g, "").slice(0, 6))} />
        <Button title="Xác minh" disabled={busy || code.length !== 6} onPress={() => submit(true)} />
      </View>}
      {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
      {busy && <Text>Đang xử lý…</Text>}
      <Button title={seconds ? "Gửi lại sau " + seconds + " giây" : sent ? "Gửi lại mã" : "Gửi OTP"}
        disabled={busy || !valid || seconds > 0} onPress={() => submit(false)} />
      <Button title="Hủy" disabled={busy} onPress={onCancel} />
    </ScrollView>
  </Modal>;
}

const styles = StyleSheet.create({
  panel: {flexGrow: 1, justifyContent: "center", padding: 24, gap: 14, backgroundColor: "white"},
  title: {fontSize: 24, fontWeight: "600", color: "#142c4b"},
  input: {borderWidth: 1, borderColor: "#536681", padding: 12, borderRadius: 8, fontSize: 17},
  error: {color: "#9b1821"},
});
