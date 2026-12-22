# StudySpace · Kiểm thử phòng cho PA5

Chạy các lệnh từ thư mục gốc repo trên Windows với PowerShell. Các lệnh `api`, `android` và `nfr01` mặc định chỉ dùng MongoDB cục bộ. Mỗi lệnh tự mở FastAPI của dự án trên 127.0.0.1 rồi dừng khi kết thúc. Không cần chạy thêm `main.py`.

## Chuẩn bị

- Dùng Python 3.12 trong môi trường ảo, Node.js 22.20 hoặc 24 và MongoDB replica set dành cho kiểm thử. Máy chủ cục bộ phải có primary ghi được tại 127.0.0.1. Chọn cổng bằng `--mongo-port`, mặc định lấy `KHOA_LOCAL_TEST_PORT` hoặc 27017.
- Hai lệnh kiểm tra công cụ bên dưới chỉ cần cài thư viện Python. Tệp `usability.csv` chỉ chứa dòng tiêu đề.

```powershell
python -m pip install -r src/backend/requirements-test.txt
python -m unittest discover -s tests/pa5_rooms -p "test_*.py"
python tests/pa5_rooms/usability.py tests/pa5_rooms/usability.csv
npm ci --prefix src/frontend
python tests/pa5_rooms/run.py --help
```

## TC-01–05 qua HTTP và mã TypeScript của ứng dụng

```powershell
python tests/pa5_rooms/run.py api --mongo-port 27017
```

Bộ kiểm thử dùng tài khoản thử, SMTP trên máy và bộ đếm giờ kiểm soát được. Không gửi OTP ra ngoài. Mốc bắt đầu là thứ Hai 07/12/2026 lúc 09:00, múi giờ Việt Nam. Ngày tìm chính là 09/12/2026. Ca chuyển tuần đưa đồng hồ sang 14/12/2026. Cần chạy Python ở chế độ bình thường để giữ các lệnh kiểm tra.

| Mã | Điều kiện và kết quả cần kiểm tra |
| --- | --- |
| TC-01 · UC-01 A | Khách tìm 10:00–12:00, thấy đúng phòng và tầng, không phát sinh giữ chỗ. |
| TC-02 | So sánh lịch trống, booking, hold còn hạn, đúng lúc hết 5 phút, bảo trì và hai khoảng liền kề. |
| TC-03 · UC-01 B | Thiếu 3 giờ thì đề xuất 09:00–11:00, giữ giờ bắt đầu. Nếu vướng ngay giờ đầu thì không gợi ý. |
| TC-04a · UC-02 A | Đối chiếu R201, thiết bị, sức chứa, lịch đặt và bảo trì. Làm mới chỉ đọc lịch. |
| TC-04b · UC-02 B | Thêm bảo trì sau lúc tìm. Kiểm tra phòng hết trống, nút đặt bị khóa và quay lại đúng tiêu chí. |
| TC-05 · FR-11, UC-03 | Kiểm tra 07:00–17:00, giờ lẻ, khoảng rỗng, giờ đã qua và chuyển tuần. Phần xác thực, tạo hold và xác nhận booking nằm ở bài HTTP. |

Kết quả gồm 25 kiểm tra trong `http-cases.json` và nhật ký `http-trace.json`. TC-04a/b là hai nhánh của cùng TC-04.

## Appium trên Android

Dùng máy ảo kiểm thử riêng (Android 15, API 35, UTC+7, Expo Go tương thích SDK 57), thiết bị đã mở khóa và StudySpace ở trạng thái khách. Cần Java, Android SDK, ADB, Appium 3 và UiAutomator2. Đặt `ANDROID_HOME` hoặc thêm `adb` vào PATH. Dùng AVD sạch, có quyền đổi giờ. Máy ảo tạm với `-read-only -no-snapshot` giúp tránh lưu thay đổi sang lần chạy sau. Nếu Expo báo lỗi bộ nhớ đệm sau khi lùi đồng hồ, hãy dùng phiên máy ảo mới với Expo Go sạch.

1. Mở Appium ở cửa sổ riêng. Lệnh thứ hai chỉ cần khi chưa có driver.

```powershell
appium driver list --installed
appium driver install uiautomator2
appium --address 127.0.0.1 --port 4723
```

2. Chạy Expo ở cửa sổ khác. Cấu hình bên dưới chỉ áp dụng trong cửa sổ kiểm thử. Địa chỉ 10.0.2.2 trỏ từ Android Emulator về máy chạy FastAPI.

```powershell
Set-Location src/frontend
$env:NODE_OPTIONS = '--dns-result-order=ipv4first'
$env:EXPO_NO_DOTENV = '1'
$env:EXPO_PUBLIC_API_URL = 'http://10.0.2.2:18735'
$env:EXPO_PUBLIC_AUTH_FIXTURE = 'off'
$env:EXPO_PUBLIC_ROOM_SCENARIO = 'off'
$env:EXPO_PUBLIC_MY_BOOKINGS_FIXTURE = 'off'
npx expo start --localhost --port 8081 --max-workers 1 --clear
```

3. Xác nhận serial và tên AVD, thay hai giá trị ví dụ bằng đúng thiết bị thử. Chạy ở gốc repo trong môi trường Python đã cài thư viện.

