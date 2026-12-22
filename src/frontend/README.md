# StudySpace · Frontend

Ứng dụng React Native, Expo và TypeScript. Expo mở `expo/AppEntry.js`, đăng ký `App.tsx` rồi hiển thị tab Khám phá cho khách. Bản duyệt gồm tìm phòng, lịch theo ngày, OTP theo vai trò, giữ chỗ, đặt phòng nhóm và My Bookings. Mặc định ứng dụng gọi API thật.

## Chạy với API thật

Chạy backend từ cùng phiên bản mã nguồn. Xem [hướng dẫn kết nối](../../README.md).
Trong src/frontend, chạy `npm ci`, bỏ các biến `EXPO_PUBLIC_ROOM_SCENARIO`, `EXPO_PUBLIC_AUTH_FIXTURE` và `EXPO_PUBLIC_MY_BOOKINGS_FIXTURE` khỏi môi trường và các file .env. Đặt `EXPO_PUBLIC_API_URL` bằng địa chỉ backend mà thiết bị truy cập được, không kèm /api/v1. Chạy `npx expo start --clear`. Không đưa khóa backend vào ứng dụng.

- Hồ sơ cho phép thử lại kết nối. Mở Lịch đặt khi chưa đăng nhập, xác minh OTP và kiểm tra lịch cá nhân. Xem, sửa và hủy lịch dùng API với JWT. Chỉ thử sửa, hủy trên dữ liệu kiểm thử.
- Thủ thư xem thông báo hủy sát giờ từ máy chủ. Tìm phòng, giữ chỗ, xác nhận, quản lý phòng và bảo trì dùng chung backend. Dùng tài khoản thủ thư để mở phòng và chọn ngày quản lý lịch. Xem danh sách bị ảnh hưởng trước khi xác nhận bảo trì. Sinh viên mở lại Thông báo để tải thông báo bảo trì. Dùng cơ sở dữ liệu thử nghiệm có hỗ trợ transaction và đã có phòng. Trên điện thoại đặt EXPO_PUBLIC_API_URL=http://<IP-LAN-máy-chạy-backend>:8000 trong src/frontend/.env, dùng cùng mạng riêng. Android Emulator mặc định dùng 10.0.2.2.

## Kiểm tra tìm phòng và chi tiết

Chạy `python main.py` ở `src/backend` sau khi kích hoạt môi trường Python. Máy chủ nạp `.env` trong cùng thư mục. Trong `src/frontend`, chạy `npx expo start -c --tunnel` để mở ứng dụng bằng Expo Go. Tunnel của Expo chỉ phục vụ ứng dụng. Điện thoại vẫn phải truy cập được địa chỉ FastAPI đã cấu hình. Khi Metro thiếu bộ nhớ, đặt `METRO_MAX_WORKERS=1` trong `src/frontend/.env`.

- Chạy `npm run test:rooms` để kiểm tra tìm phòng, chi tiết và khoảng giờ qua OTP. Chạy `npm test` để kiểm tra cả luồng giữ chỗ.
- Khách đọc `GET /api/v1/rooms?day=YYYY-MM-DD` và `GET /api/v1/rooms/{id}?day=YYYY-MM-DD`. Khi quay về kết quả, ứng dụng tải lại lịch theo bộ lọc đã chọn. Nếu máy chủ trả sai mã, tầng, số phòng hoặc lịch không hợp lệ, hãy thử lại hoặc tìm lại phòng.
- Muốn thử riêng giao diện với dữ liệu mẫu, đặt `EXPO_PUBLIC_ROOM_SCENARIO=data` trong bản phát triển. Các tình huống khác gồm `search-error`, `detail-error`, `conflict` và `hold-conflict`. Phòng mẫu chỉ xem được khi đang dùng xác thực thật. Dùng chế độ mẫu bên dưới để thử cả bước đặt phòng.

## Chạy bản mẫu

```powershell
npm install
$env:EXPO_PUBLIC_AUTH_FIXTURE = "data"
npm start
```

Quét mã QR bằng Expo Go tương thích với SDK 57 trên điện thoại cùng mạng hoặc nhấn `a` khi đã mở máy ảo Android.

## Duyệt Phase 7 · Hồi quy frontend

Chạy `npm.cmd test` để kiểm tra toàn bộ nghiệp vụ frontend. Báo cáo có hướng dẫn thử ba vai trò trên cùng một phiên, ảnh hai kích thước, cách chạy lại kịch bản giao diện và đối chiếu FR-01–26, TC-01–20. [Bàn giao Phase 7](review/phase-7/README.md)

