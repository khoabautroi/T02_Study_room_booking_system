# PA5 · Booking API cho tìm phòng và quản trị

Tất cả đường dẫn dưới đây dùng tiền tố `/api/v1/bookings`. Xem [hướng dẫn đăng nhập](../../../../docs/pa5/auth.md) để lấy `accessToken`. Trừ truy vấn giờ bận, các lệnh đều dùng `Authorization: Bearer <accessToken>`. Máy chủ lấy MSSV và vai trò từ phiên đăng nhập.

## Triết · #10 · Tra giờ bận

Gọi `GET /api/v1/bookings/availability?roomId=R201&day=2026-12-18`. Ví dụ phản hồi 200 khi R201 đang được giữ từ 10 đến 12 giờ:

```json
{"roomId":"R201","day":"2026-12-18","busy":[
  {"startHour":10,"endHour":11,"kind":"hold"},
  {"startHour":11,"endHour":12,"kind":"hold"}
]}
```

- Mỗi phần tử là một giờ bận, theo UTC+7. Các giá trị kind gồm hold, booking và maintenance. Hold hết hạn biến mất ngay lúc hết hạn. Danh sách rỗng nghĩa là phòng chưa bị chiếm trong khung mở cửa 07–17 giờ hôm đó. Phòng chưa đăng ký trả 404.
- Loại phòng nếu có giờ thỏa `slot.startHour < endHour && startHour < slot.endHour`. Lịch 12–13 không chồng lên lịch 10–12. Đọc lại sau khi đăng nhập hoặc thay đổi lịch. Chỉ yêu cầu giữ thành công mới bảo đảm chỗ.
- Dùng ngày YYYY-MM-DD và giờ nguyên. Thay ngày mẫu bằng một ngày còn hiệu lực trong tuần hiện tại từ thứ Hai đến Chủ nhật. Dữ liệu đặt phòng lưu theo UTC.

## Giữ và xác nhận · UC-03

1. Sinh viên A đăng nhập và gọi `POST /hold` với `{"roomId":"R201","day":"2026-12-18","startHour":10,"endHour":12}`. Phản hồi 201 có `holdId` và `expiresAt` (UTC).
2. Trong vòng 5 phút, cùng sinh viên gọi `POST /confirm` với `{"holdId":"<holdId>","participantIds":["99000001","99000002","99000003","99000004"]}`. Phản hồi 201 có dạng `{"bookingId":"<id>","status":"confirmed"}`. Lưu mã này cho các lệnh sau.

## Gia Huy · #11 · Sửa và hủy

Chủ booking và quản trị viên có thể sửa hoặc hủy booking đã xác nhận trước giờ bắt đầu. Khi tích hợp màn hình quản trị, chuyển room thành roomId, date thành day, roster thành participantIds và giờ dạng 10:00 thành startHour bằng 10. Chỉ chuyển sau khi đã kiểm tra phút bằng 00. Giữ nguyên MSSV chủ booking khi quản trị sửa thay.

Gọi `PATCH /api/v1/bookings/<id>` với một hay nhiều trường cần đổi. Ví dụ đổi giờ và người thứ tư:

```json
{"startHour":11,"endHour":13,"participantIds":["99000001","99000002","99000003","99000005"]}
```

Phản hồi 200 khi lịch mới còn trống:

```json
{"bookingId":"<id>","roomId":"R201","day":"2026-12-18","startHour":11,"endHour":13,
 "participantIds":["99000001","99000002","99000003","99000005"],"ownerId":"99000001","status":"confirmed"}
```

- Có thể thay roomId hoặc day. Máy chủ kiểm tra toàn bộ lịch mới trong cùng giao dịch. Khi có xung đột, toàn bộ lịch cũ được giữ lại.
- Sau khi người dùng xác nhận hủy, gọi `DELETE /api/v1/bookings/<id>` với phần thân trống. Phản hồi 200 là `{"bookingId":"<id>","status":"cancelled"}`. Tra lại giờ bận sẽ thấy các giờ vừa được giải phóng.
- Quản trị viên gọi `GET /api/v1/bookings/notices` để đọc hộp thông báo trong ứng dụng. Khi sinh viên hủy trước giờ bắt đầu dưới 24 giờ, một thông báo lateCancellation có bookingId, roomId, start, end và createdAt được ghi cùng giao dịch. Các mốc trả về theo UTC. Hủy đúng 24 giờ đi theo luồng thông thường.
- 401 yêu cầu đăng nhập lại, 403 thiếu quyền, 404 thiếu tài nguyên hoặc hold thuộc người khác, 409 xung đột hoặc lượt đã hết hiệu lực, 422 dữ liệu sai. Đọc trường detail để hiện lỗi.

## Thử trên máy riêng

