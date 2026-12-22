# Phiếu chỉ có tổng và khoản chi chung — kế hoạch triển khai

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Cho khoản chi (Thu chi) không thuộc cơ sở nào ("Chung") và cho phiếu thanh toán Sửa chữa, Khác lập bằng một tổng tiền, chi ghi một dòng Thu chi.

**Architecture:** Thêm `facilityCount` vào `AccessContext` để biết ai "xem được tất cả toà"; cột cơ sở của bảng chi cho phép trống; phiếu lưu thêm `data.lumpSum` và `data.lumpAdjustment` (JSON, không migration) và có nhánh riêng khi chi, hoàn, chỉnh giá, hiển thị. Phiếu không có `lumpSum` chạy y như cũ.

**Tech Stack:** Next.js 16, Drizzle + Postgres (migration bằng `npm run db:generate`), zod, Vitest + PGlite, React 19.

**Spec:** `docs/superpowers/specs/2026-12-22-phieu-chi-chi-co-tong-design.md`

## Global Constraints

- Chuỗi giao diện, comment, thông báo lỗi bằng tiếng Việt; không sửa tay file trong `drizzle/`.
- Mã mới đặt trong module sở hữu (`cashbook`, `payments`, `platform`, `src/domain`); không vượt ranh giới module (xem `docs/architecture.md`).
- `CLAUDE.md` của repo: **không commit, không tạo nhánh**; chỉ chạy kiểm tra khi người dùng yêu cầu. Kế hoạch này viết test nhưng chưa chạy; Task 8 là nơi chạy, chỉ khi người dùng bảo. Vì vậy không có bước commit.
- Dữ liệu mẫu và kiểm thử dùng PGlite hoặc phải xoá sạch; không ghi vào DB chính.
- Khoản **thu** (hợp đồng, hoá đơn) không đổi. Mua hàng, Hoàn ứng, Hoàn tiền khách vẫn nhập tiền từng khoản.
- Khoản Chung chỉ quản trị viên và người `seesAllFacilities` (có quyền Thu chi) thao tác và xem được.
- Phiếu cũ (không có `lumpSum`) giữ nguyên mọi hành vi, kể cả phiếu chỉ có khoản không cơ sở.

## Review Focus

1. Phiếu cũ chỉ có khoản không cơ sở (mua hàng, hoàn ứng) vẫn thấy được như trước: luật "phiếu chung" chỉ áp cho phiếu có `lumpSum`. Test ở Task 4.
2. Người xem được tất cả toà thấy dòng Chung, người một cơ sở không thấy, quản trị viên thấy. Chú ý `or(undefined, isNull(...))` lọc nhầm khi `scope` là null. Test ở Task 2.
3. Phiếu chỉ tổng có khoản `amount: 0`: mọi chỗ cộng từ khoản (form, hộp thoại chi, tổng trước điều chỉnh, Telegram) phải dùng tổng của phiếu. Test ở Task 4 và 5.
4. Xoá hoặc mở lại phiếu chỉ tổng gỡ đúng một dòng Thu chi (kể cả dòng Chung) và hoàn tiền mặt đúng một lần. Test ở Task 5.
5. Chế độ xem thử quyền giữ `facilityCount` nên khoản Chung ẩn hoặc hiện đúng theo tài khoản đích. Test ở Task 1.

---

### Task 1: Biết ai xem được tất cả toà

**Files:**
- Modify: `src/domain/access.ts`, `src/modules/platform/server/load-context.ts`, `src/modules/platform/server/sandbox/state.ts`
- Test: `tests/unit/access-all-facilities.test.ts` (mới), `tests/unit/sandbox-state.test.ts`

**Interfaces:**
- Produces: `AccessContext.facilityCount?: number` (tổng số cơ sở lúc nạp quyền); `seesAllFacilities(ctx: AccessContext): boolean`.

