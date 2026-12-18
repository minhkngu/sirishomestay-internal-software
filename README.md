# Siris — Web quản lý khách thuê dài hạn

Web nội bộ cho nhân viên Siris quản lý cơ sở, phòng, khách thuê, hợp đồng, bàn giao, điện nước, phí, hoá đơn, tài sản; nhắc việc (visa), nhập dữ liệu từ Excel, soạn mẫu giấy tờ và xuất PDF/Word ngay trong app.

Công nghệ: Next.js 16 (App Router), React 19, TypeScript, Tailwind v4 + shadcn/ui, Drizzle ORM, Supabase (Postgres + Auth), Cloudflare R2 hoặc Supabase Storage, Vercel.

## Tính năng

**Nền tảng:** cơ sở, phòng, khách thuê, hợp đồng, bàn giao, tài sản, vật tư, phụ lục, sự cố, nhắc việc (visa), nhập từ Excel. Phân quyền theo nhóm quyền và cơ sở. Hợp đồng, phụ lục, biên bản soạn trong app từ mẫu, xuất PDF và Word.

**Hoá đơn**
- Tạo hàng loạt theo tháng, hoặc **hoá đơn lẻ** (Toà → Phòng → Tháng) bằng bản xem trước chưa lưu, chỉ tạo khi bấm Lưu. Tính theo công thức: tiền phòng và phí cố định tháng N (trả trước) + điện, nước, phí theo đồng hồ tháng N−1 (trả sau). Hợp đồng đã lập tới kỳ nào thì báo, không tạo lại.
- Hoá đơn tháng cũ và hoá đơn thêm cho kỳ đã có (không cộng tiền phòng); dòng tiền cọc còn thiếu ở hoá đơn đầu.
- Kỳ hoá đơn đồng bộ theo thời gian dòng tiền phòng đã chỉnh, nên hoá đơn kế tiếp nối đúng. Hệ số theo ngày hiện rõ ở từng dòng và tính lại khi đổi kỳ.
- Thêm phí ngoài từ hộp thoại chọn phí dùng chung với form hợp đồng; thuế theo %; hạn thanh toán theo quy tắc ("ngày X của tháng hoá đơn" mặc định ngày 5) và sửa được.
- Dòng tiền phòng, phí hợp đồng không sửa mô tả, đơn giá hoặc xoá tại hoá đơn; chỉ sửa hệ số, chỉ số hoặc số lượng theo kỳ. Mô tả dòng tiền phòng chỉ ghi "Tiền phòng", thời gian nằm ở cột Thời gian. Kỳ từ–đến chọn tay tính theo tháng tròn từ ngày bắt đầu, cùng công thức ở bản xem trước và khi lưu.
- Tổng hoá đơn ghi rõ ai trả ai: dương là "Khách phải thanh toán", âm là "Siris hoàn trả khách" (ô đầu trang hoá đơn, ô tổng và PDF; mẫu mặc định có thêm các trường kết luận thanh toán).
- Phí theo số người ở thêm vào hoá đơn lấy số người ở hiện có của hợp đồng làm số lượng ban đầu; hoá đơn đã có không tự đổi khi hợp đồng đổi người ở.
- **Hoá đơn thanh lý**: mã dạng `<cơ sở>-TL-<YYYYMM>-<số>`. Dòng hoàn tiền phòng và phí đã trả trước chỉ có khi thật sự có tiền hoàn. Cọc ghi rõ "Hoàn cọc cho khách (trừ vào hoá đơn)" và "Mất cọc (Siris giữ, không hoàn khách)". Dòng phạt do thanh lý tạo chỉ thuộc hoá đơn đó (bỏ dòng hoặc hoàn tác thì xoá luôn). Dòng điện nước ghi số đầu, số cuối và in vào mô tả trên PDF.
- Thu tiền hoá đơn có dòng tiền cọc: tiền thu trả cọc trước, phần cọc thu đủ thì dòng thu cọc chờ trong sổ cọc chuyển Đã xong. Hoá đơn đã thu từ trước khi có cách này chạy `npm run db:sync-invoice-deposits` một lần.
- Xem PDF, tải ảnh hoá đơn ngay trong popup. Danh sách xếp theo ngày tạo mới nhất; chọn nhiều hoá đơn thì thanh nổi ở đáy có Duyệt nháp, Xoá nháp (xoá có hỏi lại). Duyệt, bỏ duyệt và lưu không hỏi xác nhận.
- **Mẫu hoá đơn theo loại** (trang Mẫu giấy tờ): hoá đơn thường (tháng, kỳ đầu, lập tay), thanh lý, chuyển phòng; mỗi loại có mẫu và mẫu mặc định riêng, xem thử bằng dữ liệu của loại đó. Hoá đơn dùng mẫu chọn riêng, rồi mẫu của hợp đồng (cùng loại), rồi mặc định của loại, rồi mặc định hoá đơn thường. "Khôi phục mẫu mặc định" tạo đủ các mẫu còn thiếu.

