# Kiến trúc Siris

Tài liệu cho người (và agent) tiếp tục sửa repo. Đọc trước khi thêm tính năng, dời file hay đổi quy tắc import. Bản đồ và luật chi tiết được duy trì tại đây; `CLAUDE.md` giữ lệnh và quy ước làm việc.

Cập nhật lần cuối: 01/12/2026.

## 1. Các module

Repo là **Modular monolith**: mỗi mảng nghiệp vụ là một module ở `src/modules/<tên>/`, chia lớp `domain/`, `server/`, `ui/` bên trong. Dùng chung: `src/domain`, `src/components`, `src/lib`, `src/db`; route ở `src/app`.

| Tầng | Module | Phụ trách |
|---|---|---|
| 1 | `platform` | phiên đăng nhập, nhật ký, tệp và lưu trữ, cài đặt chung |
| 1 | `hr-core` | khóa điều phối dùng chung cho dữ liệu và kỳ lương |
| 2 | `users` | người dùng, vai trò mẫu, quyền theo menu, cơ sở được cấp |
| 2 | `tenants` | khách thuê, giấy tờ tuỳ thân |
| 2 | `facilities` | cơ sở, phòng, tiện ích, loại phí và giá |
| 2 | `documents` | mẫu giấy tờ, mẫu hoá đơn, xem sẵn mẫu, dựng PDF/Word/PNG |
| 2 | `hr` | hồ sơ nhân viên và liên kết tài khoản |
| 2 | `contacts` | danh bạ thợ, nhà cung cấp, đối tác; liên kết đa hình tới sự cố, món mua hàng, lần làm việc định kỳ |
| 3 | `assets` | loại tài sản, mẫu chuẩn, tài sản, thay thế, kho và chuyển tài sản |
| 3 | `meters` | đồng hồ (mỗi phòng có sẵn điện, nước — mục 4), loại đồng hồ, chỉ số và lịch sử chỉ số |
| 3 | `hr-schedule` | phân ca, lịch làm việc và lịch cá nhân |
| 4 | `leasing` | cọc, hợp đồng, phụ lục, bàn giao, sổ cọc, phí phát sinh, hoá đơn (hàng loạt, hoá đơn lẻ, hoá đơn đầu giữ chỉ số riêng), thu tiền, sự cố |
| 4 | `hr-attendance` | điều khoản, lịch chuẩn, ngày lễ và chấm công |
| 4 | `maintenance` | việc bảo trì theo toà/phòng/thiết bị hạ tầng, các lần làm và hạn kế tiếp |
| 4 | `tasks` | công việc quản lý giao cho nhân viên: việc, trạng thái, hạn, nơi làm (cơ sở, rồi phòng hoặc vị trí khu chung), trao đổi; nhắc việc qua provider. Quyền `tasks` = được giao việc. Mỗi việc có nhiều người ở bảng `task_members`, mỗi người một vai trò: thực hiện (đổi trạng thái, trao đổi, sửa, xoá, đổi người như admin) > theo dõi (chỉ xem và bình luận); người giao có quyền như người thực hiện, ai trong việc cũng thấy việc của mình |
| 4 | `short-term` | lượt lưu trú ngắn hạn, hồ sơ khách ngắn hạn (tách riêng với `tenants`), lịch dọn phòng chu kỳ 4 ngày, lịch dọn ngày mai, quỹ tiền mặt ngắn hạn & hoàn ứng nhân viên |
| 5 | `hr-payroll` | tính lương, thực chi, ứng lương và vi phạm |
| 5 | `purchasing` | lô mua hàng, thanh toán, nhập kho, phân bổ và lịch sử mua hàng |
| 5 | `import` | nhập Excel |
| 5 | `dashboard` | nhắc việc |
| 5 | `cashbook` | sổ Thu chi (sở hữu bảng `expenses`), sổ tiền mặt của tài chính (`finance_cash_entries`) |
| 6 | `payments` | yêu cầu thanh toán: đề nghị, duyệt, chi; khi chi thì ghi qua service của module sở hữu dữ liệu |
| 7 | `approvals` | trang Duyệt `/approvals`: gộp đơn cần xử lý và lịch sử duyệt của đề nghị chi, sửa chấm công, ứng lương; chỉ đọc, mỗi module nguồn tự dựng mục qua `approval-feed.ts` và lọc theo quyền |

## 2. Luồng một yêu cầu

- **Trang (server component)** trong `src/app/(app)/<mục>/page.tsx`: gọi `getAccessContext()` (`src/modules/platform/server/session.ts`, chuyển về `/login` nếu chưa đăng nhập hoặc bị khoá), rồi gọi service với `db` từ `@/db/client`. Trang không tự viết truy vấn (ESLint chặn).
- **Thao tác của người dùng (client component)** gọi server action qua cổng `actions.ts` của module (file `src/modules/<mảng>/server/<tên>/actions.ts`): `getAccessContext()` → `toActionResult(() => service(db, ctx, input))` (`src/lib/action-result.ts`, đổi lỗi đã biết thành `{ ok: false, error, fieldErrors }`, kể cả lỗi trùng khoá 23505) → `revalidatePath`.
- **Service** `(db, ctx, input)`: `input` là `unknown`, parse bằng zod trong `schemas.ts`; kiểm quyền bằng `assertCan`/`can` (`src/domain/access.ts`); ghi nhật ký `recordAudit(tx, ctx, …)` trong cùng transaction.
- **API route:** `src/app/api/files/[id]` (tải/xem tệp qua URL ký), `src/app/api/documents/preview` (xem trước giấy tờ), `src/app/api/auth/telegram` (xác thực `initData` Mini App và cấp phiên Supabase), `src/app/api/telegram/webhook` (nhận cập nhật Bot / inline query `@bot`), và `src/app/api/telegram/share` (trả danh sách loại thông báo Telegram đang bật cho giao diện). Hai route tệp/xem trước dùng `loadAccessContext` thay vì `getAccessContext`.
- **Đăng nhập:** `src/proxy.ts` (Next 16 dùng `proxy.ts`, không phải `middleware.ts`) làm mới phiên Supabase và chuyển người chưa đăng nhập về `/login`.
- **Popup thêm mới:** route chặn `src/app/(app)/@modal/(.)<mục>/new/page.tsx` bọc thân trang `new-<mục>.tsx` bằng `RouteModal`; F5 hoặc mở thẳng URL ra trang đầy đủ. Form tự chứa dùng `FormDialog`.