## Duyệt Phase 6 · Quản lý lịch đặt và thông báo

1. Bật `EXPO_PUBLIC_AUTH_FIXTURE=data` và `EXPO_PUBLIC_MY_BOOKINGS_FIXTURE=data` rồi khởi động Expo. Đăng nhập bằng `thuthu@hcmus.edu.vn` → **Quản lý lịch đặt**.
2. Tìm theo mã lịch, số phòng, MSSV người tạo hoặc thành viên. Lọc thêm theo ngày sử dụng phòng (YYYY-MM-DD, UTC+7) và trạng thái. **Xóa bộ lọc** đưa về toàn bộ danh sách.
3. Mở lịch **Đã xác nhận**, thử lưu giờ trùng rồi sửa sang giờ trống. Xác nhận hủy sẽ nhả chỗ và cập nhật **Lịch sử** của người tạo. Với lịch đang diễn ra, thủ thư có thể cập nhật thành viên hoặc giờ kết thúc còn ở tương lai, giữ nguyên giờ bắt đầu. Lịch đã kết thúc hoặc đã hủy chỉ xem được.
4. Để thử thông báo từ đầu, dùng `24120001@student.hcmus.edu.vn` tạo lịch có thành viên `24120002`. Đăng nhập lần lượt bằng tài khoản chủ lịch và thành viên để xem **Thông báo** trong cùng phiên. Xác nhận và hủy ghi một lần cho mỗi người trong nhóm. Thông báo bảo trì chỉ đến chủ booking bị ảnh hưởng. Hủy sát giờ do sinh viên thực hiện vẫn xuất hiện ở bảng điều hành thủ thư.

Frontend dùng mốc nhắc mẫu **30 phút trước giờ bắt đầu**. App kiểm tra trong lúc đang mở và khi trở lại từ nền, theo ngày giờ và danh sách thành viên mới nhất. Thông báo hiển thị thời điểm ghi nhận cục bộ. Mã OTP hiển thị trong bước xác minh và chỉ dùng một lần. Gửi email/push, trạng thái xếp hàng hoặc đã giao, lưu bền vững và lập lịch nhắc khi app đóng cần backend, dịch vụ email/Firebase và bộ lập lịch.

Đổi `EXPO_PUBLIC_MY_BOOKINGS_FIXTURE` thành `error` để thử tải lại danh sách hoặc `cancel-error` để thử xác nhận hủy lỗi rồi thử lại. Khởi động lại Expo sau khi đổi biến. [Ảnh bộ lọc](review/phase-6/filters.png) · [Chi tiết sau hủy](review/phase-6/cancelled.png) · [Thông báo của thành viên](review/phase-6/notifications.png)

## Duyệt Phase 5 · Phòng và bảo trì

1. Bật `EXPO_PUBLIC_AUTH_FIXTURE=data`, `EXPO_PUBLIC_MY_BOOKINGS_FIXTURE=data` và chạy Expo. Bấm **Đăng nhập**, dùng `thuthu@hcmus.edu.vn` và nhập mã OTP hiển thị trong app.
2. Trong **Bảng điều hành thư viện**, thử tìm số phòng, lọc tầng hoặc trạng thái. Thêm phòng ở tầng 2, mở chi tiết để sửa, khóa/mở hoặc xác nhận xóa. Có thể dùng cùng số phòng ở hai tầng. Khóa hoặc xóa phòng còn booking hay lượt giữ chỗ có hiệu lực sẽ hiện mã liên quan.
3. Để thử xung đột ở bất kỳ thời điểm nào còn khung trống trong tuần, đăng nhập sinh viên `24120001@student.hcmus.edu.vn`, đặt một phòng rồi ghi lại phòng, tầng, ngày và giờ trên biên nhận. Đăng xuất và đăng nhập lại bằng tài khoản thủ thư trong cùng phiên app.
4. Mở đúng phòng → **Lập lịch bảo trì** → nhập khoảng thời gian trùng booking và lý do → **Kiểm tra xung đột**. Quay lại để sửa hoặc đóng mà chưa ghi dữ liệu. Bấm **Xác nhận đóng phòng** để lưu. Các lịch đã lưu xuất hiện trong chi tiết phòng và có thể mở lại để sửa.
5. Đăng nhập lại bằng tài khoản sinh viên đã đặt phòng. Kiểm tra booking ở **Lịch sử** và xem phòng, tầng, thời gian cùng lý do trong **Thông báo**. Khoảng liền kề vẫn có thể đặt nếu còn trống.

