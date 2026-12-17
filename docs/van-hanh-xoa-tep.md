# Xử lý tệp chờ xóa

Khi yêu cầu xóa hợp lệ, ứng dụng đánh dấu `files.deletion_requested_at` và ẩn tệp khỏi danh sách, không cấp URL mới. Ứng dụng xóa lần lượt bản gốc và thumbnail trên storage; khi cả hai đã được dọn, ứng dụng xóa bản ghi và ghi một sự kiện audit trong cùng transaction. Nếu storage báo lỗi, bản ghi còn lại để chạy lại; khóa đã mất được xem là đã dọn.

Để chạy lại, cấu hình môi trường cho đúng cơ sở dữ liệu và storage đích, sau đó dùng ID của một quản trị viên đang hoạt động:

```sh
npm run files:retry-deletions -- <id-quan-tri>
```

Lệnh xử lý theo lô, ghi audit dưới tài khoản được chỉ định và dừng với mã lỗi khi có tệp chưa dọn được; xem danh sách ID và lỗi trong kết quả rồi chạy lại sau khi xử lý nguyên nhân. Lệnh này không xử lý các bản ghi `pending_contract_delete` hoặc `pending_contract_restore`, vốn có quy trình riêng.

Khi triển khai, áp dụng migration bổ sung trước phiên bản ứng dụng dùng cột mới. Trước khi đưa ứng dụng trở về phiên bản cũ, xử lý hết mọi bản ghi có `deletion_requested_at` khác null: phiên bản cũ không biết trạng thái này và có thể hiển thị lại tệp đang chờ xóa.