## 3. Cấu trúc và luật import

```
src/modules/<mảng>/
  domain/      quy tắc thuần, kèm unit test
  server/      service, actions, schemas (giữ thư mục con cũ, vd server/contracts/, server/invoices/)
  ui/          component
  index.ts     cổng công khai phía server (service, kiểu)
  actions.ts   cổng server action cho giao diện (re-export, không có 'use server' ở file cổng)
  ui.ts        cổng component
src/modules/registrations.ts   import mọi file có register* (mục 5); điểm ghép, không phải module
```

Luật:
- **Tầng:** 1 `platform`, `hr-core`; 2 `users`, `tenants`, `facilities`, `documents`, `contacts`, `hr`; 3 `assets`, `meters`, `hr-schedule`; 4 `leasing`, `short-term`, `maintenance`, `hr-attendance`, `tasks`; 5 `import`, `dashboard`, `cashbook`, `purchasing`, `hr-payroll`; 6 `payments`; 7 `approvals`. Module chỉ import module **tầng thấp hơn**, chỉ qua `index.ts`/`actions.ts`/`ui.ts`. Thứ tự tầng nằm ở `MODULE_TIERS`, export từ `eslint.config.mjs` (nguồn duy nhất; `tests/unit/architecture/import-graph.ts` import lại). Mảng mới: thêm vào đó.
- **Trong module:** `ui` → `domain`, cổng `actions.ts` và `server/**/actions.ts` của chính module, `src/components`, `src/domain`, `src/lib`; `import type` từ `index.ts`/`server/**` của chính module và `index.ts` của module tầng thấp hơn (giá trị thì không, để code server không lọt vào bundle trình duyệt); `ui.ts`/`actions.ts` của module tầng thấp hơn. `server` → `domain`, `server` của chính module, `src/db`, `src/domain`, `src/lib`, `index.ts` của module tầng thấp hơn. `domain` → `domain` của chính module, `src/domain`.
- **`src/proxy.ts`** chỉ import `src/lib`, `src/domain` (và package ngoài): chạy trước mọi route nên không kéo module, `src/db`, `src/components`. ESLint kiểm (file category `proxy`) và `modules.test.ts` kiểm lại (`proxy chỉ import lib/domain`).
- **Component client trong `src/app`** (file có `'use client'` ở câu lệnh đầu) không import **giá trị** từ `index.ts` của module (cổng server; `import type` thì được); dùng `ui.ts`/`actions.ts`. ESLint không phân biệt `'use client'` nên chỉ `modules.test.ts` kiểm (`client import cổng server`).
- **Dùng chung** (`src/domain`, `src/components`, `src/lib`, `src/db`) không import module. `src/db` được `import type` từ `src/domain` (không import giá trị).
- **Ghi bảng của module khác** chỉ qua API module đó. Đọc (select/join) bảng khác thì được. Luật ghi không có công cụ kiểm, chỉ giữ bằng review.
- **Đặt file:** file domain chỉ một module dùng → vào module đó; hai module trở lên → ở lại `src/domain`. Component đi theo module của server nó import; import hai module ngang tầng → đặt cạnh route trong `src/app`.
- **`src/modules/registrations.ts`:** import được mọi module; chỉ điểm vào được import nó: `src/app` và `server/**/actions.ts` của module; cổng `actions.ts` chỉ re-export, không import.
- **Hằng số và nhãn một nguồn:** mỗi khái niệm (giới hạn int4 `MAX_MONEY`/`MAX_INT4`, múi giờ `VN_TIME_ZONE`, nhãn trạng thái, phương thức thu tiền, giới hạn tải lên…) chỉ định nghĩa một lần. Một module dùng thì đặt ở `src/modules/<m>/domain/`; từ hai module (hoặc module + `src/domain`) thì đặt ở `src/domain/`. Chỗ chữ khác nhau có chủ ý (bản dài/ngắn, nhãn cố ý gộp như `signStatusLabel`) thì giữ nhiều map có tên trong cùng file nguồn. `tests/unit/architecture/constants.test.ts` chặn viết lại một số giá trị.
- **Công cụ kiểm:** `eslint-plugin-boundaries` trong `eslint.config.mjs` kiểm ranh giới tĩnh (`npm run lint`); không phân biệt component client trong `src/app`; luật `import/no-duplicates` gộp import giá trị trùng nguồn nhưng không bắt kiểu `{ X, type Y }` lẫn trong cùng câu import, nên gộp tay; `tests/unit/architecture/modules.test.ts` dựng đồ thị import (bỏ `import type`) và kiểm lại tầng, cổng công khai, dùng chung không import module, `src/proxy.ts`, component client trong `src/app`.

### Vì sao chia như vậy