**Chỉ số điện nước**
- Trang **Chỉ số** một danh sách các lần chốt: lọc Toà, Phòng, Loại đồng hồ, Năm → Tháng. Mặc định hiện 15 lần chốt mới nhất; chọn Tất cả hoặc một năm thì xem hết, có phân trang. Sửa, xoá (một hoặc nhiều dòng). Chỉ số ban đầu của hợp đồng hiện cùng danh sách, có nhãn riêng.
- Nút **Chốt chỉ số**: popup có bộ lọc riêng (Toà, Phòng, Loại, Tháng chốt), ô số đầu và số cuối sửa được, bật "Chỉ đồng hồ chưa chốt"; lỗi hiện theo từng dòng, dòng hợp lệ vẫn lưu.
- Trong hoá đơn nháp: một menu liệt kê mọi lần chốt (3 tháng liền trước và chỉ số ban đầu), dòng cuối là mới nhất. Sửa số đầu và số cuối ngay tại đó, tiêu thụ và tiền tính ngay, lưu luôn, ghi thẳng về trang Chỉ số. Thiếu chỉ số hoặc số sai thì giữ dòng 0 đồng kèm cảnh báo để sửa tại chỗ, không để mất dòng.
- Hoá đơn đầu (kỳ ký hợp đồng) giữ số đầu, số cuối riêng chép từ chỉ số ban đầu của hợp đồng; sửa ở đó cũng ghi về chỉ số ban đầu (không đổi lần chốt tháng hay hoá đơn khác).
- Duyệt hoá đơn chỉ kiểm thiếu chỉ số, không tính lại; hoá đơn đã duyệt giữ số cũ.

**Quy tắc chỉ số (đã chốt)**
1. Chỉ số độc lập: mỗi lần ghi có số đầu và số cuối riêng; số đầu tự điền bằng số cuối lần trước cho tiện, không bắt buộc bằng. Sửa một lần ghi không đổi lần ghi nào khác hay hoá đơn nào đã tạo, kể cả nháp.
2. Ràng buộc duy nhất: số đầu không lớn hơn số cuối của cùng lần ghi.
3. Chỉ số ban đầu ở hợp đồng bắt buộc cho phí theo đồng hồ, chỉ là số gợi ý lúc tạo hoá đơn đầu; không ràng buộc với lần chốt trước, sau hay ngày lắp.
4. Ngày lắp đồng hồ chỉ dùng khi thay đồng hồ hoặc chuyển phòng giữa kỳ.
5. Một đồng hồ có thể có nhiều lần chốt; số đầu của lần sau lấy số cuối của lần chốt gần nhất theo ngày (cùng ngày thì số lớn hơn). Chỉ số ban đầu khi tạo hợp đồng mới không bị so với các lần chốt trước.
6. **Chốt thanh lý** là một lần chốt loại riêng, có nhãn "chốt thanh lý" ở trang Chỉ số; số đầu mặc định là lần chốt gần nhất và sửa được, hiện 3 lần chốt gần nhất để tham khảo (số đầu đổi thì tô đỏ). Không ghi đè chỉ số đầu hợp đồng, hoàn tác thanh lý xoá lần chốt này.

**Chuyển phòng và ví khách**
- Chuyển phòng hai bước trong một popup: thanh lý hợp đồng phòng cũ (hoá đơn thanh lý nháp để xem, sửa trước khi duyệt) và tạo hợp đồng mới cho phòng mới. Chặn khi hợp đồng cũ còn hoá đơn nháp hoặc còn nợ; đồng hồ phòng mới chọn ngay trong popup. Còn nợ hay dư của hợp đồng cũ chuyển sang hoá đơn đầu của hợp đồng mới; khoản chuyển tính vào cọc đã thu của hợp đồng mới.
- Mỗi khách một ví dùng được ở mọi cơ sở (khối "Ví khách" ở trang khách và hợp đồng). Tiền dư (thu thừa, chuyển phòng dư, hoàn thu nhầm) vào ví; ví trừ vào hoá đơn hoặc hoàn lại khách. Gỡ khoản thu chọn chuyển vào ví, hoàn khách hoặc nhập nhầm. Chi tiết quy tắc: [docs/architecture.md](docs/architecture.md).

