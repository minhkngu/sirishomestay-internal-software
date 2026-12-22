# Duyệt ứng lương và trang Duyệt tập trung — kế hoạch triển khai

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Nhân viên gửi yêu cầu ứng lương, người duyệt duyệt hoặc từ chối, nhân sự chi; trang Duyệt có nút Duyệt, Từ chối ngay tại dòng cho cả ba loại đơn.

**Architecture:** Mở rộng bảng `hr_salary_advances` (thêm trạng thái `requested`, `rejected`, `cancelled` và vài cột) theo mẫu luồng sửa chấm công (`hr-attendance/server/corrections`): người duyệt chọn ở Cài đặt, nút Telegram `ad:`. Trang Duyệt (`approvals`, tầng 7) gọi các action công khai sẵn có của `payments`, `hr-attendance` và action mới của `hr-payroll`.

**Tech Stack:** Next.js 16, Drizzle + Postgres (`npm run db:generate`), zod, Vitest + PGlite, React 19.

**Spec:** `docs/superpowers/specs/2026-12-22-duyet-ung-luong-design.md`

## Global Constraints

- Chuỗi giao diện, comment, lỗi bằng tiếng Việt; không sửa tay file trong `drizzle/`.
- Mã đặt trong module sở hữu: luồng yêu cầu ở `hr-payroll` (tầng 5, không import `payments` tầng 6); `approvals` (tầng 7) chỉ gọi cổng công khai (`actions.ts`, `index.ts`) của module khác. File chứa `register*(` phải được import trong `src/modules/registrations.ts`; file `'use server'` import `'@/modules/registrations'` ngay sau `'use server'`.
- `CLAUDE.md`: **không commit, không tạo nhánh**; chỉ chạy kiểm tra khi người dùng yêu cầu. Kế hoạch viết test nhưng chưa chạy; Task 8 là nơi chạy. Vì vậy không có bước commit.
- "Thêm mới" luôn là popup (`FormDialog`), không điều hướng sang trang mới.
- Giữ nguyên `pending` (Chờ chi) và `paid` (Đã chi) hiện có; khoản nhân sự ghi trực tiếp vẫn vào thẳng `pending`.
- Người duyệt không tự duyệt yêu cầu của mình, trừ quản trị viên. Quyền Duyệt chi ở đây không xét cơ sở (hồ sơ nhân sự không gắn cơ sở).
- Dữ liệu mẫu và kiểm thử dùng PGlite hoặc phải xoá sạch.

## Review Focus

1. **Tính lương không được trừ khoản chưa chi**: `requested`, `rejected`, `cancelled` không vào bảng lương. Test ở Task 2.
2. Mỗi nhân viên chỉ một yêu cầu `requested`; gửi trùng đồng thời bị chặn bởi ràng buộc DB, không chỉ kiểm trong mã. Test ở Task 2.
3. Nhân sự không sửa, xoá, chi được khoản đang `requested`; người ngoài danh sách duyệt không duyệt được; không tự duyệt. Test ở Task 3.
4. Duyệt phải kiểm kỳ lương như khi ghi khoản ứng (`assertAdvanceAllocationUnrecorded`), nếu không khoản duyệt vào kỳ đã ghi thực chi. Test ở Task 3.
5. Trang Duyệt: nhân viên chỉ thấy yêu cầu của mình, người duyệt thấy mọi yêu cầu, quyền xem Bảng lương thấy tất cả; nút ở dòng chỉ hiện khi đúng quyền của từng loại đơn. Test ở Task 4 và 6.

---

### Task 1: Dữ liệu và miền trạng thái

**Files:**
- Modify: `src/db/schema/hr.ts`, `src/modules/hr-payroll/domain/advance-status.ts`
- Create: `src/modules/hr-payroll/domain/advance-approvers.ts`, file migration do `npm run db:generate` sinh
- Test: `tests/unit/advance-request-domain.test.ts` (mới)