- **`leasing` gom hợp đồng, phụ lục, bàn giao, sổ cọc, phí phát sinh, hoá đơn, sự cố.** `contracts`/`addenda` ghi khoảng 20 bảng (hoá đơn đầu tiên khi tạo hợp đồng, hoá đơn thanh lý, chỉ số khi bàn giao, xoá dây chuyền khi xoá hợp đồng); duyệt hoá đơn thanh lý lại chốt hợp đồng. Tách thành hai module sẽ phụ thuộc vòng.
- **Trạng thái phòng** (`listRoomsWithStatus`, `getRoomDetail`) cần dữ liệu hợp đồng nên thuộc `leasing`; `facilities` chỉ CRUD cơ sở, phòng, tiện ích, phí (`src/modules/leasing/server/contracts/room-view.ts`).
- **Gán mẫu hoá đơn** cho hợp đồng/hoá đơn ghi bảng của `leasing` nên thuộc `leasing`, không thuộc `documents` (`src/modules/leasing/server/invoices/template-assignment.ts`).
- **`documents`** không biết hợp đồng hay hoá đơn: module tầng trên đăng ký loader cho nó (mục 5).

### Vị trí triển khai hiện tại

- Hợp đồng: `server/contracts/deposits.ts`, `lease-queries.ts`, `leases.ts`, `lifecycle.ts`; trang chi tiết tách nhánh cọc và thuê. Cổng `leasing/index.ts` tái xuất API công khai trực tiếp từ file sở hữu.
- Hóa đơn: `server/invoices/queries.ts` đọc, `payments.ts` xử lý phiếu thu, `amounts.ts` tổng hợp dòng và tiền đã thu theo lô; `service.ts` còn nghiệp vụ lập và sửa hóa đơn. Giao diện chỉ số tách tại `ui/invoices/meter-readings-panel.tsx`.
- Phụ lục: `server/addenda/queries.ts` đọc và xem trước, `service.ts` ghi; lịch sử đồng hồ nằm ở `meters/server/meters/history.ts`.
- Quỹ ngắn hạn: `server/cash-fund/overview.ts` đọc tổng quan, `guest-credits.ts` xử lý tiền có và `guest-credit-lock.ts` giữ khóa khi thay đổi số dư.
- `registrations.ts` gọi `registerIncidentFileOwner()` tường minh; các resolver/loader/hook khác đăng ký khi import tại từng module. Mỗi entry point vẫn nạp điểm ghép.
- Xóa tệp: `files.deletion_requested_at` giữ yêu cầu đang dọn object; tệp bị ẩn và không cấp URL mới. Cách chạy lại và thứ tự migration/rollback ở `docs/van-hanh-xoa-tep.md`.

## 4. Quy tắc nghiệp vụ cần biết trước khi sửa