Các số đếm phản ánh danh mục toàn thư viện. **Hoạt động** đếm phòng đang mở khóa, **Đang bảo trì** đếm phòng có khoảng bảo trì tại thời điểm hiện tại. Bản duyệt ghi thông báo vào bộ nhớ ngay sau khi lưu, kể cả khi lập bảo trì có kế hoạch sát giờ. Dữ liệu chỉ chia sẻ giữa các vai trò trong cùng phiên app.

## Duyệt đặt phòng nhóm bằng fixture

1. Từ **Khám phá**, chọn một khung giờ tương lai trong tuần, tìm phòng và mở một kết quả còn trống.
2. Bấm **Tiếp tục đặt phòng**, nhập `24120001@student.hcmus.edu.vn` rồi xác minh mã 6 số hiển thị trên màn hình. Chỉ sau bước xác minh, app mới kiểm tra lại toàn bộ khoảng giờ và bắt đầu giữ chỗ mẫu trong 5 phút.
3. Form điền sẵn MSSV người tạo. Nhập thêm `24120002`, `24120003`, `24120004` rồi bấm **Xác nhận đặt phòng**. Biên nhận hiển thị mã, phòng, thời gian và danh sách nhóm. Bấm **Xem lịch đặt của tôi** để mở booking vừa tạo.
4. Để thử nhả chỗ, bấm **Hủy và nhả chỗ** trước khi xác nhận hoặc để hết 5 phút. App quay lại chi tiết phòng và đọc lại lịch. Để thử trường hợp có người đặt giữa lúc xem phòng và lúc giữ chỗ, đặt `EXPO_PUBLIC_ROOM_SCENARIO=hold-conflict` rồi khởi động lại Expo.

Đặt `EXPO_PUBLIC_MY_BOOKINGS_FIXTURE=empty` nếu muốn bắt đầu với danh sách booking cá nhân trống. Việc kiểm tra trùng giờ, giữ chỗ, xác nhận và nhả chỗ diễn ra trong bộ nhớ của một phiên ứng dụng. Các thiết bị chạy thử có dữ liệu độc lập.

[Ảnh form nhóm](review/phase-3/form.png) · [Ảnh biên nhận](review/phase-3/receipt.png)

## Duyệt Phase 4 · Lịch đặt của tôi

1. Bật `EXPO_PUBLIC_AUTH_FIXTURE=data` và `EXPO_PUBLIC_MY_BOOKINGS_FIXTURE=empty` rồi chạy Expo. Đặt một phòng còn trống bằng tài khoản `24120001@student.hcmus.edu.vn`. Mở **Xem lịch đặt của tôi** từ biên nhận.
2. Mở booking để xem mã, tầng, phòng, ngày giờ, người tạo và danh sách MSSV. Bấm **Sửa lịch đặt** để thay đổi ngày, giờ hoặc thành viên. Ví dụ, phòng 201 có bảo trì mỗi ngày từ 11:00 đến 13:00. Sửa sang khoảng giao nhau trong một ngày sắp tới sẽ hiện lý do. Trở lại chi tiết để kiểm tra giờ đã lưu.
3. Bấm **Hủy lịch đặt** rồi **Giữ lịch đặt** để kiểm tra booking còn hiệu lực. Mở lại và bấm **Xác nhận hủy**. Booking chuyển sang **Lịch sử**. Mở **Khám phá** và tìm lại toàn bộ khung giờ vừa nhả.
4. Với một booking bắt đầu trong dưới 24 giờ, xác nhận hủy rồi đăng xuất. Đăng nhập `thuthu@hcmus.edu.vn` trong cùng phiên app để xem thông báo mẫu gồm mã booking, phòng, thời gian và MSSV người tạo. Hủy khi còn đúng 24 giờ hoặc lâu hơn xử lý theo nhánh thông thường.

Để thử lỗi, đặt `EXPO_PUBLIC_MY_BOOKINGS_FIXTURE` thành `error` (lần tải danh sách đầu lỗi) hoặc `cancel-error` (lần xác nhận hủy đầu lỗi) và khởi động lại Expo. Cả hai chế độ đều có sẵn booking mẫu. Toàn bộ dữ liệu và thông báo của bản duyệt nằm trong bộ nhớ, tải lại app sẽ đặt lại phiên.

## Duyệt Phase 2 · Tìm phòng và chi tiết