**Interfaces:**
- Produces: bảng `hr_salary_advances` thêm cột `reason text not null default ''`, `decided_by uuid null` (tham chiếu `user_profiles`), `decided_at timestamptz null`, `reject_reason text not null default ''`, `telegram_messages jsonb not null default '[]'`; ràng buộc trạng thái `('requested','pending','paid','rejected','cancelled')`; chỉ mục duy nhất một dòng `requested` cho mỗi `employee_id` (`where status = 'requested'`); bảng `hr_salary_advance_prompts` (`chat_id`, `message_id`, `advance_id` xoá theo khoản, `user_id`, `created_at`, khoá chính `(chat_id, message_id)`).
- Produces (miền): `ADVANCE_STATUSES` giữ `['pending','paid']`; thêm `ADVANCE_REQUEST_STATUSES = ['requested','rejected','cancelled']`, `AllAdvanceStatus`, `advanceStatusLabel(status: string): string` (Chờ duyệt, Chờ chi, Đã chi, Bị từ chối, Đã rút), `COUNTED_ADVANCE_STATUSES = ['pending','paid']` (trạng thái được tính vào lương); `ADVANCE_APPROVERS_KEY = 'salaryAdvanceApprovers'`, `advanceApproversSchema` (`{ userIds: uuid[] }` tối đa 100), kiểu `AdvanceApproverIds = ReadonlySet<string> | null`, `canDecideAdvance(ctx, request: { createdBy: string }, approverIds): boolean` = `can(ctx,'payments_approve') && (approverIds === null || approverIds.has(ctx.userId)) && (ctx.isAdmin || request.createdBy !== ctx.userId)`.

- [ ] **Step 1: Viết test** `advance-request-domain.test.ts`: nhãn từng trạng thái; `canDecideAdvance` với người có quyền Duyệt chi, người không có, chưa chọn ai (`null`), đã chọn danh sách (quản trị viên ngoài danh sách bị từ chối), tự duyệt bị từ chối, quản trị viên trong danh sách tự duyệt được.
- [ ] **Step 2: Sửa schema** `hr.ts` như phần Interfaces (kèm kiểu cho `telegramMessages`), rồi `npm run db:generate`.
- [ ] **Step 3: Viết miền** hai file `advance-status.ts`, `advance-approvers.ts` theo Interfaces.

### Task 2: Tính lương chỉ đếm khoản đã duyệt, nhân sự không đụng yêu cầu chưa duyệt

**Files:**
- Modify: `src/modules/hr-payroll/server/payroll/service.ts`, `src/modules/hr-payroll/server/adjustments/{service,schemas}.ts`
- Test: `tests/integration/hr-advance-request-payroll.test.ts` (mới; dựng theo `hr-advance-status.test.ts`)

**Interfaces:**
- Consumes: `COUNTED_ADVANCE_STATUSES` (Task 1).
- Produces: `updateSalaryAdvance`, `deleteSalaryAdvance`, `setSalaryAdvanceStatus` chỉ chạy trên khoản `pending` hoặc `paid`.

- [ ] **Step 1: Viết test**: `bảng lương không trừ khoản requested, rejected, cancelled (chèn trực tiếp bằng DB)` cho cả hai truy vấn (tổng khoản ứng và các khoản thu hồi); `nhân sự không sửa, xoá, đổi trạng thái được khoản requested` (lỗi tiếng Việt nêu "đang chờ duyệt"); `ghi trực tiếp vẫn vào pending như cũ`; `hai yêu cầu requested của một nhân viên: lần chèn thứ hai vi phạm chỉ mục duy nhất`.
- [ ] **Step 2: `payroll/service.ts`**: hai truy vấn đọc `hrSalaryAdvances` (khoảng dòng 72 và 78) thêm điều kiện `inArray(hrSalaryAdvances.status, COUNTED_ADVANCE_STATUSES)`.
- [ ] **Step 3: `adjustments/service.ts`**: thêm hàm nội bộ `assertCounted(row)` ném `ValidationError('Khoản ứng đang chờ duyệt hoặc đã đóng, chỉ người duyệt xử lý được')` khi trạng thái ngoài `pending|paid`; gọi trong `updateSalaryAdvance`, `deleteSalaryAdvance`, `setSalaryAdvanceStatus`. `advanceStatusSchema` vẫn chỉ nhận `ADVANCE_STATUSES`.

### Task 3: Dịch vụ gửi, duyệt, từ chối, rút

**Files:**
- Create: `src/modules/hr-payroll/server/adjustments/requests.ts`
- Modify: `src/modules/hr-payroll/server/adjustments/{schemas,actions}.ts`, `src/modules/hr-payroll/{actions,index}.ts`
- Test: `tests/integration/hr-advance-request.test.ts` (mới)

