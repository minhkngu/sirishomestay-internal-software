# Ngày nghỉ và riêng tư nhân sự Implementation Plan

**Goal:** Buồng phòng mặc định làm việc, ghi ngày nghỉ thực tế; nhân viên chỉ xem lịch, công và lương đã chốt của mình.

**Architecture:** Tận dụng hồ sơ liên kết tài khoản và dữ liệu chấm công hiện có. Các truy vấn cá nhân xác định employeeId từ phiên tại server, không nhận ID từ client; lương cá nhân trích riêng một dòng từ phiên bản đang chốt, không trả snapshot tổng hợp. Lịch tháng dùng bản ghi nghỉ và ca CSKH; quyền module quản lý tiếp tục tách riêng.

**Tech Stack:** Next.js 16, React, TypeScript, Drizzle/Postgres.

**Spec:** docs/superpowers/specs/2026-12-02-ngay-nghi-va-rieng-tu-nhan-su-design.md

## Ràng buộc
- Không dùng subagent. Không chạy unit, integration, e2e hoặc lint trừ khi chuẩn bị PR hoặc web báo lỗi, theo CLAUDE.md; vẫn viết test. Không ghi DB chính.
- Nhân viên chưa liên kết không xem dữ liệu; kỳ mở lại không được xem lương đến khi chốt lại. Không tạo lịch chuẩn cho từng ngày.
- Giữ sự kiện tăng ca, lễ, lệch giờ và khóa kỳ; bảo vệ dữ liệu ở server, không chỉ ẩn UI.

## Công việc

1. Viết kiểm thử truy cập cá nhân hai nhân viên, chưa liên kết, lương nháp/chốt/mở lại; bổ sung dịch vụ công và lương cá nhân theo danh tính phiên, chỉ trả trường cần thiết.
2. Viết kiểm thử nghỉ buồng phòng; giữ lịch chuẩn làm cơ sở tính lương và ghi nhận ngày nghỉ qua công và hiển thị trên lịch tháng, không yêu cầu tạo ca mặc định.
3. Tạo trang công và lương cá nhân, mở rộng lịch cá nhân và menu; bảo đảm không hiển thị lương chưa chốt và không lộ thông tin người khác.
4. Kiểm tra typecheck, diff và ứng dụng local; cập nhật tài liệu và báo rõ các kiểm thử chưa chạy.

## Các trường hợp cần rà
- Ca qua đêm và dữ liệu nhiều tháng; truy vấn cá nhân phải giữ bộ lọc nhân viên trong mọi nhánh điều kiện.
- Kỳ chốt cũ và kỳ mở lại; chỉ phiên bản có trạng thái finalized được phép trả về.
- Nhân viên vào hoặc nghỉ giữa tháng và nghỉ không lương; bảo toàn mẫu số công chuẩn đang dùng để tránh tự ý thay đổi đơn giá lương.
- Lịch buồng phòng có dữ liệu ca cũ; ngày nghỉ vẫn hiển thị và không tạo ca mới.
- Người có quyền quản lý vẫn dùng được chức năng quản lý và không mở rộng quyền cho nhân viên thường.


## Tình trạng rà soát

- Đã triển khai truy vấn cá nhân, bảng lương chỉ lấy kỳ chốt, lịch nghỉ và giao diện cá nhân; khi mở lại kỳ, trang cá nhân cập nhật lại qua điều hướng và làm mới định kỳ.
- Đã bổ sung kiểm tra trùng ngày nghỉ/làm việc, bảo vệ ca đã có công, xóa công nhập nhầm có kiểm tra kỳ và nhật ký, cùng kiểm thử riêng tư và giáp tháng.
- Đợt kiểm tra trước đã chạy 22 kiểm thử liên quan sau khi web báo lỗi. Các kiểm thử và thay đổi bổ sung trong lượt rà soát tiếp theo chưa được chạy; chạy theo quy trình dự án khi chuẩn bị PR hoặc khi cần xử lý lỗi web.
