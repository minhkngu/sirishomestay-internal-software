# Dọn phòng định kỳ Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Đặt lịch dọn cho một phòng một lần, buổi dọn tự vào lịch cho đến khi gỡ; buổi đổi ngày có thẻ "Dời ngày".

**Architecture:** Bảng mới `housekeeping_schedules` sinh ra dòng thật trong `housekeeping_tasks` (sinh bù khi mở lịch và trước khi gửi Telegram). `housekeeping_tasks.planned_date` giữ ngày gốc. Toàn bộ nghiệp vụ nằm trong module `short-term`.

**Tech Stack:** Next.js 16, React 19, Drizzle + Postgres, zod, Vitest + PGlite.

**Trạng thái:** đã đưa vào dùng ngày 15/12/2026 (đủ 6 phần); test đã viết nhưng chưa chạy.

**Spec:** `docs/superpowers/specs/2026-12-14-don-phong-dinh-ky-design.md`

## Global Constraints

- Chuỗi giao diện, comment tiếng Việt; hằng số và nhãn mỗi khái niệm một nguồn (`src/modules/short-term/domain/`).
- Đọc `node_modules/next/dist/docs/` trước khi viết mã Next; giao diện theo `docs/front-end-design.md`.
- **Không chạy test, lint, typecheck, format:check** trừ khi người dùng bảo. Vẫn viết test cùng từng task. `npm run build` và xem trên app thì được.
- **Không commit** trừ khi người dùng bảo (worktree đang có thay đổi chưa commit của việc khác, giữ nguyên).
- Migration sinh bằng `npm run db:generate`, không sửa tay `drizzle/`.
- Không đưa dữ liệu thử vào `siris-pms`. Ghi vào `siris-pms` (migration, 3 lịch thật) phải được đồng ý ngay lúc làm.
- Thứ trong tuần: 1 = T2 … 7 = CN. Sinh trước 60 ngày, tối đa 12 tháng.
- `actions.ts` mới hoặc thêm vào file cũ vẫn giữ `import '@/modules/registrations'`.

## Review Focus

1. Hai người mở lịch cùng lúc: không có buổi trùng (Task 2).
2. Xoá một buổi định kỳ rồi mở lại lịch: buổi đó không quay lại (Task 2).
3. Phòng ngừng hoạt động: không sinh thêm buổi (Task 2).
4. Xem một tháng rất xa: chỉ sinh đến 12 tháng (Task 1).
5. Khách ngắn hạn trả phòng: buổi định kỳ vẫn còn (Task 3).

---

### Task 1: Dữ liệu và tính ngày

**Files:**
- Modify: `src/db/schema/short-term.ts`, `src/modules/short-term/domain/constants.ts`
- Create: `src/modules/short-term/domain/recurring-cleaning.ts`, `drizzle/0087_*.sql` (sinh tự động)
- Test: `tests/unit/recurring-cleaning.test.ts`

**Interfaces (Produces):**
- Bảng `housekeepingSchedules` (`housekeeping_schedules`, `.enableRLS()`): `id`, `facilityId`, `roomId` (notNull, FK cascade), `kind` `'weekly'|'dates'`, `weekdays` integer[] mặc định `[]`, `startDate` date notNull, `generatedUntil` date null, `assignedTo` FK `userProfiles` set null, `note` `''`, `isActive` true, `createdBy` uuid notNull, `createdAt`, `updatedAt`; index (`facilityId`, `isActive`).
- `housekeepingTasks` thêm `scheduleId` (FK set null), `plannedDate` date null, `source` thêm `'recurring'`, `uniqueIndex('housekeeping_tasks_schedule_planned_idx').on(scheduleId, plannedDate)`.
- `constants.ts`: `HOUSEKEEPING_SCHEDULE_KINDS`, `HOUSEKEEPING_HORIZON_DAYS = 60`, `HOUSEKEEPING_HORIZON_MONTHS = 12`, `HOUSEKEEPING_SOURCE_LABELS = { auto: 'Tự động theo lượt ở', manual: 'Thêm tay', recurring: 'Lịch định kỳ' }`, `WEEKDAY_SHORT_LABELS` (1..7 → `T2`…`CN`).
- `recurring-cleaning.ts`:
  - `isoWeekday(date: string): number`
  - `weeklyDates(weekdays: number[], from: string, until: string): string[]` (gồm cả hai đầu)
  - `scheduleHorizon(today: string, viewedUntil?: string): string`
  - `movedFrom(t: { plannedDate: string | null; scheduledDate: string }): string | null`
  - `movedLabel(plannedDate: string): string`