**Interfaces:**
- Consumes: Task 1, `getMyEmployeeId`, `lockPayroll`, `assertAdvanceAllocationUnrecorded` (xuất nó từ `service.ts` cho `requests.ts` dùng), `readAppSetting`, `writeAppSetting`, `loadAccessContext`.
- Produces: `requestSalaryAdvance(db, ctx, input: unknown): Promise<AdvanceRow>` (schema `advanceRequestSchema`: `amount` số đồng nguyên dương, `method`, `paidOn` ngày cần không trước hôm nay, `reason` 1 đến 500 ký tự); `cancelSalaryAdvanceRequest(db, ctx, id: string)`; `approveSalaryAdvance(db, ctx, id: string): Promise<AdvanceRow>`; `rejectSalaryAdvance(db, ctx, input: unknown /* { id, reason } */): Promise<AdvanceRow>`; `loadAdvanceApproverIds(db): Promise<AdvanceApproverIds>`; `listAdvanceApprovers(db): Promise<AdvanceApproverRow[]>` (cùng dạng `CorrectionApproverRow`, người có quyền `payments_approve`); `saveAdvanceApprovers(db, ctx, input: unknown): Promise<string[]>` (quản trị, chỉ chọn người đang hoạt động có `payments_approve`); actions `requestSalaryAdvanceAction`, `cancelSalaryAdvanceRequestAction`, `approveSalaryAdvanceAction`, `rejectSalaryAdvanceAction`, `saveAdvanceApproversAction` xuất qua `hr-payroll/actions.ts`, các hàm dịch vụ xuất qua `index.ts`.

- [ ] **Step 1: Viết test**: nhân viên có hồ sơ gửi được, trạng thái `requested`, `createdBy` là chính họ, `startMonth` theo `paidOn`; tài khoản không có hồ sơ bị từ chối; gửi lần hai khi còn `requested` bị từ chối (lỗi rõ, không phải lỗi DB thô); ngày cần trước hôm nay bị từ chối; rút khi còn `requested` được, người khác rút không được, rút khi đã duyệt không được; duyệt: người có `payments_approve` duyệt thì sang `pending`, ghi `decided_by`, `decided_at`; không có quyền thì bị từ chối; tự duyệt bị từ chối, quản trị viên tự duyệt được; đã chọn danh sách thì người ngoài danh sách không duyệt được; duyệt vào kỳ đã ghi thực chi bị từ chối; từ chối cần lý do, ghi `reject_reason`; duyệt hai lần: lần hai báo đã xử lý; ghi nhật ký (`hr_advance`) cho từng bước; `saveAdvanceApprovers` chỉ nhận người có `payments_approve`.
- [ ] **Step 2: Cài đặt** theo Interfaces, mỗi bước trong một transaction khoá dòng (`for('update')`), `recordAudit` entity `hr_advance`, `lockPayroll(tx, startMonth)` rồi `assertAdvanceAllocationUnrecorded` khi duyệt. Gửi: kiểm trước "đã có yêu cầu chờ" để trả lỗi tiếng Việt, ràng buộc DB là lưới an toàn (bắt lỗi trùng chỉ mục và trả cùng thông báo).
- [ ] **Step 3: Actions** theo mẫu `corrections/actions.ts`: `toActionResult`, `revalidatePath('/my-advances')`, `/hr/advances`, `/approvals`; `approve` và `reject` gọi tin Telegram ở Task 5 qua `runAfterSafe` (để trống ở task này, nối ở Task 5).

### Task 4: Nguồn dữ liệu cho trang Duyệt

**Files:**
- Modify: `src/domain/approvals.ts`, `src/modules/hr-payroll/server/adjustments/approval-feed.ts`, `src/modules/payments/server/requests/approval-feed.ts`
- Test: `tests/unit/approvals.test.ts`, `tests/integration/approvals.test.ts` (mở rộng)

**Interfaces:**
- Produces: `ApprovalItem` thêm `revision: number | null` (chỉ đề nghị chi có số; còn lại null); `listAdvanceApprovalFeed(db, ctx)` mới: người xem thấy yêu cầu của chính mình, mọi yêu cầu nếu `canDecideAdvance` hoặc `canView(ctx,'hr_payroll')`, bỏ qua `cancelled`; `requested` → state `waiting`, nhãn "Chờ duyệt", `action: 'approve'` khi `canDecideAdvance`; `pending` → "Chờ chi", `action: 'pay'` khi `can(ctx,'hr_payroll')`; `paid` → `done`; `rejected` → `rejected` kèm `reason`, `decidedByName`.