- **Quyền nhân sự theo module:** `hr`, `hr_schedule`, `hr_attendance`, `hr_payroll` và các quyền `_view` tương ứng kiểm riêng ở route và service. Lịch, chấm công và bảng lương chỉ nhận danh sách ID/tên/nhóm nhân viên cần dùng, không nhận dữ liệu ngân hàng từ quyền của module khác. Mức lương và lịch chuẩn trong hồ sơ dùng quyền `hr`; ngày lễ và quy chuẩn vi phạm trong Cài đặt dùng quyền `settings`. Lịch cá nhân dựa trên tài khoản liên kết. Quyền `hr` cũ không tự cấp các quyền module mới.
- **Lịch & chấm công:** một trang `/hr/timesheet` (module `hr-attendance`), mở được khi xem được `hr_schedule` hoặc `hr_attendance`; `/hr/schedule` và `/hr/attendance` chuyển hướng sang đó. Ô công và tổng do hàm thuần `hr-attendance/domain/timesheet.ts` dựng, cột bảng lương do `hr-payroll/domain/payroll-columns.ts`. Người chỉ có `hr_schedule` không gọi truy vấn công: chỉ biết ngày nào ai nghỉ, không biết loại và giờ thực tế. Người xem lịch hoặc công nhận thêm ngày vào, ngày nghỉ việc và thứ làm việc của buồng phòng (`listWorkWeekdays`), không kèm lương hay giờ.
- **Nhập lịch và công tháng:** mỗi nhân viên tối đa một ca bắt đầu mỗi ngày. Hộp thoại tháng ghi các ngày thay đổi trong một transaction qua service ca và công, kiểm quyền riêng và dữ liệu đã thay đổi. Tổng giờ thực tế trừ nghỉ giữa ca, số ngày trễ và sớm tính theo ngày bắt đầu ca; giờ tính lương vẫn tính riêng.
- **Mẫu ca:** quản lý tên, giờ bắt đầu và kết thúc tại Cài đặt → Nhân sự, do module `hr-schedule` sở hữu. Ca lưu liên kết mẫu; mức lương theo mẫu được cấu hình theo từng phiên bản hồ sơ nhân viên, tính bằng đơn giá giờ nhân giờ thực tế. Ca không có mẫu hoặc đơn giá riêng dùng đơn giá mặc định.
- **Thao tác trên lịch tháng:** người có quyền sửa lịch có thể thêm ca trong ô ngày, kéo ca sang ngày khác hoặc chọn nhân viên khác trên ca. Thao tác chuyển kiểm lại dữ liệu đã xem, ngày nghỉ và các quy tắc khóa kỳ, một ca mỗi ngày; ca đã chấm công không được chuyển hay đổi nhân viên.
- **Ứng lương, Vi phạm:** `/hr/advances` và `/hr/violations` (module `hr-payroll`, quyền `hr_payroll`) liệt kê theo tháng. Cột Biên nhận hiện ảnh thu nhỏ bấm để xem; thêm, xoá ảnh ở form sửa khoản ứng. Ảnh biên nhận ứng lương là tệp `advance_receipt`: không thuộc cơ sở, kiểm quyền `hr_payroll`, đăng ký chủ sở hữu ở `hr-payroll/server/adjustments/service.ts`. Mỗi quy chuẩn vi phạm có loại phạt: theo mức (tiền một đơn vị tính × số lượng; số lượng suy từ tiền trừ và mức đã lưu) hoặc theo thực tế (nhập tiền khi ghi, không lưu mức quy chuẩn).
- **Ngày nghỉ buồng phòng:** `/hr/leaves` liệt kê bản ghi công `unpaid_leave`, `paid_leave`. Mức lương có `monthly_days_off` thì `hr-payroll/domain/payroll.ts` tính theo số ngày nghỉ mỗi tháng (dòng `unused_leave`, `extra_leave`), không có thì theo thứ nghỉ trong lịch tuần. `hr_attendance.no_notice` (nghỉ không báo trước): buồng phòng tính 2 ngày nghỉ, CSKH thêm dòng `no_notice_penalty` bằng 2 lần lương của ca.
- **Nhóm Tài chính (4 tab riêng):** `/payments` (**Đề nghị chi**), `/cashbook` (**Giao dịch khách dài hạn** — chỉ ghi thu/cọc từ khách dài hạn, không còn tạo khoản chi trực tiếp), `/finance-cash` (**Quỹ kế toán**, quyền Chi tiền — theo dõi số dư tiền mặt chi phiếu, sửa phương thức chi hoặc xoá khoản chi để hoàn quỹ và mở lại phiếu), `/short-term-cash` (**Quỹ tiền mặt**). `cashbook/server/finance-cash/service.ts` giữ nạp, rút, và `spendFinanceCash` do `payments/server/requests/pay.ts` gọi trong transaction chi phiếu cho mọi khoản chọn Tiền mặt; số dư tính từ các dòng, có khoá chung để không chi vượt.
- **Chia sẻ Telegram & Lịch sử sửa từng dòng:** `platform/ui/telegram-record-share.tsx` và `platform/ui/record-audit-history.tsx` gắn vào menu `⋯` của từng dòng (`RowExtrasMenu` / `RowMoreMenu` trong `src/components/row-actions.tsx`), trừ trang Nhắc việc (`/`). Cài đặt chia sẻ nằm trong `/settings` (Telegram).
- **Chấm công theo vị trí:** nhân viên bấm Vào ca, Ra ca ở thẻ đầu `/my-schedule` (cũng chạy trong mini app Telegram). `hr-attendance/server/checkin/service.ts` đối chiếu GPS với danh sách địa điểm chấm công trên bản đồ (`hrCheckin.locations` trong `app_settings`, ghim tại Cài đặt → Nhân sự) và ca đã xếp trong khung `hrCheckin` (phút sớm, phút muộn, bán kính mặc định), rồi tự ghi `actualStart`, `actualEnd` vào `hr_attendance` (`source = checkin`, vị trí ở `checkin_place`, `checkout_place`); không có bước duyệt và không cần quyền `hr_attendance`. Lúc vào ca, nhân viên chọn ca: ca được phân có nhãn "Đã phân" và được chọn sẵn, kèm mọi mẫu ca đang dùng; ca ngoài khung chấm công vẫn hiện nhưng khoá, ghi giờ mở (hệ thống tạo `hr_shifts` từ mẫu, ghi chú tự chọn; nếu trùng giờ ca được phân chưa có dữ liệu công thì ca đó bị bỏ, có nhật ký). Chưa được phân ca thì bắt buộc chọn; không có lựa chọn nào thì không chấm được và phải báo quản trị xếp ca. Form yêu cầu sửa công chọn ca theo cùng cách. Ca đã chốt chỉ quản trị viên sửa. Phép tính thuần ở `hr-attendance/domain/checkin.ts`.
- **Trang Duyệt (`/approvals`):** một trang cho mọi người dùng (menu hiện cho tất cả). Người có quyền Duyệt chi, Chi tiền, Chấm công hoặc Bảng lương thấy các đơn cần xử lý; nhân viên khác chỉ thấy yêu cầu sửa chấm công do chính mình gửi, kèm người xử lý và nút Rút yêu cầu khi còn chờ. Hai tab: **Cần xử lý** (đề nghị chi chờ duyệt hoặc chờ chi, yêu cầu sửa chấm công chờ duyệt, ứng lương chờ chi; đơn người xem làm được ngay đứng trước) và **Lịch sử** (đã duyệt, từ chối, đã chi; mới nhất trước). Mỗi loại tự lọc theo quyền xem: đề nghị chi theo `canSeeRequest`, sửa chấm công cần `hr_attendance` (không có thì chỉ thấy yêu cầu mình gửi), ứng lương cần quyền xem `hr_payroll`. Nghỉ phép và tăng ca không có bước duyệt (là bản ghi chấm công) nên không có trên trang. Mỗi dòng mở màn xử lý gốc; trang không duyệt thay.
- **Tin bot Telegram:** gửi qua `sendTelegramGroupMessage`, `sendTelegramPhotos` và `dispatchTelegramEvent` (`platform/server/telegram-notifications.ts`). Mặc định mọi tin đều bật `protect_content` (không chuyển tiếp, sao chép, lưu được); cột `telegram_groups.allow_forward` (công tắc "Cho phép chuyển tiếp tin" ở Cài đặt → Telegram & Duyệt → Nhóm nhận tin) bỏ chặn riêng cho tin vào nhóm hoặc topic đó, còn tin nhắn riêng luôn bị chặn. Ảnh đính kèm tin (đề nghị chi, sửa chấm công, sự cố, biên nhận ứng lương) lấy qua `platform/server/telegram-photos.ts` (`readTelegramPhotos`, tối đa 10 ảnh, ảnh hỏng bị bỏ, kèm số ảnh chưa gửi). Liên kết mở trong mini app dùng `?startapp=<tiền tố>_<id>`, giải mã ở `src/lib/telegram/deep-link.ts` (`pay_`, `ac_` → `/hr/corrections/<id>`, …). Loại tin có trang cấu hình riêng (`TELEGRAM_EVENTS_WITH_OWN_SETTINGS`: yêu cầu thanh toán, yêu cầu sửa chấm công) không hiện ở danh sách quy tắc chung.
- **Yêu cầu sửa chấm công:** nhân viên gửi từ `/my-schedule` (sai ngày giờ hoặc thiếu), bắt buộc 1–5 ảnh; bản nháp `hr_attendance_requests` chỉ thành chờ duyệt khi ảnh đã tải xong. Bot gửi ảnh rồi tin có nút Duyệt / Từ chối (`ac:`) tới nhóm có quy tắc `attendance_request` và từng người duyệt đã liên kết; duyệt được cả ở đầu `/hr/timesheet`. Người duyệt: người có quyền `hr_attendance` (kể cả quản trị viên) chỉ duyệt khi được chọn ở Cài đặt → Telegram & Duyệt → Duyệt sửa chấm công (lưu ở `app_settings` khoá `attendanceCorrectionApprovers`, kèm ai đã liên kết Telegram). Chưa chọn ai thì mọi người có `hr_attendance` duyệt được như trước; không tự duyệt trừ quản trị viên. Người có quyền nhưng không được chọn vẫn xem được yêu cầu, không duyệt và không nhận tin riêng. Kiểm quyền duyệt qua `canDecideCorrection(ctx, request, loadCorrectionApproverIds(db))`. Duyệt mới ghi bảng công, qua `saveAttendance`/`deleteAttendance` nên giữ mọi luật (trùng giờ, ngày nghỉ, kỳ lương đã chốt): chưa có ca thì tạo từ mẫu, bản ghi sai ở ngày hoặc ca khác thì gỡ. Mã ở `hr-attendance/server/corrections/`.
- **Tăng ca:** `/hr/overtime` (module `hr-attendance`, quyền `hr_attendance`) là danh sách theo tháng của bản ghi công loại `overtime`; không có bảng riêng.
- **Thưởng và điều chỉnh lương:** dòng `hr_adjustments` loại `bonus` (số dương) và `allowance` (cộng hoặc trừ, trừ lưu số âm), đều bắt buộc có lý do; là hai cách chỉnh tay số trên bảng lương. Khoản khác chỉ sửa ở trang gốc; ô số tiền dẫn sang đó (`domain/payroll-source.ts`).
- **Sửa, xoá trong nhân sự:** dữ liệu công và mức lương cũ có thể điều chỉnh để đối chiếu; khoản ứng đã được phân bổ cho thực chi hoặc kỳ chốt cũ được bảo vệ. Quy chuẩn đã có vi phạm dùng thì chỉ chuyển sang ngừng sử dụng; hồ sơ nhân viên đã có dữ liệu thì không xoá được (nhập ngày nghỉ việc). Xoá khoản ứng được phép xoá luôn ảnh biên nhận.

