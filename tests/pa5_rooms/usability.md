# StudySpace · NFR-03 · Hướng dẫn tổ chức buổi thử

**Mục tiêu theo PA2 §5.2, §7.3 và PA4 §2.3.** Đo riêng việc tìm phòng (UC-01) và đặt phòng (UC-03). Với từng bài, ít nhất 90% sinh viên phải hoàn thành đúng, không được trợ giúp và mất tối đa 180 giây. UC-02 chỉ là bài quan sát thêm. Số liệu này nằm ngoài tổng TC-01–20.

## 1. Chuẩn bị trước khi mời người thử

- Chọn sinh viên đại diện cho người dùng thư viện, có cả người mới dùng app. Chốt số người dự kiến trước buổi thử. Có thể mời 10 người để dễ tính 9/10, đề bài không quy định phải có 10 người. Dành khoảng 10 phút mỗi người.
- Chuẩn bị điện thoại đã mở StudySpace trên bản nhóm chốt. Dùng tài khoản và dữ liệu thử đã được phép. Tắt fixture cho buổi đánh giá tích hợp. Chỉ dùng lịch thử, tránh chiếm phòng thật hoặc phát thông báo tới người dùng thật. Người quan sát thao tác công cụ đo trên máy tính, sinh viên chỉ thao tác trên app.
- Ghi lại ngày, phiên bản app và backend, thiết bị, môi trường, cách chọn người thử và số người dự kiến. Dùng cùng điều kiện cho mọi người, tách dữ liệu nếu đổi bản chạy. Đóng Excel khi công cụ đang ghi CSV.
- Chọn trước một ngày còn ở tương lai trong tuần hiện tại, khung giờ tròn trong 07:00–17:00. Ví dụ dùng 10:00–12:00 nếu còn hợp lệ. Với bộ dữ liệu mẫu, kiểm tra R201 ở tầng 2 trống đủ hai giờ, có 6 chỗ, máy chiếu và bảng trắng. Nếu nhiều phòng phù hợp, chấp nhận mọi đáp án đúng đã đối chiếu trước hoặc bố trí dữ liệu thử để chỉ có một phòng phù hợp.
- Chuẩn bị thẻ nhóm gồm **MSSV tài khoản sinh viên thử và 3 MSSV thử khác nhau**. Mã chủ tài khoản phải khớp phiên đăng nhập. Ứng dụng hiện tự điền MSSV chủ tài khoản. Không đưa tên, email, MSSV, OTP, mã đặt phòng hay token vào phiếu quan sát hoặc CSV.
- Thử trước với người điều phối, dùng tệp riêng. Kiểm tra đăng nhập, tình trạng phòng và việc dọn lịch giữa hai lượt. Không đưa buổi chạy thử vào số liệu chính thức.

**Lời mời gợi ý**

> Nhóm mình đang đánh giá ứng dụng tìm và đặt phòng học. Bạn có thể thử hai việc trong khoảng 10 phút không? Nhóm chỉ ghi mã ẩn danh, thời gian, kết quả và việc bạn có cần hỗ trợ hay không. Bạn có thể dừng bất cứ lúc nào. Bạn có đồng ý tham gia không?

## 2. Đề bài cho sinh viên

Chỉ đọc phần trích dẫn. Điền ngày, giờ, phòng theo dữ liệu đã chuẩn bị. Không cho sinh viên xem đáp án, tên nút, hướng dẫn hoặc đồng hồ của người quan sát. Đọc đề xong, nói “Bắt đầu” và bấm Enter cùng lúc.

### UC-01 · Tìm phòng

> Nhóm mình có sáu người, cần phòng có máy chiếu và bảng trắng vào [ngày], từ [giờ bắt đầu] đến [giờ kết thúc]. Hãy tìm một phòng trống đủ thời gian rồi cho biết số phòng, tầng, ngày và khung giờ. Dừng ở kết quả tìm được.