- [ ] **Step 1: Viết test `access-all-facilities.test.ts`** với các ca: quản trị viên → true; thiếu `facilityCount` → false; 2 trên 3 cơ sở → false; 3 trên 3 → true; hệ thống 0 cơ sở → false. Thêm vào `sandbox-state.test.ts`: `buildSandboxContext` giữ `facilityCount` của tài khoản đích.
- [ ] **Step 2: Cài đặt** `seesAllFacilities` trong `src/domain/access.ts`: `ctx.isAdmin || (facilityCount > 0 && facilityIds.size >= facilityCount)`. `loadAccessContext` thêm một truy vấn đếm bảng `facilities` đặt vào `facilityCount`. `buildSandboxContext` chép `facilityCount: target.facilityCount`. Trường tuỳ chọn nên chỗ khác dựng `AccessContext` không phải sửa.

### Task 2: Thu chi nhận khoản Chung (phía máy chủ)

**Files:**
- Modify: `src/db/schema/cashbook.ts`, `src/modules/cashbook/server/cashbook/{schemas,service}.ts`, `src/domain/cashbook.ts`, `src/modules/dashboard/server/telegram-digests.ts` (chỉ kiểm, không đổi hành vi)
- Create: file migration do `npm run db:generate` sinh
- Test: `tests/integration/cashbook-common-expense.test.ts` (mới)

**Interfaces:**
- Consumes: `seesAllFacilities` (Task 1).
- Produces: `expenses.facilityId: string | null`; `expenseInput.facilityId: string | null` (mặc định null); trong `service.ts` hàm nội bộ `assertCashFacility(ctx, facilityId: string | null): void`; `removeRequestExpenses` nhận `lines: { facilityId: string | null; amount: number }[]`; `LedgerRow.facilityId: string | null`.

- [ ] **Step 1: Viết test** (PGlite, dùng cách dựng của `tests/integration/cashbook.test.ts`): `thêm khoản chi Chung bằng quản trị viên`; `người một cơ sở thêm khoản Chung bị từ chối`; `người xem tất cả toà (không phải quản trị) thêm, sửa, xoá khoản Chung được`; `listCashbook: quản trị viên và người xem tất cả toà thấy dòng Chung, người một cơ sở không thấy`; `lọc theo một cơ sở thì không hiện dòng Chung`; `chọn phòng khi không có cơ sở bị từ chối`; `removeRequestExpenses gỡ dòng Chung khớp số tiền`.
- [ ] **Step 2: Bỏ `.notNull()` ở `facilityId` của `expenses`**, chạy `npm run db:generate` để sinh migration.
- [ ] **Step 3: Cài đặt** `assertCashFacility`: `null` → `assertCan(ctx, 'cashbook')` rồi ném `ForbiddenError('Khoản chi chung chỉ quản trị viên và người xem được tất cả toà thao tác được')` nếu không `seesAllFacilities`; khác null → `assertCan(ctx, 'cashbook', facilityId)`. Dùng trong `addExpense`, `updateExpense` (cơ sở cũ và mới), `deleteExpense` (kèm `assertCanDelete(ctx, 'cashbook', facilityId ?? undefined)`), `removeRequestExpenses`. `assertRoomInFacility` nhận `facilityId | null` và từ chối khi có phòng mà không có cơ sở.
- [ ] **Step 4: Phạm vi xem.** Trong `listCashbook` và `listExpenseDetails`, điều kiện bảng chi: nếu `scope` là null thì không lọc; ngược lại `or(inScope(expenses.facilityId, scope), includeCommon ? isNull(expenses.facilityId) : undefined)` với `includeCommon = !input.facilityId && seesAllFacilities(ctx)`. `expenseLabel` và kiểu `LedgerRow` chấp nhận `facilityId` null.
- [ ] **Step 5: Kiểm `telegram-digests.ts`**: truy vấn chi vẫn đúng với cột nullable (khoản Chung không cộng khi lọc theo cơ sở); không đổi hành vi.

### Task 3: Thu chi (giao diện) hiện và nhập khoản Chung

**Files:**
- Modify: `src/modules/cashbook/ui/expense-dialog.tsx`, `src/modules/cashbook/ui/cashbook-list.tsx`, `src/app/(app)/cashbook/page.tsx`

**Interfaces:**
- Consumes: `seesAllFacilities`, `expenseInput.facilityId` null (Task 2).
- Produces: `ExpenseDialog` thêm prop `allowCommon: boolean`.

