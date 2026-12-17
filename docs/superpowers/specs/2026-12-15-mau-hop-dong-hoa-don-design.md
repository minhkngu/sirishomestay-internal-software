# Mẫu hợp đồng thuê và hoá đơn theo file Word

Ngày: 15/12/2026. Trạng thái: đã duyệt ("Duyệt, sửa cả ba"), đã làm xong; hai mẫu là mẫu mặc định trong app.

## Mục tiêu

Hai mẫu mặc định trong app, in ra đúng nội dung của `HĐ_Căn hộ (VN-EN).docx` và `Tất cả hoá đơn.docx`.

## Cách làm

- Hợp đồng: hai cột Việt | Anh, mỗi cặp đoạn là một hàng bảng không kẻ (`<table data-layout="song-ngu">`). PDF, Word và trình soạn mẫu cùng hiểu kiểu bảng này.
- Đã cân nhắc và không chọn: xếp Việt trên, Anh dưới (không sửa code nhưng dài hơn và khác bản gốc).
- Chỗ điền mới cho hợp đồng: số người ở, chỉ số điện và nước lúc nhận phòng, số thứ tự phí.
- Chỗ điền mới cho hoá đơn: bảng khoản thu (STT, đơn giá, số lượng, hệ số, thành tiền), tạm tính, giảm giá, thuế, nợ cũ, tổng cộng, tổng thanh toán, nội dung chuyển khoản "Cơ sở-Phòng".
- Nợ cũ: tổng phần còn thiếu của các hoá đơn đã duyệt, cùng hợp đồng, kỳ trước hoá đơn đang in.
- Mã QR do app sinh, số tiền và nội dung khớp với số in trên giấy. Ảnh QR cố định trong file Word không dùng.
- Tài khoản nhận tiền nhập vào Cài đặt. Thông tin bên A, số tài khoản và nội dung mẫu chỉ lưu trong DB, không đưa vào mã nguồn.
- Bảng xe và chỗ ký để trống để viết tay (app chưa lưu xe, chưa chèn ảnh chữ ký).

## Sửa nội dung hợp đồng (đã duyệt)

| Điều | Bản Word | Mẫu trong app |
|---|---|---|
| 4 | trong phòng của Bên A | trong phòng của Bên B |
| 8.1 | hoàn cọc và được đền bù 1 tháng | hoàn cọc và đền bù thêm 1 tháng (cả bản tiếng Anh) |
| 9.3 | Bên B phải báo cho bên B | báo cho Bên A (cả bản tiếng Anh) |

Sửa thêm lỗi chính tả: "mất cấp", "VỆ SINH SINH", "serives".

## Lưu ý khi dùng

- Mã QR thu một lần cả tiền kỳ này và nợ cũ. Khi ghi nhận, nhân viên vẫn chia tiền vào từng hoá đơn.
- Chỉ số lúc nhận phòng chỉ hiện khi hợp đồng có ghi chỉ số giao phòng của đồng hồ.
