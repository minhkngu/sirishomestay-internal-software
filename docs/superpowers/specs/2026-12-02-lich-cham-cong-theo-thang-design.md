# Lịch và chấm công theo tháng

## Mục tiêu

Trang Lịch & chấm công phục vụ chủ yếu nhân viên chăm sóc khách hàng (CSKH), cho phép xem và nhập lịch cùng công theo tháng; giữ cách ghi ngày nghỉ thực tế của buồng phòng và quyền riêng tư hiện có.

## Phương án

Đã cân nhắc lưu từng ngày ngay khi nhập và nhập nhiều ngày rồi lưu một lần. Chọn nhập nhiều ngày trong cùng hộp thoại và lưu một lần: dễ nhập lịch cả tháng và tránh lưu dở khi có lỗi. Ngoài ra, cho phép sửa riêng từng ngày trực tiếp từ ô lịch hoặc dòng tương ứng.

## Hiển thị và thao tác

- Chuyển giữa lịch tháng và dạng dòng; cả hai dùng cùng tháng, nhân viên và dữ liệu. Mỗi ngày thể hiện ca dự kiến, công đã nhập và trạng thái đi trễ, về sớm khi người xem có quyền xem chấm công.
- Nút **Thêm lịch chấm công** mở hộp thoại chọn tháng và nhân viên CSKH. Mỗi ngày có thể nhập ca dự kiến và giờ vào, ra thực tế ngay trong cùng hộp thoại; một nhân viên chỉ có một ca mỗi ngày. Có thể chỉ lập lịch trước và bổ sung giờ thực tế sau.
- Lưu một lần kiểm tra toàn bộ các ngày được thay đổi; nếu bất kỳ ngày nào không hợp lệ thì báo rõ ngày và không lưu ngày nào. Dữ liệu đang có được hiển thị để sửa, không tự ghi đè ngoài những ngày người dùng thay đổi.
- Bấm ô trong lịch tháng hoặc dòng trong danh sách để sửa ngày tương ứng; thao tác lưu một ngày vẫn thực hiện các kiểm tra như nhập theo tháng.
- Theo nhân viên và tháng, hiển thị tổng giờ làm thực tế (giờ vào đến giờ ra, trừ thời gian nghỉ không lương), số ngày đi trễ và số ngày về sớm. Một ngày vừa đi trễ vừa về sớm được tính vào cả hai số; ca qua ngày được tính theo ngày bắt đầu ca. Giờ tính lương hiện có tiếp tục hiển thị riêng nếu cần, vì có quy tắc làm tròn.

## Ràng buộc

- Quyền xem và sửa lịch, chấm công vẫn tách riêng. Người chỉ xem được lịch không nhận giờ chấm công hoặc thống kê đi trễ, về sớm; nhân viên chỉ xem được dữ liệu cá nhân theo quyền hiện có.
- Kiểm tra nhân viên, ngày làm việc, xung đột ca/nghỉ, giờ qua đêm, thay đổi dữ liệu đồng thời và kỳ lương đã chốt theo các quy tắc hiện hành. Không thay đổi ca đã có công theo cách làm sai lệch công cũ; thông báo cách sửa phù hợp.
- Buồng phòng mặc định đi làm, ghi ngày nghỉ tại trang Ngày nghỉ; không bắt buộc lập ca hoặc nhập công hàng ngày.
- Kỳ lương đã chốt và snapshot lương không bị thay đổi. Không thêm dữ liệu mẫu vào cơ sở dữ liệu chính.
