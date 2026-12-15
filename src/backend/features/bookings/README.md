# Booking thử nghiệm của Khoa · PA5 ngày 12–13/12

API FastAPI dùng giao dịch MongoDB để giữ hoặc xác nhận toàn bộ khoảng giờ. Mỗi phòng/giờ có đúng một khóa trong collection slots. Một giờ đã đặt, đang bảo trì hoặc đang được người khác giữ sẽ khiến toàn bộ yêu cầu giữ chỗ thất bại. Khi xác nhận, máy chủ kiểm tra người giữ, hạn 5 phút, danh sách MSSV và quyền sở hữu từng giờ trước khi chuyển tất cả sang booking.

## Chạy trên Atlas riêng

Dùng cluster thử hỗ trợ transaction và tài khoản chỉ có quyền readWrite trên database **studyspace_pa5_khoa_bookings**. Chương trình chọn cố định database này. Chỉ đặt biến môi trường cho cửa sổ backend booking. App và backend của PR #12 có thể tiếp tục chạy ở thư mục và cổng cũ.

Trong PowerShell tại src/backend, tạo môi trường và cài thư viện:

```powershell
python -m venv .venv
.\.venv\Scripts\python -m pip install -r requirements.txt
$env:KHOA_BOOKING_MONGO_URI = [Net.NetworkCredential]::new('', (Read-Host 'MongoDB URI riêng' -AsSecureString)).Password
```

Dừng các lượt thử booking trước khi reset. Lệnh dưới **xóa dữ liệu cũ trong năm collection rooms, slots, accounts, holds và bookings của database riêng**, tạo R201 với hai giờ 10–11 và 11–12, tạo năm MSSV giả và cấp lại token thử A/B. Chọn ngày tương lai trong tuần hiện tại hoặc hôm nay trước 10 giờ, theo UTC+7. Để tái hiện ngày lịch sử 12/12/2026, dùng bộ test có đồng hồ cố định ở phần sau.

```powershell
$day = Read-Host 'Ngày thử dạng YYYY-MM-DD'
.\.venv\Scripts\python -m features.bookings.seed --day $day --reset
.\.venv\Scripts\python -m uvicorn main:app --host 127.0.0.1 --port 8012
```

Mở http://127.0.0.1:8012/docs, bấm **Authorize**, dùng bearer token thử của A (99000001). Các token chỉ dùng trong môi trường riêng cho đến khi ghép phần đăng nhập của nhóm. Giữ URI và token ở máy cá nhân.

1. Gọi **POST /api/v1/bookings/hold** với `{"roomId":"R201","day":"YYYY-MM-DD","startHour":10,"endHour":12}`. Thay ngày bằng ngày đã chọn. Kết quả 201 có holdId và expiresAt. Dùng B yêu cầu lại cùng khoảng khi hold còn hạn sẽ nhận 409.
2. Dùng A gọi **POST /api/v1/bookings/confirm** trước expiresAt với `{"holdId":"<holdId vừa nhận>","participantIds":["99000001","99000002","99000003","99000004"]}`. Kết quả 201 có bookingId và trạng thái confirmed. Danh sách không hợp lệ trả 422, hold của người khác trả 404, hold hết hạn hoặc đã dùng trả 409.

## Chạy lại các ca ngày 12–13

Khởi động một MongoDB replica set riêng tại localhost. Bộ test chỉ dùng địa chỉ loopback, tạo database ngẫu nhiên cho mỗi ca tích hợp rồi dọn database đó. Không cần biến URI Atlas. Nếu dùng cổng khác 27017, đặt KHOA_LOCAL_TEST_PORT bằng cổng đang dùng.

```powershell
.\.venv\Scripts\python -m pip install -r requirements-test.txt
.\.venv\Scripts\python -m unittest -v features.bookings.test_booking
```

Đồng hồ test đặt ở 09:00 ngày 11/12/2026 (UTC+7), phòng R201 ngày 12/12. Bộ test kiểm tra hai người cùng đặt, giữ toàn bộ hoặc hoàn tác khi giờ sau bận, xác nhận trước và đúng hạn, lấy lại hold hết hạn, quyền sở hữu, danh sách MSSV, ngày/giờ và luồng HTTP.
