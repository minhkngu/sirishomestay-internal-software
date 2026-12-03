# Kế hoạch triển khai lịch và chấm công theo tháng

> Thực hiện trực tiếp trong phiên, không dùng subagent theo yêu cầu của người dùng.

**Mục tiêu:** Xem lịch hoặc danh sách, nhập và sửa ca cùng công theo tháng cho CSKH, hiển thị giờ làm và số ngày đi trễ, về sớm.

**Kiến trúc:** Giữ service ca và công là nơi kiểm tra nghiệp vụ; bổ sung thao tác tháng phối hợp các service trong một giao dịch. Hai chế độ xem dùng chung dữ liệu `buildTimesheet`; hộp thoại tháng chỉ gửi các ngày đã thay đổi. Giao diện và server đều tách quyền lịch và công.

**Công nghệ:** Next.js App Router, React, TypeScript, Drizzle/Postgres.

**Thiết kế:** `docs/superpowers/specs/2026-12-02-lich-cham-cong-theo-thang-design.md`.

## Ràng buộc và điểm cần kiểm tra

- Một ca CSKH mỗi ngày; lịch buồng phòng giữ nguyên cách theo dõi ngày nghỉ.
- Người chỉ có quyền lịch không nhận giờ thực tế hoặc thống kê công; mỗi thao tác ghi kiểm tra quyền tương ứng ở server.
- Lưu nhiều ngày phải nguyên tử, kiểm tra kỳ lương và xung đột, kể cả ca qua tháng; lỗi nêu ngày.
- Không ghi đè thay đổi đồng thời, ngày nghỉ hay bản ghi cũ; ca đã có công không đổi giờ dự kiến.
- Tính giờ thực tế sau nghỉ không lương; trễ và sớm tính riêng theo ngày bắt đầu ca, bao gồm ca qua đêm.
- Theo CLAUDE.md, bổ sung kiểm thử liên quan nhưng không chạy test/lint/e2e nếu không chuẩn bị PR hoặc web không báo lỗi; không tự commit.

## 1. Ghi lịch và công theo tháng

**Tệp:** `src/modules/hr-schedule/server/schedule/service.ts`, `src/modules/hr-attendance/server/attendance/service.ts`, `src/modules/hr-attendance/server/attendance/actions.ts`, các cổng module và `tests/integration/` liên quan.

- [ ] Đưa phần ghi ca và công vào các hàm nhận transaction, giữ nguyên kiểm quyền, kiểm dữ liệu, khóa kỳ lương, nhật ký và các service hiện tại.
- [ ] Thêm service tháng nhận nhân viên, tháng và danh sách thay đổi theo ngày; kiểm tra dữ liệu đầu vào, số ca, quyền của từng phần và phiên bản dữ liệu trước khi ghi.
- [ ] Ghi các thay đổi trong cùng transaction, gắn công vào ca mới, báo ngày lỗi; lỗi bất kỳ phải rollback toàn bộ.
- [ ] Bổ sung kiểm thử rollback, thay đổi đồng thời, thiếu quyền từng module, trùng ca, kỳ chốt, ngày nghỉ, ca qua tháng và bảo vệ ca đã chấm.
- [ ] Thêm server action và làm mới các trang lịch, công, lương liên quan.

## 2. Số liệu tháng

**Tệp:** `src/modules/hr-attendance/domain/timesheet.ts`, `tests/unit/hr/` liên quan.

- [ ] Bổ sung giờ thực tế trừ nghỉ và số ngày trễ/sớm riêng theo nhân viên; chỉ tính công theo ca và không tiết lộ khi không có quyền xem công.
- [ ] Bổ sung kiểm thử ca thiếu giờ, ngày vừa trễ vừa sớm, nghỉ giữa ca và ca qua đêm; giữ tổng giờ tính lương riêng.

## 3. Giao diện

**Tệp:** `src/modules/hr-attendance/ui/timesheet-board.tsx`, component lịch tháng, danh sách và hộp thoại tháng mới, `src/modules/hr-attendance/ui/day-dialog.tsx` nếu cần.

- [ ] Thêm lựa chọn lịch tháng/dòng, bộ lọc nhân viên phù hợp và tổng theo nhân viên; hỗ trợ điện thoại.
- [ ] Cho phép mở sửa từng ngày từ ô lịch và từng dòng; duy trì các thao tác hiện có, kiểm soát khả năng sửa theo quyền.
- [ ] Hộp thoại chọn tháng, nhân viên CSKH và nhập giờ dự kiến/thực tế theo từng ngày, chỉ gửi ngày đã đổi; trình bày lỗi và bảo toàn dữ liệu nhập khi lưu không thành công.
- [ ] Rà soát trạng thái chỉ xem, không có nhân viên, tháng đã chốt và các dữ liệu cũ bất thường.

## 4. Xác minh

- [ ] Đọc hướng dẫn Next.js liên quan trước khi sửa mã, kiểm tra TypeScript và giao diện local với dữ liệu hiện có mà không tạo dữ liệu thử tồn dư.
- [ ] Rà soát phân quyền, giao dịch, lỗi và thay đổi chưa commit; cập nhật tài liệu kiến trúc nếu cần.
