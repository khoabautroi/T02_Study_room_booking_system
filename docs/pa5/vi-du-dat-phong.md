# Ví dụ dùng chung — phòng R201

Dữ liệu giả lập để đối chiếu khi ghép bookings, rooms và admin. Hai lượt dưới đây độc lập. Đặt lại R201 về trạng thái trống trước mỗi lượt. Dùng đồng hồ máy chủ UTC+7. Khoảng đặt ngày 12/12/2026 là [10:00, 12:00), gồm 10–11 giờ và 11–12 giờ. Sinh viên A có MSSV 99000001.

| Giờ máy chủ ngày 11/12/2026 | Thao tác | Kết quả mong đợi |
|---|---|---|
| Trước 09:00 | Triết tìm phòng trống ngày 12/12 từ 10 đến 12 giờ. | Có R201. |
| 09:00 | A chọn Continue to Booking. | Cả hai giờ được giữ cho A đến 09:05. Người khác tìm phòng trống trong khoảng này không thấy R201. |
| 09:03 · lượt 1 | A xác nhận với 99000001, 99000002, 99000003, 99000004. | Có một booking của A cho cả hai giờ. Sau 09:05 hai giờ vẫn bận. Nếu Gia Huy tạo bảo trì trùng giờ, hệ thống phải cảnh báo và chờ quản trị xác nhận trước khi thay đổi. |
| 09:05 · lượt 2 | Sau khi đặt lại dữ liệu và tạo hold mới lúc 09:00, A để hết hạn. | Cả hai giờ trống ngay lúc 09:05. Triết tìm lại thấy R201. Xác nhận muộn bằng hold cũ bị từ chối. |
| Sau 09:05 · lượt 2 | Gia Huy chặn bảo trì R201 ngày 12/12 từ 10 đến 12 giờ khi phòng đang trống. | Khi bảo trì đã lưu, Triết tìm cùng khoảng giờ sẽ không thấy R201. |