```powershell
adb devices
adb -s emulator-5554 emu avd name
python tests/pa5_rooms/run.py android --device emulator-5554 --avd StudySpacePA5_35 --mongo-port 27017
```

Nếu đổi cổng, truyền `--metro-port`, `--appium-port` và `--api-port` tương ứng. Giữ URL Expo khớp cổng API. Công cụ kiểm tra AVD, tạo phiên Appium, chuyển tiếp cổng Metro nếu cần, mở lại Expo Go và tạm đổi đồng hồ máy ảo. Khi kết thúc, công cụ khôi phục đồng hồ, gỡ chuyển tiếp do nó tạo và đóng phiên. Nếu bị dừng đột ngột, kiểm tra lại đồng hồ và `adb reverse --list` trên máy ảo thử.

Bốn kịch bản chính là UC-01 A/B và UC-02 A/B. Có thêm kiểm tra giao diện TC-02 và TC-05. Xem `native/results.json`, ảnh PNG và dữ liệu giao diện trong thư mục cùng lần chạy. Khi có lỗi, xem `diagnostics` nếu đã mở được phiên.

## NFR-01 · 50 người dùng đồng thời

```powershell
python tests/pa5_rooms/run.py nfr01 --mongo-port 27017
```

- Đo hai tình huống tìm 10:00–12:00 gồm đủ giờ và chỉ còn 10:00–11:00. Mỗi tình huống bỏ 10 lượt làm nóng rồi chạy 5 đợt, mỗi đợt 50 yêu cầu đồng thời từ 50 đối tượng RoomService.
- Mỗi tình huống cần 250 mẫu đúng, P95 theo thứ hạng gần nhất không quá 2.000 ms và đủ 260 HTTP 200 kể cả khởi động. Kiểm tra 50 yêu cầu đồng thời ở phía client. Đỉnh xử lý phía server được ghi riêng. Thời gian đo từ khi gọi RoomService đến khi nhận kết quả, gồm FastAPI và MongoDB, chưa bao gồm vẽ màn hình Android.
- Xem `summary.json`, `samples.csv` và các tệp riêng cho từng tình huống. Với `nfr01` và `shared`, có thể chọn `--day YYYY-MM-DD` trong tuần hiện tại khi 10:00 chưa qua. Mặc định chọn ngày mai hoặc sáng Chủ nhật. Nếu đã hết khung giờ hợp lệ, chạy lại vào tuần kế tiếp.

## Khi có quyền dùng Atlas

Chỉ dùng `--atlas` khi nhóm đã cấp phép cho đúng môi trường. Không truyền cùng `--mongo-port`. Công cụ đọc `AUTH_MONGO_URI` và `AUTH_DB=studyspace` từ `src/backend/.env`. Không ghi chuỗi kết nối vào lệnh, minh chứng hay Git.

- `api` và `android` tạo các collection riêng có tiền tố ngẫu nhiên `pa5_rooms_`. `nfr01` đọc danh mục thật cho trường hợp đủ giờ, cần 6 phòng và các phòng R101, R102, R104, R201, R202 trống. Trường hợp thiếu giờ luôn dùng collection riêng. Cần quyền tạo và xóa collection kiểm thử. Mỗi lần chạy ghi tệp kết thúc bằng `cleanup.json`. Kiểm tra `cleanupVerified` trước khi sử dụng kết quả. Nếu bị gián đoạn, đối chiếu chính xác danh sách `created` của lần đó với quản trị viên.
- `python tests/pa5_rooms/run.py shared --atlas --device emulator-5554 --avd StudySpacePA5_35` chỉ cho phép đọc danh mục và chi tiết R201 qua API. Cần khung 10:00–12:00 còn trống ở R201 và đồng hồ thực. Bài này kiểm tra thêm hủy màn đăng nhập và quay về kết quả.

## NFR-03 · Quan sát sinh viên

Xem [kịch bản và cách chấm](usability.md). Mỗi người thực hiện UC-01 và UC-03. Mỗi bài cần ít nhất 90% người hoàn thành đúng, không được trợ giúp, trong tối đa 180 giây. UC-02 là tùy chọn. Dùng tệp mới ở ngoài repo cho mỗi buổi. Lệnh đầu tạo tệp khi chưa có.

```powershell
python tests/pa5_rooms/usability.py ../observations.csv --record --report
python tests/pa5_rooms/usability.py ../observations.csv --report
```

Đọc trạng thái trong báo cáo `.csv.PA5.txt`. Tách dữ liệu chạy thử và mô phỏng khỏi quan sát thật. Các bài kiểm tra tự động chỉ xác minh công cụ chấm.

## Lưu minh chứng

Mỗi lần chạy `run.py` tạo thư mục riêng dưới `tests/pa5_rooms/results/` hoặc `--output-root`. Xem `run.json` để đối chiếu chế độ, nguồn dữ liệu, thời gian, phiên bản Git nếu có và trạng thái. Chỉ dùng lần chạy có trạng thái PASS làm bằng chứng đạt. Lệnh trả mã khác 0 khi lỗi hoặc không đạt. Không trộn số đo cục bộ với Atlas. Không commit tệp cấu hình cá nhân, dữ liệu quan sát, ảnh, XML hay log của từng lượt chạy.
