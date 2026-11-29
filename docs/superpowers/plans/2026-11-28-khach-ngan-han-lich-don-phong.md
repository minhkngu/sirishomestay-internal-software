# Hồ sơ khách ngắn hạn & Lịch dọn phòng (Housekeeping) — Kế hoạch triển khai

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Xây dựng module `short-term` (tầng 4) quản lý hồ sơ khách lưu trú ngắn hạn (lưu tất cả khách trong phòng, tách riêng với `tenants`) và lịch dọn phòng theo tháng có kéo thả, tự sinh chu kỳ 4 ngày, cảnh báo lịch cũ khi đổi phòng, và tab *Lịch dọn ngày mai*.

**Architecture:** Thêm module `src/modules/short-term/` ở tầng 4 (`MODULE_TIERS`), 3 bảng mới (`short_term_stays`, `short_term_guests`, `housekeeping_tasks`) dùng chung `facilities`, `rooms`, `files` (`ownerType = 'short_term_guest_document'`), 2 quyền mới (`short_term_guests`, `housekeeping`), cài `@dnd-kit/core` + `@dnd-kit/sortable` + `@dnd-kit/utilities` cho lịch tháng, và mở rộng `app_settings` + `dashboard` cho mẫu tin nhắn & nhắc việc dọn ngày mai.

**Tech Stack:** Next.js 16 App Router, React 19, TypeScript, Tailwind v4 + shadcn/ui, Drizzle ORM + Postgres, zod, `@dnd-kit/core`, `@dnd-kit/sortable`, Vitest + PGlite.

**Spec:** `docs/superpowers/specs/2026-11-28-khach-ngan-han-lich-don-phong-design.md`

---

## Global Constraints

- Tiếng Việt cho giao diện, commit, comment; commit theo Conventional Commits.
- Không chặn trùng phòng với `leasing` (`/contracts`, `/rooms`) hay giữa các lượt ngắn hạn; không sửa code phân hệ dài hạn.
- Chỉ bắt buộc `facilityId`, `roomId`, `checkInDate`, `checkOutDate` (`checkOutDate > checkInDate`) và `fullName` của ít nhất 1 khách; mọi thông tin giấy tờ và ảnh đều tuỳ chọn, không có cảnh báo thiếu giấy tờ/sắp hết hạn visa.
- Module `short-term` ở tầng 4: chỉ import tầng thấp hơn qua cổng công khai; `ui` chỉ `import type` từ server; mọi file `register*` phải import trong `src/modules/registrations.ts`.
- Service nhận `(db, ctx, input)`, parse `input: unknown` bằng zod, kiểm quyền `assertCan`/`can`; server action bọc `toActionResult` + `revalidatePath`.
- Người chỉ có quyền `housekeeping` tuyệt đối không nhận được `idNumber`, `visaExpiry` hay `files` của khách trong payload server.
- Migration: sửa `src/db/schema/` rồi chạy `npm run db:generate`; không sửa tay file trong `drizzle/`.
- Theo `CLAUDE.md`: viết/cập nhật test ở từng task nhưng chỉ chạy toàn bộ bộ test khi hoàn thiện / chuẩn bị PR (Task 8). Không tự push hay mở PR.

## Review Focus

- Lượt lưu trú ≤ 4 đêm ban đầu (không sinh lượt dọn nào), sau đó gia hạn lên 7 đêm → phải tính mốc từ `checkInDate` để sinh `D+4` (Task 2 & Task 3).
- Nhân viên chỉ có quyền `housekeeping` gọi `listHousekeepingMonth` / `listTomorrowHousekeeping` → payload chỉ trả `guestName`, `contactChannel`, `contactHandle`, `canViewGuest: false`; không rò rỉ `idNumber` hay ảnh giấy tờ (Task 4).
- Nhân viên chỉ có quyền `short_term_guests` vào `/housekeeping` → thao tác `Đã thông báo khách` / `Báo không dọn` / ghi chú thành công, nhưng gọi `Đã dọn` / kéo thả / xoá lượt dọn bị chặn `ForbiddenError` (Task 4).
- Khách đổi phòng (hoặc nhân viên tạo lượt mới ở phòng khác mà quên xoá lượt cũ) → cả 2 trường hợp đều gắn `staleRoomChangeWarning: { newRoomCode, newStayId }` cho lượt dọn `pending` cũ, không gắn cho lượt đã `done`/`declined` (Task 2 & Task 4).
- Tích `Visa-free` trên khách đã có `visaExpiry` trước đó → server ép `visaExpiry = null` (Task 3).