- [x] **Step 1:** Viết test:

```ts
expect(isoWeekday('2026-12-15')).toBe(2)
expect(weeklyDates([2], '2026-12-14', '2026-12-29')).toEqual(['2026-12-15', '2026-12-22', '2026-12-29'])
expect(weeklyDates([2, 5], '2026-12-15', '2026-12-18')).toEqual(['2026-12-15', '2026-12-18'])
expect(scheduleHorizon('2026-12-14')).toBe('2027-02-12')
expect(scheduleHorizon('2026-12-14', '2027-04-11')).toBe('2027-04-11')
expect(scheduleHorizon('2026-12-14', '2030-01-01')).toBe('2027-12-14')
expect(movedFrom({ plannedDate: '2026-12-22', scheduledDate: '2026-12-23' })).toBe('2026-12-22')
expect(movedFrom({ plannedDate: '2026-12-22', scheduledDate: '2026-12-22' })).toBeNull()
expect(movedFrom({ plannedDate: null, scheduledDate: '2026-12-22' })).toBeNull()
expect(movedLabel('2026-12-22')).toBe('Dời ngày (từ T3 22/12)')
```

- [x] **Step 2:** Sửa schema, `npm run db:generate`. Expected: một file `drizzle/0087_*.sql` chỉ có `CREATE TABLE`, `ADD COLUMN`, FK, index (không có `DROP`).
- [x] **Step 3:** Viết hằng số và 5 hàm, dùng `addDays`, `addMonths` của `@/domain/dates`.

### Task 2: Service lịch định kỳ

**Files:**
- Create: `src/modules/short-term/server/housekeeping/schedules.ts`
- Modify: `server/housekeeping/schemas.ts`, `server/housekeeping/actions.ts`, `actions.ts`, `index.ts` (trong `src/modules/short-term/`)
- Test: `tests/integration/housekeeping-schedules.test.ts` (dựng dữ liệu như `tests/integration/housekeeping.test.ts`)

**Interfaces (Consumes: Task 1. Produces):**
- `createHousekeepingSchedule(db, ctx, input: unknown, today?): Promise<{ id: string; created: number }>`
- `addHousekeepingScheduleDates(db, ctx, input: unknown, today?): Promise<{ created: number }>`, input `{ scheduleId, dates }`
- `removeHousekeepingSchedule(db, ctx, input: unknown, today?): Promise<{ removed: number }>`, input `{ scheduleId }`
- `listHousekeepingSchedules(db, ctx, today?): Promise<HousekeepingScheduleItem[]>` với `{ id, facilityId, facilityName, roomId, roomCode, kind, weekdays, upcomingDates, assignedName, note }`, chỉ lịch đang chạy, theo phạm vi cơ sở
- `ensureRecurringTasks(db, opts?: { today?: string; until?: string }): Promise<number>` (việc của hệ thống, không nhận `ctx`)
- Zod `createScheduleSchema`: discriminated union theo `kind`; `weekly` cần `facilityId, roomId, weekdays (≥1), startDate`; `dates` cần `facilityId, roomId, dates (≥1)`; chung `assignedTo?`, `note`
- Actions: `createHousekeepingScheduleAction`, `addHousekeepingScheduleDatesAction`, `removeHousekeepingScheduleAction`, đều `revalidatePath('/housekeeping')` và `'/'`

Quy tắc:
- Quyền: tạo và thêm ngày `assertCan(ctx,'housekeeping',facilityId)`; gỡ thêm `assertCanDelete`. Ghi `recordAudit` entity `housekeeping_schedule`.
- Ngày trước hôm nay: `ValidationError('Ngày không được trước hôm nay')`. Phòng phải thuộc cơ sở.
- `ensureRecurringTasks`: với mỗi lịch `weekly` đang chạy, phòng và cơ sở còn hoạt động, khoá dòng lịch (`.for('update')`) trong transaction; sinh từ `max(startDate, today, generatedUntil + 1)` đến `until`; bỏ ngày phòng đã có buổi dọn; `onConflictDoNothing`; đặt `generatedUntil = until`. Buổi sinh ra: `source: 'recurring'`, `plannedDate = scheduledDate`, `stayId: null`.
- Kiểu `dates`: chèn ngay khi tạo hoặc thêm, cùng quy tắc bỏ ngày đã có buổi.
- Gỡ: xoá buổi `pending` có `scheduledDate >= today` của lịch đó, đặt `isActive = false`.

