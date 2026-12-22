# StudySpace · Hồi quy frontend Phase 7

**35/35 test nghiệp vụ đạt.** Cùng một bundle giao diện đã chạy hết hành trình khách → sinh viên → thủ thư → sinh viên trên hai kích thước 360×640 và 412×915. Dữ liệu, phiên, OTP, giữ chỗ và thông báo dùng fixture trong bộ nhớ. TypeScript kiểm tra thành công. Metro phục vụ bundle JavaScript cho Android qua Expo AppEntry với HTTP 200, 4.376.749 byte.

| Ảnh duyệt | Khám phá | Lịch đặt của tôi | Bảng điều hành thư viện |
|---|---|---|---|
| 360×640 | [Khách](home-360.png) | [Sinh viên](bookings-360.png) | [Thủ thư](admin-360.png) |
| 412×915 | [Khách](home-412.png) | [Sinh viên](bookings-412.png) | [Thủ thư](admin-412.png) |

## Mở app và tự thử trong cùng một phiên

Trong thư mục `src/frontend`, dùng Node 22.20 và chạy `npm.cmd ci` nếu chưa có dependency.

```powershell
$env:EXPO_PUBLIC_AUTH_FIXTURE = 'data'
$env:EXPO_PUBLIC_MY_BOOKINGS_FIXTURE = 'data'
npm.cmd start
```

1. Mở mã QR bằng Expo Go tương thích SDK 57. Từ **Khám phá**, chọn ngày và giờ còn ở tương lai trong tuần của thư viện, bật **Bảng trắng** và mở một phòng còn trống.
2. Bấm **Tiếp tục đặt phòng**. Dùng `24120001@student.hcmus.edu.vn` và mã sáu số hiển thị trong app. Kiểm tra phòng, ngày, giờ và đồng hồ giữ chỗ. Nhập thêm `24120002`, `24120003`, `24120004`, xác nhận và ghi lại mã trên biên nhận.
3. Bấm **Xem lịch đặt của tôi**, mở đúng dòng vừa tạo, kiểm tra người tạo và danh sách MSSV. Bấm hủy rồi **Giữ lịch đặt**. Vào **Hồ sơ → Đăng xuất**.
4. Đăng nhập `thuthu@hcmus.edu.vn`. Tại **Quản lý lịch đặt**, tìm mã vừa ghi, mở lịch và xác nhận hủy. Trở về **Bảng điều hành thư viện** rồi đăng xuất.
5. Bấm **Lịch đặt** khi đang là khách, đăng nhập lại tài khoản chủ lịch và mở **Lịch sử**. Kiểm tra mã vừa hủy, sự kiện trong **Thông báo** và khung giờ đã nhả trong **Khám phá**. Tải lại toàn bộ ứng dụng sẽ khởi tạo lại fixture.

## Đối chiếu chức năng

“UI” dưới đây là thao tác trên component thật qua React Native Web trong Chrome. “Test” là test tự động trên service, repository và reducer điều hướng. Cả hai dùng fixture. [Kịch bản UI](journey.cjs)