- **Bắt đầu** tại màn tìm phòng khi chưa đăng nhập, không có kết quả cũ và đã xóa bộ lọc cũ.
- **Kết thúc** khi sinh viên nêu đúng phòng, tầng và khoảng giờ trên kết quả phù hợp. Không chấp nhận gợi ý ngắn hơn yêu cầu. Kiểm tra không có hold hay booking phát sinh.
- Nếu chưa làm được, vẫn ghi nhận lượt này và chuẩn bị bài sau độc lập.

### UC-03 · Đặt phòng

> Bạn cần đặt phòng [số phòng] cho nhóm bốn người vào [ngày], từ [giờ bắt đầu] đến [giờ kết thúc]. Đây là bốn mã thử của nhóm, gồm cả bạn. Hãy hoàn tất việc đặt và cho mình xem bằng chứng đặt thành công.

- **Trước khi đo**, người điều phối đăng nhập tài khoản sinh viên thử qua OTP. Mở chi tiết đúng phòng và giờ đang trống, chưa bấm “Tiếp tục đặt phòng”. Đưa thẻ bốn mã thử cho người tham gia. Đây là điều kiện ban đầu của UC-03 trong PA2 §7.3. Thời gian chuẩn bị và chờ OTP nằm ngoài phép đo.
- **Bắt đầu** từ màn chi tiết. Sinh viên tự tiếp tục, điền đủ bốn MSSV phân biệt gồm người tạo và xác nhận. Thời gian chờ ứng dụng xử lý trong lượt đo vẫn tính.
- **Kết thúc** khi xuất hiện biên nhận “Đã xác nhận đặt phòng” đúng phòng, ngày giờ, có mã booking và đủ bốn thành viên đúng. Dừng đồng hồ ngay khi thấy biên nhận, sau đó đối chiếu. Chỉ có đồng hồ giữ chỗ hoặc form hợp lệ thì chưa hoàn thành. Nếu biên nhận sai, ghi không hoàn thành.
- **180 giây** là hạn đánh giá usability. **5 phút** là thời hạn giữ chỗ. Hoàn thành sau 180 giây vẫn được ghi đúng thời gian và kết quả, nhưng lượt đó không đạt NFR-03.
- Sau khi đo, có thể kiểm tra trong Lịch đặt của tôi. Hủy đúng booking thử hoặc dùng “Hủy và nhả chỗ” nếu chỉ có hold. Nếu hủy sát giờ có thể báo quản trị nên dùng môi trường thử được phép. Xác minh phòng trống trở lại, đăng xuất và đưa app về trạng thái ban đầu trước người tiếp theo.

### UC-02 · Tùy chọn, thực hiện sau hai bài chính

> Hãy xem phòng này có bao nhiêu chỗ, thiết bị nào và còn đặt được trong khoảng giờ đã chọn sau khi lịch thay đổi hay không.

Chỉ thực hiện thay đổi bảo trì trên dữ liệu thử cô lập. Kiểm tra người tham gia đọc đúng chi tiết, cập nhật lịch và nhận ra xung đột. Hoàn nguyên dữ liệu sau bài. Không dùng UC-02 thay UC-03.

## 3. Bấm giờ và ghi dữ liệu

Chạy lệnh ở mục 4 từ gốc repo. Công cụ chỉ ghi dữ liệu quan sát tại máy. Mở ứng dụng và chuẩn bị tài khoản thử trước khi bấm giờ.

1. Nhập mã ẩn danh như `P01`, chọn `1` cho tìm phòng.
2. Nhấn Enter một lần để bắt đầu, một lần nữa để dừng khi đạt điều kiện hoặc sinh viên dừng thử. Trả lời `y` hoặc `n` cho “Hoàn thành đúng yêu cầu?” và “Có nhận trợ giúp?”. Kiểm tra hai câu trả lời rồi nhấn `y` để lưu. Nếu chọn `n` ở bước xác nhận, có thể sửa câu trả lời mà giữ nguyên thời gian.
3. Nhập lại **cùng mã** và chọn `3` cho đặt phòng. Sau đó chuyển sang `P02`, `P03`… Mỗi cặp người và bài chỉ ghi một lần. Dùng một cửa sổ ghi dữ liệu.
4. Khi xong, để trống ô mã người thử rồi nhấn Enter. Công cụ lưu từng lượt vào `observations.csv` và xuất bản tổng hợp tiếng Anh `observations.csv.PA5.txt` khi thoát bình thường. Có thể chạy lại lệnh để tiếp tục. Nếu cửa sổ bị đóng giữa chừng, kiểm tra CSV rồi chạy lại lệnh và nhấn Enter ở ô mã để cập nhật báo cáo.
5. Đối chiếu số người trong tệp với danh sách mã đã tham gia. Công cụ chỉ biết những người có ít nhất một dòng dữ liệu. Đừng chốt kết quả sớm khi buổi thử chưa kết thúc.