- [x] **Step 1:** Viết test, hôm nay cố định `'2026-12-14'`:

```ts
it('lịch thứ Ba sinh sẵn 60 ngày')            // T3 từ 14/12: 9 buổi, đầu '2026-12-15', cuối '2027-02-09', source 'recurring'
it('gọi sinh bù hai lần cùng lúc không trùng') // Promise.all 2 × ensureRecurringTasks(until '2027-03-01'): số ngày = số dòng
it('buổi đã xoá không được tạo lại')          // xoá 22/12, ensure lại: không có 22/12
it('phòng ngừng hoạt động không sinh thêm')   // rooms.isActive=false: ensure(until xa hơn) trả 0
it('bỏ ngày phòng đã có buổi')                // thêm tay 15/12 rồi tạo lịch T3: 15/12 chỉ 1 buổi 'manual'
it('tự chọn ngày, thêm ngày về sau')          // dates ['2026-12-20'] rồi thêm '2026-12-27': 2 buổi
it('gỡ lịch chỉ xoá buổi chưa dọn từ hôm nay') // done và quá hạn còn, pending tương lai (kể cả đã dời) mất
it('ngày quá khứ, thiếu thứ, sai quyền bị từ chối') // ValidationError, ValidationError, ForbiddenError (ctx chỉ có short_term_guests)
```

- [x] **Step 2:** Viết schema, service, action, cổng.

### Task 3: Lịch dọn, dời ngày, Telegram

**Files:**
- Modify: `server/housekeeping/service.ts`, `server/housekeeping/schemas.ts` (trong `src/modules/short-term/`), `src/modules/dashboard/server/telegram-digests.ts`
- Test: `tests/integration/housekeeping-schedules.test.ts`

**Interfaces (Consumes: `ensureRecurringTasks`, `scheduleHorizon`. Produces):** `HousekeepingTaskItem` thêm `plannedDate: string | null`, `source: 'auto' | 'manual' | 'recurring'`.

- [x] **Step 1:** Viết test:

```ts
it('mở tháng xa thì sinh bù')                 // listHousekeepingMonth({month:'2027-04', today:'2026-12-14'}) có buổi trong tháng 4
it('dời giữ ngày gốc, dời về thì như cũ')     // move 22→23: planned '2026-12-22'; move →22: movedFrom = null
it('đổi thứ tự trong ngày không đặt ngày gốc') // buổi thêm tay, move cùng ngày: plannedDate null
it('buổi định kỳ hiện khách đang ở')          // có lượt checked_in: guestName đúng, stayId null
it('trả phòng không xoá buổi định kỳ')        // checkoutShortTermStay: số buổi 'recurring' không đổi
it('tin Telegram ngày mai có buổi vừa sinh bù') // buildScheduledTelegramDigest today '2027-03-01' chứa mã phòng
```

- [x] **Step 2:** `listHousekeepingMonth` (nhận thêm `today?`), `listTomorrowHousekeeping`, `getTomorrowUnnotifiedCount` gọi `ensureRecurringTasks` trước khi đọc; tháng thì `until = scheduleHorizon(today, gridEnd)`. Hai câu truy vấn lấy thêm `plannedDate`.
- [x] **Step 3:** `moveHousekeepingTask`: khi ngày đổi thì `plannedDate = task.plannedDate ?? task.scheduledDate`.
- [x] **Step 4:** `hydrateTasks`: buổi `recurring` không có `stayId` lấy tên và liên hệ từ lượt `checked_in` của phòng có `checkInDate <= scheduledDate <= checkOutDate` (thêm `contactChannel` vào truy vấn lượt ở).
- [x] **Step 5:** Nhánh dọn phòng của `buildScheduledTelegramDigest` gọi `ensureRecurringTasks(db, { today: opts.today })` qua `@/modules/short-term`.

### Task 4: Giao diện