**Hợp đồng:** sửa người ở ngay trong popup sửa hợp đồng, không tạo phụ lục; sổ cọc trong popup sửa chỉ xem; phụ lục có nút Xem trước (popup PDF); ngày thanh lý không bị ràng buộc với ngày bắt đầu; form tạo và popup sửa dùng chung khối phí; phí theo đồng hồ chọn đồng hồ của phòng và điền chỉ số ban đầu, sửa được; biên bản bàn giao không còn chỉ số đồng hồ. Loại phí: bỏ "Nhập tay"; xoá được trừ khi đang dùng trong hợp đồng còn hiệu lực (hoặc gắn đồng hồ), đơn vị tính sửa tên, xoá được ở Cài đặt, phí đã lưu trữ xoá được.

**Tài chính (`Đề nghị chi`, `Giao dịch khách dài hạn`, `Quỹ kế toán`, `Quỹ tiền mặt`):**
- **Đề nghị chi** (`/payments`): luồng duyệt và chi mọi khoản chi (tạm ứng, hoàn ứng, mua hàng, sửa chữa, chi khác); sửa/huỷ chi tại [Quỹ kế toán](/finance-cash).
- **Giao dịch khách dài hạn** (`/cashbook`): sổ các khoản thực thu, hoàn cọc từ khách thuê dài hạn (thu tiền thuê, thu và hoàn cọc) với dải tổng quan Thu, Chi, Chênh lệch, Cọc đang giữ; lọc theo tháng, cơ sở. Mọi khoản đều sửa, xoá được và có nhật ký; sửa thu tiền thuê không vượt phần còn nợ. Khoản thu hoá đơn có dòng cọc hiện thành hai dòng riêng: Thu cọc và Thu tiền thuê. Khoản chờ thu không hiện; trừ cọc, mất cọc, dùng ví và gộp vào thanh lý không tính vào đây.
- **Quỹ kế toán** (`/finance-cash`): quản lý quỹ tiền mặt kế toán dùng để chi đề nghị chi (nạp/rút quỹ, đổi phương thức thanh toán hoặc xoá khoản chi để hoàn quỹ và đưa phiếu về Chờ chi).
- **Quỹ tiền mặt** (`/short-term-cash`): quỹ tiền mặt vận hành (hộp tiền, nhân viên ứng tiền, tiền dư của khách ngắn hạn).

**Khách ngắn hạn, dọn phòng:** lượt ở có popup xem, sửa, xoá; lịch dọn phòng theo ngày (`/housekeeping`).

**Nhân sự & Của tôi:** hồ sơ nhân viên (`/hr`), lịch & chấm công (`/hr/timesheet`), ngày nghỉ, tăng ca, bảng lương (`/hr/payroll`), thực chi lương, ứng lương, vi phạm; khu vực **Của tôi** (`/my-schedule`, `/my-payroll`, `/my-leaves`, `/my-overtime`, `/my-advances`, `/my-violations`) hỗ trợ chấm công theo vị trí GPS (cả trên web và Telegram Mini App).

**Telegram & Lịch sử chỉnh sửa:** thông báo tự động và hẹn giờ tuỳ chỉnh qua Telegram (`/settings`), chia sẻ nhanh từng dòng qua Telegram (lọc theo nhóm đã duyệt và thành viên có quyền xem) và xem **Lịch sử chỉnh sửa** từng dòng ngay trong menu `⋯` (trừ trang Nhắc việc `/`).

**Liên hệ, Mua hàng, Bảo trì định kỳ:** danh bạ thợ, nhà cung cấp, đối tác gắn vào sự cố, đơn mua và việc định kỳ (mỗi việc có người liên hệ riêng). Mua hàng, bảo trì, liên hệ sửa, xoá ngay trên dòng. Việc bảo trì định kỳ tính hạn theo chu kỳ và hiện ở Nhắc việc.

