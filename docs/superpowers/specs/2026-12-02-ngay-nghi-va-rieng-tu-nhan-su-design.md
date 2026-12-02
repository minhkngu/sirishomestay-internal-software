# Ngày nghỉ buồng phòng và riêng tư nhân sự

## Mục tiêu

Buồng phòng mặc định đi làm, chỉ ghi nhận ngày nghỉ thực tế. Mỗi nhân viên xem được lịch, chấm công và lương của mình mà không xem được dữ liệu nhân viên khác.

## Phương án

Đã chọn trang cá nhân riêng: mở rộng khu vực cá nhân hiện có để xem lịch, công và lương; các module quản lý hiện tại tiếp tục dành cho người được cấp quyền quản lý tương ứng. So với dùng chung giao diện quản lý và thay đổi dữ liệu theo người xem, phương án này làm rõ ranh giới quyền và giảm nguy cơ lộ dữ liệu do nhầm ngữ cảnh.

## Ngày nghỉ buồng phòng

- Mặc định nhân viên buồng phòng đi làm; quản lý ghi nhận ngày nghỉ thực tế, không cần tạo ca cho ngày làm bình thường.
- Lịch tháng thể hiện ngày nghỉ thực tế; lịch cá nhân chỉ hiển thị thông tin của người đang đăng nhập. Giữ khả năng ghi nhận các phát sinh có ảnh hưởng chấm công và tính lương theo nghiệp vụ hiện có.
- Ngày nghỉ đã ghi phải được dùng nhất quán trong chấm công và tính lương; kỳ đã chốt tiếp tục tuân theo quy tắc khóa và mở lại hiện có.

## Quyền và dữ liệu cá nhân

- Tài khoản được liên kết với một hồ sơ nhân viên; truy vấn cá nhân xác định hồ sơ từ phiên đăng nhập ở máy chủ, không tin mã nhân viên do trình duyệt gửi.
- Lịch, chấm công và lương cá nhân chỉ trả dữ liệu của hồ sơ đó, kể cả khi người dùng sửa URL hay tham số. Không trả danh sách nhân viên, tổng hợp công ty hoặc thông tin nhạy cảm của người khác.
- Người không có hồ sơ liên kết nhận thông báo liên hệ quản lý, không được suy đoán hoặc chọn hồ sơ khác. Các thao tác ghi và trang quản lý vẫn kiểm tra quyền quản lý tương ứng ở máy chủ.
- Đề xuất: nhân viên xem lương của mình sau khi kỳ lương đã chốt, để tránh công bố số liệu đang đối soát. Lịch và chấm công cá nhân hiển thị dữ liệu hiện hành.

## Kiểm chứng

Kiểm tra bằng ít nhất hai hồ sơ liên kết với hai tài khoản: từng người xem được dữ liệu của mình, không truy cập được dữ liệu của người còn lại qua trang, tham số hay action; kiểm tra tài khoản chưa liên kết và quyền quản lý. Kiểm tra ngày nghỉ ảnh hưởng đến lịch, chấm công, tính lương và kỳ lương đã chốt.