- [ ] **Step 1:** Trang `cashbook/page.tsx` truyền `allowCommon = seesAllFacilities(ctx)` xuống `ExpenseDialog`.
- [ ] **Step 2:** `ExpenseDialog`: khi `allowCommon`, ô cơ sở có thêm lựa chọn "Chung (không thuộc cơ sở)" giá trị `''`; gửi `facilityId: facilityId || null`; bỏ điều kiện `!facilityId` chặn nút lưu khi `allowCommon`; ô phòng ẩn hoặc rỗng khi không có cơ sở. Khi không `allowCommon` mọi thứ giữ nguyên.
- [ ] **Step 3:** `cashbook-list.tsx`: chỗ `names[r.facilityId]` hiện **Chung** khi `facilityId` null; khi người dùng chọn lọc cơ sở thì ẩn dòng Chung (sửa `matchesPlace` call hoặc lọc trước).
- [ ] **Step 4: Xem bằng trình duyệt** (không chạy test): quản trị viên thêm khoản Chung, thấy nhãn Chung, lọc cơ sở thì mất; mở bằng tài khoản một cơ sở không thấy dòng đó.

### Task 4: Miền phiếu chỉ tổng và luật quyền

**Files:**
- Modify: `src/modules/payments/domain/payment-request.ts`
- Test: `tests/unit/payment-lump-sum.test.ts` (mới)

**Interfaces:**
- Consumes: `seesAllFacilities` (Task 1).
- Produces: `RequestData = { lines: RequestLine[]; lumpSum?: number; lumpAdjustment?: Adjustment | null }`; `isLump(data: RequestData): boolean`; `canBeLump(type: LineType): boolean` (nhóm repair hoặc other); `lumpFacilityIdOf(lines: RequestLine[]): string | null` (mọi khoản cùng có một cơ sở thì id, ngược lại null); `lumpRoomIdOf(lines): string | null` (mọi khoản cùng một phòng thì id); `requestTotal(data): number`; `requestTotalBeforeAdjustment(data): number`; `noticeLines(lines, limit, lump?: boolean)` bỏ dòng tiền từng khoản khi `lump`.

- [ ] **Step 1: Viết test**: `isLump` đúng khi có `lumpSum`; `canBeLump` đúng cho incident, maintenance, manual_repair, manual_other, sai cho purchase, advance, manual_advance, manual_refund; `lumpFacilityIdOf` (một cơ sở, hai cơ sở, có khoản không cơ sở); `requestTotal` và `requestTotalBeforeAdjustment` cho phiếu chỉ tổng có điều chỉnh; `noticeLines` với `lump` không chứa "💰"; **`canSeeRequest`: phiếu lump không khoản nào có cơ sở chỉ quản trị viên, người xem tất cả toà và người lập thấy; phiếu cũ chỉ có khoản không cơ sở vẫn thấy được như trước**.
- [ ] **Step 2: Cài đặt** các hàm trên. `inFacility`: nếu `facilityIdsOf(data)` rỗng thì chỉ đòi `ctx.isAdmin || seesAllFacilities(ctx)` khi `isLump(data)`; phiếu cũ giữ nguyên (đúng, vì danh sách rỗng). Phần còn lại của luật không đổi.

### Task 5: Lập, chi, chỉnh tổng, hoàn phiếu chỉ tổng (máy chủ)

**Files:**
- Modify: `src/modules/payments/server/requests/{schemas,draft,pay,adjust,undo,payout-edit,notify}.ts`
- Test: `tests/integration/payment-lump-sum.test.ts` (mới)

**Interfaces:**
- Consumes: Task 2 (`addExpense` nhận `facilityId: null`, `removeRequestExpenses`), Task 4 (miền).
- Produces: `requestInput.lumpSum?: number`; `adjustInput.index` thành tuỳ chọn (không có `index` là chỉnh tổng); `undoPaidRequest(tx, ctx, request: { id; code; lines; lump?: { facilityId: string | null; amount: number } | null }, refund, options)`.