**Người dùng và quyền:** chỉ quản trị viên được sửa hồ sơ, đặt mật khẩu, nhóm quyền của người khác; quyền xem tách riêng quyền sửa.

**Sửa, xoá đủ ở mọi danh sách:** tài sản, kho, biên bản bàn giao, tiền dư khách, khoản thu tiền mặt (đủ lựa chọn như lúc tạo), huỷ hợp đồng cọc, gỡ phụ lục. Nút thao tác trên dòng đồng bộ qua `src/components/row-actions.tsx`: việc chính, `RowMoreMenu` (`⋯`), Sửa, Xoá, `RowExtrasMenu` (`⋯` cho Lịch sử & Chia sẻ Telegram).

**Bộ lọc toà, phòng & thanh công cụ:** mọi danh sách, tab liên quan tới phòng đều có lọc Toà và lọc Phòng (tham số URL `toa`, `phong`; component `src/components/list/room-filter.tsx`). Thứ tự thanh lọc thống nhất toàn web: **Tìm kiếm → Toà / Phòng → Bộ lọc nhanh → Bộ lọc nâng cao (`Bộ lọc`)**. Phải chọn toà trước rồi mới chọn được phòng; bỏ chọn toà thì phòng của toà đó cũng bỏ theo.

## Yêu cầu

- Node.js ≥ 20.9 (CI dùng phiên bản trong `.nvmrc`), npm
- Một project Supabase (Postgres + Auth)
- Khi chạy thật: một bucket Cloudflare R2 riêng tư (xem mục R2)

## Cài đặt và chạy

1. Tạo project Supabase. Lấy `DATABASE_URL` (Database → Connection string, **Transaction pooler** cổng 6543 — xem [docs/operations/supabase.md](docs/operations/supabase.md)), `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` (Project Settings → API).
2. Sao chép và điền biến môi trường:

   ```bash
   cp .env.example .env.local
   ```

   `src/lib/env.ts` kiểm `STORAGE_DRIVER` và biến `R2_*` khi dùng lần đầu; thiếu biến Supabase thì rơi về bộ nhớ trong (xem mục Lưu trữ tệp).
3. Cài thư viện, tạo bảng, tạo tài khoản quản trị đầu tiên (mật khẩu tạm in ra một lần), chạy:

   ```bash
   npm ci
   npm run db:migrate
   npm run seed:admin -- --email you@example.com --name "Tên của bạn"
   npm run db:seed          # (tuỳ chọn) dữ liệu giả + 5 tài khoản mẫu; nạp thêm dần, chỉ dùng -- --reset khi cần xoá nạp lại
   npm run dev
   ```

   Mở http://localhost:3000 và đăng nhập bằng email. `npm run db:seed` tạo các tài khoản mẫu `admin@`, `lan@`, `minh@`, `hung@`, `vy@siris.demo` với mật khẩu là giá trị `DEMO_PASSWORD`.

## Cấu trúc mã nguồn

Modular monolith: mỗi mảng nghiệp vụ là một module, module chia lớp bên trong.

```
src/
  app/                    route, page, layout — mỏng, chỉ ghép module
  modules/
    <mảng>/
      domain/             quy tắc nghiệp vụ thuần (kèm unit test)
      server/             service (logic + truy vấn), actions (server action), schemas (zod)
      ui/                 component giao diện
      index.ts            cổng công khai phía server
      actions.ts          cổng server action cho giao diện
      ui.ts               cổng component
    registrations.ts      đăng ký resolver/loader/hook (tải tệp, xuất giấy tờ, đồng hồ mặc định của phòng)
  domain/                 lõi dùng chung: tiền, ngày, lỗi, quyền, trạng thái
  components/             UI dùng chung (shadcn trong ui/, khung app trong app-shell/)
  lib/                    tiện ích, client Supabase, biến môi trường
  db/                     client Drizzle và schema của mọi bảng
```

