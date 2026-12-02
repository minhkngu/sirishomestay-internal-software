# Kế hoạch triển khai quản lý nhân sự và bảng lương Siris

> **Dành cho agent triển khai.** Dùng `superpowers:subagent-driven-development` hoặc `superpowers:executing-plans` theo cách người dùng chọn. Đánh dấu từng bước đã xong trong kế hoạch.

**Mục tiêu.** Quản lý hồ sơ, xếp ca, chấm công và chốt lương tháng cho buồng phòng và CSKH. Nhân viên xem lịch cá nhân từ tài khoản được liên kết.

**Kiến trúc.** Module `hr` tầng 2 sở hữu dữ liệu nhân sự. Domain tính công và lương bằng dữ liệu đầu vào tường minh. Service kiểm quyền và quản lý giao dịch. Route Next.js dựng màn hình từ các cổng công khai của module.

**Công nghệ.** Next.js App Router, TypeScript, Drizzle/Postgres, Supabase Auth, Zod, shadcn/ui, Vitest/PGlite và Playwright theo stack hiện có.

**Thiết kế.** [Quản lý nhân sự và bảng lương Siris](../specs/2026-12-02-quan-ly-nhan-su-design.md)

## Ràng buộc chung

- Đọc `AGENTS.md`, `CLAUDE.md`, `docs/architecture.md`, `docs/front-end-design.md` và tài liệu Next.js cục bộ trước khi sửa code. Dùng tiếng Việt cho giao diện, tài liệu, chú thích và commit.
- Dùng `VN_TIME_ZONE` từ `src/domain/dates.ts`. Mốc hiệu lực theo ngày Việt Nam. Khoảng giờ dùng đầu đóng, cuối mở `[bắt đầu, kết thúc)`. Mốc ngày hoặc tháng là 00:00.
- Thao tác thêm dùng popup. Route chỉ gọi service. Server action dùng `getAccessContext`, `toActionResult` và `revalidatePath`. Ghi nhật ký trong cùng giao dịch với thay đổi.
- Sinh migration bằng `npm run db:generate`. Viết test cùng thay đổi theo hướng dẫn repo. Chạy bộ kiểm thử ở bước chuẩn bị PR hoặc khi cần điều tra lỗi web. Mọi test ghi dữ liệu dùng PGlite hoặc môi trường demo cô lập và dọn dữ liệu sau thử nghiệm.
- Phạm vi bản đầu gồm nhập thủ công. Nhập Excel, tự chấm công, chuyển tiền, thuế, bảo hiểm và tích hợp sổ Thu chi để các đợt sau. Phần lưu khoản trừ và giờ đêm thực hiện theo quyết định nghiệp vụ trong thiết kế.

## Cấu trúc

| Phần | Nơi thực hiện |
| --- | --- |
| Quyền, menu và schema | `src/domain/access.ts`, `src/db/schema/users.ts`, `src/db/schema/hr.ts`, `src/db/index.ts`, `src/components/app-shell/nav.ts`, `eslint.config.mjs` |
| Hồ sơ, cấu hình lương, lịch và chấm công | `src/modules/hr/server/{employees,schedule,attendance}/` |
| Quy chế, ứng lương và kỳ lương | `src/modules/hr/server/{adjustments,payroll}/` |
| Quy tắc ngày, khoảng thời gian, công và lương | `src/modules/hr/domain/{schedule,attendance,payroll}.ts` |
| Giao diện và điểm vào | `src/modules/hr/ui/`, `src/modules/hr/{index,actions,ui}.ts`, `src/app/(app)/hr/`, `src/app/(app)/my-schedule/` |

Các route quản lý dùng `/hr` cho danh sách hồ sơ, `/hr/[employeeId]` cho chi tiết, `/hr/schedule` cho lịch tuần, `/hr/attendance` cho chấm công và `/hr/payroll` cho bảng lương. Lịch cá nhân ở `/my-schedule`. Mức lương và hồ sơ dùng cùng cổng quyền Nhân sự. Route lịch cá nhân lấy danh tính từ phiên đăng nhập.

