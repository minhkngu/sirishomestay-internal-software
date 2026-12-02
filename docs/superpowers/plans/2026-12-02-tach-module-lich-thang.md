# Tách module nhân sự và lịch tháng

Mục tiêu: tách mã hồ sơ, lịch, chấm công và bảng lương thành các module riêng; đưa các mục thành các lối vào độc lập trên menu; đổi lịch quản lý và lịch cá nhân sang lịch tháng.

1. Đưa khóa kỳ dùng chung vào module nền; đưa quy tắc ngày, khoảng công và nhãn dùng chung vào domain chung. Chuyển hồ sơ, lịch, chấm công và lương sang bốn module với cổng công khai, cập nhật tầng import và các route/test.
2. Bổ sung truy vấn ca theo tháng, vẫn lấy theo phiên đăng nhập với lịch cá nhân; hiển thị lịch tháng có chọn ngày, thêm/sửa/xóa ca, điều hướng tháng và danh sách ngày đã chọn, thích ứng điện thoại.
3. Tách bốn lối vào thành mục menu riêng; kiểm tra quyền và chỉ một mục đang chọn. Cập nhật kiến trúc và kiểm tra kiểu, giao diện local. Theo quy trình repo, test tự động chờ bước chuẩn bị PR trừ khi cần điều tra lỗi web.
