# Đơn giá tăng ca buồng phòng Implementation Plan

**Goal:** Tính tăng ca buồng phòng theo lương tháng và số giờ công chuẩn của tháng, giữ nguyên kỳ đã chốt.
**Architecture:** Tính chính xác bằng phân số ở domain payroll, tách thời gian theo ngày và mức lương hiệu lực; lưu đơn giá hiển thị cùng dòng lương, giữ snapshot cũ. Ẩn trường nhập đơn giá riêng nhưng giữ dữ liệu cũ.
**Tech Stack:** Next.js, TypeScript, Drizzle/Postgres.
**Spec:** docs/superpowers/specs/2026-12-02-don-gia-tang-ca-buong-phong-design.md

## Ràng buộc
- Không subagent; không chạy unit/integration/e2e/lint trừ khi web báo lỗi hoặc chuẩn bị PR theo CLAUDE.md. Không sửa bảng dữ liệu chính.
- Không thay công thức ngày lễ, không cộng phụ cấp hay hệ số chưa yêu cầu; kỳ đã chốt giữ nguyên.

## Công việc
1. Viết test số ngày tháng, giờ sau nghỉ giữa ca, ca qua tháng/đổi mức, dữ liệu cũ và thiếu lịch; tính đúng bằng phân số, làm tròn cuối dòng.
2. Lưu đơn giá hiển thị trên dòng tăng ca; bảo đảm bản chốt cũ tiếp tục đọc đơn giá lịch sử, không lấy mức mới.
3. Bỏ nhập/hiển thị đơn giá tăng ca riêng khỏi hồ sơ; giữ nguyên giá trị cũ trong dữ liệu khi sửa các trường khác.
4. Kiểm tra typecheck, diff và giao diện local; ghi lại kiểm thử chưa chạy.