- **Quyền:** mỗi trang menu có quyền Sửa (tên quyền gốc, ví dụ `tenants`: ghi dữ liệu, kiểm bằng `can`/`assertCan`), quyền Xem riêng (`*_view`: chỉ xem, lấy thông tin; Sửa đã gồm Xem) và trang có thao tác xoá có thêm quyền Xoá (`*_delete`, cần quyền Sửa). Đọc dữ liệu kiểm bằng `canView`/`assertCanView`, ghi bằng `can`/`assertCan`; trang `audit`, `import` không có quyền Xem riêng. Danh mục, nhóm theo menu và `canDelete`/`assertCanDelete` ở `src/domain/access.ts`. Mô tả từng quyền (`PERMISSION_DESCRIPTIONS`, hiện ở bảng phân quyền) phải khớp với những gì quyền đó thật sự kiểm trong code: đổi phạm vi của một quyền thì sửa mô tả cùng lúc (`tests/unit/domain/access.test.ts` chỉ kiểm mỗi quyền có mô tả riêng). Admin là cột `user_profiles.is_admin` (có mọi quyền, thấy mọi cơ sở), không còn là quyền `settings`; `settings` chỉ là quyền trang Cài đặt. Vai trò (`roles`, module `users`) là mẫu tick sẵn: gán vai trò chỉ chép quyền sang người dùng, không giữ liên kết; vai trò Admin là vai trò hệ thống, không sửa hoặc xoá được. Người không phải admin không cấp được quyền mình không có và không sửa được admin. Mật khẩu do admin tự đặt (không lưu, không ghi nhật ký). Người khác chỉ thấy cơ sở được cấp. `assertCan` ném `NotFoundError` khi ngoài phạm vi cơ sở (không lộ sự tồn tại), `ForbiddenError` khi thiếu quyền. Khách mất cơ sở dùng `NO_FACILITY` (chỉ admin thấy). Số passport/CCCD bị che (`maskId`) với người không có quyền `tenants` ở cơ sở đó. Chỉ admin tạo, sửa, khoá, xoá người dùng và tạo, xoá cơ sở; quyền `users` chỉ cho quản lý vai trò mẫu, `users_view` cho xem danh sách. Danh mục dùng chung mọi cơ sở (loại phí, đơn vị, loại đồng hồ, tiện ích) cần quyền Cài đặt ở phạm vi tất cả cơ sở (`assertGlobalSettings`); giá phí theo cơ sở thì theo cơ sở. Xoá phòng hoặc cơ sở bị chặn khi còn hợp đồng hiệu lực. Sửa và ngừng dùng cơ sở cần quyền `facilities`; sửa phòng cần `rooms`, xoá phòng cần thêm `rooms_delete` (cả hai không còn dùng `settings`); `facilities_view`, `rooms_view` quyết định ai thấy trang Cơ sở, Phòng và mục menu tương ứng. Sự cố không có quyền Xoá riêng: admin hoặc người báo sự cố được xoá. Xem trước PDF và đọc bàn giao, phí phát sinh chỉ cần quyền Xem; xuất, lưu tệp cần quyền Sửa.
- **Hoá đơn tháng N** (`src/modules/leasing/domain/invoice-builder.ts`): tiền phòng + phí cố định của kỳ N (trả trước); điện, nước, phí theo lần của tháng N−1 (trả sau). Có chia ngày lẻ (`proration.ts`) và hệ số kỳ.
- **Phí hợp đồng:** lưu ở `lease_fee_snapshots` (chụp giá lúc ký). Điện, nước là dòng phí gắn đúng một đồng hồ của phòng (bảng `lease_fee_meters`; mức dùng tính ở `src/modules/leasing/domain/meter-fee-usage.ts`), đơn giá lấy từ hợp đồng; không còn kiểu cũ (`lease_fees`, `feeModel`, bảng giá cơ sở `utility_rates`).
- **Hợp đồng cọc → hợp đồng thuê:** mỗi phòng tối đa 1 hợp đồng cọc `pending` và 1 hợp đồng `active` (unique index có điều kiện trong `src/db/schema/contracts.ts`).
- **Lịch sử/khôi phục hợp đồng:** mỗi lần sửa/xoá chụp bản ghi vào `contract_versions` (`server/contracts/history.ts`, `restore.ts`).
- **Ví khách** (`tenant_wallet_entries`, `leasing/server/wallet/service.ts`): một ví cho mỗi khách (người thuê chính), dùng ở mọi cơ sở; `facility_id` của biến động là cơ sở phát sinh. Sáu loại biến động (`WalletEntryKind`, nhãn ở `leasing/domain/labels.ts`):

  | Loại | Dấu | Sổ quỹ |
  |---|---|---|
  | `overpay` thu dư vào ví | + | thu, ngày khách đưa |
  | `reallocate` chuyển phiếu thu vào ví | + | thu, ngày thu gốc |
  | `refund_out` trả lại khách | − | chi, ngày trả |
  | `carry_surplus` dư chuyển phòng | + | không tính |
  | `use_invoice` dùng ví trả hoá đơn | − | không tính |
  | `use_termination` ví gạch vào thanh lý | − | không tính |

  Sổ quỹ (`cashbook`, tầng 5) chỉ **đọc** ví qua `listWalletCashEntries`; `leasing` không ghi bảng `expenses`, nên "trả lại khách" là `refund_out`. Khoản thu `method = wallet` ("Trừ ví") và `carry` ("Gộp vào thanh lý") không phải tiền thật, không vào sổ quỹ. Sổ quỹ xem theo từng cơ sở có thể không khớp từng nơi (dư ghi thu ở cơ sở A, dùng trả nợ ở cơ sở B); tổng toàn công ty khớp. Thu vượt: phần dư vào ví, gắn phiếu tiền mặt cuối của lần thu; ví đã đủ trả nợ mà còn đưa tiền mặt thì từ chối.
