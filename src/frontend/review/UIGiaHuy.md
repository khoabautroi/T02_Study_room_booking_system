# UIGiaHuy – Frontend review

Base: `updateUIdemo`, commit `b5560f08d52f0be55b011d5c591b76db815607c6`.

Only changes under `src/frontend`. Use the existing Expo SDK and mock data. No backend, database, email/push delivery, JWT or real authorization changes.

## Run (PowerShell)

```powershell
cd src/frontend
npm ci
$env:EXPO_PUBLIC_AUTH_FIXTURE = "data"
$env:EXPO_PUBLIC_MY_BOOKINGS_FIXTURE = "data"
npm test
npx tsc --noEmit
npx expo start --clear
```

## Manual acceptance on Expo Go (not yet performed on a physical device)

| Area | Steps and expected result |
| --- | --- |
| OTP | Enter an invalid email; get an inline error and disabled request button. Enter `24120001@student.hcmus.edu.vn` or `thuthu@hcmus.edu.vn`; request the displayed mock OTP. |
| Student search | Select date, time, open filters, search. Date selection is compact; filters collapse after searching. Open a room: daily schedule uses distinct labeled states. |
| Student bookings | Create a future booking; ID is visible on the booking card. Check current/history tabs. |
| Notifications | Open a new notice; unread badge decreases, filter by read/unread, mark all as read. Open a linked booking owned by the signed-in student; a cancelled booking opens from history. A group member must not get a link into someone else's booking. |
| Profile | Verify account information and logout; no placeholder actions. |
| Admin rooms | Sign in as librarian; inspect active, locked, currently maintained and upcoming maintenance states using filters and room cards. |
| Admin maintenance | Use calendar and time selectors. Invalid/reversed intervals or missing reason show inline errors. Create a free interval; inspect the preview. Repeat with a future booking; inspect the booking/hold/owner counts and timing before confirming. |
| Admin bookings | Check the date filter label is “Ngày sử dụng phòng”; verify search, edit and cancel flows still work. |
| Cross-role | Create a student booking, sign out, sign in as librarian and schedule overlapping maintenance. Sign back into the same student without reloading the app: check cancellation/history and notice. |

Fixture data and read status are in memory and reset when the app fully reloads. Devices do not share data. Real delivery, authorization and persistence must be tested separately after backend integration. A free interval and dates depend on the current library time (UTC+7).

Automated verification: 41 passing tests; TypeScript type-check passed; Android Expo export passed. Physical-device/manual UI checklist is pending.

## Visual update (v2)

Client/guest and student screens: consistent blue/slate palette, compact search header, room results with equipment, clearer cards and schedule statuses, OTP form and focus states, booking summary and confirmation, profile, notifications and tab bar. Shared controls also keep admin styling consistent. No dependency, business rule, backend or database changes in the visual update.

Manual UI checks on Expo Go: use a narrow phone and a larger phone; confirm all search controls remain reachable, room equipment and status labels wrap correctly, OTP entry is visible when keyboard opens, checkout fields and confirmation remain reachable, booking IDs/statuses and notification read state are clear, and bottom navigation remains visible.

Verified for v2: TypeScript and 41/41 automated tests; Expo Android export successful. React Native Web smoke test at 360×640 and 412×915 rendered search, OTP verification, booking list, empty notifications and profile using fixtures. On 360×640 the additional room → OTP → checkout → confirmation → notification journey passed. Physical Expo Go, keyboard, and the remaining acceptance checks are pending.