| Tầng | Module | Phụ trách |
|---|---|---|
| 1 | `platform` | phiên đăng nhập, nhật ký, tệp và lưu trữ, cài đặt chung, Telegram (bot, thông báo, chia sẻ nhanh) |
| 1 | `hr-core` | khoá điều phối dùng chung cho dữ liệu và kỳ lương |
| 2 | `users` | người dùng, nhóm quyền, cơ sở được cấp |
| 2 | `tenants` | khách thuê, giấy tờ tuỳ thân |
| 2 | `facilities` | cơ sở, phòng, tiện ích, loại phí và giá |
| 2 | `contacts` | danh bạ liên hệ (thợ, nhà cung cấp, đối tác) |
| 2 | `documents` | mẫu giấy tờ, mẫu hoá đơn, xem sẵn mẫu, dựng PDF/Word/PNG |
| 2 | `hr` | hồ sơ nhân viên và liên kết tài khoản |
| 3 | `assets` | tài sản, kho, chuyển tài sản |
| 3 | `meters` | đồng hồ (mỗi phòng có sẵn điện, nước), loại đồng hồ, chỉ số và lịch sử chỉ số |
| 3 | `hr-schedule` | phân ca, lịch làm việc và lịch cá nhân |
| 4 | `leasing` | cọc, hợp đồng, phụ lục, bàn giao, sổ cọc, phí phát sinh, hoá đơn (hàng loạt, hoá đơn lẻ, hoá đơn đầu), thu tiền, sự cố |
| 4 | `maintenance` | việc bảo trì, vệ sinh định kỳ |
| 4 | `tasks` | công việc quản lý giao cho nhân viên |
| 4 | `short-term` | khách ngắn hạn, lịch dọn phòng, quỹ tiền mặt ngắn hạn |
| 4 | `hr-attendance` | điều khoản, lịch chuẩn, ngày lễ và chấm công (kể cả GPS) |
| 5 | `import`, `dashboard`, `cashbook`, `purchasing`, `hr-payroll` | nhập Excel; nhắc việc; giao dịch khách dài hạn & quỹ kế toán; mua hàng; bảng lương, thực chi, ứng lương, vi phạm |
| 6 | `payments` | đề nghị chi: lập phiếu, duyệt, chi qua quỹ kế toán |

Quy tắc (ESLint và `tests/unit/architecture` kiểm, CI chặn PR vi phạm):
- Module chỉ import module ở tầng thấp hơn, và chỉ qua `index.ts` / `actions.ts` / `ui.ts`.
- Trong module: `ui` → `domain` và cổng `actions.ts`; `server` → `domain`, `db`; `domain` → `src/domain`.
- `src/domain`, `src/components`, `src/lib`, `src/db` không import module. `src/app` không import schema `@/db` hay `drizzle-orm`.
- Ghi bảng của module khác chỉ qua API của module đó.

**Thêm một tính năng:** viết service + action + schema trong `src/modules/<mảng>/server/<tên>/`, component trong `ui/`, quy tắc thuần trong `domain/` kèm unit test; export ra cổng công khai những gì nơi khác cần; route trong `src/app/(app)/<tên>/`. Thêm mới luôn mở popup (xem `CLAUDE.md`, mục Conventions). Mảng mới: tạo `src/modules/<mảng>/` và thêm vào `MODULE_TIERS` trong `eslint.config.mjs` (test kiến trúc import lại từ đó). Module có `register*` thì thêm vào `src/modules/registrations.ts`.

**Đổi schema:** sửa `src/db/schema/`, chạy `npm run db:generate` (không sửa tay `drizzle/`), rồi `npm run db:migrate`.

## Lệnh thường dùng

| Lệnh | Việc |
|---|---|
| `npm run dev` | chạy dev |
| `npm run format` / `format:check` | định dạng bằng Prettier / kiểm định dạng |
| `npm run lint` | ESLint, gồm luật ranh giới module; không cho phép cảnh báo |
| `npm run typecheck` | kiểm kiểu TypeScript |
| `npm test` | Vitest: unit, integration (PGlite — Postgres nhúng, không cần Docker), test kiến trúc |
| `npm run build` | build production |
| `npm run db:generate` / `db:migrate` | sinh / chạy migration |
| `npm run db:seed` | nạp dữ liệu mẫu |
| `npm run db:regen` | sinh lại toàn bộ migration từ schema, **xoá thư mục `drizzle/`**; chỉ dùng khi chưa triển khai ở đâu |
| `npm run db:ensure-utility-fees` | bảo đảm loại phí điện, nước có sẵn |
| `npm run test:e2e` / `test:perf` | Playwright (cần `E2E_BASE_URL`) / đo tốc độ chuyển trang |
| `npm run db:sync-invoice-deposits` | đồng bộ sổ cọc với các hoá đơn đã thu có dòng cọc (chạy lại an toàn) |

## Kiểm thử

