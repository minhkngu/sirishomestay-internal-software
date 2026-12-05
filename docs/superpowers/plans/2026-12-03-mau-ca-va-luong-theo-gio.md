# Kế hoạch mẫu ca và đơn giá theo ca

**Mục tiêu:** Cấu hình mẫu ca trong Cài đặt để chọn và điền giờ nhanh, giữ cách tính lương CSKH theo đơn giá giờ nhân với giờ làm hiện có.

**Kiến trúc:** Module lịch quản lý mẫu ca chỉ gồm tên và khung giờ; giao diện chọn mẫu để điền giờ, người dùng vẫn sửa giờ ca được. Ca thực tế lưu thời gian như hiện tại, không phụ thuộc mẫu sau khi xếp. Bảng lương và snapshot kỳ chốt giữ nguyên cách tính hiện có.

**Ràng buộc:** Một ca một nhân viên mỗi ngày; quyền Cài đặt quản lý mẫu, quyền lịch chọn mẫu; dữ liệu lương cá nhân vẫn bảo mật. Ca đã chấm và kỳ lương đã chốt giữ nguyên bảo vệ hiện có. Phạt nghỉ không báo trước và quy tắc làm tròn hiện hành không đổi.

1. Thêm schema, migration tự sinh, service và giao diện quản lý mẫu ca trong Cài đặt; không thêm dữ liệu lương vào mẫu ca.
2. Thêm lựa chọn mẫu ca cho thêm ca và nhập lịch theo tháng; chọn mẫu điền giờ, vẫn được sửa, bảo toàn ca và quyền hiện tại.
3. Giữ phép tính lương, tính giờ, nghỉ không báo trước và kỳ chốt không đổi; bổ sung kiểm thử xác minh mẫu chỉ điền sẵn giờ và không thay đổi dữ liệu cũ.
4. Typecheck, kiểm tra giao diện và migration local theo phạm vi cho phép.