- **Gỡ phiếu thu** (`removePayment` → `settleRemovedPayments`): hỏi **chuyển vào ví** (mặc định, `reallocate` giữ ngày thu gốc, sổ quỹ không đổi), **trả lại khách** (thêm `refund_out`) hoặc **nhập nhầm** (rút tiền dư của phiếu; chỉ admin hoặc người lập phiếu trong cùng ngày). Phiếu `wallet` gỡ thì trả lại ví; phiếu `carry` không gỡ tay được. Xoá hợp đồng chọn chuyển vào ví hoặc nhập nhầm (mặc định); khôi phục hợp đồng luôn chuyển vào ví.
- **Đóng nợ cũ ở mọi thanh lý** (`settleOldInvoices`): duyệt hoá đơn thanh lý tính lại dòng "Nợ cũ" (`meta.unpaid`, khoá không sửa) theo nợ thật rồi ghi khoản `carry` đóng các hoá đơn tháng; bỏ duyệt xoá các khoản này. Mọi thanh lý tính tiền đến hết ngày trước ngày trả, hoàn từ chính ngày trả.
- **Chuyển phòng hai bước** (`leasing/server/addenda/room-change.ts`): thanh lý hợp đồng cũ rồi tạo hợp đồng mới trong một giao dịch, gắn bằng `leases.transferFromLeaseId`. Chỉ chuyển được khi hợp đồng cũ hết nợ và không còn hoá đơn tháng nháp (`roomChangeBlockers`, popup báo ngay khi mở, duyệt thanh lý kiểm lại). Cả hai hợp đồng bắt đầu/kết thúc đúng ngày chuyển, ngày chuyển thuộc phòng mới. Hoá đơn thanh lý có dòng "Chuyển sang hợp đồng mới" (`rebalanceTransferLine`) đưa tổng về 0; duyệt thì kết quả T cộng dồn sang hợp đồng mới thành điều chỉnh chờ `transfer:<mã hợp đồng cũ>`; nếu T âm lớn hơn hoá đơn đầu thì duyệt hoá đơn đó đưa về 0 và phần dư vào ví (`carry_surplus`). Đồng hồ phòng mới do người dùng chọn cho từng phí (`newRoomReadings`). Huỷ chuyển phòng chuyển tiền thật đã thu ở hợp đồng mới vào ví khách. Phụ lục `transfer` cũ vẫn đọc được, không còn tạo mới từ giao diện.
- **Ghi chéo trong một transaction:** hàm hậu tố `InTransaction` (`createAssetInTransaction`, `moveAssetsInTransaction`, `setAssetStatusInTransaction`, `startHandoverInTransaction`) nhận `tx` để module khác gọi trong cùng transaction. Giữ mẫu này khi cần ghi qua module.
- **Phòng mới có sẵn đồng hồ điện, nước:** `createRoom`/`createRoomsBulk` (facilities, tầng 2) không import meters (tầng 3); facilities mở điểm móc `registerRoomsCreatedHook(name, hook)`, chạy mọi hook trong cùng transaction tạo phòng (`hook(tx, roomIds, ngày)`), meters đăng ký `createDefaultMeters` vào đó. Hook lỗi thì phòng cũng không được tạo. Gọi service tạo phòng mà chưa nạp `src/modules/registrations.ts` (vd trong test) thì phòng không có đồng hồ; test `tests/integration/rooms-created-hook.test.ts`.
- **Dữ liệu demo:** cột `isDemo` đánh dấu dữ liệu giả của `npm run db:seed`.

