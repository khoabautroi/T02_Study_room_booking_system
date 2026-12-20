import { useEffect, useState } from "react";
import { Button, ScrollView, Text } from "react-native";
import { authHeaders, type Session } from "../auth/SignIn";

type Notice = { bookingId: string; roomId: string; start: string; end: string };

function describe(notice: Notice) {
  const local = (value: string) => new Date(Date.parse(value) + 7 * 3600000).toISOString();
  const start = local(notice.start);
  const day = start.slice(0, 10).split("-").reverse().join("/");
  return notice.roomId + " · " + day + " · " + start.slice(11, 16) + "–" + local(notice.end).slice(11, 16);
}

export function CancellationInbox({ apiUrl, session, onExpired }: {
  apiUrl: string; session: Session; onExpired: () => void;
}) {
  const [items, setItems] = useState<Notice[]>([]);
  const [message, setMessage] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);
    async function refresh() {
      setMessage("Đang tải thông báo…");
      try {
        const response = await fetch(apiUrl.replace(/\/$/, "") + "/api/v1/bookings/notices", {
          headers: authHeaders(session), signal: controller.signal,
        });
        if (!active) return;
        if (response.status === 401) return onExpired();
        if (!response.ok) throw new Error();
        const notices: Notice[] = await response.json();
        if (active) {
          setItems(notices);
          setMessage(notices.length ? "" : "Chưa có lượt hủy sát giờ.");
        }
      } catch {
        if (active) setMessage("Chưa tải được thông báo.");
      } finally {
        clearTimeout(timeout);
      }
    }
    void refresh();
    return () => {
      active = false;
      controller.abort();
      clearTimeout(timeout);
    };
  }, [apiUrl, session, onExpired, attempt]);

  return <>
    <Text style={{fontWeight: "600"}}>Sinh viên hủy trước giờ đặt dưới 24 giờ</Text>
    {!!message && <Text accessibilityLiveRegion="polite">{message}</Text>}
    <ScrollView style={{maxHeight: 180}}>
      {items.map(item => <Text selectable key={item.bookingId} style={{marginBottom: 10}}>
        {describe(item)}{"\n"}Mã đặt phòng: {item.bookingId}
      </Text>)}
    </ScrollView>
    <Button title="Cập nhật thông báo" onPress={() => setAttempt(value => value + 1)} />
  </>;
}