- [ ] **Step 1: Viết test** (theo cách dựng của `payment-requests.test.ts`): `lập phiếu ba sự cố bằng một tổng, amount phiếu bằng tổng, khoản amount 0`; `từ chối khi có lumpSum mà một khoản mang tiền`; `từ chối khi lumpSum với Mua hàng, Hoàn ứng, Hoàn tiền khách`; `khoản Khác không cơ sở được lập (người xem tất cả toà), người một cơ sở bị từ chối`; `chi phiếu chỉ tổng ghi đúng một dòng Thu chi, số tiền bằng tổng, cơ sở là cơ sở chung của các khoản, nội dung chứa mã phiếu`; `nhiều cơ sở hoặc không cơ sở thì dòng Thu chi là Chung`; `chi tiền mặt trừ sổ tiền mặt một lần theo tổng`; `sự cố vẫn bị giữ sau khi chi`; `chỉnh tổng khi chờ duyệt cần lý do, tăng revision, ghi lumpAdjustment và amount phiếu`; `chỉnh tổng về đúng giá cũ thì bỏ điều chỉnh`; `xoá phiếu đã chi (hoàn) gỡ đúng một dòng Thu chi kể cả dòng Chung và hoàn tiền mặt`; `mở lại phiếu chỉ tổng về Chờ chi`; `phiếu cũ không có lumpSum chạy như trước`.
- [ ] **Step 2: `schemas.ts`**: `requestInput` thêm `lumpSum: money.optional()`; `adjustInput.index` tuỳ chọn.
- [ ] **Step 3: `draft.ts`**: khi có `lumpSum`, kiểm mọi khoản `canBeLump` và không mang `amount` (lỗi tiếng Việt), dựng khoản với `amount: 0`, bỏ `adjustmentOf`, giữ `lumpAdjustment` cũ khi tổng không đổi so với phiếu trước. `data = { lines, lumpSum, lumpAdjustment }`; `amount` phiếu bằng `lumpSum`. Khoản nhập tay loại `manual_other` được bỏ trống cơ sở (cơ sở `null`); `manages` cho khoản không cơ sở đòi `can(ctx,'payments') && seesAllFacilities(ctx)`; các loại nhập tay khác vẫn bắt chọn cơ sở.
- [ ] **Step 4: `pay.ts`**: nếu `isLump(row.data)` thì thay vòng lặp từng khoản bằng một lần ghi: `addExpense` với `amount: lumpSum`, `facilityId: lumpFacilityIdOf(lines)`, `roomId: lumpRoomIdOf(lines)`, `category: expenseCategoryOf(lines[0].type)`, `payee`, nội dung `mã phiếu · tên các khoản` cắt 500 ký tự, `paymentRequestId`; tiền mặt gọi `spendFinanceCash` một lần với `amount: lumpSum`. Vẫn gọi `assertStillOwed` cho từng khoản trước khi ghi. Phần cập nhật trạng thái, nhả khoá nguồn, sự kiện giữ nguyên.
- [ ] **Step 5: `adjust.ts`**: nhánh `isLump`: bỏ qua `canAdjustAmount`, so `data.amount` với `lumpSum`, `from = lumpAdjustment?.from ?? lumpSum`, ghi `data: { ...row.data, lumpSum: amount, lumpAdjustment }`, `amount` phiếu, sự kiện `adjustmentText('Tổng', from, to, reason)`. Nhánh cũ cần `index`.
- [ ] **Step 6: `undo.ts` và `payout-edit.ts`**: `undoPaidRequest` truyền cho `removeRequestExpenses` đúng `[{ facilityId, amount: lumpSum }]` khi `lump`, ngược lại như cũ; `reopenPaidRequest` và chỗ xoá phiếu trong `service.ts` truyền `lump` tính từ `row.data`. Rà `payout-edit.ts` xem còn đọc số từng khoản ở đâu.
- [ ] **Step 7: `notify.ts`**: gọi `noticeLines(row.data.lines, LISTED, isLump(row.data))` và thêm dòng tổng vào tin khi `isLump`.

### Task 6: Hiển thị phiếu chỉ tổng (danh sách, chi tiết, xem nhanh, hộp thoại chi)

**Files:**
- Modify: `src/modules/payments/ui/{request-detail,request-peek,request-dialogs,adjust-dialog}.tsx`

**Interfaces:**
- Consumes: `isLump`, `requestTotal`, `requestTotalBeforeAdjustment` (Task 4); `adjustInput` không `index` (Task 5).