**Quy tắc quan sát.** Nếu phải chỉ nút, gợi ý thứ tự, sửa dữ liệu hoặc thao tác hộ, ghi `assisted=yes` ngay cả khi đã hoàn thành. Nếu tự sửa lỗi thì vẫn tính thời gian liên tục. Khi sinh viên dừng vì không biết cách làm, ghi thời gian thực và `completed=no`. Giữ cả lượt chậm, thất bại và được giúp. Không lấy lần tốt nhất. Khi gặp sự cố hạ tầng làm mất phép đo, ghi lý do ở phiếu phiên, để trạng thái chưa đủ cho tới khi xử lý. Không điền số liệu suy đoán. Tôn trọng yêu cầu rút khỏi nghiên cứu.

## 4. Cách chạy bằng Python và nhập tay

Chạy từ gốc repo với Python 3.12, chỉ dùng thư viện chuẩn. Đổi tên tệp khi bắt đầu đợt thử mới. Thư mục lưu phải tồn tại.

```powershell
python tests/pa5_rooms/usability.py "../observations.csv" --record --report
```

Nếu đã đo riêng, tạo bản sao `usability.csv` và nhập một dòng cho mỗi lượt. Giữ đúng tiêu đề, UTF-8, dấu phẩy giữa các cột và dấu chấm cho phần thập phân.

| Cột | Cách điền |
| --- | --- |
| participant | Mã ẩn danh P01, P02… Giữ cùng mã cho hai bài. |
| task | UC-01 hoặc UC-03. UC-02 chỉ bổ sung. |
| seconds | Số giây thực tế lớn hơn 0, không làm tròn xuống mốc 180. |
| completed | yes nếu kết quả đúng, no nếu sai hoặc bỏ cuộc. |
| assisted | yes nếu được hỗ trợ, no nếu tự thực hiện. |

Tính lại báo cáo khi nhập tay hoặc sau khi kiểm tra dữ liệu.

```powershell
python tests/pa5_rooms/usability.py "../observations.csv" --report
```

## 5. Điền PA5 §3.1

Tỷ lệ từng bài = số người hoàn thành đúng, không trợ giúp, trong tối đa 180 giây / số người được quan sát ở bài đó. Chấm riêng từng bài trên cùng nhóm người. Ví dụ minh họa, 10/10 tìm phòng và 8/10 đặt phòng cho kết quả **Fail** dù tổng là 18/20.

| Trạng thái | Cách báo cáo |
| --- | --- |
| NOT RUN | Chưa có quan sát hợp lệ cho hai bài chính. Không ghi Pass. |
| INCOMPLETE | Thiếu một trong hai bài của ít nhất một người. Kiểm tra mã được liệt kê. |
| PASS | Cả hai bài đều đạt ít nhất 90%, sau khi đã đối chiếu đủ mẫu thực tế. |
| FAIL | Đủ dữ liệu và ít nhất một bài dưới 90%. Nêu nguyên nhân quan sát được, đề xuất sửa và lưu lần thử lại riêng. |

Thay đoạn NFR-03 trong §3.1 bằng số liệu tiếng Anh của phiên thực tế. Ghi ngày, số sinh viên, thiết bị, phiên bản, điều kiện bắt đầu, số đạt/tổng và tỷ lệ riêng mỗi bài. Đính kèm CSV ẩn danh cùng bản tổng hợp. Không cộng các lượt này vào tỷ lệ Pass của TC-01–20. Khi chia sẻ bằng chứng, loại bỏ các trường định danh khỏi ảnh và nhật ký.