**Files:**
- Create: `src/modules/short-term/ui/housekeeping/schedule-dialog.tsx`, `ui/housekeeping/moved-tag.tsx`
- Modify: `ui/housekeeping/{housekeeping-page,month-calendar,task-detail-dialog,tomorrow-tab}.tsx`, `src/app/(app)/housekeeping/page.tsx`

**Interfaces (Consumes: actions và `HousekeepingScheduleItem` của Task 2, `movedFrom`, `movedLabel`, `HOUSEKEEPING_SOURCE_LABELS`).**

- `ScheduleDialog({ open, onOpenChange, schedules, facilities, rooms, assignees, deleteFacilityIds, defaultFacilityId })`: trong `FormDialog` tiêu đề "Lịch định kỳ", hai màn "danh sách" và "thêm lịch". Kiểu: "Thứ cố định" (7 nút bật tắt có `aria-pressed`, `DateField` "Bắt đầu từ") hoặc "Tự chọn ngày" (`DateField` + "Thêm ngày", danh sách ngày đã chọn bỏ được). Người dọn, ghi chú.
- Mỗi dòng lịch: phòng, "T3, T6 hằng tuần" hoặc các ngày sắp tới, "Thêm ngày" (kiểu `dates`), "Gỡ lịch" (chỉ khi có quyền Xoá) qua `useConfirm` với tiêu đề `Gỡ lịch định kỳ phòng {mã}?`, mô tả "Các buổi chưa dọn từ hôm nay trở đi sẽ bị xoá. Buổi đã dọn vẫn giữ.", nút "Gỡ lịch".
- `MovedTag({ task })`: thẻ màu vàng, không hiện gì khi `movedFrom` là null. Dùng ở thẻ lịch (dòng thứ hai, cùng chữ "Định kỳ"), danh sách điện thoại, tab ngày mai.
- Hover và chi tiết: nguồn theo `HOUSEKEEPING_SOURCE_LABELS`; thêm "Ngày gốc" khi đã dời; buổi định kỳ không có khách ghi "Lượt dọn định kỳ".
- Chi tiết buổi: `DateField` "Dời sang ngày" (chỉ khi `canClean`); Lưu mà ngày đổi thì gọi `moveHousekeepingTaskAction({ taskId, scheduledDate, sortOrder: task.sortOrder })` trước khi cập nhật.
- Trang: nút "Lịch định kỳ" cạnh "Tạo lịch tự động" (khi `canClean`); `page.tsx` gọi `listHousekeepingSchedules` và truyền `schedules`, `assignees`.

- [x] **Step 1:** Viết các component.
- [x] **Step 2:** `npm run build`. Expected: build xong, không lỗi TypeScript.

### Task 5: Xem trên app với DB tạm

- [x] **Step 1:** Dựng Postgres tạm trong scratchpad (`/opt/homebrew/opt/postgresql@16/bin`), `drizzle-kit migrate`, chèn hồ sơ admin (cùng id đăng nhập hiện tại), 1 cơ sở, 3 phòng.
- [x] **Step 2:** Thêm cấu hình tạm vào `.claude/launch.json` chạy `next dev` cổng 3002 với `DATABASE_URL` trỏ DB tạm; mở bằng `preview_start`.
- [x] **Step 3:** Kiểm: tạo lịch thứ Ba và lịch tự chọn ngày; thẻ "Định kỳ"; kéo một buổi thấy "Dời ngày", kéo về thì mất; dời bằng ô ngày ở khung 375px; gỡ lịch. Expected: đúng như spec, console và log không có lỗi.
- [x] **Step 4:** Dừng server, xoá cấu hình tạm và DB tạm.

### Task 6: Đưa vào dùng (hỏi trước khi làm)

- [x] **Step 1:** Xin đồng ý chạy migration lên `siris-pms` và tạo 3 lịch. Chỉ thêm bảng và cột nên bản đang chạy vẫn dùng được.
- [x] **Step 2:** `npm run db:migrate`, rồi `npm run build`, khởi động lại cổng 3001. (Không build lại 3001 trước bước migrate, trang dọn phòng sẽ lỗi.)
- [x] **Step 3:** Trên app: tạo lịch thứ cố định Lune 203 (T3), Lune 301 (T3), Mia 202 (T5); rồi tạm ngưng 3 việc "Dọn phòng định kỳ" ở Bảo trì định kỳ.
- [x] **Step 4:** Mở Lịch dọn phòng: 3 phòng có buổi đúng thứ.