## Điểm cần rà khi triển khai

1. Chuyển ca giữa hai nhân viên cập nhật cả hai lịch. Yêu cầu đồng thời ghi ca trùng chỉ giữ được một ca.
2. Xóa ca qua đêm đã có chấm công gỡ ca khỏi lịch và giữ được giờ dự kiến đã chụp.
3. Ca qua nửa đêm đúng ngày tăng lương và ngày lễ phân bổ theo phút. Làm tròn đầu ca và cuối ca trước khi phân bổ.
4. Lịch tuần thay đổi giữa tháng cùng mức lương tháng giữ nguyên tổng lương chuẩn nếu người đó làm đủ theo lịch.
5. Hai lần chốt đồng thời thu hồi ứng một lần. Mở lại kỳ gần nhất hoàn số đã thu hồi trong cùng giao dịch.

## 1. Hồ sơ và quyền Nhân sự

**Tệp.** Tạo `src/db/schema/hr.ts`, `src/modules/hr/server/employees/{schemas,service,actions}.ts`, `src/modules/hr/ui/{employee-list,employee-form,employee-profile}.tsx`, các cổng công khai đã nêu và các route hồ sơ. Sửa schema quyền, menu, module tiers, bản đồ kiến trúc.

**Giao diện service.** `listEmployees(db: DB, ctx: AccessContext): Promise<EmployeeSummary[]>`, `getEmployee(db, ctx, employeeId: string): Promise<EmployeeDetail>`, `saveEmployee(db, ctx, input: unknown): Promise<EmployeeSummary>`, `getMyEmployeeId(db, ctx): Promise<string | null>`. Kiểu `EmployeeSummary` gồm ID, họ tên, nhóm, ngày vào/nghỉ và thông tin ngân hàng đã che. Màn hình chi tiết dùng DTO có kiểm quyền cấp server để đọc số tài khoản.

- [ ] Viết `tests/integration/hr-employees.test.ts`. Kiểm tra quyền `hr_view` đọc được, thiếu quyền thì từ chối, `hr_view` gọi lưu bị từ chối. Lưu số `001234` còn nguyên số 0, danh sách chỉ có đuôi `1234`, nhật ký không chứa `001234`. Hai hồ sơ không cùng liên kết một tài khoản.
- [ ] Thêm `hr` và `hr_view` vào danh mục quyền, nhóm menu và cả hai ràng buộc quyền trong schema. Dùng `assertCanView(ctx, 'hr')` cho đọc quản lý và `assertCan(ctx, 'hr')` cho ghi. Đặt Nhân sự cấp công ty, chỉ admin có quyền mặc định. Sửa kiểm thử ràng buộc quyền nếu cần.
- [ ] Tạo `hr_employees` với nhóm `housekeeping` hoặc `customer_service`, thời gian làm việc, tên ngân hàng, số tài khoản dạng text, chủ tài khoản và `user_profile_id` duy nhất khi có giá trị. Khi nghỉ việc lưu ngày kết thúc và giữ hồ sơ.
- [ ] Viết service và giao diện hồ sơ. Dùng popup thêm mới, hiển thị ngân hàng ở chi tiết theo thao tác xem, loại các trường nhạy cảm khỏi dữ liệu nhật ký và khỏi danh sách. Thêm menu Nhân sự và bản đồ module. Sinh migration cho schema và quyền.
- [ ] Tại bước chuẩn bị PR chạy `npm exec -- vitest run tests/integration/hr-employees.test.ts tests/unit/domain/permission-constraint.test.ts`. Xác nhận toàn bộ kiểm tra quyền, hồ sơ và nhật ký qua.

## 2. Lịch tuần và phân ca trực tiếp

**Tệp.** Tạo `src/modules/hr/domain/schedule.ts`, `src/modules/hr/server/schedule/{schemas,service,actions}.ts`, `src/modules/hr/ui/{week-calendar,shift-dialog}.tsx`, hai route lịch. Thêm bảng `hr_shifts` vào schema.