- [ ] **Step 1: `request-detail.tsx`**: dùng `requestTotalBeforeAdjustment(data)` cho giá cũ ở dòng Số tiền; khi `isLump`, mỗi khoản chỉ hiện tên, ghi chú, ảnh, không số tiền; có dòng **Tổng** kèm nút chỉnh (đúng điều kiện `canAdjustPrice`) thay cho nút chỉnh từng khoản; hiện lịch sử `lumpAdjustment` ("Tổng cũ → tổng mới, lý do").
- [ ] **Step 2: `request-peek.tsx`**: bỏ số tiền từng khoản khi `isLump`, thêm dòng Tổng.
- [ ] **Step 3: `request-dialogs.tsx` (hộp thoại chi)**: `cashNeeded` dùng `lumpSum` khi `isLump` và hình thức chi là tiền mặt, thay vì cộng từng khoản (sẽ ra 0).
- [ ] **Step 4: `adjust-dialog.tsx`**: nhận `target` không có `index` khi chỉnh tổng, gọi action không kèm `index`.
- [ ] **Step 5: Xem bằng trình duyệt** phiếu chỉ tổng ở trạng thái chờ duyệt và đã chi, trong chi tiết và xem nhanh.

### Task 7: Form lập phiếu chỉ tổng

**Files:**
- Modify: `src/modules/payments/ui/request-form.tsx`, `src/modules/payments/ui/line-card.tsx`

**Interfaces:**
- Consumes: `requestInput.lumpSum` (Task 5), `canBeLump` (Task 4).
- Produces: `LineCard` thêm prop `hideAmount: boolean`.

- [ ] **Step 1: `request-form.tsx`**: thêm trạng thái `lump: boolean` và `lumpTotal: string`, khởi tạo từ phiếu đang sửa (`editing.data.lumpSum`). Công tắc **Chỉ nhập tổng** chỉ hiện khi nhóm đang chọn là Sửa chữa hoặc Khác. Bật: điền sẵn `lumpTotal` bằng tổng đang cộng; tắt: xoá ô tiền các khoản. Chân form: khi `lump` thì tổng là ô nhập, ngược lại là phép cộng như cũ. Payload khi `lump`: gửi `lumpSum: Number(lumpTotal)` và không gửi `amount` từng khoản.
- [ ] **Step 2: `line-card.tsx`**: `hideAmount` ẩn ô tiền, giá cũ và ô lý do điều chỉnh; ô **Cơ sở** của khoản `manual_other` không bắt buộc (nhãn "Cơ sở (tuỳ chọn)", có lựa chọn trống); các loại khác giữ nguyên. Khoản không cơ sở không hiện ô phòng.
- [ ] **Step 3: Xem bằng trình duyệt**: lập phiếu ba sự cố bằng một tổng, mở lại để sửa, đổi sang nhập từng khoản và ngược lại, lập phiếu Khác không chọn cơ sở bằng quản trị viên, thử bằng tài khoản một cơ sở (bị từ chối có thông báo rõ).

### Task 8: Tài liệu, e2e, kiểm tra

**Files:**
- Modify: `docs/architecture.md`, `docs/index.html`, trang tóm tắt của thiết kế và kế hoạch (trạng thái)
- Create: `tests/e2e/payment-lump-sum.spec.ts`

- [ ] **Step 1:** `docs/architecture.md`: ghi `facilityCount` và `seesAllFacilities` ở hàng `platform`/miền truy cập, khoản chi Chung ở `cashbook`, phiếu chỉ tổng ở `payments` (ngày 22/12/2026).
- [ ] **Step 2: Viết e2e** (không chạy): quản trị viên lập phiếu ba sự cố với một tổng, duyệt, chi, thấy đúng một dòng ở Thu chi; thêm khoản chi không chọn cơ sở ở Thu chi và thấy nhãn Chung.
- [ ] **Step 3: Cập nhật trạng thái** trong trang tóm tắt và `docs/index.html` (Đã duyệt, Đang thực hiện hoặc Xong theo tiến độ).
- [ ] **Step 4: Chỉ khi người dùng yêu cầu**, chạy theo thứ tự: test hẹp của từng task (`npx vitest run <file>`), rồi `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm test`. Đọc kết quả; lỗi nào thì dùng `ai-rules-handling-failures` trước khi chạy lại.

Expected: mọi lệnh thoát 0; nếu chưa được yêu cầu chạy thì báo rõ "chưa chạy kiểm tra".
