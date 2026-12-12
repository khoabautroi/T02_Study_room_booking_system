# StudySpace — chạy thử ứng dụng

Cần Python 3.12, Node.js và npm, cùng Android Emulator đã mở hoặc điện thoại có Expo Go tương thích SDK 57. Chạy hai cửa sổ PowerShell từ thư mục gốc repo.

**1. Khởi động FastAPI**

```powershell
cd src/backend
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe main.py
```

Mở http://127.0.0.1:8000/api/v1/health trên máy tính. Kết quả mong đợi là `{"status":"ok"}`.

**2. Khởi động Expo**

```powershell
cd src/frontend
npm ci
npx expo start
```

Với Android Emulator, nhấn **a**. Ứng dụng gọi máy tính qua `http://10.0.2.2:8000`. Với điện thoại thật, nối cùng Wi-Fi với máy tính, đặt `$env:EXPO_PUBLIC_API_URL="http://<IPv4-của-máy-tính>:8000"` trong cửa sổ frontend trước khi chạy Expo, rồi quét QR. Nếu điện thoại không kết nối được, mở đường dẫn health bằng trình duyệt trên điện thoại để kiểm tra mạng và quyền truy cập cổng 8000.

**Kiểm tra để review #8.** Khi API trả về trạng thái ok, màn hình hiện **Đã kết nối máy chủ**. Dừng FastAPI rồi bấm **Kiểm tra lại** để thấy thông báo lỗi. Khởi động lại FastAPI và kiểm tra lần nữa để thấy trạng thái kết nối phục hồi. Người thử ghi thiết bị và kết quả vào PR.

[Ví dụ đặt phòng R201 cho nhóm](docs/pa5/vi-du-dat-phong.md)