**Giao diện service.** `listWeekShifts(db, ctx, weekStart: string): Promise<ShiftView[]>`, `listMyWeekShifts(db, ctx, weekStart: string): Promise<ShiftView[]>`, `saveShift(db, ctx, input: unknown): Promise<ShiftView>`, `deleteShift(db, ctx, shiftId: string): Promise<void>`. `ShiftView` chứa ID, ngày giờ bắt đầu/kết thúc và ghi chú. DTO quản lý có thêm ID và tên nhân viên. Lịch cá nhân không nhận ID nhân viên từ client.

- [ ] Viết `tests/integration/hr-schedule.test.ts`. Xếp A ca 22:00–06:00, đọc được ở cả hai ngày, tiếp giáp lúc 06:00 được phép. Thử xếp A lúc 05:00–07:00 và xác nhận bị từ chối. Chạy hai thao tác xếp trùng đồng thời và xác nhận chỉ một thao tác lưu. Sau khi đổi ca từ A sang B, truy vấn ngay thấy A có 0 ca và B có 1 ca. Sau khi xóa, B có 0 ca và có thể xếp lại đúng khoảng giờ.
- [ ] Tạo `hr_shifts` gồm nhân viên, hai timestamp, ghi chú và mốc xóa. Thêm chỉ mục theo nhân viên và thời điểm bắt đầu cho ca hiện hành. Khóa nhân viên liên quan theo thứ tự ID trong giao dịch, kiểm giao nhau trong giao dịch, cập nhật và ghi nhật ký cùng lúc. Khi sửa hoặc xóa, kiểm lại bản ghi sau khi có khóa để xử lý thao tác đồng thời.
- [ ] Dựng lịch tuần có nút tuần trước/sau và lọc ngày. Dùng giao phần thời gian để ca qua đêm có mặt ở cả hai ô. Bấm ca mở hộp thoại sửa giờ, đổi người hoặc xóa. Nút **+** điền ngày và mở popup thêm ca. Lưu trực tiếp vào lịch hiện hành. Giữ bảng danh sách để dùng trên điện thoại và xem ngày có nhiều ca.
- [ ] Dựng `/my-schedule` từ `getMyEmployeeId` và DTO lịch cá nhân. Layout hiển thị mục Lịch của tôi khi tài khoản có hồ sơ liên kết. Khi truy cập URL trực tiếp bằng phiên chưa liên kết, hiển thị hướng dẫn liên hệ quản lý. Truy vấn lịch từ dữ liệu hiện hành, làm mới lịch khi quay lại tab và làm mới màn hình quản lý sau thao tác. Phân quyền trên service. Chỉ hiện nút ghi cho người có `hr`. Sinh migration.
- [ ] Tại bước chuẩn bị PR chạy `npm exec -- vitest run tests/integration/hr-schedule.test.ts`. Kiểm thêm, sửa, xóa và đổi người qua hai tài khoản demo khác nhau.

## 3. Mức lương theo ngày, lịch chuẩn và chấm công

**Tệp.** Tạo `src/modules/hr/server/attendance/{schemas,service,actions}.ts`, `src/modules/hr/domain/attendance.ts`, `src/modules/hr/ui/{employment-terms,attendance-list,attendance-dialog}.tsx` và route chấm công. Thêm bảng mức lương, cấu hình ngày lễ, lịch chuẩn và bản ghi công vào `src/db/schema/hr.ts`.

**Giao diện service.** `saveEmploymentTerms(db, ctx, input: unknown): Promise<EmploymentTerms>`, `listEmploymentTerms(db, ctx, employeeId: string): Promise<EmploymentTerms[]>`, `saveHoliday(db, ctx, input: unknown): Promise<Holiday>`, `generateHousekeepingShifts(db, ctx, input: unknown): Promise<ShiftView[]>`, `listAttendanceMonth(db, ctx, month: string): Promise<AttendanceRecord[]>`, `saveAttendance(db, ctx, input: unknown): Promise<AttendanceRecord>`. Dùng `resolveTerms(versions: EmploymentTerms[], day: string): EmploymentTerms | undefined` chọn mốc gần nhất có hiệu lực vào ngày đó.