## File Structure

- **Schema & DB:**
  - Create: `src/db/schema/short-term.ts` (`shortTermStays`, `shortTermGuests`, `housekeepingTasks`)
  - Modify: `src/db/schema/users.ts` (cập nhật check constraint `user_permissions_permission_check`)
  - Modify: `src/db/index.ts` (export `./schema/short-term`)
  - Generate: `drizzle/*` (qua `npm run db:generate`)
- **Domain & Platform dùng chung:**
  - Modify: `src/domain/access.ts` (thêm `short_term_guests`, `housekeeping`)
  - Modify: `src/modules/platform/server/files/owners.ts` (thêm `short_term_guest_document`)
  - Modify: `src/modules/platform/server/settings/service.ts` (thêm `housekeepingMessageTemplate`, `housekeepingReminderHour`)
  - Modify: `eslint.config.mjs` (thêm `'short-term': 4` vào `MODULE_TIERS`)
  - Modify: `src/components/app-shell/nav.ts`, `src/app/(app)/layout.tsx` (hỗ trợ `requires?: Permission | Permission[]`, thêm 2 mục menu)
- **Module `src/modules/short-term/`:**
  - `domain/constants.ts`, `domain/housekeeping-schedule.ts`
  - `server/stays/schemas.ts`, `server/stays/service.ts`, `server/stays/actions.ts`
  - `server/housekeeping/schemas.ts`, `server/housekeeping/service.ts`, `server/housekeeping/actions.ts`
  - `ui/stays/stays-list.tsx`, `ui/stays/new-stay.tsx`, `ui/stays/stay-detail.tsx`, `ui/stays/change-room-dialog.tsx`, `ui/stays/edit-stay-dates-dialog.tsx`
  - `ui/housekeeping/housekeeping-page.tsx`, `ui/housekeeping/month-calendar.tsx`, `ui/housekeeping/task-detail-dialog.tsx`, `ui/housekeeping/manual-task-dialog.tsx`, `ui/housekeeping/tomorrow-tab.tsx`
  - `index.ts`, `actions.ts`, `ui.ts`
  - Modify: `src/modules/registrations.ts` (import `stays/service.ts` để đăng ký `registerOwnerResolver`)
- **Routes `src/app/(app)/`:**
  - Create: `short-term-guests/page.tsx`, `short-term-guests/new/page.tsx`, `@modal/(.)short-term-guests/new/page.tsx`, `short-term-guests/[id]/page.tsx`, `housekeeping/page.tsx`
- **Dashboard, Settings & Docs:**
  - Modify: `src/modules/dashboard/domain/reminders.ts`, `src/modules/dashboard/server/dashboard/service.ts`
  - Modify: `src/app/(app)/settings/settings-tabs.tsx` (chỉnh `housekeepingMessageTemplate`, `housekeepingReminderHour`)
  - Modify: `docs/architecture.md`, `CLAUDE.md`
- **Tests:**
  - Create: `tests/unit/short-term/housekeeping-schedule.test.ts`
  - Create: `tests/integration/short-term-stays.test.ts`
  - Create: `tests/integration/housekeeping.test.ts`
  - Modify: `tests/unit/dashboard/reminders.test.ts`

---

### Task 1: Nền tảng phân quyền, cài đặt, schema DB, migration & điều hướng

**Files:**
- Modify: `src/domain/access.ts:1-32`
- Modify: `src/db/schema/users.ts:36-42`
- Create: `src/db/schema/short-term.ts`
- Modify: `src/db/index.ts`
- Generate: `drizzle/*` via `npm run db:generate`
- Modify: `src/modules/platform/server/files/owners.ts`
- Modify: `src/modules/platform/server/settings/service.ts`
- Modify: `eslint.config.mjs:8-20`
- Modify: `package.json` via `npm install @dnd-kit/core @dnd-kit/sortable @dnd-kit/utilities`
- Modify: `src/components/app-shell/nav.ts`, `src/app/(app)/layout.tsx`

