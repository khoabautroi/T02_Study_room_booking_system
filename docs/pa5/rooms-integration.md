# PA5 ngày 18/12 · API phòng và dữ liệu dùng chung

Phụ trách tích hợp #8. Tham chiếu #9, #10, #11 và PR #17. Bản kiểm tra dùng giờ Việt Nam UTC+7. Chọn ngày và giờ chưa qua trong tuần từ thứ Hai tới Chủ nhật cho mỗi lần thử mới.

## Cấu hình Atlas

Từ src/backend, dùng môi trường Python 3.12 của nhóm. Cấu hình riêng AUTH_MONGO_URI, AUTH_DB, AUTH_SECRET và dịch vụ gửi OTP theo [hướng dẫn đăng nhập](auth.md). Giữ kín thông tin kết nối ở backend. Tắt KHOA_BOOKING_MONGO_URI khi dùng chung. PR #17 dùng cùng một kết nối cho xác thực và booking.

Dùng tài khoản có quyền ghi và tạo index trên database thử của nhóm. Nếu biến chỉ được lưu trong tệp .env đã được Git bỏ qua, nạp chúng vào tiến trình trước khi chạy. Ví dụ PowerShell khi AUTH_DB đã được thiết lập trong phiên:

```powershell
python -m pip install -r requirements.txt
python -m features.rooms.provision --database $env:AUTH_DB
python -m uvicorn main:app --host 127.0.0.1 --port 8012
```

Lệnh provision yêu cầu tên database khớp AUTH_DB. Lệnh bổ sung sáu phòng R101, R102, R104, R201, R202 và R203 dựa trên dữ liệu mẫu ở nhánh updateUIdemo. R203 bị khóa lúc tạo. Khi chạy lại, các trường đã có, tài khoản, booking và giờ bận được giữ nguyên. Nếu một số phòng trên cùng tầng đã mang ID khác, kiểm tra danh mục trước khi chạy lại. Các index kiểm soát trùng số phòng trên mỗi tầng và trùng khóa phòng/giờ, đồng thời hỗ trợ đọc lịch cá nhân và thông báo. Mỗi giờ được ghi vào slots khi phát sinh giữ chỗ hoặc bảo trì. Lệnh seed --reset cũ chỉ dành cho môi trường riêng có thể xóa dữ liệu thử.

## Triết · Danh sách, chi tiết và giờ bận

- `GET /api/v1/rooms?day=2026-12-19` trả về Schedule[] cho RoomRepository.list. Đưa danh sách qua RoomService.search của updateUIdemo để lọc thiết bị, sức chứa và gợi ý thời lượng ngắn hơn.
- `GET /api/v1/rooms/R201?day=2026-12-19` trả về một Schedule cho RoomRepository.read. Dùng room.id khi gọi API, room.number để hiển thị. ID của phòng 201 là R201. Các mốc start, end, expiresAt trong blocks là mili giây Unix. Mỗi phần tử tương ứng một giờ, gồm giờ đầu và loại trừ giờ cuối. Lượt giữ hết hạn tự biến mất khi đọc.
- `GET /api/v1/bookings/availability?roomId=R201&day=2026-12-19` vẫn trả về danh sách busy dạng startHour và endHour theo [API booking](../../src/backend/features/bookings/README.md).

Ví dụ khi R201 trống:

```json
{"room":{"id":"R201","number":"201","floor":2,"capacity":6,"equipment":["Máy chiếu","Bảng trắng"],"locked":false},"blocks":[]}
```

## R201 · Đặt phòng và xác nhận bảo trì

Đăng nhập bằng OTP, sau đó dùng Authorization: Bearer với accessToken tương ứng. Tài khoản sinh viên phải có MSSV trong danh sách. Thay ngày mẫu và MSSV giả bằng dữ liệu thử hợp lệ khi chạy trên bản ghép.

1. Từ tài khoản sinh viên, gọi `POST /api/v1/bookings/hold` với `{"roomId":"R201","day":"2026-12-19","startHour":10,"endHour":12}`. Giữ lại holdId của phản hồi 201.
2. Trong 5 phút, gọi `POST /api/v1/bookings/confirm` với `{"holdId":"<holdId>","participantIds":["99000001","99000002","99000003","99000004"]}`. Lưu bookingId. Kiểm tra lại tìm kiếm, R201 đã bận.
3. Thủ thư gọi `GET /api/v1/admin/bookings?roomId=R201&day=2026-12-19`. Đối chiếu bookingId, ownerId, participantIds, startHour, endHour và status. Sinh viên truy cập bị từ chối 403.
4. Thủ thư gọi `POST /api/v1/admin/maintenance` với `{"roomId":"R201","day":"2026-12-19","startHour":10,"endHour":12,"reason":"Kiểm tra máy chiếu","urgent":false}`. Bản này nhận khoảng giờ tròn trong một ngày từ 07 tới 17. Phòng trống trả 201 ngay. Nếu đã có bảo trì trùng, máy chủ trả 409 và thông báo lỗi.
5. Với booking hoặc hold còn hiệu lực, phản hồi 409 có detail.affected và detail.reviewKey. Hiện cảnh báo kèm dữ liệu affected. Nếu đóng cảnh báo, dừng tại đây. Nếu thủ thư xác nhận, gửi lại chính nội dung bước 4 và thêm trường reviewKey vừa nhận. Nếu xung đột thay đổi, hiển thị lại danh sách mới để xác nhận. Thành công trả 201 với id, affectedCount và notifiedOwners.
6. Máy chủ hủy các booking bị ảnh hưởng, vô hiệu hóa hold, nhả phần giờ bên ngoài và lưu chặn giờ trong cùng giao dịch. Chủ booking đọc `GET /api/v1/bookings/maintenance-notices` để xem thông báo trong ứng dụng ngay sau khi ghi thành công. Mỗi chủ lịch nhận một thông báo cho mỗi đợt bảo trì. Đây là hộp thông báo trong ứng dụng. Việc gửi OTP dùng cấu hình email riêng.
7. Tải lại danh sách và chi tiết phòng. Hai giờ của R201 chuyển từ booking sang maintenance. Một lượt giữ mới trùng giờ trả 409. Phòng khác vẫn tìm được.

## Minh chứng kiểm thử ngày 18/12

- Commit d311bb0 dựa trên main 86dee9d. Ruff đạt, 52 bài backend đạt trên MongoDB 8 replica set cục bộ. Chạy lại từ src/backend với requirements-test.txt, đặt KHOA_LOCAL_TEST_PORT thành cổng replica set cục bộ rồi chạy `python -m pytest -q -s`. Mỗi ca dùng database tạm riêng.
- Khi ghép thử với PR #17 (a299487) trên máy, Ruff đạt và 61 bài đạt. Dùng mã RoomService.search tại b5560f0 với dữ liệu từ FastAPI, đồng hồ thử 18/12/2026 09:00, R201 ngày 19/12 từ 10 đến 12, cần bốn chỗ và máy chiếu. Trước khi đặt có R201 và R202. Sau khi đặt còn R202. Sau bảo trì vẫn còn R202.
- Mã booking cục bộ `19883e68ff574c5a85f6a4142373dba9`, mã bảo trì `6cd32f8dcdbd4f798e6eacdcfe4b4f52`. Luồng dùng OTP thu trong kiểm thử và JWT của backend. Các mã gắn với dữ liệu tạm đã kết thúc. Khi triển khai, ghi riêng URL, commit, mã booking và minh chứng của lượt thử trên Atlas và thiết bị.