- [ ] Viết `tests/integration/hr-attendance.test.ts`. Kiểm tra mức cũ 40.000 đến hết 31/12, mức mới 45.000 từ 01/01. Cùng hồ sơ và ngày hiệu lực chỉ có một phiên bản. Xóa ca 22:00–06:00 đã có công vẫn giữ hai giờ dự kiến trên bản ghi. Tạo lịch buồng phòng hai lần cùng tuần chỉ tạo mỗi ca một lần. Thiếu giờ ra là trạng thái chưa đủ công. Nghỉ cả ngày và đi làm lễ cùng ngày báo xung đột.
- [ ] Lưu điều khoản theo khóa duy nhất nhân viên/ngày hiệu lực. Nhóm CSKH có đơn giá giờ. Buồng phòng có lương tháng, khung giờ theo thứ, ngày nghỉ tuần, thời gian nghỉ giữa ca, phụ cấp và đơn giá tăng ca giờ. Lưu cấu hình ngày lễ theo ngày với hệ số người dùng nhập. Nhận hệ số thập phân dương và lưu dạng số thập phân chính xác.
- [ ] Tạo ca buồng phòng theo lịch hiệu lực vào tuần đã chọn và dùng cùng kiểm tra trùng giờ của module lịch. Thao tác tạo lại giữ các ca hiện hành và bỏ qua những ngày đã xếp.
- [ ] Lưu công theo loại ca, nghỉ, tăng ca, đi làm lễ hoặc lệch giờ. Với công CSKH, chụp giờ dự kiến của ca và lưu giờ vào/ra thực tế, khoảng nghỉ không lương và nguồn nhập. Với buồng phòng, lưu các ngoại lệ cùng khung chuẩn đang áp dụng. Gắn liên kết ca để tra cứu và giữ snapshot độc lập. Kỳ lương vẫn đọc công đã ghi của ca bị xóa, còn ca bị xóa chưa có chấm công được loại khỏi danh sách ca cần nhập công. Kiểm tra giờ thực tế trùng nhau, ngày ngoài thời gian làm việc và xung đột nghỉ cả ngày với làm lễ.
- [ ] Dựng màn hình nhập lịch sử, nhập công, cấu hình ngày lễ và tab mức lương có ngày hiệu lực. Cho nhập ngày giờ đầy đủ cho ca đêm. Hiển thị rõ ca thiếu mốc và dùng popup cho thao tác thêm. Sinh migration.
- [ ] Tại bước chuẩn bị PR chạy `npm exec -- vitest run tests/integration/hr-attendance.test.ts`. Kiểm hồ sơ đổi giá qua tháng, ca đã xóa và dữ liệu chấm công cũ.

## 4. Tính lương thuần

**Tệp.** Tạo `src/modules/hr/domain/payroll.ts`. Mở rộng `src/modules/hr/domain/attendance.ts` với phép tính thời lượng và tách đoạn.

**Giao diện domain.** `roundAbsentMinutes(minutes: number): number`, `getPaidSegments(input: AttendanceCalculationInput): PaidSegment[]`, `calculateMonthlyPayroll(input: PayrollInput): PayrollDraft`. `PaidSegment` lưu khoảng thời gian, ngày Việt Nam, số phút và cờ giờ đêm. `PayrollDraft` gồm các dòng với nhóm khoản, số tiền, nguồn tính, mốc hiệu lực và danh sách thiếu dữ liệu. Các bảng của bước 3 chỉ đi vào hàm dưới dạng DTO. `PayrollInput` nhận các phát sinh trong kỳ và số dư ứng đã chuẩn hóa.