**Interfaces:**
- Produces: `PERMISSIONS` có `'short_term_guests'` & `'housekeeping'`; bảng `shortTermStays`, `shortTermGuests`, `housekeepingTasks`; `OWNER_TYPES` có `'short_term_guest_document'`; `SETTINGS_DEFAULTS` có `housekeepingMessageTemplate: string` và `housekeepingReminderHour: number`; `MODULE_TIERS['short-term'] = 4`.

- [ ] **Step 1: Cài thư viện kéo thả và cập nhật phân quyền + ESLint**
  - Chạy `npm install @dnd-kit/core @dnd-kit/sortable @dnd-kit/utilities`.
  - Trong `src/domain/access.ts`, thêm `'short_term_guests'` và `'housekeeping'` vào `PERMISSIONS`, `PERMISSION_LABELS` (`'Khách ngắn hạn'`, `'Dọn phòng'`), `PERMISSION_DESCRIPTIONS`.
  - Trong `eslint.config.mjs`, thêm `'short-term': 4` vào `MODULE_TIERS`.

- [ ] **Step 2: Tạo schema `src/db/schema/short-term.ts`, cập nhật `users.ts`, `db/index.ts` và sinh migration**
  - Trong `src/db/schema/users.ts`, bổ sung `'short_term_guests','housekeeping'` vào `user_permissions_permission_check`.
  - Tạo `src/db/schema/short-term.ts` với 3 bảng:
    - `shortTermStays`: `id`, `facilityId` (FK `facilities.id`), `roomId` (FK `rooms.id`), `checkInDate` (`date`), `checkOutDate` (`date`), `status` (`'checked_in' | 'checked_out' | 'cancelled'`), `contactChannel`, `contactHandle`, `note`, `checkedOutAt`, `createdBy`, `isDemo`, `createdAt`, `updatedAt`, kèm `check('short_term_stays_dates', sql`${t.checkOutDate} > ${t.checkInDate}`)` và index `(facilityId, status)`, `(roomId, status)`.
    - `shortTermGuests`: `id`, `stayId` (FK `shortTermStays.id`, `onDelete: 'cascade'`), `isPrimary`, `fullName`, `nationality`, `phone`, `email`, `idType` (`'passport' | 'cccd'`), `idNumber`, `isVisaFree`, `visaExpiry` (`date` nullable), `note`, `createdAt`, `updatedAt`.
    - `housekeepingTasks`: `id`, `facilityId` (FK `facilities.id`), `roomId` (FK `rooms.id`), `stayId` (FK `shortTermStays.id`, `onDelete: 'set null'`, nullable), `scheduledDate` (`date`), `sortOrder` (`integer` default `0`), `source` (`'auto' | 'manual'`), `status` (`'pending' | 'done' | 'declined'`), `assignedTo` (FK `userProfiles.id`, `onDelete: 'set null'`, nullable), `completedBy`, `completedAt`, `guestNotifiedAt`, `guestNotifiedBy`, `note`, `isDemo`, `createdAt`, `updatedAt`, kèm index `(facilityId, scheduledDate)` và `(stayId, scheduledDate)`.
  - Export `./schema/short-term` trong `src/db/index.ts`.
  - Chạy `npm run db:generate` để sinh file migration trong `drizzle/`.