| Nghiệp vụ / màn hình | FR | Đạt trong frontend | Phần cần hệ thống thật |
|---|---|---|---|
| Email trường, OTP và vai trò · Authentication | 01–03 | UI và test xác minh, hủy, đăng xuất, khôi phục đúng đích và kiểm tra quyền. Test kiểm tra gửi lại, lỗi gửi, hết hạn và dùng lại mã. | Gửi email, phiên và quyền do server xác thực |
| Tìm phòng công khai · Home & Search | 04–06, 08, 25–26 | UI tìm/lọc/rỗng. Test xét toàn khoảng, gợi ý giữ giờ bắt đầu, đủ mọi thiết bị và sức chứa tối thiểu. | API phòng trống và trạng thái dùng chung |
| Đọc lại lịch · Room Details | 07 | UI mở đúng phòng, gặp lỗi, thử lại, quay về bộ lọc. Test phát hiện phòng vừa bị chiếm khi đọc lại. | Lịch mới nhất từ máy chủ |
| Giữ chỗ, thành viên và biên nhận · Booking Form & Confirmation | 09–14 | UI giữ đúng đích sau OTP, báo MSSV trùng, hết hold, đặt lại, xác nhận. Test bao phủ giờ biên, xung đột và chỉ ghi một booking cho mỗi hold. | Hold nguyên tử, đồng hồ server và tranh chấp giữa thiết bị |
| Xem lịch, sửa, hủy · My Bookings | 15–18 | UI mở đúng chủ lịch, cuộn lịch sử, đóng xác nhận hủy. Test sửa lỗi giữ nguyên lịch, nhả slot khi hủy và phân biệt mốc 24 giờ. | Lưu bền vững và phân quyền khi ghi trên server |
| Phòng, bảo trì và người nhận · Admin Dashboard & Maintenance | 19–21, 24 | Test thêm/sửa/khóa/xóa và kiểm tra xung đột. UI đóng phòng trùng booking, chủ lịch thấy đúng phòng, tầng và khoảng bảo trì. | Đồng bộ giữa thiết bị, giao cảnh báo |
| Quản trị lịch · Admin Booking Management | 22 | UI thủ thư tìm, mở, hủy, quay lại bộ lọc. Test kết hợp các bộ lọc, sửa lịch đang diễn ra, từ chối ghi dữ liệu cũ. | API quản trị có kiểm tra quyền |
| Xác nhận, hủy và nhắc lịch · Thông báo | 23 | UI thấy ba sự kiện cho đúng booking. Test kiểm tra số lần ghi và người nhận khi đổi nhóm, giờ hoặc hủy. | Email/push Firebase, hàng đợi, trạng thái giao và nhắc khi app đóng |

## Biến thể kiểm thử

Thư mục PA trong checkout có PDF PA1. Markdown cung cấp ánh xạ **nhóm** TC theo màn hình. Bảng giữ các nhóm đó và liệt kê biến thể thực sự đã chạy. Đối chiếu từng bước và tên ca gốc PA4 còn chờ bản PA4.