- [ ] Viết `tests/unit/hr/attendance.test.ts`. Xác nhận `[0,1,15,20,30,31,60,61].map(roundAbsentMinutes)` bằng `[0,30,30,30,30,60,60,90]`. Ca 22:00–06:00, vào 22:15 và ra 05:40 cho 420 phút. Nếu ngày lễ bắt đầu 00:00, 90 phút thuộc ngày trước và 330 phút thuộc ngày lễ. Khoảng nghỉ trùng đoạn đã trừ chỉ giảm công một lần. Trừ hết ca cho 0 phút.
- [ ] Viết `tests/unit/hr/payroll.test.ts`. Ca 22:00–06:00 đi qua mốc 40.000 → 45.000 có tiền cơ sở 350.000 trước hệ số lễ. Với 330 phút ở đơn giá 40.000 và hệ số ×3, thu được 660.000. Dùng cùng kết quả khi cờ giờ đêm bật. Với 7.500.000 và 25 ngày công, nghỉ không lương một ngày trừ 300.000. Nếu đổi lịch giữa tháng và lương tháng không đổi, công đủ vẫn cho 7.500.000. Mức thay đổi giữa tháng, vào/nghỉ giữa tháng và phụ cấp cố định chỉ tính theo ngày chuẩn tương ứng.
- [ ] Triển khai cắt phút thiếu từ hai đầu ca, trừ hợp các khoảng nghỉ không lương, rồi tách theo nửa đêm, múi giờ, mốc 22:00/06:00, tháng và đơn giá. Khoảng công và tăng ca được trả là các đoạn không trùng. Tiền lễ dùng đúng hệ số của ngày được cấu hình. Giờ đêm là thông tin đối soát. Tiền nghỉ lễ hưởng lương là dòng riêng nếu đã phát sinh theo chính sách.
- [ ] Triển khai lương buồng phòng bằng lịch ghép theo ngày hiệu lực. Dùng một mẫu số công chuẩn của cả tháng. Quy đổi lương ngày ra phút theo khung chuẩn để trừ công. Tính phụ cấp cố định theo phần kỳ đủ điều kiện, cộng phụ cấp phát sinh và tăng ca. Tính bằng số thập phân hoặc phân số chính xác đến khi làm tròn từng dòng đến đồng. Tổng là tổng các dòng đã làm tròn.
- [ ] Lưu lý do chặn kỳ trong kết quả tính nháp khi thiếu đơn giá, thiếu chấm công hoặc mẫu số bằng 0. Với CSKH, ca đã xếp trong kỳ cần bản ghi công hoàn chỉnh hoặc nghỉ cả ca. Kiểm ca vắt tháng ở cả hai kỳ để mỗi kỳ chỉ nhận phần phút của mình.
- [ ] Tại bước chuẩn bị PR chạy `npm exec -- vitest run tests/unit/hr/attendance.test.ts tests/unit/hr/payroll.test.ts`. Xác nhận toàn bộ ví dụ có số tiền cố định đều đúng.

## 5. Vi phạm, ứng lương và chốt kỳ

**Tệp.** Tạo `src/modules/hr/server/adjustments/{schemas,service,actions}.ts`, `src/modules/hr/server/payroll/{schemas,service,actions}.ts`, `src/modules/hr/ui/{adjustments,monthly-payroll,payroll-detail}.tsx` và route bảng lương. Bổ sung bảng nghiệp vụ vào `src/db/schema/hr.ts`.

**Giao diện service.** `saveViolationRule(db, ctx, input: unknown)`, `recordViolation(db, ctx, input: unknown)`, `recordSalaryAdvance(db, ctx, input: unknown)`, `getPayrollMonth(db, ctx, month: string): Promise<PayrollDraft | FinalizedPayroll>`, `finalizePayroll(db, ctx, month: string): Promise<FinalizedPayroll>`, `reopenPayroll(db, ctx, input: unknown): Promise<void>`. `FinalizedPayroll` chứa kỳ, số phiên bản, dòng đã làm tròn, bằng chứng tính và khoản ứng theo từng lần thu hồi.

