# Ngày nghỉ chung Implementation Plan

**Goal:** Một trang ngày nghỉ cho mọi nhân viên, hiển thị hậu quả đúng theo bộ phận mà không ghi sang Vi phạm.
**Architecture:** Dùng bản ghi `hr_attendance` và công thức bảng lương hiện có làm nguồn duy nhất; chỉ cung cấp số tiền theo dòng cho người có quyền xem bảng lương. Dùng lịch ca hiện hành và AttendanceForm cho CSKH, không tạo bảng mới.
**Tech Stack:** Next.js, React, TypeScript, Drizzle.
**Spec:** docs/superpowers/specs/2026-12-02-nghi-khong-bao-truoc-muc-phat-design.md

## Ràng buộc
- Không subagent; không chạy test, lint hoặc e2e trừ khi web báo lỗi hoặc chuẩn bị PR, theo CLAUDE.md.
- Không tạo bản ghi Vi phạm; kỳ đã chốt, quyền và dữ liệu cũ giữ nguyên.

## Công việc
1. Dùng quyền chấm công để đọc ngày nghỉ và ca của cả hai nhóm; với quyền bảng lương, trích số phạt từ đúng dòng lương theo ID chấm công, kể cả kỳ đã chốt; không chuyển snapshot hoặc mức lương thô đến client.
2. Đổi menu và danh sách thành Ngày nghỉ, thêm cột nhóm, hậu quả, lọc và popup cho phép chọn ca CSKH, loại nghỉ và báo trước; giữ sửa, xoá và khóa kỳ.
3. Bổ sung kiểm thử quy đổi hậu quả, quyền và dữ liệu cũ; typecheck, kiểm tra diff và giao diện local.

## Trạng thái

Đã triển khai trang chung, bộ lọc nhóm, chọn ca và hậu quả theo quyền. Đã thêm kiểm thử hàm hiển thị; chưa chạy kiểm thử theo quy định của dự án. Typecheck và kiểm tra giao diện local được thực hiện khi hoàn tất.
