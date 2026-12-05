# Thực chi lương và BHXH

1. Lưu BHXH theo phiên bản mức lương của từng nhân viên; trừ mức có hiệu lực ngày làm cuối tháng, chỉ khi nhân viên làm trong tháng. Phụ cấp cố định giữ từng tên và số tiền; dữ liệu cũ và ảnh kỳ đã chốt giữ nguyên.
2. Thêm bản ghi thực chi duy nhất cho nhân viên/tháng: số lương tại lần ghi đầu, khoản ứng đã phân bổ và các lần chi/giữ lại có lịch sử. Ghi trong giao dịch cùng khóa bảng lương, kiểm quyền quản lý; không nhận số lương hoặc phân bổ ứng đáng tin từ trình duyệt.
3. Khi tính tháng sau, trừ các khoản ứng đã thu hồi từ kỳ cũ và bản ghi thực chi đúng một lần. Tháng đã ghi thực chi giữ phân bổ ứng cũ, nhưng bảng lương vẫn tính lại để thấy chênh lệch. Cấm ghi tháng trước một tháng đã ghi thực chi sau đó khi việc này làm thay đổi phân bổ ứng.
4. Cho nhân viên xem duy nhất dòng lương của mình ngay khi có dữ liệu, truy vấn nguồn theo nhân viên tại server. Bỏ thao tác chốt mới và nhãn bản nháp; bảo toàn snapshot và phân bổ của kỳ cũ.
5. Thêm mục Thực chi với tháng, số lương được chụp, giữ lại, chi thực tế, chênh lệch và lịch sử; nút điền số tiền và ghi chi. Kiểm thử quyền, kỳ cũ, thu hồi ứng nhiều tháng, ghi đồng thời và BHXH; kiểm tra giao diện local.