- [ ] **Step 3: Cập nhật `files/owners.ts`, `settings/service.ts` và điều hướng**
  - Trong `src/modules/platform/server/files/owners.ts`, thêm `'short_term_guest_document'` vào `OWNER_TYPES`, `IMAGE_OWNERS`, `ALLOWED_TYPES` (`IMAGE`, `MAX_IMAGE_BYTES`) và `fileAccessPermission` trả `'short_term_guests'`.
  - Trong `src/modules/platform/server/settings/service.ts`, thêm `housekeepingMessageTemplate` (mẫu song ngữ mặc định chứa `{{room_code}}`, `{{guest_name}}`, `{{cleaning_date}}`) và `housekeepingReminderHour: 17` (`0..23`) vào `SETTINGS_DEFAULTS` và `settingsPatch`.
  - Trong `src/components/app-shell/nav.ts` và `src/app/(app)/layout.tsx`, mở rộng `NavItem.requires?: Permission | Permission[]` (thoả mãn khi có ít nhất 1 quyền trong mảng); thêm `/short-term-guests` (`requires: 'short_term_guests'`) và `/housekeeping` (`requires: ['housekeeping', 'short_term_guests']`).

- [ ] **Step 4: Commit**
  - `git add package.json package-lock.json drizzle/ src/domain/access.ts src/db/ src/modules/platform/ src/components/app-shell/nav.ts src/app/\(app\)/layout.tsx eslint.config.mjs`
  - `git commit -m "feat: Nền tảng schema, quyền và điều hướng cho phân hệ ngắn hạn"`

---

### Task 2: Domain thuần `short-term`

**Files:**
- Create: `src/modules/short-term/domain/constants.ts`
- Create: `src/modules/short-term/domain/housekeeping-schedule.ts`
- Test: `tests/unit/short-term/housekeeping-schedule.test.ts`

**Interfaces:**
- Produces (`constants.ts`): `STAY_STATUSES`, `STAY_STATUS_LABELS`, `CONTACT_CHANNELS`, `CONTACT_CHANNEL_LABELS`, `GUEST_ID_TYPES`, `GUEST_ID_TYPE_LABELS`, `HOUSEKEEPING_STATUSES`, `HOUSEKEEPING_STATUS_LABELS`, `HOUSEKEEPING_INTERVAL_DAYS = 4`.
- Produces (`housekeeping-schedule.ts`):
  - `generateInitialCleaningDates(checkInDate: string, checkOutDate: string): string[]`
  - `generateExtensionCleaningDates(existingDates: string[], checkInDate: string, newCheckOutDate: string): string[]`
  - `renderHousekeepingMessage(template: string, vars: { roomCode: string; guestName: string; cleaningDate: string }): string`
  - `detectStaleRoomChangeTasks(tasks: StaleCheckTask[], activeStays: StaleCheckStay[]): Map<string, { newRoomCode: string; newStayId: string }>`