1. Mở Khám phá, chọn ngày trong tuần hiện tại theo giờ thư viện (UTC+7), giờ bắt đầu và kết thúc. Bấm **Tìm phòng**.
2. Mở **Bộ lọc** để chọn thiết bị và sức chứa tối thiểu. Phòng kết quả phải có đủ thiết bị đã chọn. Bấm một kết quả để xem toàn bộ lịch ngày đó.
3. Ví dụ: chọn một ngày còn hiệu lực, 09:00–12:00, máy chiếu + bảng trắng, tối thiểu 6 chỗ. Phòng 201 bảo trì 11:00–13:00. Nếu không có booking mẫu khác chồng lên, app gợi ý 09:00–11:00. Khi muốn tái hiện đúng ví dụ, bật `EXPO_PUBLIC_MY_BOOKINGS_FIXTURE=empty` trước khi chạy Expo. Phòng 203 có cùng thiết bị nhưng bị khóa.
4. Trong chi tiết, dùng **Làm mới lịch**, **Về kết quả**, hoặc **Tiếp tục đặt phòng** để thử OTP với chính khoảng giờ đang hiển thị. Phòng chỉ được đọc khi tìm, mở hoặc làm mới.

Để thử lỗi, đặt `EXPO_PUBLIC_ROOM_SCENARIO` thành `search-error` (lần tìm đầu lỗi), `detail-error` (lần mở chi tiết đầu lỗi) hoặc `conflict` (lịch vừa bị người khác đặt khi mở chi tiết). Khởi động lại Expo sau khi đổi biến. Giá trị mặc định là lịch mẫu bình thường, dùng được cả khi không bật OTP. Chủ nhật sau giờ đóng cửa có thể hết khung hợp lệ cho đến khi tuần mới bắt đầu.

[Ảnh tìm phòng](review/phase-2/search.png) · [Ảnh chi tiết và lịch](review/phase-2/details.png)

## Duyệt đăng nhập

- Sinh viên dùng `24120001@student.hcmus.edu.vn`. Mở Lịch đặt, nhập email rồi nhập sáu chữ số hiển thị ở bước xác minh. Đăng nhập riêng từ Khám phá sẽ đưa sinh viên về Home.
- Để thử phục hồi lựa chọn, chọn ngày và giờ ở Khám phá, tìm phòng, mở kết quả rồi bấm Tiếp tục đặt phòng. Hủy đăng nhập sẽ mở lại lựa chọn đó. Xác minh thành công sẽ mở form nhóm đúng phòng, ngày và giờ nếu khoảng đó còn trống. Khi đăng nhập độc lập từ Hồ sơ, xác minh thành công mở Khám phá và hủy mở lại Hồ sơ.
- Thủ thư mẫu dùng `thuthu@hcmus.edu.vn`. Sau OTP sẽ vào Bảng điều hành thư viện. Sinh viên đăng xuất qua Hồ sơ, thủ thư đăng xuất ngay tại bảng điều hành.
- Đổi `EXPO_PUBLIC_AUTH_FIXTURE` thành `send-error` và khởi động lại Expo để lần gửi đầu tiên báo lỗi. Bấm Lấy mã OTP lần nữa để thử lại. Mã mới có hiệu lực 5 phút trong fixture, gửi lại được sau 60 giây và mỗi mã dùng một lần.
- Cấu hình cũ `EXPO_PUBLIC_MY_BOOKINGS_FIXTURE=data|empty|error` vẫn bật được bản duyệt. Bỏ cả hai biến để kiểm tra API thật. Fixture chỉ dùng ở chế độ phát triển. Phiên mẫu và booking mẫu nằm trong bộ nhớ, tải lại app sẽ đặt lại dữ liệu. OTP email thật, phiên server, thu hồi phiên và kiểm tra quyền trên server cần API xác thực.

## Kiểm thử

Dùng Node.js 22.20 (phiên bản đã kiểm tra) để chạy:

```powershell
npm run test:auth
npm run test:rooms
npm run test:checkout
npm run test:bookings
npm run test:admin
npm run test:admin-bookings
npx tsc --noEmit
```

[Kiểm kê bảy màn hình](review/UI-inventory.md) · [Ảnh duyệt Phase 1](review/phase-1)

## Cấu trúc

```text
App.tsx
src/
├── features/
│   ├── auth/       # màn OTP, service và nguồn dữ liệu thử nghiệm
│   ├── rooms/      # gồm availability
│   ├── bookings/   # gồm cancellation và notifications
│   └── admin/
└── shared/         # điều hướng theo phiên và đích sau OTP
```

Chi tiết screen, hook, API và luồng nghiệp vụ nằm trong `../../SYSTEM_BLUEPRINT.md`. Owner của feature tự tạo file cần thiết khi bắt đầu task.