## 5. Bẫy đã biết

| Bẫy | Hậu quả | Cách xử lý / trạng thái |
|---|---|---|
| Đăng ký kiểu side-effect: `registerOwnerResolver`, `registerExportOwnerResolver`, `registerDocLoader`, `registerPdfLoader`, `registerRoomsCreatedHook` chỉ chạy khi file đăng ký đã được import | Route lạnh báo "Loại tệp chưa được hỗ trợ", không xuất được giấy tờ, hoặc phòng mới không có đồng hồ điện nước | Module có `register*` phải được import trong `src/modules/registrations.ts` — `tests/unit/architecture/registrations.test.ts` kiểm |
| Font PDF dùng đường dẫn cứng `src/modules/documents/server/pdf/fonts/` ở `next.config.ts` (`outputFileTracingIncludes`) và `src/modules/documents/server/pdf/fonts.ts` | Dời thư mục mà quên: local, test vẫn xanh, **PDF trên Vercel hỏng** | Sửa cả hai chỗ; test: `tests/unit/pdf-fonts.test.ts` (bắt lệch đường dẫn hoặc glob); luôn thử "Xem PDF" trên preview |
| `cascade-delete.ts` (xoá cơ sở/phòng) ghi bảng của hợp đồng, hoá đơn… | Vi phạm luật "ghi bảng module khác" | Ngoại lệ có chủ ý vì DB không có `ON DELETE CASCADE`; không "sửa" bằng cách thêm cascade trong schema nếu chưa bàn |
| `NEXT_PUBLIC_*` đọc kiểu `process.env[name]` | Không được nhúng vào bundle trình duyệt, đăng nhập hỏng | Luôn viết literal `process.env.NEXT_PUBLIC_X` (gom ở `src/lib/env.ts`) |
| Lưu trữ: `STORAGE_DRIVER` mặc định `supabase`; thiếu biến Supabase thì rơi về **bộ nhớ trong** (tệp mất khi khởi động lại) | Tưởng đã lưu ảnh nhưng không | Kiểm biến khi chạy thật; `r2` thiếu biến thì báo lỗi |
| `unapproveInvoice` chỉ đưa hoá đơn về nháp, không mở lại hợp đồng và không đảo sổ cọc, ví | Bỏ duyệt hoá đơn thanh lý làm hợp đồng ended mà hoá đơn nháp | Hoá đơn thanh lý có dòng ví hoặc chuyển phòng bị chặn bỏ duyệt; chuyển phòng chưa duyệt thì dùng Huỷ chuyển phòng (nút Khôi phục hợp đồng cũ); đã duyệt hoặc hợp đồng mới đã có hoá đơn duyệt, khoản thu thì chỉ admin hoàn tác được: xoá hợp đồng mới cùng hoá đơn, tiền thật đã thu chuyển vào ví, trả ví đã gạch, nợ cũ về như trước duyệt |
| Next.js 16 khác bản quen thuộc | Viết theo trí nhớ dễ sai API | Đọc `node_modules/next/dist/docs/` trước (xem `AGENTS.md`) |
| `@napi-rs/canvas`, `pdfkit` cần đóng gói đặc biệt trên Vercel | Xuất PNG/PDF hỏng trên production | Giữ `serverExternalPackages` và `outputFileTracingIncludes` trong `next.config.ts` |

## 6. Kiểm thử

- `npm test`: unit (`tests/unit`, gồm test kiến trúc) và integration (`tests/integration`) chạy với PGlite qua `createTestDb()` ở `tests/helpers/db.ts`. Không cần Docker hay Supabase. Integration gọi thẳng service với `ctx` giả.
- `npm run test:e2e`: Playwright trên môi trường thử có dữ liệu mẫu; đặt `E2E_BASE_URL`, `DEMO_PASSWORD` (mật khẩu tài khoản mẫu), chạy `node scripts/e2e-preflight.mjs` trước.
- Mọi PR chạy CI: định dạng, lint, typecheck, test, kiểm không sinh migration, build.

## 7. Giữ tài liệu này đúng

- PR đổi luật import, thêm module, đổi tầng: cập nhật bảng mục 1, mục 3 và `MODULE_TIERS` trong `eslint.config.mjs`; `CLAUDE.md` chỉ cần cập nhật khi thay đổi lệnh hoặc quy ước làm việc.
- Phát hiện bẫy mới: thêm một dòng vào mục 5.