```bash
npm test          # Vitest + PGlite (Postgres nhúng, không cần Docker): unit, integration, kiến trúc
npm run lint
npm run build
```

Bố cục: `tests/unit` (quy tắc thuần ở `src/domain` và `src/modules/<mảng>/domain`, test kiến trúc ở `tests/unit/architecture`), `tests/integration` (service với PGlite), `tests/e2e` (Playwright). Chỉ chạy bộ test khi chuẩn bị mở PR hoặc khi web báo lỗi.

| Chức năng | Unit | Integration | E2E |
|---|---|---|---|
| Hoá đơn: tính, kỳ, hệ số, hạn | `domain/billing`, `domain/invoice-rent-period`, `domain/due-date`, `domain/invoice-coefficient` | `invoices`, `invoice-single`, `invoice-backfill`, `invoice-due-date`, `invoice-line-coefficient`, `invoice-unapprove` | `invoices` |
| Chỉ số: tính tiêu thụ | `domain/meter-fee-usage`, `domain/meters-monthly` | `meters`, `meter-backfill` | `chi-so` |
| Chỉ số trong hoá đơn, hoá đơn đầu giữ số riêng | `domain/invoice-builder` | `invoice-meter-edit` (số riêng, chỉ số ban đầu ghi về bảng chỉ số, menu liệt kê mọi lần chốt, lưu không báo lỗi dòng hợp đồng) | `invoices` |
| Sửa phí hợp đồng, chỉ số ban đầu | — | `contract-edit-delete` (không ràng buộc với lần chốt, migration `0043`) | `contract-edit-fees` |
| Thu chi | `domain/cashbook` | `cashbook` (nguồn, hướng, cọc, quyền, sửa, xoá, nhật ký), `lease-payment` | `cashbook` |
| Loại phí | — | `fees` | — |
| Chuyển phòng, ví khách | `domain/transfer-line` | `room-change`, `wallet`, `addenda`, `customer-lifecycle` (vòng đời khách từ cọc đến thanh lý) | `addenda` |
| Mẫu hoá đơn theo loại | `invoice-template` | `invoice-html-templates`, `invoice-template-preview`, `invoice-templates` | `invoice-templates` |

End-to-end chạy trên một môi trường thử có dữ liệu mẫu (bản thử `https://siris-test.vercel.app`, hoặc `npm run dev` sau `npm run db:seed`). Test đăng nhập bằng tài khoản mẫu nên cần biến `DEMO_PASSWORD` trong shell, và tạo thêm dữ liệu ở môi trường đó:

```bash
node scripts/e2e-preflight.mjs
E2E_BASE_URL=https://siris-test.vercel.app npm run test:e2e   # hoặc http://localhost:3000
```

## Đóng góp

- Chỉ có hai nhánh dài hạn: `main` (bản thử) và `production` (bản thật). Không commit thẳng lên `main`; mỗi thay đổi một nhánh làm việc, một PR, và xoá nhánh sau khi gộp. Không ai đẩy thẳng lên `production`, chỉ nút "Phát hành lên bản thật" (xem Triển khai Vercel).
- CI (`.github/workflows/ci.yml`) chạy định dạng, lint, typecheck, test, kiểm migration, build trên mỗi PR; PR chỉ merge khi xanh.
- Commit theo Conventional Commits, viết tiếng Việt: `feat:` `fix:` `docs:` `perf:` `refactor:` `test:` `chore:` `ci:`.
- Quy tắc giao diện: [docs/front-end-design.md](docs/front-end-design.md).
- Vận hành: [docs/operations/](docs/operations/) (Supabase, sao lưu, tốc độ); checklist review: [docs/review/checklist.md](docs/review/checklist.md).
- Kiến trúc chi tiết, quy tắc nghiệp vụ, bẫy đã biết: [docs/architecture.md](docs/architecture.md). Đổi cấu trúc thì cập nhật file đó trong cùng PR.

## Triển khai Vercel

Một project Vercel, hai môi trường theo nhánh:

| | Nhánh | Địa chỉ | Database | Bot Telegram |
|---|---|---|---|---|
| Bản thử | `main` | `siris-test.vercel.app` | Supabase `siris-test`, dữ liệu giả (`npm run db:seed`) | `sirispms_preview_bot` |
| Bản thật | `production` | `app.siris.vn` | Supabase `siris-pms` | bot thật |