- [ ] **Step 1: Write the failing unit tests** in `tests/unit/short-term/housekeeping-schedule.test.ts`
  - `generateInitialCleaningDates('2026-11-01', '2026-11-05')` → `[]` (không tạo ngày check-out `11-05`).
  - `generateInitialCleaningDates('2026-11-01', '2026-11-10')` → `['2026-11-05', '2026-11-09']`.
  - `generateExtensionCleaningDates([], '2026-11-01', '2026-11-08')` → `['2026-11-05']` (Review Focus #1: lưu trú ≤ 4 đêm ban đầu không có lượt dọn, gia hạn lấy mốc `checkInDate`).
  - `generateExtensionCleaningDates(['2026-11-06'], '2026-11-01', '2026-11-12')` → `['2026-11-10']` (tính `+4` từ lượt dọn gần nhất kể cả đã bị kéo thả dời ngày).
  - `detectStaleRoomChangeTasks`:
    - Case 1: `task.roomId !== stay.roomId` (status `'pending'`) → trả về `{ newRoomCode, newStayId }`.
    - Case 2: 2 lượt `checked_in` cùng `facilityId`, ngày giao nhau, trùng `idNumber` hoặc `contactHandle` hoặc `fullName` chuẩn hoá → gắn cảnh báo cho lượt cũ hơn (Review Focus #4).
    - Không gắn cảnh báo cho lượt đã `'done'` hoặc `'declined'`.
  - `renderHousekeepingMessage`: thay đúng `{{room_code}}`, `{{guest_name}}`, `{{cleaning_date}}` (định dạng `dd/MM/yyyy`).

- [ ] **Step 2: Implement `constants.ts` and `housekeeping-schedule.ts`**
  - Dùng `addDays`, `formatDateVN` từ `@/domain/dates`.

- [ ] **Step 3: Commit**
  - `git add src/modules/short-term/domain/ tests/unit/short-term/`
  - `git commit -m "feat: Quy tắc domain lịch dọn 4 ngày và cảnh báo đổi phòng"`

---

### Task 3: Server service & actions cho Hồ sơ khách ngắn hạn

**Files:**
- Create: `src/modules/short-term/server/stays/schemas.ts`
- Create: `src/modules/short-term/server/stays/service.ts`
- Create: `src/modules/short-term/server/stays/actions.ts`
- Modify: `src/modules/registrations.ts`
- Test: `tests/integration/short-term-stays.test.ts`

**Interfaces:**
- Consumes: `generateInitialCleaningDates`, `generateExtensionCleaningDates` (Task 2); `registerOwnerResolver` (`@/modules/platform`).
- Produces:
  - `listShortTermStays(db, ctx, filters?: { facilityId?: string; status?: string })`
  - `getShortTermStayDetail(db, ctx, stayId: string)`
  - `createShortTermStay(db, ctx, input: unknown)`
  - `updateShortTermStayDates(db, ctx, input: unknown)`
  - `changeShortTermStayRoom(db, ctx, input: unknown)`
  - `checkoutShortTermStay(db, ctx, input: unknown)`
  - `cancelShortTermStay(db, ctx, input: unknown)`
  - `upsertShortTermGuest(db, ctx, input: unknown)`
  - `removeShortTermGuest(db, ctx, input: unknown)`
  - Server actions tương ứng bọc `toActionResult` + `revalidatePath`.

- [ ] **Step 1: Write failing integration tests** in `tests/integration/short-term-stays.test.ts` (dùng `createTestDb()`)
  - `'tạo lượt ở chỉ với trường tối thiểu, sinh lịch dọn 4 ngày và không chặn phòng đang có lease active'`
  - `'lưu nhiều khách cùng lượt ở; tick Visa-free tự ép visaExpiry = null'` (Review Focus #5)
  - `'gia hạn từ 4 đêm lên 7 đêm sinh thêm lượt D+4; gia hạn tiếp cộng +4 từ lượt gần nhất'` (Review Focus #1)
  - `'rút ngắn ngày ở / check-out sớm / huỷ chỉ xoá lượt auto pending tương lai, giữ nguyên lượt done/manual'`
  - `'đổi phòng hỗ trợ tuỳ chọn chuyển/xoá lịch pending cũ hoặc giữ lại để cảnh báo'`
  - `'kiểm quyền: user ngoài cơ sở nhận NotFoundError; user chỉ có housekeeping nhận ForbiddenError'`

- [ ] **Step 2: Implement `schemas.ts`, `service.ts`, `actions.ts` và cập nhật `src/modules/registrations.ts`**
  - Trong `service.ts`, đăng ký `registerOwnerResolver('short_term_guest_document', ...)` tra `shortTermGuests` join `shortTermStays` lấy `facilityId`.
  - Mọi ghi DB chạy trong `db.transaction` + `recordAudit`.
  - Nhớ import `@/modules/registrations` ở đầu `stays/actions.ts` (sau `'use server'`).
  - Import `@/modules/short-term/server/stays/service` trong `src/modules/registrations.ts`.

- [ ] **Step 3: Commit**
  - `git add src/modules/short-term/server/stays/ src/modules/registrations.ts tests/integration/short-term-stays.test.ts`
  - `git commit -m "feat: Service và actions cho hồ sơ khách ngắn hạn"`

---

### Task 4: Server service & actions cho Lịch dọn phòng & cổng module

**Files:**
- Create: `src/modules/short-term/server/housekeeping/schemas.ts`
- Create: `src/modules/short-term/server/housekeeping/service.ts`
- Create: `src/modules/short-term/server/housekeeping/actions.ts`
- Create: `src/modules/short-term/index.ts`
- Create: `src/modules/short-term/actions.ts`
- Create: `src/modules/short-term/ui.ts` (sẽ export UI ở Task 5 & 6)
- Test: `tests/integration/housekeeping.test.ts`

**Interfaces:**
- Consumes: `detectStaleRoomChangeTasks` (Task 2); `getSettings` (`@/modules/platform`).
- Produces:
  - `listHousekeepingMonth(db, ctx, input: { month: string; facilityId?: string; status?: string; assignedTo?: string })`
  - `listTomorrowHousekeeping(db, ctx, input?: { facilityId?: string; today?: string })`
  - `getTomorrowUnnotifiedCount(db, ctx, today?: string)` (cho `dashboard`)
  - `createManualHousekeepingTask(db, ctx, input: unknown)`
  - `moveHousekeepingTask(db, ctx, input: unknown)` (đổi `scheduledDate` / `sortOrder`)
  - `updateHousekeepingTask(db, ctx, input: unknown)` (`status`, `assignedTo`, `note`, `guestNotified`)
  - `deleteHousekeepingTask(db, ctx, input: unknown)`

- [ ] **Step 1: Write failing integration tests** in `tests/integration/housekeeping.test.ts`
  - `'người chỉ có quyền housekeeping không nhận idNumber, visaExpiry, files và có canViewGuest = false'` (Review Focus #2)
  - `'người chỉ có quyền short_term_guests cập nhật guestNotified / declined / note được nhưng bị ForbiddenError khi tick done, kéo thả hoặc xoá'` (Review Focus #3)
  - `'kéo thả cập nhật scheduledDate và sortOrder trong cùng ngày hoặc khác ngày'`
  - `'tạo lượt dọn thủ công tự gắn stayId nếu phòng đang checked_in, để null nếu phòng trống'`
  - `'phát hiện và xoá nhanh lượt dọn cũ khi khách đổi phòng'` (Review Focus #4)

- [ ] **Step 2: Implement `schemas.ts`, `service.ts`, `actions.ts` và 3 cổng `index.ts`, `actions.ts`, `ui.ts`**
  - Tách kiểm quyền rõ trong `updateHousekeepingTask`: thao tác `guestNotified` / `status = 'declined'` / `note` cho phép `housekeeping` hoặc `short_term_guests`; thao tác `status = 'done'` / `assignedTo` / `moveHousekeepingTask` / `createManualHousekeepingTask` / `deleteHousekeepingTask` yêu cầu `housekeeping`.

- [ ] **Step 3: Commit**
  - `git add src/modules/short-term/index.ts src/modules/short-term/actions.ts src/modules/short-term/ui.ts src/modules/short-term/server/housekeeping/ tests/integration/housekeeping.test.ts`
  - `git commit -m "feat: Service, actions lịch dọn phòng và cổng module short-term"`

---

### Task 5: Giao diện Hồ sơ khách ngắn hạn

**Files:**
- Create: `src/modules/short-term/ui/stays/stays-list.tsx`
- Create: `src/modules/short-term/ui/stays/new-stay.tsx`
- Create: `src/modules/short-term/ui/stays/stay-detail.tsx`
- Create: `src/modules/short-term/ui/stays/change-room-dialog.tsx`
- Create: `src/modules/short-term/ui/stays/edit-stay-dates-dialog.tsx`
- Modify: `src/modules/short-term/ui.ts`
- Create: `src/app/(app)/short-term-guests/page.tsx`
- Create: `src/app/(app)/short-term-guests/new/page.tsx`
- Create: `src/app/(app)/@modal/(.)short-term-guests/new/page.tsx`
- Create: `src/app/(app)/short-term-guests/[id]/page.tsx`

**Interfaces:**
- Consumes: `stays` actions (Task 3), `RouteModal`, `FormDialog`, `Select` (app UI).
- Produces: `StaysList`, `NewStayForm`, `StayDetail` export qua `src/modules/short-term/ui.ts`.

- [ ] **Step 1: Implement `stays-list.tsx` & `new-stay.tsx`**
  - `stays-list.tsx`: dải tổng quan 3 ô gọn (Đang ở, Trả phòng hôm nay, Tổng khách đang ở), thanh lọc `Select` (Cơ sở, Trạng thái, ô tìm kiếm), bảng `rounded-2xl border`, nút `+ Thêm khách ngắn hạn` dùng `<Link href="/short-term-guests/new">`.
  - `new-stay.tsx`: form chọn cơ sở, phòng, ngày đến/đi, kênh nhắn tin, thêm/bớt nhiều khách (`fullName` bắt buộc; quốc tịch, SĐT/email, số & ảnh CCCD/Passport, ảnh dấu nhập cảnh, tick `Visa-free` ẩn phần Visa). Sau khi tạo upload ảnh (nếu có chọn) bằng file upload flow hiện có của app rồi `router.refresh()` / đóng modal.

- [ ] **Step 2: Implement `stay-detail.tsx`, `change-room-dialog.tsx`, `edit-stay-dates-dialog.tsx` & tạo App Router pages**
  - `stay-detail.tsx`: thông tin lượt ở, danh sách khách + ảnh giấy tờ (thêm/sửa/xoá khách & ảnh), nút **Đổi phòng** (tuỳ chọn chuyển/xoá lịch `pending` cũ hoặc giữ lại), **Sửa ngày ở / Gia hạn** (preview ngày dọn mới), **Đã trả phòng**, **Huỷ lượt ở**, và bảng các lượt dọn phòng của lượt ở.
  - Tạo 4 route pages trong `src/app/(app)/` theo đúng chuẩn `getAccessContext()` + `RouteModal`.

- [ ] **Step 3: Commit**
  - `git add src/modules/short-term/ui/stays/ src/modules/short-term/ui.ts src/app/\(app\)/short-term-guests/ src/app/\(app\)/@modal/\(.\)short-term-guests/`
  - `git commit -m "feat: Giao diện hồ sơ khách check-in ngắn hạn"`

---

### Task 6: Giao diện Lịch dọn phòng theo tháng, kéo thả & tab Lịch dọn ngày mai

**Files:**
- Create: `src/modules/short-term/ui/housekeeping/housekeeping-page.tsx`
- Create: `src/modules/short-term/ui/housekeeping/month-calendar.tsx`
- Create: `src/modules/short-term/ui/housekeeping/task-detail-dialog.tsx`
- Create: `src/modules/short-term/ui/housekeeping/manual-task-dialog.tsx`
- Create: `src/modules/short-term/ui/housekeeping/tomorrow-tab.tsx`
- Modify: `src/modules/short-term/ui.ts`
- Create: `src/app/(app)/housekeeping/page.tsx`

**Interfaces:**
- Consumes: `housekeeping` actions (Task 4), `@dnd-kit/core`, `@dnd-kit/sortable`, `renderHousekeepingMessage` (Task 2).
- Produces: `HousekeepingPage` export qua `src/modules/short-term/ui.ts`.

- [ ] **Step 1: Implement `month-calendar.tsx` với `@dnd-kit`**
  - Lưới lịch tháng 7 cột (T2–CN) trên desktop (`lg+`); thu gọn lịch chọn ngày + danh sách thẻ ngày đang chọn trên màn hình nhỏ (`< lg`).
  - `PointerSensor` + `TouchSensor` (`activationConstraint: { distance: 6 }`) để kéo thả thẻ giữa các ngày hoặc kéo đổi thứ tự trong ngày; optimistic UI + rollback khi lỗi.
  - Thẻ hiển thị mã phòng, tên khách đại diện (nếu có), chip trạng thái (`Cần dọn` / `Đã dọn` / `Không dọn`), nhân viên phụ trách, và nút cảnh báo nổi bật *"Khách đã đổi sang P.xxx — Xoá lịch cũ"* khi có `staleRoomChangeWarning`.

- [ ] **Step 2: Implement `task-detail-dialog.tsx`, `manual-task-dialog.tsx`, `tomorrow-tab.tsx`, `housekeeping-page.tsx` và route `/housekeeping`**
  - `task-detail-dialog.tsx`: tick `Đã dọn`, tick `Báo không dọn`, gán nhân viên, ghi chú, xoá lượt dọn (hoặc nút xoá nhanh lịch cũ nếu có cảnh báo), link tới `/short-term-guests/[stayId]` khi `canViewGuest === true`.
  - `tomorrow-tab.tsx`: liệt kê phòng dọn `todayVN() + 1` theo cơ sở, hiện kênh nhắn tin + SĐT/ID, nút **Copy tin nhắn** (tự điền biến), tick `Đã thông báo khách`, tick `Khách báo không dọn`, ô ghi chú nhanh, và nút cảnh báo xoá lịch cũ nếu có.
  - `housekeeping-page.tsx`: giữ tab từ query `?tab=tomorrow`, bộ lọc `Select` (Cơ sở, Trạng thái, Nhân viên), điều hướng `< Tháng MM/YYYY >`, `Hôm nay`, `+ Thêm lượt dọn` và banner đếm cảnh báo đổi phòng nếu có.

- [ ] **Step 3: Commit**
  - `git add src/modules/short-term/ui/housekeeping/ src/modules/short-term/ui.ts src/app/\(app\)/housekeeping/`
  - `git commit -m "feat: Giao diện lịch dọn phòng theo tháng và tab lịch dọn ngày mai"`

---

### Task 7: Cài đặt mẫu tin nhắn, nhắc việc Dashboard & tài liệu kiến trúc

**Files:**
- Modify: `src/app/(app)/settings/settings-tabs.tsx`
- Modify: `src/modules/dashboard/domain/reminders.ts`
- Modify: `src/modules/dashboard/server/dashboard/service.ts`
- Modify: `tests/unit/dashboard/reminders.test.ts`
- Modify: `docs/architecture.md`, `CLAUDE.md`

**Interfaces:**
- Consumes: `getTomorrowUnnotifiedCount` (`@/modules/short-term`), `getSettings` (`@/modules/platform`).
- Produces: `ReminderKind` thêm `'housekeeping_tomorrow'`; form chỉnh sửa `housekeepingMessageTemplate` & `housekeepingReminderHour` trong `/settings`.

- [ ] **Step 1: Write failing unit test** in `tests/unit/dashboard/reminders.test.ts`
  - `'chỉ hiện nhắc việc Lịch dọn ngày mai sau mốc giờ cấu hình và khi có quyền housekeeping hoặc short_term_guests'`

- [ ] **Step 2: Implement Settings UI, Dashboard reminder & cập nhật tài liệu**
  - Trong `settings-tabs.tsx`: thêm mục cài đặt Dọn phòng (ô nhập mốc giờ nhắc `0–23` giờ VN và textarea mẫu tin nhắn kèm gợi ý biến `{{room_code}}`, `{{guest_name}}`, `{{cleaning_date}}`).
  - Trong `reminders.ts` & `dashboard/server/dashboard/service.ts`: tính giờ hiện tại theo `VN_TIME_ZONE`; nếu `currentHourVN >= settings.housekeepingReminderHour` và còn phòng ngày mai chưa thông báo khách thì thêm thẻ `housekeeping_tomorrow` dẫn tới `/housekeeping?tab=tomorrow`.
  - Cập nhật bảng module ở `docs/architecture.md` và `CLAUDE.md` thêm `short-term` ở tầng 4.

- [ ] **Step 3: Commit**
  - `git add src/app/\(app\)/settings/ src/modules/dashboard/ tests/unit/dashboard/reminders.test.ts docs/architecture.md CLAUDE.md`
  - `git commit -m "feat: Cài đặt mẫu tin nhắn, nhắc việc dọn ngày mai và cập nhật tài liệu kiến trúc"`

---

### Task 8: Kiểm tra tổng thể trước khi hoàn tất

**Files:**
- Verify only (không tạo file mới trừ khi sửa lỗi phát sinh)

- [ ] **Step 1: Chạy toàn bộ kiểm tra chất lượng & test**
  - Chạy `npm run format:check && npm run lint && npm run typecheck && npm test`
  - Chạy `npm run build`
  - Kỳ vọng: tất cả pass không có warning/error, mọi unit test (gồm `modules.test.ts`, `constants.test.ts`, `registrations.test.ts`, `housekeeping-schedule.test.ts`) và integration test (PGlite) đều xanh.