Chạy từ src/backend với Python 3.12, MongoDB replica set riêng (hoặc Atlas riêng) và hộp thư SMTP thử cục bộ có thể xem mã OTP. Database dùng chung khi triển khai lấy từ AUTH_MONGO_URI và AUTH_DB. Biến KHOA_BOOKING_MONGO_URI chỉ dành cho thử nghiệm riêng, bỏ biến này ở môi trường ghép nhóm.

Lệnh reset dưới đây thay thế dữ liệu rooms, slots, holds, bookings, booking_notices, accounts và auth_codes **chỉ trong studyspace_pa5_khoa_bookings**. Dừng các lượt thử trên database riêng trước khi chạy. Điền đúng cổng SMTP thử, ví dụ 1025.

```powershell
python -m pip install -r requirements-test.txt
$env:KHOA_BOOKING_MONGO_URI = [Net.NetworkCredential]::new('', (Read-Host 'URI MongoDB riêng' -AsSecureString)).Password
$env:AUTH_MONGO_URI = $env:KHOA_BOOKING_MONGO_URI
# Chỉ dùng ở terminal thử nghiệm riêng. Lệnh reset từ chối database ứng dụng đang chọn.
Remove-Item Env:AUTH_DB -ErrorAction SilentlyContinue
$env:EMAIL_PROVIDER = 'smtp'
$env:AUTH_SECRET = python -c "import secrets; print(secrets.token_hex(32))"
$env:SMTP_HOST = '127.0.0.1'
$env:SMTP_PORT = '1025'
$env:SMTP_FROM = 'studyspace@example.test'
$day = Read-Host 'Ngày trong tuần hiện tại, YYYY-MM-DD'
python -m features.bookings.seed --day $day --reset
if ($LASTEXITCODE -ne 0) { throw 'Dừng do reset thất bại' }
$env:AUTH_DB = 'studyspace_pa5_khoa_bookings'
python -m uvicorn main:app --host 127.0.0.1 --port 8012
```

Mở http://127.0.0.1:8012/docs. Dùng OTP của 99000001@student.hcmus.edu.vn hoặc library@hcmus.edu.vn từ hộp thư thử, sau đó bấm Authorize và nhập JWT. Bộ dữ liệu có sinh viên 99000001 đến 99000005 và phòng R201. Khi thử trên Android Emulator, đặt EXPO_PUBLIC_API_URL thành http://10.0.2.2:8012.

## Kiểm thử tự động

Với replica set ở 127.0.0.1, đặt cổng thực tế trước khi chạy. Bộ test tạo database tên ngẫu nhiên rồi tự dọn. Các ca tích hợp được bỏ qua nếu thiếu cổng. OTP thử đi qua bộ thu trong test.

```powershell
$env:KHOA_LOCAL_TEST_PORT = '27017'
python -m pytest -q features/auth features/bookings
```

## Khoa · #8 · Lịch đặt của tôi trên Android

1. Dùng API giữ và xác nhận ở trên để tạo một lượt đặt sắp tới cho 99000001. Từ src/frontend, chạy `npm ci`, đặt `$env:EXPO_PUBLIC_API_URL = 'http://10.0.2.2:8012'`, chạy `npx expo start` rồi nhấn **a**. Nếu vừa đăng nhập trong trang API, đợi hết thời gian gửi lại OTP của tài khoản.
2. Chọn **Lịch đặt của tôi** và đăng nhập cùng tài khoản. Ứng dụng gọi `GET /api/v1/bookings/mine` với JWT của sinh viên. Máy chủ trả hai danh sách `current` và `history` cho người tạo và các MSSV trong `participantIds`. Lịch đang diễn ra nằm ở `current` đến hết giờ. Trong nhóm sinh viên, chỉ người tạo được sửa hoặc hủy lịch đã xác nhận trước giờ bắt đầu.
3. Chỉnh sửa MSSV thứ tư thành 99000005, lưu và tải lại. Thử đổi sang giờ đã bị chiếm rồi xác nhận lịch ban đầu vẫn còn. Mở lại **Lịch đặt** bằng tài khoản 99000005 và kiểm tra đúng mã đặt, phòng, giờ và danh sách thành viên. Tài khoản này không được thấy nút sửa hoặc hủy. MSSV bị thay thế và sinh viên ngoài nhóm không thấy lịch này khi tải lại.
4. Hủy một lịch sắp tới và kiểm tra nó chuyển sang **Lịch sử**. Khi còn dưới 24 giờ, ứng dụng hiển thị cảnh báo lúc xác nhận. Đăng nhập thủ thư và chọn **Cập nhật thông báo** để kiểm tra mã đặt, phòng và khung giờ. Hộp thư này đọc thông báo trong ứng dụng khi mở hoặc tải lại.
