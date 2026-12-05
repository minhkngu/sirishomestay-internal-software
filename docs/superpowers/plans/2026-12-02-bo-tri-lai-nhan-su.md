# Kế hoạch bố trí lại phần Nhân sự

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Gộp Lịch và Chấm công thành một bảng tháng, làm bảng lương so được giữa các người, theo thiết kế đã duyệt.

**Architecture:** Phần dựng dữ liệu ô và cột lương là hàm thuần trong `domain/`, giao diện chỉ vẽ. Bảng tháng thuộc `hr-attendance` (tầng 4), dùng biểu mẫu ca của `hr-schedule` qua `ui.ts`. Không đổi schema, không đổi cách tính lương.

**Tech Stack:** Next.js 16 (đọc `node_modules/next/dist/docs/` trước khi viết), React 19, Tailwind v4, `@base-ui/react`, Drizzle, Vitest/PGlite, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-02-bo-tri-lai-nhan-su-design.md`

## Global Constraints

- Không đổi cách tính lương, schema, migration, danh mục quyền; server giữ nguyên kiểm quyền hiện có.
- Không sửa trang hồ sơ nhân viên (trừ tiêu đề `/hr` thành "Nhân viên"), tab Nhân sự trong Cài đặt, ba trang "của tôi".
- Theo `docs/front-end-design.md` và mục "Thiết kế giao diện" của spec: không phông mới, không `<select>` native, màu qua biến sẵn có.
- Ngày `formatDateVN`, tiền `formatVND`, giờ `HH:mm`, múi giờ `VN_TIME_ZONE`. Chữ giao diện tiếng Việt.
- Theo `CLAUDE.md`: viết test nhưng **không chạy** unit, integration, e2e, lint cho tới khi chuẩn bị PR. `npm run typecheck` được chạy sau mỗi task.
- Chỉ commit khi người dùng bảo. Không push.
- Không ghi database chính, không đọc tệp `.env*`, không sửa trong `~/.codex/worktrees/`.

## Review Focus

1. Người chỉ có `hr_schedule`: không nhận về trình duyệt bất kỳ loại nghỉ, giờ thực tế hay bản ghi công nào.
2. Ca qua đêm vắt sang tháng sau (30/11 22:00): giờ chỉ tính phần thuộc tháng đang xem, ca chỉ đếm ở tháng bắt đầu.
3. Nhân viên vào hoặc nghỉ giữa tháng: ô ngoài thời gian làm việc để trống, không bấm được, không tính vào "Số người làm".
4. Một người một ngày có nhiều ca, chỉ một ca đã chấm: ô phải là "chưa chấm", không phải "đã ghi".
5. Kỳ lương đã chốt từ trước: bảng cột đọc đúng từ snapshot, tổng cột bằng "Còn trả".

Mục 1 có test ở Task 2; mục 2, 3, 4 ở Task 1; mục 5 ở Task 3.

---

### Task 0: Đưa nhánh của phiên lên nền `codex/hr`

- [ ] **Step 1:** `git log --oneline acc824e3..codex/hr`. Expected: rỗng; nếu Codex đã thêm commit thì dừng và báo người dùng.
- [ ] **Step 2:** `git merge --ff-only acc824e3`. Expected: fast-forward, spec và kế hoạch chưa theo dõi còn nguyên.
- [ ] **Step 3:** `npm run typecheck`. Expected: không lỗi (mốc nền).

### Task 1: Dựng dữ liệu bảng công (hàm thuần)

**Files:**
- Create: `src/modules/hr-attendance/domain/timesheet.ts`
- Test: `tests/unit/hr/timesheet.test.ts`

**Interfaces (Produces):**

```ts
export type TimesheetInput = {
  month: string; today: string
  employees: { id: string; fullName: string; group: string; startDate: string; endDate: string | null }[]
  shifts: { id: string; employeeId: string; startsAt: string; endsAt: string }[]
  records: TimesheetRecord[] | null            // null: không có quyền xem công
  leaves: { employeeId: string; day: string }[] // chỉ dùng khi records = null
  workWeekdays: { employeeId: string; effectiveDate: string; weekdays: number[] }[] // 0 = Chủ nhật
}
export type TimesheetRecord = {
  id: string; employeeId: string; shiftId: string | null; day: string; kind: string
  plannedStart: Date | string | null; plannedEnd: Date | string | null
  actualStart: Date | string | null; actualEnd: Date | string | null
  unpaidBreaks: { start: string; end: string }[]
}
export type TimesheetCell = {
  day: string
  status: 'outside' | 'off' | 'default' | 'planned' | 'recorded' | 'missing' | 'leave'
  shifts: { id: string; start: string; end: string; overnight: boolean }[]
  leave: 'paid' | 'unpaid' | 'unknown' | null
  lateOrEarly: boolean
  overtimeMinutes: number
  marks: ('holiday' | 'variance')[]
  continuesUntil: string | null               // "06:00" nếu ca hôm trước kéo sang
}
export type TimesheetRow = {
  employeeId: string; fullName: string; group: string; cells: TimesheetCell[]
  totals: { shiftCount: number; paidMinutes: number; leaveDays: number; overtimeMinutes: number; missingCount: number }
}
export type Timesheet = {
  days: string[]; rows: TimesheetRow[]; workingPerDay: number[]
  summary: { workingToday: number | null; missingShifts: number; leaveDays: number; paidMinutes: number }
}
export function buildTimesheet(input: TimesheetInput): Timesheet
```

Quy tắc:
- Chỉ lấy người có thời gian làm việc giao với tháng.
- Có bản ghi nghỉ (hoặc `leaves` khi `records = null`) → `leave`, trừ khi còn ca đã qua chưa ghi (khi đó `missing`).
- `overtimeMinutes`: bản ghi `overtime` của ngày, tính từ giờ vào đến giờ ra, trừ `unpaidBreaks`.
- CSKH: không ca → `off`. Có ca: mọi ca đều có bản ghi (`shift` đủ giờ vào ra, hoặc nghỉ) → `recorded`; còn ca chưa ghi và `day < today` → `missing`; còn lại `planned`. `records = null` → luôn `planned`.
- Buồng phòng: bỏ qua ca. Thứ làm việc lấy theo `effectiveDate` mới nhất không sau ngày đó. Ngày làm: `day <= today` → `default`, sau đó → `planned`. Ngày nghỉ tuần → `off`; có tăng ca, đi lễ → `recorded`.
- Ca đặt ở ngày bắt đầu theo giờ Việt Nam; `overnight` khi kết thúc sau 00:00 hôm sau.
- `lateOrEarly`: bản ghi `shift` vào sau `plannedStart` hoặc ra trước `plannedEnd`.
- `paidMinutes`: tổng `getPaidSegments` (từ `@/domain/hr-attendance`) có `segment.day` thuộc tháng, gồm cả ca bắt đầu cuối tháng trước.
- `workingPerDay`: số người có trạng thái `default`, `planned`, `recorded` hoặc `missing`.
- `summary.workingToday`: `null` khi tháng không chứa `today`.

- [ ] **Step 1: Viết test.** Dựng đúng bộ mẫu: tháng `2026-11`, `today = '2026-12-02'`. A (buồng phòng, làm thứ 2–7) nghỉ `unpaid_leave` 10/11, `paid_leave` 17/11, tăng ca 19/11 17:00–19:00. B (CSKH) 17 ca thứ 2, 4, 6, 7 lúc 08:00–16:00, riêng 27/11 là 22:00–06:00, ngày 04/11 vào 08:15.

```ts
expect(b.totals).toMatchObject({ shiftCount: 17, paidMinutes: 8130, missingCount: 0 })
expect(a.totals).toMatchObject({ leaveDays: 2, overtimeMinutes: 120 })
expect(cell(b, '2026-11-04')).toMatchObject({ status: 'recorded', lateOrEarly: true })
expect(cell(b, '2026-11-27').shifts[0]).toMatchObject({ start: '22:00', end: '06:00', overnight: true })
expect(cell(b, '2026-11-28').continuesUntil).toBe('06:00')
expect(cell(a, '2026-11-17')).toMatchObject({ status: 'leave', leave: 'paid' })
expect(sheet.workingPerDay[15]).toBe(2) // 16/11
expect(sheet.workingPerDay[16]).toBe(0) // 17/11
```

Thêm bốn ca test: `ca 30/11 22:00–06:00 chỉ tính 120 phút vào tháng 11 và đếm 1 ca`; `ngoài thời gian làm việc là outside và không đếm` (B có `startDate = '2026-11-10'`); `hai ca một ngày, một ca chưa chấm là missing`; `records null: ca là planned, nghỉ là unknown, paidMinutes 0, missingCount 0`.
- [ ] **Step 2:** Viết `buildTimesheet` theo quy tắc trên.
- [ ] **Step 3:** `npm run typecheck`. Expected: không lỗi.

### Task 2: Dữ liệu và quyền cho bảng công

**Files:**
- Modify: `src/modules/hr/server/employees/service.ts` (`listEmployeeOptions`), `src/modules/hr-attendance/server/attendance/service.ts`, `src/modules/hr-attendance/index.ts`
- Test: `tests/integration/hr-module-permissions.test.ts`

**Interfaces (Produces):**
- `EmployeeOption = Pick<EmployeeDetail, 'id' | 'fullName' | 'group' | 'startDate' | 'endDate'>`
- `listScheduleLeaves(db, ctx, month): Promise<{ id: string; employeeId: string; day: string; name: string }[]>` (không có `kind`)
- `listWorkWeekdays(db, ctx, month): Promise<TimesheetInput['workWeekdays']>`: cho phép khi `canView` `hr_schedule` hoặc `hr_attendance`, nếu không ném `ForbiddenError`. Chỉ trả các phiên bản có hiệu lực không sau ngày cuối tháng; thứ làm việc là các khoá có giá trị khác `null` trong `weeklySchedule`.

- [ ] **Step 1: Viết test:** `lịch nghỉ trả employeeId, không trả loại` (`Object.keys` đúng `['day','employeeId','id','name']`); `thứ làm việc không kèm lương hay giờ` (`Object.keys` đúng `['effectiveDate','employeeId','weekdays']`); `người chỉ có hr_schedule không gọi được listAttendanceMonth`; `không có hai quyền thì listWorkWeekdays bị ForbiddenError`; `lựa chọn nhân viên không trả ngân hàng`.
- [ ] **Step 2:** Cài đặt theo Interfaces.
- [ ] **Step 3:** `npm run typecheck`.

### Task 3: Cột bảng lương (hàm thuần)

**Files:**
- Create: `src/modules/hr-payroll/domain/payroll-columns.ts`
- Test: `tests/unit/hr/payroll-columns.test.ts`

**Interfaces (Produces):** `toPayrollColumns(lines: { kind: string; amount: number }[]): { work: number; extra: number; deduction: number; advance: number }`. `work`: `base, shift, holiday, paid_leave`; `extra`: `fixed_allowance, allowance, overtime`; `deduction`: `unpaid_leave, variance, violation`; `advance`: `advance`. Loại khác ném `Error` có tên loại.

- [ ] **Step 1: Viết test:** dòng của A cho `{ work: 7500000, extra: 580000, deduction: -300000, advance: -1000000 }`; của B cho `{ work: 5740000, extra: 200000, deduction: -50000, advance: -500000 }`; tổng bốn cột bằng `6780000` và `5390000`; `{ kind: 'moi', amount: 1 }` ném lỗi; kết quả `calculateMonthlyPayroll` từ fixture hiện có trong `payroll.test.ts` cho tổng cột bằng `payable` của từng người.
- [ ] **Step 2:** Cài đặt.
- [ ] **Step 3:** `npm run typecheck`.

### Task 4: Thành phần dùng chung và menu

**Files:**
- Create: `src/components/list/month-switcher.tsx`, `src/components/list/summary-strip.tsx` (trước khi tạo, tìm dải tổng quan sẵn có trong `src/components`; có thì dùng lại)
- Modify: `src/components/app-shell/nav.ts`, `src/app/(app)/hr/page.tsx`

**Interfaces (Produces):**
- `MonthSwitcher({ month, basePath, params? }: { month: string; basePath: string; params?: Record<string, string> })`: `‹ Tháng M/YYYY ›` và "Hôm nay", giữ `params`.
- `SummaryStrip({ items }: { items: { label: string; value: string; unit?: string }[] })`: 2 cột trên điện thoại, 4 trên desktop.

- [ ] **Step 1:** Viết hai thành phần theo "Bảng" và "Bố cục trang danh sách" của `front-end-design.md`.
- [ ] **Step 2:** Menu: thêm nhóm `hr` nhãn "Nhân sự" đứng trước "Hệ thống"; `Nhân viên` (`/hr`, `requires: 'hr'`), `Lịch & chấm công` (`/hr/timesheet`, `requires: ['hr_schedule','hr_attendance']`), `Bảng lương` (`/hr/payroll`, `requires: 'hr_payroll'`). Bỏ hai mục cũ. Ba mục mỗi mục một biểu tượng riêng.
- [ ] **Step 3:** Tiêu đề `/hr` thành "Nhân viên". `npm run typecheck`.

### Task 5: Tách biểu mẫu ca và biểu mẫu công

**Files:**
- Create: `src/modules/hr-schedule/ui/shift-form.tsx`, `src/modules/hr-attendance/ui/attendance-form.tsx`
- Modify: `src/modules/hr-schedule/ui/shift-dialog.tsx` (bọc `ShiftForm` bằng `FormDialog`), `src/modules/hr-schedule/ui.ts`

**Interfaces (Produces):**
- `ShiftForm({ shift?, day, employees, onDone }: { shift?: ShiftView; day: string; employees: { id: string; fullName: string }[]; onDone: () => void })`, xuất từ `@/modules/hr-schedule/ui`.
- `AttendanceForm({ employee, day, shifts, record?, preset?, onDone }: { employee: EmployeeOption; day: string; shifts: ShiftView[]; record?: AttendanceRecord; preset?: { kind?: string; shiftId?: string }; onDone: () => void })`.

- [ ] **Step 1:** Tách `ShiftForm`; hành vi lưu, xoá giữ nguyên; xác nhận xoá dùng `ConfirmDialog`.
- [ ] **Step 2:** Chuyển biểu mẫu trong `attendance-list.tsx` sang `AttendanceForm`: giữ đủ trường (loại, ca, giờ vào ra, nghỉ giữa ca, số phút hưởng lương, ghi chú), giữ các khoá khi sửa và các khoảng nghỉ thứ hai trở đi; ô chọn dùng `OptionSelect`. Chọn sẵn ca thì điền giờ vào ra theo ca.
- [ ] **Step 3:** `npm run typecheck`.

### Task 6: Trang Lịch & chấm công

**Files:**
- Create: `src/app/(app)/hr/timesheet/page.tsx`, `src/modules/hr-attendance/ui/timesheet-board.tsx`, `timesheet-cell.tsx`, `day-dialog.tsx`, `timesheet-mobile.tsx`
- Modify: `src/app/(app)/hr/schedule/page.tsx`, `src/app/(app)/hr/attendance/page.tsx` (chỉ còn chuyển hướng giữ `month`), `src/modules/hr-attendance/ui.ts`
- Delete: `src/modules/hr-attendance/ui/attendance-list.tsx`, `generate-shifts-button.tsx` chỉ khi `grep` xác nhận không còn nơi dùng (**hỏi người dùng trước khi xoá**, tệp không do phiên này tạo)

**Interfaces:** Consumes `buildTimesheet`, `listWorkWeekdays`, `listScheduleLeaves`, `MonthSwitcher`, `SummaryStrip`, `ShiftForm`, `AttendanceForm`.

- [ ] **Step 1:** Trang: `notFound()` khi không xem được cả `hr_schedule` lẫn `hr_attendance`. Có quyền công: `listAttendanceMonth`, `listAttendanceMonthShifts`, `records` đầy đủ. Chỉ quyền lịch: `listMonthShifts`, `listScheduleLeaves`, `records = null`. **Không gọi truy vấn công khi thiếu quyền công.**
- [ ] **Step 2:** Bảng desktop đúng mục "Bố cục" và "Ký hiệu ô công": hai nhóm, cột tên 160px và cột Tổng 120px dính, ngày tối thiểu 36px, cuộn tới hôm nay, dòng "Số người làm", chú thích trên bảng, lọc nhóm bằng `Select`, `aria-label` mỗi ô dạng "Mẫu B, thứ Tư 04/11, ca 08:00–16:00, đã ghi, vào trễ". Lọc nhóm trên danh sách nhân viên **trước** khi gọi `buildTimesheet`, để dải tổng quan và "Số người làm" tính theo bộ lọc. `listEmployeeOptions` gọi với quyền người dùng đang có (`hr_attendance`, nếu không thì `hr_schedule`).
- [ ] **Step 3:** `DayDialog` đúng mục "Popup người + ngày": một hộp thoại, biểu mẫu thay chỗ danh sách, có "Quay lại"; nút theo quyền sửa; "+ Thêm ca" chỉ liệt kê CSKH; xoá công giữ xác nhận.
- [ ] **Step 4:** Dưới `lg`: dải ngày và danh sách hai tầng.
- [ ] **Step 5:** Trạng thái rỗng theo spec. Hai trang cũ chuyển hướng. Trong `server/schedule/actions.ts` và `server/attendance/actions.ts`, thay `revalidatePath('/hr/schedule')` và `('/hr/attendance')` bằng một lần `revalidatePath('/hr/timesheet')` (gồm cả danh sách đường dẫn trong vòng lặp nếu có). `npm run typecheck`.

### Task 7: Bảng lương mới

**Files:**
- Modify: `src/modules/hr-payroll/ui/monthly-payroll.tsx` (tách `payroll-row-detail.tsx`, `adjustment-dialog.tsx`), `src/app/(app)/hr/payroll/page.tsx`

**Interfaces:** Consumes `toPayrollColumns`, `MonthSwitcher`, `SummaryStrip`.

- [ ] **Step 1:** Tiêu đề, dải tổng quan (Còn phải trả, Nhân viên, Ứng thu hồi, Thiếu dữ liệu), chuyển tháng, chip trạng thái; một nút chính "Chốt kỳ" có `ConfirmDialog`, xong báo "Đã chốt kỳ"; đã chốt thì "Mở lại kỳ" kiểu viền.
- [ ] **Step 2:** Bảng sáu cột và dòng tổng theo spec; dưới `lg` mỗi người hai dòng. Nút mở chi tiết có `aria-expanded`.
- [ ] **Step 3:** Chi tiết dòng: ngày `dd/mm/yyyy` (kể cả trong `description`), phút đổi ra giờ, không UUID; giữ mức quy chuẩn đã ghi, ứng đã thu và còn lại, liên kết hồ sơ, liên kết sang `/hr/timesheet?month=`; ba nút ghi chọn sẵn người. Đầu trang có "Ghi khoản khác".
- [ ] **Step 4:** Giữ khối "Chưa thể chốt" (đổi định dạng ngày) và lịch sử phiên bản. `npm run typecheck`.

### Task 8: Kiểm thử e2e, tài liệu, nghiệm thu

**Files:** Modify `tests/e2e/hr.spec.ts`, `docs/architecture.md`

- [ ] **Step 1:** Cập nhật e2e theo màn mới, giữ nguyên các điều được kiểm: ca đêm thấy ở lịch cá nhân, người xem không có nút sửa, nhân viên bị 404 ở `/hr/timesheet` và `/hr/payroll`, bảng lương 720.000 → 620.000, chốt và mở lại. Thêm: `/hr/schedule?month=2032-01` chuyển tới `/hr/timesheet?month=2032-01`.
- [ ] **Step 2:** Cập nhật `docs/architecture.md` (trang và quy tắc quyền).
- [ ] **Step 3:** `npm run typecheck` và `npm run format`.
- [ ] **Step 4: Kiểm giao diện.** Cần máy chủ chạy mã của nhánh này, nối database thử `siris_hr_local`. Cấu hình môi trường nằm ngoài tầm đọc của agent: **hỏi người dùng cách khởi động**; không có thì báo là chưa kiểm. Xem 1440px và 390px, sáng và tối, tài khoản đủ quyền và chỉ quyền Lịch; chụp màn hình.
- [ ] **Step 5:** Hỏi người dùng đã xem xong chưa rồi xoá dữ liệu mẫu trong `siris_hr_local` (Mẫu A, Mẫu B, ngày lễ thử, quy chuẩn MAU).