- [ ] Viết `tests/integration/hr-payroll.test.ts`. Ghi vi phạm 50.000, đổi quy chuẩn thành 75.000 và xác nhận sự kiện cũ vẫn trừ 50.000. Cùng một lần thiếu công chỉ đưa vào lương một lần. Có 400.000 còn phải trả và hai khoản ứng 300.000 + 250.000 thì thu 300.000 và 100.000, để lại 150.000. Hai yêu cầu chốt đồng thời tạo một phiên bản đang chốt và một bộ thu hồi. Mở lại kỳ mới nhất hoàn ứng trong giao dịch và giữ phiên bản cũ. Sửa đơn giá kỳ sau giữ số của kỳ đã chốt.
- [ ] Lưu danh mục quy chuẩn, sự kiện đã xác nhận với snapshot, phụ cấp phát sinh, khoản ứng đã chi, kỳ bắt đầu thu hồi, kỳ lương, phiên bản và phân bổ thu hồi theo khoản ứng. Liên kết vi phạm chấm công với nguồn điều chỉnh thiếu công để ngăn trừ hai lần theo thiết kế.
- [ ] Tính nháp từ các bản ghi hợp lệ, phân bổ ứng theo ngày chi rồi ID cố định để thứ tự nhất quán. Lấy tối đa phần còn phải trả, đưa phần chưa thu sang kỳ sau.
- [ ] Tạo một bản ghi điều phối kỳ lương cấp công ty để khóa khi chốt hoặc mở lại. Dùng cùng khóa khi ghi dữ liệu đầu vào ảnh hưởng đến kỳ đang mở để tuần tự với chốt. Giao dịch cần thêm khóa nhân viên luôn lấy khóa điều phối trước. Đọc lại đầu vào, kiểm kỳ liền sau kỳ đã chốt gần nhất, rồi ghi snapshot và phân bổ ứng trong cùng giao dịch. Dùng ràng buộc duy nhất cho phiên bản đang chốt của mỗi tháng. Mở lại kỳ gần nhất khi có lý do, đảo phân bổ, đánh dấu phiên bản cũ và ghi nhật ký. Các chỉnh sửa công ảnh hưởng kỳ đã chốt yêu cầu mở lại kỳ tương ứng.
- [ ] Dựng bảng lương tháng có trạng thái nháp/chốt, tổng còn phải trả, chi tiết từng dòng và dữ liệu nguồn. Màn hình cho xem lý do chưa thể chốt, nhập lý do mở lại và tra phiên bản cũ. Bổ sung màn hình nhập ứng và vi phạm. Sinh migration.
- [ ] Tại bước chuẩn bị PR chạy `npm exec -- vitest run tests/integration/hr-payroll.test.ts`. Đối chiếu kết quả chốt đồng thời, phiên bản và số dư ứng.

## 6. Nghiệm thu từ lịch đến bảng lương

**Tệp.** Tạo `tests/e2e/hr.spec.ts`. Cập nhật mục mô tả module trong `docs/architecture.md` nếu cấu trúc thực tế thay đổi so với kế hoạch.

- [ ] Viết luồng Playwright dùng tài khoản quản lý, chỉ xem và nhân viên. Thêm ca đêm trực tiếp từ lịch, sửa giờ, xác nhận tài khoản nhân viên thấy giờ mới, chuyển người rồi xóa. Kiểm người chỉ xem và nhân viên gọi route/action trực tiếp vẫn bị giới hạn quyền tương ứng. Kiểm lịch trên điện thoại và thao tác đóng popup.
- [ ] Viết luồng từ nhập ca đêm qua ngày lễ, mức lương có ngày hiệu lực, chấm công đi trễ/về sớm, nhập nghỉ hoặc ứng, rồi đối chiếu bảng lương nháp và chốt. So sánh từng khoản với fixture cố định của bước 4 và 5. Tải lại để kiểm bản chốt còn nguyên.
- [ ] Khi chuẩn bị PR, chạy `node scripts/e2e-preflight.mjs` với biến E2E demo cô lập, rồi `npm run test:e2e -- tests/e2e/hr.spec.ts`. Chạy `npm run format:check`, `npm run typecheck`, `npm run lint`, `npm test` và `npm run build`. Xác nhận không còn thay đổi migration sau khi sinh lại schema và lỗi kiến trúc/phân quyền bằng 0.
- [ ] Đối chiếu kết quả với thiết kế và dọn dữ liệu demo đã tạo. Ghi lại kiểm tra đã chạy và mục chưa xác minh trước khi bàn giao.