- Chỉ `main` và `production` được Vercel build (`git.deploymentEnabled` trong `vercel.json`); nhánh làm việc và PR không build. Production Branch trên Vercel là `production`.
- Biến môi trường khai báo riêng cho Production và Preview trên Vercel (`DATABASE_URL`, khoá Supabase, `NEXT_PUBLIC_APP_URL`, `TELEGRAM_*`, `CRON_SECRET`), không dùng chung. `STORAGE_DRIVER=supabase` cho cả hai: tệp của bản thử nằm trong Storage của `siris-test`. Máy local (`npm run dev`) dùng database thử và bot dev riêng.
- Tin Telegram hẹn giờ: Vercel Hobby chỉ chạy lịch mỗi 15 phút có độ lệch, nên mỗi cơ sở dữ liệu cài thêm pg_cron của Supabase gọi `POST /api/telegram/scheduled-run` mỗi 5 phút (kèm `Authorization: Bearer <CRON_SECRET>`). `CRON_SECRET` phải trùng giữa app đích và DB. Cài một lần cho mỗi môi trường: `DATABASE_URL=<db-đích> CRON_SECRET=<mã> npm run db:setup-telegram-cron -- --url https://siris-test.vercel.app` (bản thật dùng `https://app.siris.vn`); gỡ bằng `-- --remove`. Lịch Vercel `telegram-notifications` vẫn giữ làm dự phòng, gửi trùng được chặn bởi `claimScheduledRule`.
- Vercel Authentication tắt cho cả project (gói Hobby không tắt riêng Preview); app tự bắt đăng nhập.

Quy trình đưa thay đổi lên:

1. Làm trên nhánh làm việc, mở PR vào `main`. CI xanh thì gộp.
2. Gộp vào `main`: Vercel build bản thử; workflow `migrate-test.yml` chạy `npm run db:migrate` lên database thử (dừng nếu chuỗi kết nối chứa mã project thật).
3. Thử trên `siris-test.vercel.app` bằng tài khoản mẫu (và bot thử nếu liên quan Telegram).
4. Phát hành: GitHub, tab Actions, "Phát hành lên bản thật", Run workflow trên `main` (`phat-hanh.yml`). Workflow đưa `production` lên đúng commit mới nhất của `main`, chỉ tiến lên; dừng nếu CI của commit chưa xanh hoặc `production` có commit mà `main` không có. Vercel thấy `production` đổi thì build bản thật.
5. Có migration mới trong `drizzle/`: workflow bắt tích `da_migrate_db_that`. Không có workflow tự migrate database thật; sao lưu rồi chạy `npm run db:migrate` với `DATABASE_URL` của production (Session pooler, cổng 5432) trước khi bấm phát hành.

Bot Telegram: mỗi môi trường có `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET` riêng và webhook trỏ vào `<địa chỉ>/api/telegram/webhook`. Đổi secret hay token thì đăng ký lại webhook (`setWebhook` với `secret_token` trùng biến trên Vercel) rồi redeploy.

Font PDF được đóng gói qua `outputFileTracingIncludes` trong `next.config.ts`; dời thư mục font thì sửa cả ở đó và `src/modules/documents/server/pdf/fonts.ts` (`tests/unit/pdf-fonts.test.ts` kiểm).

## Sao lưu

Mỗi đêm GitHub Actions sao lưu cơ sở dữ liệu ra Google Drive (giữ 30 bản). Thiết lập và khôi phục: [docs/operations/backup-restore.md](docs/operations/backup-restore.md).

## Lưu trữ tệp

`STORAGE_DRIVER`: `supabase` (mặc định), `r2` (chạy thật) hoặc `memory`. Thiếu `NEXT_PUBLIC_SUPABASE_URL` hoặc `SUPABASE_SERVICE_ROLE_KEY` thì app dùng bộ nhớ trong (chỉ để thử, tệp không được lưu). Với `r2`, thiếu một biến `R2_*` thì app báo lỗi.

Cloudflare R2: tạo bucket riêng tư, tạo API token (Object Read & Write), điền `R2_*`. Bucket cần CORS để trình duyệt tải ảnh lên bằng URL ký:

```json
[{ "AllowedOrigins": ["http://localhost:3000", "https://<tên-miền-app>"], "AllowedMethods": ["PUT"], "AllowedHeaders": ["Content-Type"], "MaxAgeSeconds": 3600 }]
```