| TC theo nhóm của Markdown | Biến thể đạt trong lần chạy này | Bằng chứng / giới hạn |
|---|---|---|
| TC-01–03 | Khách tìm cả khoảng; phòng bận một phần; kết quả chính xác được ưu tiên; gợi ý ngắn hơn cùng giờ bắt đầu; rỗng; lọc đủ hai thiết bị và sức chứa. | UI và [test phòng](../../src/features/rooms/roomService.test.mjs). AC-23/24 có test bộ lọc riêng. |
| TC-03–04 | Mở đúng phòng/giờ, lịch mới có xung đột, lịch vừa lỗi rồi thử lại, Continue bị khóa khi chưa đọc được lịch. Back giữ tiêu chí. | UI và test phòng. |
| TC-05 | 16–17 giờ hợp lệ; kết thúc 18 giờ, giờ lẻ, giờ đã qua, khoảng đảo và ngày ngoài tuần bị từ chối. Đổi tuần vẫn còn lịch sử. | Test phòng và [test lịch cá nhân](../../src/features/bookings/myBookings.test.mjs). |
| TC-06–08 | Nhóm thiếu/trùng/trống/sai MSSV/thiếu chủ lịch; nhóm 5 người khi sức chứa tham khảo là 4; hold cạnh tranh, hết hạn, nhả chỗ, xác nhận lặp và ghi thất bại. 04:59.999 còn xác nhận được, 05:00 hết hạn. | UI và [test checkout](../../src/features/bookings/checkout.test.mjs). Tranh chấp đã chạy trong một tiến trình. |
| TC-09 | Đặt rồi mở biên nhận, hai tab có dữ liệu/rỗng, danh sách lỗi/thử lại, lịch của chủ khác; sửa hợp lệ và sửa trùng bảo trì giữ lịch đã lưu. | UI và test lịch cá nhân. |
| TC-10 | Đóng hộp thoại giữ lịch; hủy lỗi vẫn chiếm slot, thử lại nhả slot. Dưới 24 giờ cần cảnh báo và báo thủ thư; đúng 24 giờ và trên 24 giờ đi nhánh thường. | UI và test lịch cá nhân. |
| TC-11 | Trùng số trong cùng tầng, cùng số ở hai tầng, sức chứa không hợp lệ; có booking/hold thì chặn xóa/khóa, hold hết hạn thì mở lại thao tác. | [Test danh mục](../../src/features/admin/admin.test.mjs). |
| TC-12–13 | Bảo trì trống hoặc trùng booking/hold; quay lại chỉnh sửa; nhiều ngày; xung đột thay đổi giữa xem và lưu; booking liền kề hoặc khác tầng còn hiệu lực. | UI bảo trì và test danh mục. |
| TC-14 | Chủ booking nhận đúng tầng/phòng và khoảng giờ sau khi lưu. Khẩn cấp, lên kế hoạch trước trên/đúng 24 giờ hoặc chỉ còn một giờ; thành viên và người ngoài không nhận cảnh báo bảo trì của chủ. | UI, test danh mục và [test sự kiện](../../src/features/admin/adminBookings.test.mjs). Thời điểm đo là thời điểm ghi trong fixture. |
| TC-15 | Tìm theo mã/MSSV/phòng, kết hợp ngày/trạng thái và xóa lọc. Sửa trùng bị từ chối; sửa lịch đang diễn ra giữ giờ bắt đầu; hủy làm mới bản ghi, giữ bộ lọc và nhả slot. | UI quản trị và test sự kiện/quản trị. |
| TC-16–18 | Email sai, lỗi gửi/thử lại; OTP 6 số, mã sai/hết hạn/đã dùng, gửi lại ở biên 60 giây; hủy về màn công khai, khôi phục My Bookings hoặc phòng/giờ, OTP chưa tạo hold. | UI và [test xác thực](../../src/features/auth/auth.test.mjs). Gửi và nhận thư thật còn phụ thuộc dịch vụ email. |
| TC-19 | Thủ thư vào dashboard; khách/sinh viên bị chặn đọc và ghi qua service quản trị; sinh viên không có đường vào màn admin. | UI, test xác thực và quản trị. Phân quyền phía server chưa kiểm tra. |
| TC-20 | Người tạo và thành viên trong nhóm xem được lịch. Sinh viên ngoài nhóm không thấy lịch. Chỉ người tạo được sửa hoặc hủy khi lịch còn cho phép. Lịch đã qua hoặc đã hủy chỉ xem được. | UI và test lịch cá nhân/quản trị. |

## Hành vi giao diện, hiệu năng và trợ năng

| Đã chạy trên cả hai kích thước | Kết quả |
|---|---|
| Bấm **Tìm phòng** ba lần trước phản hồi; giữ phản hồi cũ để truy vấn mới trả trước | Một lần gọi service cho ba lần bấm. Kết quả rỗng theo tiêu chí mới vẫn hiển thị sau khi trả phản hồi cũ. |
| Từ chi tiết quay lại tìm kiếm; từ lịch quản trị quay lại kết quả | Bộ lọc **Bảng trắng** còn được chọn; mã tìm kiếm của thủ thư được giữ. |
| Mô phỏng app về nền trong lúc giữ chỗ | Sau bước nhảy đồng hồ 180 giây còn khoảng 120 giây. Qua hạn 300 giây tự nhả và trở về đúng phòng. |
| Danh sách dài và safe area | Lịch sử có 8 mục mẫu và 32 mục thêm bởi bộ test. Cuộn tới mục thứ 40, mở đúng mã QA-40. Với inset mô phỏng 24 px trên và 20 px dưới, hàng cuối của danh sách và thông báo cuối nằm phía trên thanh tab. |
| Bàn phím và Back | Giảm chiều cao viewport 230 px, nhập được MSSV và cuộn tới ô cuối. Back trong giao diện mở đúng đích. Escape đóng hộp hủy và giữ booking. |
| Nhãn, lỗi và trạng thái | Tab có tên và trạng thái chọn; dòng lịch đọc được phòng/tầng/ngày/giờ/nhóm/trạng thái. OTP sai và MSSV trùng có thông báo lỗi. Nhãn **Đã xác nhận**, **Đã hủy**, **Đã kết thúc** và **Còn trống** cho biết trạng thái bằng chữ. |