- [ ] **Step 1: Viết test**: nhân viên chỉ thấy yêu cầu của mình; người duyệt thấy mọi `requested` và nút `approve`; quyền Bảng lương thấy tất cả và `pay` ở `pending`; người không liên quan không thấy gì; `cancelled` không hiện; `rejected` vào lịch sử với lý do; đề nghị chi có `revision`; các mục sửa chấm công `revision` null. Cập nhật mọi chỗ dựng `ApprovalItem` trong test cũ cho trường mới.
- [ ] **Step 2: Cài đặt** như Interfaces; `listApprovalFeed` của `payments` đưa `r.revision` vào mục; `listCorrectionApprovalFeed` đặt `revision: null`.

### Task 5: Telegram cho yêu cầu ứng lương

**Files:**
- Create: `src/modules/hr-payroll/server/adjustments/{notify,telegram-actions}.ts`
- Modify: `src/lib/telegram/notifications.ts`, `src/lib/telegram/deep-link.ts`, `src/app/api/telegram/webhook/route.ts`, `src/modules/hr-payroll/index.ts`, `src/modules/hr-payroll/server/adjustments/actions.ts`
- Test: `tests/integration/hr-advance-request-telegram.test.ts` (mới), `tests/unit/telegram-deep-link.test.ts` (mở rộng nếu có)

**Interfaces:**
- Consumes: Task 3. Mẫu: `hr-attendance/server/corrections/{notify,telegram-actions}.ts`.
- Produces: loại tin `salary_advance_request` trong `TelegramRealtimeEventType` và `TELEGRAM_NOTIFICATION_EVENTS` (mẫu mặc định có biến `nhan_vien`, `so_tien`, `hinh_thuc`, `ngay_can`, `ly_do`), không đưa vào `TELEGRAM_EVENTS_WITH_OWN_SETTINGS`; tiền tố deep link `ad_: '/approvals?focus='` trong `PREFIX_MAP` của `deep-link.ts` (ghép với id nên ra `/approvals?focus=<id>`; trang Duyệt bỏ qua tham số này); `ADVANCE_CALLBACK_PREFIX = 'ad:'`; `notifyAdvanceRequested(db, row, actor)`, `notifyAdvanceDecided(db, row, actor)`; `handleAdvanceCallback(db, ctx, data, chatId, sendPrompt)` và `handleAdvanceReply(db, ctx, chatId, replyToMessageId, reason)` cùng khuôn với bản chấm công (dùng bảng `hr_salary_advance_prompts`).

- [ ] **Step 1: Viết test**: tin yêu cầu mới có hai nút `ad:a:<id>` và `ad:r:<id>` và gửi cho từng người duyệt đã liên kết Telegram và còn quyền duyệt; callback `a` duyệt thật rồi đóng tin; callback `r` gửi tin hỏi lý do và lưu prompt, trả lời lý do thì từ chối; người không được duyệt nhận thông báo từ chối quyền; tin kết quả tới nhân viên đã liên kết; bỏ qua khi `inSandboxRuntime()` (đã chặn sẵn ở lớp gửi); `resolveTelegramStartParam('ad_<uuid>')` ra `/approvals?focus=<uuid>`.
- [ ] **Step 2: Cài đặt** các file theo mẫu chấm công; đăng ký sự kiện ở `notifications.ts`; thêm nhánh `data.startsWith(ADVANCE_CALLBACK_PREFIX)` và nhánh trả lời lý do ở `webhook/route.ts` cạnh nhánh `ac:`; nối `notifyAdvanceRequested` vào `requestSalaryAdvanceAction`, `notifyAdvanceDecided` vào action duyệt, từ chối bằng `runAfterSafe`; lưu `telegram_messages` của các tin đã gửi để đóng tin khi đã xử lý hoặc đã rút.

### Task 6: Trang Duyệt có nút ở từng dòng

**Files:**
- Modify: `src/modules/approvals/ui/approval-list.tsx`, `src/app/(app)/approvals/page.tsx`
- Create: `src/modules/approvals/ui/approval-actions.tsx`
- Test: `tests/e2e/approvals.spec.ts` (mở rộng hoặc tạo)

**Interfaces:**
- Consumes: `approvePaymentRequestAction({ id, revision })`, `returnPaymentRequestAction({ id, revision, reason })` (payments); `approveCorrectionAction(id)`, `rejectCorrectionAction({ id, reason })` (hr-attendance); `approveSalaryAdvanceAction(id)`, `rejectSalaryAdvanceAction({ id, reason })` (hr-payroll).
- Produces: `ApprovalActions({ item }: { item: ApprovalItem })` (client).