## Liên hệ, mua hàng, bảo trì định kỳ (bẫy đã biết)
- Khoản chi mua hàng là dòng `cash_out` trong `short_term_cash_transactions` có `purchase_id` (hoặc `asset_id` cũ) và `purchase_kind` (CHECK: ít nhất một trường liên kết có mặt cùng `purchase_kind`). Chỉ sửa, xoá ở màn Mua hàng (`updateAssetPurchaseCash`, `deleteAssetPurchaseCash`); màn Quỹ tiền mặt chung chặn sửa, xoá dòng có `asset_id` hoặc `purchase_id`. `purchase_id` và `asset_id` không có khoá ngoại vì `short-term` (tầng 4) không phụ thuộc `assets` (tầng 3) hoặc `purchasing` (tầng 5).
- Người chỉ có quyền Mua hàng chi được qua `recordAssetPurchaseCash` (kiểm quyền Mua hàng tại cơ sở, không cần Quỹ tiền mặt) và không đọc được số dư quỹ.
- Liên kết liên hệ là bảng đa hình `contact_links` (không khoá ngoại tới thực thể); module sở hữu thực thể gọi `setContactLinks` khi xoá thực thể và đăng ký `registerContactEntityResolver` để hồ sơ liên hệ dựng được tiêu đề.
- Ràng buộc CHECK quyền trong `src/db/schema/users.ts` là danh sách viết tay: thêm quyền mới ở `src/domain/access.ts` thì phải thêm vào đó (có test so khớp) và sinh migration.
- Việc định kỳ lưu `next_due_on` tính sẵn; đổi quy tắc, ghi hoặc xoá lần làm thì tính lại bằng `nextDueOn` (`domain/due-date.ts`). Lịch cố định không dồn nợ khi làm trễ.
- Ảnh xác minh việc định kỳ: owner type `maintenance_log_photo`; ảnh tải sau khi lần ghi đã tạo (cần `logId`).


### Dữ liệu nhân sự cá nhân

- Tài khoản liên kết một hồ sơ nhân viên được xem lịch, chấm công và lương của chính mình ở các trang cá nhân. Service xác định hồ sơ từ phiên đăng nhập và lọc theo nhân viên ở truy vấn; không nhận mã nhân viên từ trình duyệt.
- Lương cá nhân được tính trực tiếp ngay khi có dữ liệu; mỗi truy vấn nguồn lọc theo nhân viên liên kết và chỉ trả dòng của người đó. Quyền xem/sửa các module quản lý vẫn là quyền cấp công ty và chỉ cấp cho người quản lý phù hợp.
- **Thực chi:** `/hr/payments` dùng quyền bảng lương; mỗi nhân viên/tháng có một bản ghi với số lương tại lần ghi đầu và phân bổ ứng cố định. Mỗi lần ghi tiền chi và giữ lại được lưu lịch sử; lương tính lại được so sánh với số lúc ghi. Phân bổ ứng từ thực chi và từ các kỳ đã chốt theo cơ chế cũ chỉ được tính một lần. Có thể ghi bổ sung tháng cũ nếu không làm thay đổi phân bổ ứng; không sửa hoặc thêm khoản ứng ảnh hưởng tới phân bổ đã ghi.
- **BHXH và phụ cấp:** BHXH là số tiền trừ hàng tháng theo mức có hiệu lực ngày làm cuối tháng. Phụ cấp cố định lưu từng tên và số tiền trong phiên bản mức lương; khoản cũ một tổng vẫn được giữ. Phụ cấp CSKH được phân bổ theo số ngày làm việc trong thời gian thuộc tháng trên tổng ngày của tháng.
- Lịch buồng phòng mặc định đi làm, ngày nghỉ thực tế được nhập trong Chấm công; ca làm hiển thị cho CSKH. Lịch chuẩn trong hồ sơ vẫn là cơ sở xác định mẫu số lương và giờ chuẩn khi tính lệch giờ. Nghỉ không lương được trừ theo mẫu số này kể cả ngày không có ca chuẩn. Nghỉ cả ngày không được ghi trùng thời gian làm việc, kể cả khi ca hoặc tăng ca qua nửa đêm; sửa nhầm bằng cách xóa bản ghi công khi kỳ lương còn mở, nếu bản ghi chưa liên kết điều chỉnh. Ca đã có chấm công không cho đổi nhân viên hoặc ngày để tránh gắn công cũ vào ca mới; giờ ca và ghi chú vẫn sửa được, giờ dự kiến của bản ghi công đổi theo còn giờ thực tế giữ nguyên.
- Màn hình bảng lương quản lý chỉ gửi các dòng lương và dữ liệu đối soát cần hiển thị cho trình duyệt, không gửi toàn bộ bằng chứng công và ca. Trang lương cá nhân làm mới khi quay lại hoặc định kỳ trong lúc đang mở để phản ánh việc chốt/mở lại kỳ.

- **Ngày nghỉ chung:** `/hr/leaves` dùng bản ghi chấm công cho cả buồng phòng và CSKH. Hậu quả ngày nghỉ của CSKH lấy từ dòng phạt của bảng lương (kể cả bản chốt), chỉ gửi số tiền khi người xem có quyền bảng lương; không tạo thêm bản ghi Vi phạm.

- **Tăng ca buồng phòng:** đơn giá giờ của từng ngày tăng ca bằng lương tháng hiệu lực chia số ngày công chuẩn của tháng và số giờ chuẩn sau nghỉ giữa ca; tiền từng đoạn giữ độ chính xác phân số đến khi làm tròn. Kỳ đã chốt giữ snapshot cũ.
- Yêu cầu thanh toán: "Đã chi" gọi service của module sở hữu trong cùng một transaction (truyền `tx` thay `db`), nên quyền và luật của màn đó vẫn áp dụng; một phiếu là một đợt nhiều khoản, một khoản lỗi thì cả đợt không ghi. `payment_request_sources` chặn một khoản gốc nằm ở hai phiếu; khi chi thì nhả khoản mua hàng, khoản ứng (còn trả tiếp hoặc tự biết đã hoàn), giữ sự cố và bảo trì. Số tài khoản bị che với người chỉ xem, trong nhật ký và không gửi vào Telegram.