Chrome 158 chạy ở chế độ mô phỏng di động, múi giờ Asia/Ho_Chi_Minh, đồng hồ bắt đầu tại 08:35 ngày 14/12/2026. Hai kích thước dùng cùng bundle QA SHA-256 `fcf77ef53fbfab8bd6122c4a7ead93c3452beb5c0f0b71fd3f6793b44bb98507`. Thiếu adb/emulator để kiểm tra TalkBack phát âm thực tế, bàn phím Android, Back hệ thống và insets trên thiết bị.

Backend hiện chỉ có health check. Mục tiêu tìm phòng **P95 ≤ 2 giây với 50 người dùng đồng thời** chờ API tìm phòng và môi trường tải. Mục tiêu **≥90% người dùng hoàn thành không cần trợ giúp trong 3 phút** chờ buổi thử có người tham gia. Cả hai chưa có số đo.

## Tái chạy

```powershell
npm.cmd test
.\node_modules\.bin\tsc.cmd --noEmit
```

Để tái chạy trình duyệt trên Windows, cài công cụ QA vào thư mục riêng. Bộ QA tự tạo bundle, phục vụ trên loopback, lưu sáu ảnh vào thư mục này và đóng Chrome. Có thể đặt `CHROME_PATH` nếu Chrome nằm ở đường dẫn khác.

```powershell
$qaDir = Join-Path $env:TEMP 'studyspace-phase7-qa'
npm.cmd install --prefix $qaDir esbuild@0.25.12 playwright-core@1.57.0 react@19.2.3 react-dom@19.2.3 react-native-web@0.21.2
$env:NODE_PATH = Join-Path $qaDir 'node_modules'
node review/phase-7/browser.cjs
```

Entry QA dùng hai kịch bản lỗi có sẵn (đọc chi tiết phòng lần đầu và tải My Bookings lần đầu), giữ một phản hồi tìm kiếm để đảo thứ tự và thêm dữ liệu lịch sử cho kiểm thử cuộn. Expo chạy bằng entry bình thường. [Bộ chạy](browser.cjs) · [Entry QA](entry.jsx)

## Thay đổi và điểm cần duyệt

- `useRoomSearch.ts` chặn tìm trùng khi đang chờ và vẫn làm mới sau thao tác đổi booking. `App.tsx`, `RoomSearch.tsx`, `BookingList.tsx` và `adminControls.tsx` cập nhật nhãn/trạng thái trợ năng. Tab Thông báo dành chỗ cho thanh điều hướng ở cuối danh sách.
- Đã bỏ 28 style cục bộ trong `App.tsx` sau khi kiểm tra tham chiếu. Các style thuộc header, thẻ lịch, trạng thái rỗng, thẻ thông báo cũ và avatar cũ. `package.json` thêm lệnh test tổng. `admin.test.mjs` thêm test cho thời điểm thông báo bảo trì có kế hoạch khi còn đúng 24 giờ và dưới 24 giờ.
- **Chờ nhóm duyệt ở Hồ sơ**. Ba số tĩnh **08 lượt đặt / 12h / 02 yêu thích** và ba dòng **Thông tin cá nhân / Cài đặt thông báo / Trợ giúp & hỗ trợ** đang hiển thị, chưa có thao tác. Hai component hiển thị các mục này chỉ dùng ở Hồ sơ. Đề xuất gỡ chúng nếu nhóm duyệt. Tab Thông báo phục vụ F06; số đếm phòng và bảo trì phục vụ F05. F08 Analytics và F09 QR tiếp tục hoãn.