- [ ] **Step 1: `approval-actions.tsx`**: với `item.action === 'approve'` hiện **Duyệt** (gọi action theo `item.kind`, đề nghị chi truyền `item.revision`) và **Từ chối** (hộp thoại nhập lý do bắt buộc rồi gọi action từ chối/trả lại tương ứng); xong thì `router.refresh()`, lỗi thì `toast.error`; khi đang gửi thì khoá nút. `item.action === 'pay'` giữ liên kết **Chi** mở `item.href`.
- [ ] **Step 2: `approval-list.tsx`**: cột cuối dùng `ApprovalActions` thay cho liên kết chữ; dòng vẫn có liên kết tiêu đề tới màn gốc. Trên điện thoại (`data-cards`) nút xuống dòng gọn, không tràn.
- [ ] **Step 3: Viết e2e (không chạy)**: nhân viên gửi yêu cầu ở `/my-advances`; quản trị viên mở `/approvals`, bấm Duyệt ngay tại dòng, dòng chuyển sang Chờ chi; thử Từ chối có lý do và thấy ở Lịch sử.
- [ ] **Step 4: Xem bằng trình duyệt** với dữ liệu mẫu cục bộ: ba loại đơn đều duyệt, từ chối được; lý do rỗng bị chặn; sau khi xử lý dòng cập nhật.

### Task 7: Giao diện nhân viên và Cài đặt

**Files:**
- Create: `src/modules/hr-payroll/ui/advance-request-dialog.tsx`, `src/modules/hr-payroll/ui/advance-approvers.tsx`
- Modify: `src/app/(app)/my-advances/page.tsx`, `src/modules/hr-payroll/ui/advance-list.tsx`, `src/modules/hr-payroll/ui.ts`, `src/app/(app)/settings/{page,settings-tabs}.tsx`, `src/app/(app)/hr/advances/page.tsx`

**Interfaces:**
- Consumes: Task 3 (`requestSalaryAdvanceAction`, `cancelSalaryAdvanceRequestAction`, `saveAdvanceApproversAction`, `listAdvanceApprovers`), `advanceStatusLabel`.
- Produces: `AdvanceRequestDialog({ employeeId })` (popup `FormDialog` size `sm`: số tiền, hình thức, ngày cần, lý do); `AdvanceApprovers({ approvers })` (cùng dạng `CorrectionApprovers`, lời giải thích "chưa chọn ai thì người có quyền Duyệt chi duyệt được").

- [ ] **Step 1: `/my-advances`**: truyền `rows` đủ mọi trạng thái (thêm `reason`, `rejectReason`), nút **Gửi yêu cầu ứng lương** mở popup; sau khi gửi `router.refresh()`. `AdvanceList` thêm cột trạng thái dùng `advanceStatusLabel`; ở trang cá nhân, dòng `requested` có nút **Rút**, dòng `rejected` hiện lý do.
- [ ] **Step 2: `/hr/advances`** (nhân sự): dòng `requested`, `rejected`, `cancelled` không có nút sửa, xoá, chi (theo `canEdit` và trạng thái), hiện nhãn trạng thái; `pending` và `paid` như cũ.
- [ ] **Step 3: Cài đặt**: `settings/page.tsx` nạp `listAdvanceApprovers` (bỏ `telegramId` như phần chấm công), `settings-tabs.tsx` hiện `AdvanceApprovers` cạnh `CorrectionApprovers`, chỉ người có quyền chỉnh Cài đặt thấy nút bấm.
- [ ] **Step 4: Xem bằng trình duyệt** popup trên máy tính và điện thoại: gửi, lỗi trùng yêu cầu, rút, thấy lý do từ chối; Esc đóng popup về đúng URL cũ.

### Task 8: Tài liệu, kiểm tra

**Files:**
- Modify: `docs/architecture.md`, `docs/index.html`, trang tóm tắt thiết kế và kế hoạch (trạng thái)

- [ ] **Step 1:** `docs/architecture.md`: ghi luồng yêu cầu ứng lương ở `hr-payroll`, trang Duyệt có nút ở dòng, người duyệt ứng lương ở Cài đặt (ngày 22/12/2026).
- [ ] **Step 2: Cập nhật trạng thái** trong trang tóm tắt, `docs/index.html` và đổi "Chờ duyệt" của thiết kế thành "Đã duyệt".
- [ ] **Step 3: Chỉ khi người dùng yêu cầu**, chạy: test hẹp từng task (`npx vitest run <file>`), rồi `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm test`. Lỗi nào dùng `ai-rules-handling-failures` trước khi chạy lại.

Expected: mọi lệnh thoát 0; nếu chưa được yêu cầu chạy thì báo rõ "chưa chạy kiểm tra".
