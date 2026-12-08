# Yêu cầu thanh toán — kế hoạch triển khai

> Làm ngay trong phiên (superpowers:executing-plans), không dùng subagent.

**Mục tiêu:** phiếu đề nghị chi → duyệt → chi, ghi thẳng vào dữ liệu sẵn có; duyệt được qua Telegram.

**Thiết kế:** `docs/superpowers/specs/2026-12-08-yeu-cau-thanh-toan-design.md`

**Kiến trúc:** module `payments` tầng 6. Chi tiền = một transaction gọi service sẵn có của `cashbook`, `purchasing`, `short-term`, `hr-payroll` (truyền `tx` thay `db`) rồi đổi trạng thái phiếu.

## Ràng buộc chung

- Không chạy test, lint, typecheck khi chưa được yêu cầu (CLAUDE.md). Test vẫn viết.
- Không commit khi chưa được bảo. Không chạy migration lên DB đang dùng khi chưa được đồng ý.
- Chuỗi giao diện, comment tiếng Việt; giao diện theo `docs/front-end-design.md`.

## Review Focus

1. Hai người cùng bấm Đã chi → chỉ một lần ghi.
2. Phiếu bị sửa sau khi người duyệt đã mở → duyệt phải bị chặn (`revision`).
3. Khoản ứng, bảng lương đổi sau khi duyệt → chi bị chặn, không ghi gì.
4. Service gốc từ chối (thiếu quyền, kỳ lương đã khoá) → phiếu vẫn Chờ chi.
5. Người không có quyền Bảng lương không thấy phiếu lương của người khác, kể cả tệp đính kèm.

## Việc

1. **Dữ liệu, quyền:** `src/db/schema/payments.ts` (`payment_requests`, `payment_request_events`, `payment_request_sources`, `payment_telegram_prompts`); quyền `payments`, `payments_view`, `payments_approve`, `payments_pay` trong `src/domain/access.ts` và `src/db/schema/users.ts`; tầng 6 trong `eslint.config.mjs`; `npm run db:generate`.
2. **Dịch vụ:** `domain/payment-request.ts` (nhãn, kiểu, luật quyền thuần), `server/requests/{schemas,access,service}.ts`: `createRequest`, `updateRequest`, `approveRequest`, `returnRequest`, `deleteRequest`, `listRequests`, `getRequest`.
3. **Chi sửa chữa, mua sắm, hoàn ứng:** `server/requests/pay.ts` `payRequest(db, ctx, input)`; `server/requests/sources.ts` liệt kê khoản gốc.
4. **Ứng lương, chi lương:** nhánh tương ứng trong `pay.ts` và `sources.ts`.
5. **Giao diện:** `/payments`, `/payments/new` (+ popup chặn), `/payments/[id]`; menu; tệp đính kèm `payment_request`.
6. **Telegram:** sự kiện `payment_request`, `payment_request_salary`; nút Duyệt / Từ chối / Mở phiếu; hỏi lý do bằng tin trả lời.
7. **Rà soát:** test ở `tests/integration/payment-requests.test.ts`, tài liệu `docs/architecture.md`.

## Quyết định khác bản thiết kế

- Ứng lương không chọn "tháng bắt đầu trừ": hệ thống sẵn có luôn trừ từ kỳ lương của tháng chi.
- Duyệt kèm `revision` để không duyệt nhầm số vừa bị sửa.

## Sửa đổi: một đợt nhiều khoản (08/12/2026)

Thay cho mục 3, 4 và 6 ở trên. Phiếu không còn "loại"; nội dung nằm trong `data.lines` (khoản + người nhận). Bỏ ứng lương, chi lương và sự kiện `payment_request_salary`. `contacts` thêm ba cột ngân hàng (migration `0080`). Chi tiền gọi `cashbook`, `purchasing`, `short-term`.
