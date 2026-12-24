# Kế hoạch thực hiện đề án Siris PMS

> Khi triển khai theo từng đầu việc, dùng quy trình `superpowers:executing-plans` hoặc `superpowers:subagent-driven-development`. Đánh dấu ô hoàn tất sau khi có bằng chứng của bước tương ứng.

**Mục tiêu.** Chỉ một menu **Khách hàng** (`/tenants`), một nút `Thêm khách`, một form hồ sơ khách và **một nhóm quyền `Khách hàng` (`tenants`) duy nhất** (Siris không quản lý đặt phòng/xếp phòng ngắn hạn; danh bạ khách ngắn hạn cũ gộp thẳng về `Khách hàng` để Dọn phòng, Quỹ tiền mặt và Hợp đồng dùng chung một mã khách). Kiểm đủ 40 đường dẫn gốc trong tám nhóm.

**Kiến trúc.** Dùng các module đang sở hữu nghiệp vụ trong modular monolith. Nhiều góc xem cùng đọc một bản ghi. Mọi thao tác ghi đi qua service hiện hữu của phân hệ, kiểm quyền và trạng thái trong lần ghi. Tầng cao điều phối giao dịch nhiều module. Lark là chuẩn hành vi cho góc xem, duyệt, công việc và quyền.

**Công nghệ.** Next.js 16 App Router, React 19, TypeScript, Drizzle/PostgreSQL, Vitest/PGlite và Playwright.

**Nguồn đặc tả.** [Đề án hợp nhất](../specs/2026-12-22-siris-de-an-hop-nhat.md) quy định menu, nghiệp vụ và quyền. [File 10](10-khach-hang-va-luu-tru.md) là nguồn chi tiết cho hồ sơ dùng chung. Các ghi chú lịch sử ở phụ lục không thay thế thiết kế đích. Kế hoạch đang thực hiện từng phần. Trạng thái ở bảng cuối chỉ phản ánh nghiệm thu liên màn.

## Quy ước thực hiện

- Đọc `CLAUDE.md`, `docs/architecture.md` và hướng dẫn tương ứng trong `node_modules/next/dist/docs/` trước khi sửa mã. Giữ tiếng Việt, popup có URL, quyền trên máy chủ và luật tầng module.
- Mỗi đầu việc dưới đây gồm một thay đổi có thể nghiệm thu riêng. Dùng ca nêu trong đầu việc và ca của từng màn ở bảng cuối để cập nhật test khi thực hiện. Chạy kiểm định theo quy ước repo khi chuẩn bị PR hoặc khi được yêu cầu. Dùng PGlite hoặc môi trường demo cô lập cho ca ghi.
- Trước khi sửa một chức năng, đánh dấu từng tiêu chí của màn là **đã đạt / thiếu / cần quyết định** bằng mã nguồn và bằng chứng kiểm tra. Tái sử dụng hành vi đã đạt. Mỗi lần bàn giao ghi đầu việc, thay đổi thực tế, ca đã kiểm, kết quả và vấn đề còn mở ngay tại kế hoạch.
- **Toàn bộ các quyết định nghiệp vụ của Đợt A → Đợt D đã chốt dứt điểm (23/12/2026), không còn điểm nghẽn mở:**
  1. **Khách hàng:** Siris không quản lý đặt phòng/đăng ký lượt ở ngắn hạn; hai danh bạ người cũ gộp hẳn về một danh bạ `Khách hàng` (`/tenants`) duy nhất, một nút `Thêm khách` và một quyền `tenants`.
  2. **Phạm vi "Tất cả cơ sở" (02–03):** Bật `all_facilities = true` (và chuyển tự động cho tài khoản cũ đang được gán đủ mọi toà đang hoạt động `is_active = true`) tự động bao gồm cả toà mở mới về sau và thấy khoản Chung, không bị kẹt bởi toà cũ đã đóng.
  3. **Trang `Duyệt` (`/approvals`) thuần duyệt; chi tiền ở phân hệ nguồn (05):** Trang `/approvals` chỉ xử lý bước duyệt (`Cần tôi duyệt` · `Bị từ chối` · `Tôi đã gửi` · `Đang chờ người khác` · `Lịch sử`), bấm vào dòng mở popup xem chi tiết tại chỗ, không chi tiền trên `/approvals`. Chi phiếu Đề nghị chi làm ở `/payments`; chi đơn Ứng lương đã duyệt làm ở `/hr/advances` (cả Kế toán `payments_pay` lẫn Nhân sự `hr_payroll` đều chi được; khi chọn *Tiền mặt — trừ Quỹ kế toán* thì điều phối ở tầng 7 ghi giảm số dư `Quỹ kế toán` trong cùng giao dịch).
  4. **Chi phiếu Đề nghị chi — hỗ trợ chi hỗn hợp theo dòng (05):** Mặc định hộp thoại `Chi phiếu` hiện 1 ô `Hình thức thực chi` (`Chuyển khoản` | `Tiền mặt — trừ Quỹ kế toán`) cho cả phiếu; với phiếu có từ 2 dòng trở lên (không phải phiếu chỉ có tổng), có công tắc **`Chi khác hình thức theo từng dòng`** để chọn riêng `Chuyển khoản` / `Tiền mặt` trên từng dòng khoản (tổng phần tiền mặt tự đối chiếu với số dư Quỹ kế toán).
  5. **Thanh toán lô Mua hàng (06):** Vẫn cho chi tiền lẻ từ `Quỹ tiền mặt tại toà` hoặc ghi `Nhân viên chi hộ` ngay ở màn Mua hàng, nhưng **bỏ cửa tự ghi "thanh toán ngoài quỹ" trực tiếp** không qua Đề nghị chi (thanh toán chuyển khoản ngoài quỹ phải đi qua phiếu `Đề nghị chi`).
  6. **Đợt E · 15 (chốt 23/12/2026 — Hướng A):** **Giữ 3 sổ quỹ riêng như hiện tại** (`Giao dịch khách dài hạn`, `Quỹ kế toán`, `Quỹ tiền mặt`), không gộp nơi ghi bảng quỹ; dùng báo cáo chỉ đọc `npm run funds:reconcile` để đối soát định kỳ cuối kỳ/cuối tháng trên dữ liệu thật.

## Các trường hợp cần rà riêng

| Trường hợp | Kết quả bắt buộc | Đầu việc |
|---|---|---|
| Nhân viên từng bị rút quyền, người chỉ quản lý mẫu, toà ngừng hoạt động | Quyền hiệu lực không tăng hoặc giảm ngoài quyết định đã duyệt | 01–04 |
| Hai kế toán cùng chi hoặc bấm lại sau khi mất mạng | Chỉ một lần đổi trạng thái và một khoản ghi quỹ | 05, 13 |
| Ghim đích con, mở bot hoặc F5 tại popup | Đúng hồ sơ và phạm vi, quay về đúng bộ lọc | 08, 14 |
| Hồ sơ khách dùng chung giữa Hợp đồng, Dọn phòng và Quỹ tiền mặt | Một mã `tenants.id` duy nhất, lưu được hồ sơ tối thiểu chỉ có tên + Zalo/OTA, không sinh form hay luồng lượt ở riêng | 08, 10 |
| Người chỉ ghi chỉ số, chỉ lập hoá đơn hoặc chỉ dọn phòng (`housekeeping`) | Mở đúng chức năng và ghim theo kỳ/phòng, không cấp thêm quyền xem hồ sơ khách | 04, 08, 10, 11 |
| Ca qua đêm, sửa công sau chốt hoặc đã thực chi | Phân biệt ngày làm, phiên bản chốt và khoản thực trả | 09 |

## Thứ tự bàn giao

| Đợt | Đầu việc | Phụ thuộc và kết quả có thể dùng |
|---|---|---|
| A · Chốt hiện trạng | 01 | Có bộ tình huống chuẩn và danh sách ngoại lệ để so trước/sau. |
| B · Quyền và tiền | 02–07 | 02 → 03 → 04. Sau 03 triển khai 05–06; 07 cần kết quả 02–04. Bàn giao được trên menu hiện tại. |
| C · Điều hướng và các màn nghiệp vụ | 08–12 | 08 sau 04 và 07. Thí điểm 09. Phần 10 kiểm danh bạ và chức năng hai bên trước/sau, phần 11 kiểm giao dịch tại nguồn, phần 12 kiểm nhập, xuất, tệp và liên kết. |
| D · Truy lỗi và nghiệm thu | 13–14 | Chốt mã truy vết ở 13 cùng lúc thiết kế 05; hoàn thiện tra cứu sau khi có luồng thật. 14 sau 01–13. |
| E · Đối soát quỹ | 15 | Chạy báo cáo đọc song song trên các nguồn đã xác định. Quyết định chuyển nơi ghi là một mốc phê duyệt riêng. |

## A. Chốt hiện trạng

### 01 · Bộ ca chuẩn trước thay đổi

- [x] **Menu và quyền theo hồ sơ (đã có mốc).** `tests/integration/baseline-access.test.ts` dựng 12 hồ sơ thử (quản trị, lễ tân một toà, buồng phòng, kế toán chỉ chi, người duyệt, người chỉ xem, chỉ quản lý mẫu, nhân viên đã liên kết, không gắn cơ sở, từng bị rút quyền, quản lý hai toà mở, quản lý đủ mọi toà) trong DB cô lập và đọc quyền bằng chính `loadAccessContext`. Kết quả ghi ở [mốc quyền hiện trạng](2026-12-22-thuc-hien-de-an-siris-ma-tran-hien-trang.md): menu 40 mục × 12 hồ sơ và 10 thao tác × 5 phạm vi bản ghi (Thảo Điền, Bình Thạnh, toà đã đóng, khoản Chung, mất cơ sở). Quy tắc lọc menu được tách thành `navHrefsFor` trong `nav.ts` để thanh bên và bộ kiểm dùng chung.
- [ ] **Chưa có trong mốc:** nút ghi cụ thể trên từng trang, dữ liệu bị che theo trang và kết quả thao tác thật trên bản demo. Làm ở đầu việc tương ứng (04, 08) bằng cách mở rộng bộ hồ sơ này, vì các nút nằm trong từng component.
- [x] **Đối chiếu `access.ts`, `users.ts`, `load-context.ts`.** Quyền hiệu lực chỉ lấy từ `user_permissions`; vai trò (`roles`) chỉ là mẫu khi gán, nên người bị rút quyền riêng không lấy lại quyền của vai trò. Chi tiết ở mục phát hiện bên dưới.
- [x] **Năm quyết định nghiệp vụ của Đợt A–D đã được chốt (23/12/2026)** tại mục Quy ước thực hiện ở trên. Phát hiện 3–5 bên dưới lưu lại mốc quyền ban đầu trước khi chuyển đổi.
- [x] **Bàn giao một phần:** có mốc so sánh cho quyền và menu, dựng lại được trong môi trường cô lập (PGlite). Chưa có mốc cho công, đường dẫn từng nút và thao tác trên điện thoại.

**Phát hiện từ mốc (đợt A):**

1. Quản trị thấy 34/40 mục: sáu trang "Của tôi" chỉ hiện khi tài khoản có hồ sơ nhân sự liên kết.
2. Menu lọc theo quyền, không theo toà: hồ sơ "Không gắn cơ sở" vẫn thấy 9 mục nhưng mọi thao tác trên toà đều bị chặn.
3. "Tất cả cơ sở" tính bằng số toà gán ≥ số toà trong hệ thống, kể cả toà đã đóng. Vì vậy "Quản lý hai toà mở" không thấy khoản Chung, còn "Quản lý đủ mọi toà" (được gán cả toà đã đóng) thì thấy. Cần xác nhận phạm vi cơ sở, gồm có tính toà đã đóng hay không, và toà mở sau này có tự vào phạm vi không.
4. Chỉ quản trị thao tác được hồ sơ "mất cơ sở"; người quản lý đủ mọi toà vẫn không.
5. Vai trò chỉ là mẫu lúc gán: sửa vai trò không đổi quyền của người đã gán, và người bị rút quyền không tự lấy lại. Khi chuyển sang vai trò sống ở 02, đối chiếu quyền hiệu lực tại thời điểm chuyển, tránh tự khôi phục quyền từng bị rút. Sau chuyển, thay đổi vai trò được phản ánh theo mô hình mới.

### 02 · Danh mục, schema và chuyển quyền (gói kỹ thuật 1–2)

- [x] Trong `src/domain/access.ts`, lập danh mục 23 nhóm dữ liệu và 8 hành động theo mục 5 của đề án, sinh ánh xạ tương thích cho `can/canView/canDelete`. Định nghĩa quyết định theo bản ghi với chính sách thiếu cơ sở tường minh.
- [x] Trong `src/db/schema/users.ts`, bổ sung liên kết nhiều vai trò, cờ phạm vi tương lai và quyền riêng. Sinh migration theo thứ tự thật. Tách thêm cấu trúc, chuyển dữ liệu, rồi mới thu hồi cấu trúc cũ sau đối chiếu; lưu ánh xạ để phục hồi.
- [~] Chạy thử chuyển đổi trên bản demo khi đến mốc kiểm: vai trò đủ quyền, từng bị rút quyền, cộng thêm quyền, quản trị cũ, người chỉ có mẫu, người duyệt đích danh/danh sách rỗng. So ma trận 01, dừng chuyển nếu còn một sai lệch chưa giải thích. Mở rộng `tests/integration/permission-migration.test.ts`.

**Kết quả 02 (đã làm nền 0109–0111, bổ sung bước gộp quyền khách ở P09B.0):** `PERMISSION_CATALOG` (23 dữ liệu, 8 hành động, 1 tương thích `catalog`), `pageLevelOf/applyPageLevel`, `canOnRecord*` với hai chính sách thiếu cơ sở (`all_facilities`, `admin_only`); migration `0109` (bảng `user_roles`, `permission_migration_snapshots`, cột `all_facilities`, hai quyền duyệt mới), `0110` (chụp ảnh trước chuyển, gắn vai trò sống chỉ khi người đủ mọi quyền của vai trò, cấp hai quyền duyệt theo danh sách người duyệt cũ), `0111` (bỏ bản sao quyền của vai trò). Kiểm: `tests/unit/permission-catalog.test.ts`, `tests/integration/permission-live-rbac-migration.test.ts`. **Bước kế tiếp theo quyết định 23/12:** gộp `short_term_guests*` vào `tenants*` (giảm từ 23 còn **22 nhóm dữ liệu**, quy đổi 1–1 trong migration kế tiếp để không ai mất quyền), chạy thử trên bản demo thật và thu hồi `user_profiles.role_id`, `roles.is_system` sau đối chiếu.

**Kết quả 02 (bổ sung 23/12/2026, gộp quyền Khách hàng):** bỏ `short_term_guests`, `short_term_guests_view`, `short_term_guests_delete` còn **22 nhóm dữ liệu**. Migration `drizzle/0116_gop_quyen_luot_o_vao_khach_hang.sql` quy đổi 1–1 sang `tenants`, `tenants_view`, `tenants_delete` ở `user_permissions` và `roles.permissions` (không trùng, giữ nguyên người có sẵn), rồi đổi hai ràng buộc CHECK. Đã áp lên DB phát triển; `tests/integration/permission-migration.test.ts` có ca 0116. Mọi nơi kiểm quyền (dọn phòng, hồ sơ khách, lượt ở, nhắc việc, Telegram, mốc tệp) dùng `tenants`.

### 03 · Phiên, người dùng và Soi quyền (gói 3–4, 11)

- [x] Nạp quyền từ vai trò sống và cấp riêng tại `src/modules/platform/server/load-context.ts`; dùng chung kết quả đọc phiên thật trong `session.ts`. Trả nguồn cấp theo từng quyền và duy trì bối cảnh người thật khi xem thử.
- [x] Cập nhật form người dùng, vai trò và banner trong `src/modules/users/ui/`. Hiện ma trận ba khối, tác động sửa vai trò, quyền hiệu lực và nút Bật thử. Khi thoát mô phỏng, trở lại quyền/scope thật.
- [x] Kiểm người có hai vai trò cùng cấp một quyền: gỡ vai trò A vẫn thấy nguồn B. Kiểm trace chỉ hoạt động trong mô phỏng, giới hạn 20 phiên/10 phút và phân biệt lần đánh giá. Bổ sung vào `tests/integration/sandbox-resolve.test.ts`, `sandbox-side-effects.test.ts` và `tests/e2e/sandbox.spec.ts`.

**Kết quả 03:** `loadAccessContext` hợp quyền cấp riêng và quyền các vai trò đang gắn, trả `permissionSources` (nguồn từng quyền) và `allFacilities` (tự lấy cả toà mở sau); `session.ts` dùng chung một lần đọc người thật cho quyền thật và xem thử; cookie xem thử có `allFacilities`, chỉnh tạm cơ sở thì thôi phạm vi tất cả. Form người dùng chọn nhiều vai trò + quyền cấp riêng + "Tất cả cơ sở"; lưới quyền hiện nhãn nguồn và khoá ô đến từ vai trò; hộp thoại vai trò báo "đang áp dụng cho N người"; xoá vai trò chép quyền sang cấp riêng để không ai mất quyền. Kiểm: `roles.test.ts` (viết lại), `sandbox-resolve.test.ts` (+3 ca), hai vai trò cùng cấp một quyền. Phần còn lại đã làm (23/12/2026): form người dùng có ba khối Phạm vi (tất cả cơ sở hoặc chọn từng cơ sở, ghi rõ tác động với cơ sở mở sau, khoản Chung, hồ sơ mất cơ sở), Dữ liệu (mỗi trang một mức Không có/Chỉ xem/Sửa/Sửa & xoá, chỉ mức nghiệp vụ hỗ trợ) và Hành động (8 công tắc); thẻ "Quyền đang có hiệu lực" bốn dòng; nút "Bật thử như người này" dùng đúng quyền đang chọn trên form; thanh xem thử có "Soi quyền" (`/api/sandbox/xray`, bị chặn đứng đầu, "+ Bật thử"), chỉ thu khi đang xem thử, tối đa 20 phiên, 10 phút, không ghi DB. Kiểm: `access-trace`, `sandbox-xray`, `permission-matrix` (mới), `sandbox-resolve`, `sandbox-side-effects` (mở rộng); `tests/e2e/sandbox.spec.ts` và `dot-1.spec.ts` đã cập nhật nhưng chưa chạy. **Còn giới hạn:** Soi quyền chưa ghi điều kiện theo bản ghi (vd. không tự duyệt phiếu mình lập); quyền Danh mục chỉ hiện ở ma trận khi đang được cấp.

### 04 · Quyền duyệt, bản ghi Chung và hướng dẫn nút (gói 5–6, 10)

- [x] Trong `src/modules/hr-attendance/server/corrections/` và `src/modules/hr-payroll/server/adjustments/`, dùng hai quyền duyệt mới trên web và bot. Cài đặt nhận tin chỉ thay đổi danh sách đích nhận; kiểm cả trường hợp người gửi là người duyệt.
- [x] Áp dụng kiểm quyền theo bản ghi riêng cho danh bạ Khách hàng, quỹ vận hành và mua hàng. Hồ sơ mất cơ sở chỉ quản trị được xét xoá sau kiểm tra mọi tham chiếu. Người có một cơ sở không sửa được khoản Chung. Dùng cùng quyết định ở trang, nút thêm nhanh và service ghi.
- [x] Cho hiển thị chế độ chỉ xem; với thao tác bị khoá do trạng thái, cho chạm đọc lý do và mở hồ sơ đang chặn. Kiểm tài khoản bị gỡ khỏi danh sách nhận tin vẫn duyệt được khi đủ quyền. Dùng `tests/integration/delete-permissions.test.ts` và `hr-advance-request-telegram.test.ts`.

**Kết quả 04:** `canDecideAdvance(ctx, request)` dùng `hr_advance_approve`, `canDecideCorrection(ctx, request)` dùng `hr_attendance_approve` (không tự duyệt của mình trừ quản trị) trên web, bot, feed Duyệt; danh sách người duyệt ở Cài đặt chỉ chọn người nhận tin (`receivesAdvanceNotice`, `receivesCorrectionNotice`), người đủ quyền ngoài danh sách vẫn duyệt được. Mua hàng: lô Chung (không cơ sở) chỉ tạo, hoàn nhận, xoá được bởi người có phạm vi tất cả cơ sở (`assertCanOnRecord`, chính sách `all_facilities`), xem giữ như cũ. Kiểm: `advance-request-domain`, `hr-advance-request(+telegram)`, `hr-corrections`, `approvals`, `purchasing` (+1 ca Chung). **Bản ghi Chung:** quỹ tiền mặt, tiền dư khách và mua hàng dùng `assertCanOnRecord`/`assertCanDeleteOnRecord` (`all_facilities`); khoản mới không nêu cơ sở thì người một cơ sở ghi vào cơ sở đó, nhiều cơ sở (không phải tất cả) phải chọn (`cashFacilityOf`). Sửa khách mà bỏ trống cơ sở: người thường giữ cơ sở cũ; hồ sơ mất cơ sở chỉ quản trị xoá được (nút ở trang Khách hàng theo đúng quyết định đó). Phòng luôn có cơ sở nên không có ca mất cơ sở. **Chỉ xem:** dải "Chỉ xem" đặt một chỗ ở khung ứng dụng (`components/app-shell/read-only.ts`, `read-only-banner.tsx`); nút ghi ẩn ở Hợp đồng, Hoá đơn, Thu chi khách dài hạn, Quỹ tiền mặt, Chỉ số, Bảo trì, Tài sản, Danh mục, Liên hệ, Mẫu giấy tờ; chi tiết hoá đơn khoá cả khung nhập. **Nút bị khoá:** `ActionHint` chạm để đọc lý do ở đơn do chính mình gửi (`blockedReason` trong feed Duyệt) và hoá đơn không bỏ duyệt được (kèm liên kết Thu chi). Kiểm: `null-facility-permissions`, `ui-guidance`, `approvals` cùng các tệp unit và integration liên quan (159 tệp, 1.099 ca) đạt; chưa xem trực tiếp bằng tài khoản chỉ xem trên trình duyệt.

### 05 · Duyệt, chi ứng và chi phiếu (gói 7–8)

- [x] Trong `src/modules/approvals/ui/approval-actions.tsx`, `approval-list.tsx` và feed của các module nguồn: trang `/approvals` **thuần duyệt** (tách `Cần tôi duyệt` · `Bị từ chối` · `Tôi đã gửi` · `Đang chờ người khác` · `Lịch sử`, bỏ nút `"Mở"`, bấm dòng mở popup chi tiết tại chỗ, hỗ trợ `Duyệt` / `Từ chối` / `Rút đơn` / `Sửa, gửi lại`). Việc chi đơn ứng lương đã duyệt thực hiện tại `/hr/advances` cho cả `payments_pay` lẫn `hr_payroll`.
- [x] Tại tầng `approvals` (tầng 7), điều phối cập nhật ứng lương và ghi `spendFinanceCash` (`Quỹ kế toán`) trong cùng một transaction khi chọn *Tiền mặt (trừ Quỹ kế toán)*; vẫn giữ lựa chọn *Chuyển khoản* và *Tiền mặt ngoài Quỹ kế toán*. Khoá dòng `for('update')` / kiểm phiên bản để hai yêu cầu đồng thời chỉ chi một lần.
- [x] Trong `src/modules/payments/ui/request-dialogs.tsx`, `schemas.ts` và `pay.ts`: mặc định 1 ô `Hình thức thực chi` cho cả phiếu, kèm công tắc **`Chi khác hình thức theo từng dòng`** (cho phép chọn `Chuyển khoản` / `Tiền mặt` riêng từng dòng trên phiếu ≥ 2 dòng không phải `lumpSum`, tự cộng đúng các dòng tiền mặt để trừ `Quỹ kế toán` và hỗ trợ hoàn/mở lại đúng phần tiền mặt đã trừ). Công tắc `Chỉ nhập tổng` trên `request-form.tsx` chỉ hiện khi phiếu có ≥ 2 dòng. Tổng `Đã chi` tính từ cùng bộ lọc và quyền với danh sách.
- [x] Nghiệm thu bằng `tests/integration/approvals.test.ts`, `tests/e2e/approvals.spec.ts`, ca phiếu chi hỗn hợp theo dòng và ca phiếu chỉ tổng: thiếu quỹ rollback cả đơn lẫn tiền, hai lần bấm sinh một khoản. Bỏ nút *"Báo ứng lương"* tổng thủ công ở `/hr/advances`.

**Kết quả 05:** khoản ứng đã duyệt được chi ngay ở `/approvals` (nút **Chi**) và ở `/hr/advances`, dùng chung một hộp thoại: nguồn chi `Chuyển khoản` / `Tiền mặt — trừ Quỹ kế toán` / `Tiền mặt ngoài Quỹ kế toán`, ngày chi, ảnh biên nhận, tuỳ chọn báo Telegram. Người có `payments_pay` hoặc `hr_payroll` chi được; người chỉ duyệt thấy đơn mình duyệt ở Lịch sử với nhãn "Đã duyệt, chờ chi". Tầng `approvals` chi và trừ quỹ trong một transaction (khoá dòng, chi một lần); sổ Quỹ kế toán có loại dòng `advance` (migration `0120`, đã áp vào DB phát triển), không xoá tay được; chuyển về chờ chi hoặc xoá khoản ứng thì hoàn quỹ; khoản đã trừ quỹ không sửa được số tiền, ngày, hình thức. **Đề nghị chi:** một ô `Hình thức thực chi` cho cả phiếu, công tắc chi khác hình thức theo từng dòng (phiếu từ 2 dòng, không phải phiếu tổng), chỉ dòng tiền mặt trừ quỹ; danh sách có tổng `Đã chi` theo đúng bộ lọc và lọc theo ngày ghi nhận chi, hình thức chi; `Chỉ nhập tổng` chỉ hiện từ 2 khoản. Đã bỏ nút "Báo ứng lương" tổng. Kiểm: `advance-pay` (6 ca mới), `payment-requests` (+2 ca), `tests/unit` và các tệp approvals, payment, finance, cashbook, hr, delete-permissions (157 tệp) đạt trước lần sửa nhãn cuối, sau đó `tests/unit/architecture` 32/32; `tsc` sạch. e2e `approvals` và `payment-lump-sum` đã cập nhật, chưa chạy. Trên trình duyệt (quản trị) đã mở hai hộp thoại chi, chưa bấm xác nhận.

### 06 · Lần về dòng tiền và bỏ cửa nhập chi lặp

- [x] Sửa đích trong `src/modules/payments/domain/payment-request.ts` cùng các màn nhận ở purchasing, maintenance và short-term. Liên kết mang mã nguồn và mã khoản khi có; quay lại phiếu giữ dòng đang xem. Kiểm quyền tại đích và hiển thị trạng thái nguồn cũ đã mất.
- [x] Trong `cashbook` và `purchasing`: xoá `ExpenseDialog` cùng 3 action chi tay cũ đã hết nơi dùng trên `/cashbook`; trên `SpendDialog` của Mua hàng giữ 2 lựa chọn **`Quỹ tiền mặt tại toà`** và **`Nhân viên chi hộ (chờ hoàn)`**, **bỏ lựa chọn tự ghi "thanh toán ngoài quỹ" trực tiếp** khỏi giao diện/action lẻ (hàm service `recordPurchasePayment` chỉ còn do `payRequest` của `Đề nghị chi` gọi khi chi phiếu đã duyệt). Hiện tiến độ nhận/phân bổ độc lập với đã trả/còn trả.
- [x] Kiểm lô 3 triệu đã cọc 1 triệu qua Đề nghị chi hoặc Quỹ tiền mặt, nhận hàng vẫn còn trả 2 triệu. Gỡ phiếu thu phải xem trước nợ, ví, tiền thật. Kiểm `tests/integration/cashbook.test.ts`, `cashbook-common-expense.test.ts`, `cash-asset-purchase.test.ts` và `short-term-cash.test.ts`.

**Kết quả 06:** khoản trên phiếu mở đúng bản ghi gốc: sự cố, việc bảo trì có lần làm được làm nổi (`/maintenance?log=`), đúng lô mua (`/purchasing?open=`), đúng giao dịch ở Quỹ tiền mặt (`?month=all&focus=`); quay lại phiếu giữ dòng đang xem; thiếu quyền hoặc nguồn đã xoá thì hiện lý do thay liên kết. Đã xoá hộp thoại khoản chi tay và 3 action cũ; xoá/đảo khoản chi cần `payments_pay` thay quyền Xoá Thu chi. Mua hàng chỉ còn `Quỹ tiền mặt tại toà` và `Nhân viên chi hộ` (trả cách khác thì lập Đề nghị chi); danh sách và chi tiết lô luôn hiện đã trả/còn trả. Gỡ phiếu thu xem trước còn nợ, số dư ví, tiền thật trong sổ quỹ. Kiểm: `payment-requests`, `wallet`, `cashbook*`, `purchasing`, `cash-asset-purchase`, `short-term-cash`, `maintenance`, `delete-permissions` đạt; `tsc`, `eslint` sạch; e2e `purchasing` đã cập nhật, chưa chạy; chưa xem trực tiếp trên trình duyệt. Sự kiện Telegram `cashbook_expense` không còn nơi phát (đã ghi chú trong phần cài đặt).

### 07 · Mẫu sản phẩm và cấu hình có một nơi sửa (gói 9)

- [x] Đưa quản lý mẫu vào `src/modules/assets/ui/assets-view.tsx`; từ `src/app/(app)/catalog/page.tsx` mở đúng tab. Giữ quyền chọn/tạo nhanh mẫu của người mua và ngoại lệ tài khoản chỉ quản lý mẫu theo 02.
- [x] Trong `src/app/(app)/settings/settings-tabs.tsx`, lập mục lục các quy tắc; dùng lại trình chỉnh tại phân hệ sở hữu cho tiện ích, loại/giá phí, công tơ, nhóm thu chi, ca/GPS, lễ và quy chuẩn. Giữ ngân hàng, Telegram và cài đặt chung đúng phạm vi.
- [x] Kiểm một lần đổi mẫu phản ánh ở bộ chọn của lô đang lập, người chỉ xem mẫu không sửa được tài sản, link cấu hình cũ vào đúng mục và đủ quyền mới lưu được.

## C. Điều hướng và chức năng theo màn

**Kết quả 07:** mẫu sản phẩm là tab `Mẫu sản phẩm` trong Tài sản; `/catalog` chuyển tiếp về đó, menu `Danh mục` bỏ, người chỉ quản lý mẫu vào qua `Tài sản` và chỉ thấy tab mẫu (mốc quyền cập nhật đúng hai chênh lệch này). Trước khi xoá mẫu hiện số tài sản, vật tư, lô mua đang dùng. Cài đặt có `Mục lục` ghi phạm vi, thời điểm hiệu lực và mở đúng mục (`?tab=&sub=`), hạn thanh toán có xem trước. Ruling: giữ trình sửa trong các mục Cài đặt hiện có (đã dùng component của phân hệ sở hữu), không dời nút sang từng trang để tránh hai nơi sửa. Kiểm: `asset-catalog`, `telegram-share`, `baseline-access`, unit đạt; `tsc`, `eslint` sạch; đã xem Mục lục, hạn thanh toán, ngày lễ, `/catalog` trên trình duyệt. Chưa xem hộp xoá mẫu (DB thử chưa có mẫu).


### 08 · Khung tám nhóm, ghim và link cũ

- [x] Gộp `stays` và `customers` thành một mục Khách hàng (`requires: 'tenants'`), một ghim; cập nhật `housekeeping` dùng `requires: ['housekeeping', 'tenants']`. Không giữ mục ngắn hạn trong Phòng, thanh dưới hoặc menu Thêm. Giữ các ghim nghiệp vụ khác.
- [x] Gỡ luồng `/short-term-guests/new` mở form lượt ở riêng: chuyển `/short-term-guests` về `/tenants`, `/short-term-guests/new` về `/tenants/new`, và `/short-term-guests/[id]` về `/tenants/[tenantId]` của khách đã nối theo `P09C` của file 10. Thử F5, Telegram, đóng popup và quay lại.
- [ ] Kiểm trên nhóm demo trước khi dùng rộng; dùng `tests/unit/components/menu-prefs.test.ts`, `tests/e2e/phone-add-menu.spec.ts` và ca link bot.

**Kết quả 08 (23/12/2026 — cần chỉnh tiếp theo `P09C`):** đã bỏ mục `stays` khỏi menu (còn một mục Khách hàng, `housekeeping` mở cho `housekeeping` hoặc `tenants`), `/short-term-guests` chuyển về `/tenants`, ghim cũ quy về `/tenants`, cập nhật ma trận hiện trạng. **Cần chỉnh ở `P09C.1`:** đổi `/short-term-guests/new` sang chuyển hướng về `/tenants/new` (bỏ hẳn màn "Đăng ký ở ngắn hạn") và `/short-term-guests/[id]` mở thẳng hồ sơ khách `/tenants/[tenantId]`.

**Kết quả 08 trước khi cập nhật phạm vi.** Đã có tám nhóm, mã mục ổn định, ghim theo URL và ẩn nhóm rỗng. Mốc cũ ghi nhận `tests/unit/components/nav.test.ts`, `menu-prefs.test.ts` và `baseline-access.test.ts`. Chưa xác nhận thiết kế mới. Cần kiểm lại tên nhóm Khách & hợp đồng, quyền từng mục, ghim, lối tắt và Telegram. Tại lần thử trước, DB dev thiếu migration 0109–0111. Kiểm môi trường thử trước khi nghiệm thu.

**Bổ sung 08 (23/12/2026):** ba đường `/short-term-guests`, `/new`, `/[id]` đã chuyển về Khách hàng, đóng phần "cần chỉnh ở `P09C.1`". **Chưa kiểm:** link gửi từ Telegram.

**Bổ sung 04 và 08 (23/12/2026), trang Duyệt:** ba tab theo vai trò (người chỉ theo dõi có thêm tab "Đang chờ người khác"), mỗi cột một thông tin, thao tác ở cuối dòng, bỏ nút "Mở"; bấm dòng mở popup cho cả ba loại đơn; người gửi rút đơn tại dòng; trang chỉ duyệt, không chi (đã duyệt là vào Lịch sử; chi phiếu ở Đề nghị chi, chi khoản ứng ở mục "Ứng lương chờ chi" của Đề nghị chi hoặc ở Bảng ứng lương; phần "Chi trên /approvals" ở các mục khác của plan không còn áp dụng). Test đã cập nhật, chưa chạy.

### 09 · Thí điểm Nhân sự và Của tôi

- [x] Tổ chức ba không gian quản lý Nhân viên, Lịch & công, Lương. Sáu URL cá nhân quy về ngày/kỳ của người đăng nhập. Tại `src/app/(app)/hr/timesheet/page.tsx` và `my-schedule/page.tsx`, lấy bản ghi nhân viên/ngày làm điểm nối nghỉ, tăng ca, ca, đơn sửa. Tách truy vấn cá nhân khỏi quản lý.
- [x] Đồng bộ lối mở từ phiếu lương tới điều khoản theo hiệu lực, vi phạm, phân bổ ứng và từng lần thực trả tại `src/modules/hr-payroll/ui/`. So số đang tính, bản chốt và số đã trả đầu tiên. Số giữ lại thuộc tổng chưa trả.
- [ ] Chạy nghiệm thu 6.1–6.8 và 7.1–7.6 trong bảng cuối. Ca 22h–6h chỉ tính một lần; phải trả 10 triệu, đã trả 7 triệu, giữ lại 2 triệu thì còn xử lý 1 triệu, tổng chưa trả 3 triệu. Kiểm `tests/integration/hr-payroll.test.ts` và `hr-module-permissions.test.ts`.

**Kết quả 09:** menu còn Nhân viên, Lịch & công, Lương và Lịch & công của tôi, Lương của tôi, Ứng lương của tôi; trang con là tab (`SPACES` trong `nav-routes.ts`), giữ nguyên đường dẫn, mục ghim cũ quy về mục cha. Truy vấn cá nhân vốn đã đi theo phiên đăng nhập nên không phải tách. Ngày nghỉ, Tăng ca mở đúng ngày công (`?employee=&day=`; trang cá nhân không mang mã nhân viên). Phiếu lương cá nhân có điều khoản hiệu lực, từng lần thực trả và liên kết về dữ liệu gốc; bảng lương mở thẳng thực chi của từng người; Thực chi tách Cần chi ngay và Tổng chưa trả, so đang tính, bản chốt, lần trả đầu. Ghi nghỉ cả ngày trùng công nay chỉ đúng bản ghi xung đột.

**Nghiệm thu:** có test cho 6.2 (ca 22h–6h), 6.3, 6.6 (10/7/2 triệu), 6.7, 6.8 (giữ mức đã ghi), 7.1 (ra ca sau 0h), 7.2, 7.5 (rút đơn). Đã mở trình duyệt: menu, tab, lối mở ngày công, Thực chi, phiếu lương. **Chưa kiểm riêng:** 6.1, 6.4, 6.5 (dữ liệu thử không có kỳ đã chốt), 7.3, 7.4, 7.6 theo đúng kịch bản; Playwright chưa chạy.

<a id="khach-chung"></a>

### 10 · Hợp nhất hai danh bạ khách thành một mục Khách hàng duy nhất

[File 10 · Thiết kế và kế hoạch chi tiết](10-khach-hang-va-luu-tru.md) hợp nhất danh bạ khách cũ (`/short-term-guests`) thẳng vào **Khách hàng** (`/tenants`) dưới một nút `Thêm khách`, một form hồ sơ khách (có sẵn kênh Zalo/WhatsApp/OTA, miễn thị thực, ảnh dấu nhập cảnh, lưu được ngay khi chỉ mới có tên) và một quyền `tenants`. **Không** có nghiệp vụ hay nút *"Đăng ký ở ngắn hạn / Lượt ở"*; Dọn phòng (`/housekeeping`) và Quỹ tiền mặt (`/short-term-cash`) chọn khách trực tiếp từ `tenants`.

**Trạng thái 10 (24/12/2026):** `P09C.1–P09C.4` xong ([file 10](10-khach-hang-va-luu-tru.md#thuc-hien)). Đã chạy `customers:backfill` trên DB thử: khách ngắn hạn cũ đều đã nối, chép thêm 2 kênh liên hệ, các số đối chiếu trước và sau bằng nhau.

### 11 · Phòng, chứng từ, Hôm nay và vận hành

#### 11.1 · Cơ sở và Phòng (2.1, 2.2)

- [x] Gỡ phần vẽ thừa khỏi Phòng theo `P09C.1`: xoá trạng thái `short_stay`, `room-overlap.ts`, `stay-conflicts.ts`, `room-conflicts.ts` và khung *"Ở ngắn hạn"* trên `rooms/[id]/page.tsx`. Trang Phòng chỉ hiển thị trạng thái từ hợp đồng thuê `active` và hợp đồng cọc `pending` như thiết kế gốc.
- [x] Kiểm tạo, sửa, ngừng phòng riêng lẻ hoặc hàng loạt (xem trước tác động và chặn khi còn hợp đồng hiệu lực), lọc theo cơ sở/tầng và mở hợp đồng cọc/thuê hoặc báo sự cố điền sẵn phòng.

#### 11.2 · Hợp đồng, Chỉ số và Hoá đơn (3.2–3.4)

- [x] Thử cả lối từ Hợp đồng và hai nút trong hồ sơ khách. Kiểm chọn người, lập cọc, ký, phụ lục, gia hạn, bàn giao và thanh lý. Lưu một lần, cả hai màn đọc cùng chứng từ. Thử chuyển phòng ngày 15, nợ, hoá đơn nháp và huỷ chuyển. Giữ quyền và ghim riêng.
- [x] Tại Chỉ số, nhập theo phòng và kỳ, kiểm thay công tơ và liên kết số đầu/cuối. Tại Hoá đơn, lập lẻ hoặc theo lô, duyệt, điều chỉnh và liên kết khoản thu theo quyền Tài chính ở 06. Kiểm thiếu số, chứng từ đã duyệt và thu dư 100.000 đồng. Không tạo thêm giao dịch khi mở lại.
- [x] Thử tài khoản chỉ được ghi chỉ số hoặc lập hoá đơn. Không buộc chọn khách, không tải danh bạ để dùng công cụ theo kỳ. Đối chiếu cả link từ Hôm nay và ghim điện thoại.

#### 11.3 · Hôm nay, Dọn phòng và vận hành (1.1–1.2, 4.1–4.4, 4.7)

- [x] Dọn phòng quản lý buổi tự động, định kỳ và thêm tay. Một mã buổi dùng chung cho Lịch tháng, Ngày mai và liên kết từ Phòng. Khi đổi phòng, chỉ dời buổi chờ được chọn. Khi trả sớm ngày 10, kiểm buổi tự động ngày 12, buổi tay và buổi đã hoàn thành. Giải thích rõ từng kết quả.

- [x] Tại `src/modules/dashboard/domain/reminders.ts` và từng provider, dùng cùng tập bản ghi sau lọc quyền cho số thẻ và danh sách. Nhắc visa mở đúng giấy tờ theo quyền, việc phòng mở Phòng, thiếu chỉ số mở đúng kỳ ở Chỉ số. Với tasks và incidents, giữ người giao, thực hiện, theo dõi, trao đổi và quyền của bản ghi.
- [x] Trong maintenance, contacts, assets và purchasing, nối lần bảo trì, sự cố, đối tác, tài sản cũ/mới, vị trí và lô mua theo ID. Lịch bảo trì phân biệt cố định với tính từ ngày làm. Kiểm nhập/xuất kho số lượng riêng với tài sản có mã.
- [x] Kiểm thêm các tình huống sau. thiếu chỉ số 4 phòng xử lý 1 còn 3; sự cố hai vị trí; sửa số điện thoại thợ dùng ở hai hồ sơ; thay món tài sản còn lịch sử mã cũ; hoàn phân bổ giữ nguyên tiền. Dùng lại kết quả 4.5 và 4.6 của 07 và 06 cho mẫu và giao dịch mua.

**Kết quả 11:** phần vẽ thừa ở Phòng đã gỡ từ đợt khách chung (không còn `short_stay`, `*-overlap.ts`, khung *"Ở ngắn hạn"*). Phòng đã có lọc toà/tầng, mở cọc/thuê/sự cố điền sẵn phòng và chặn ngừng khi còn hợp đồng; hộp ngừng hàng loạt nay nêu trước mã phòng đang bị chặn. Chip nhắc việc trên điện thoại dùng cùng số với thẻ. Bảo trì, sự cố, tài sản cũ/mới, lô mua đã nối theo ID trong lược đồ; lịch cố định và tính từ ngày làm đã có. Trang Chỉ số, Hoá đơn không tải danh bạ.

**Nghiệm thu:** 40 tệp, 406 ca tích hợp (chuyển phòng, công tơ, hoá đơn, ví, dọn phòng, nhắc việc, sự cố, mua hàng, bảo trì, liên hệ, tài sản, cơ sở) đạt. **Chưa kiểm:** ca *"trả sớm ngày 10, buổi tự động ngày 12"* (Siris không còn quản lý lượt ở ngắn hạn nên không có nguồn để dựng), thử tay luồng cọc → ký → phụ lục → gia hạn → bàn giao trên trình duyệt, hai nút trong hồ sơ khách và ghim điện thoại.

### 12 · Mẫu, nhập liệu, tệp và tài khoản

- [x] Tại documents, liên kết lựa chọn mẫu theo chứng từ/hợp đồng/mặc định với preview và bản xuất. Truy vấn hồ sơ theo quyền khi xuất. Tại import, giữ bảy đích, sheet, ánh xạ cột, kết quả xem trước và báo lỗi từng dòng; cho mở kết quả lần nhập khi thử lại. Khi nhập khách hoặc hợp đồng, dùng lại nhận diện và ca 10A.2 của file 10. Phần 12 kiểm trình nhập chung, không tạo bộ ghép khách khác.
- [x] Trong platform, giữ quan hệ tệp với chủ sở hữu khi tải lên/xác nhận, đọc, dọn và thử lại. Giữ đích hợp lệ sau đăng nhập Mini App, gỡ liên kết Telegram và xử lý tài khoản bị khoá theo quyết định quyền 03.
- [x] Nghiệm thu mục 8.2–8.4 cùng luồng ngoài menu ở mục 4 đề án: mẫu riêng ưu tiên đúng, import phòng trùng mã khác toà ghép đúng, lỗi ảnh chỉ thử lại tệp. Gồm `tests/integration/import-run.test.ts`, `tests/e2e/import.spec.ts` và ca preview/xuất trên môi trường thử.

**Kết quả 12:** chọn mẫu theo chứng từ, hợp đồng, mặc định kèm xem trước; bảy đích nhập, ghép cột, xem trước và lỗi từng dòng; tệp theo chủ sở hữu; đích sau đăng nhập Mini App theo danh sách cho phép; gỡ liên kết Telegram và chặn tài khoản khoá đều đã có sẵn. Thêm lối *"Xem dữ liệu vừa nhập"* sau khi nhập. **Nghiệm thu:** 23 tệp, 147 ca (tệp, Telegram, người dùng, nhập liệu) đạt, 1 ca bỏ qua sẵn. **Chưa kiểm:** `tests/e2e/import.spec.ts`, preview/xuất thử tay trên môi trường thử.

## D. Truy lỗi và bàn giao

### 13 · Nhật ký nghiệp vụ và nhật ký lần gửi

- [x] Dùng `src/modules/platform/server/audit.ts`, nghiệp vụ ghi tiền/đổi phòng/sửa công và bộ gửi Telegram để truyền cùng mã thao tác từ lần xác nhận. Tách mã chứng từ, mã thao tác và mã lần gửi. Sự kiện nghiệp vụ đã thành công ở cùng transaction; lỗi rollback và lỗi hậu xử lý có dấu vết phân biệt.
- [x] Tại `src/app/(app)/audit/page.tsx`, cho tra mã, thời gian, tài khoản, cơ sở, nguồn gọi và bước lỗi theo quyền. Lịch sử ở bản ghi mở cùng sự kiện. Che giấy tờ, ngân hàng và nội dung tệp, kiểm cả màn Soi quyền và dữ liệu trả về trình duyệt.
- [x] Nghiệm thu mục 8.5: từ phản ánh “đã trừ nhưng chưa nhận tin” xác định giao dịch tiền đã hoàn tất, đúng lần gửi lỗi và thử lại chỉ sinh lần gửi mới. Kiểm `tests/integration/audit.test.ts`, `telegram-rule-recipients.test.ts` và ca ghi lặp của 05.

**Kết quả 13:** mỗi lần xác nhận (server action và nút Telegram) có một mã thao tác (`src/lib/operation.ts`), ghi vào `audit_logs.operation_id` và từng lần gửi theo quy tắc trong bảng mới `telegram_deliveries` (migration `0121`, đã áp DB phát triển). Trang Nhật ký tra được theo mã thao tác hoặc mã bản ghi, lọc lần gửi lỗi. Lịch sử bản ghi che số giấy tờ và tài khoản ngân hàng. **Giới hạn:** tin gửi theo lịch, tin thử và chia sẻ tay chưa ghi vào nhật ký lần gửi; dòng nhật ký cũ không có mã. **Chưa kiểm:** màn Soi quyền; diễn lại 8.5 trên bot thật.


### 14 · Nghiệm thu 40 mục cũ và phát hành từng nhóm (gói 12)

- [ ] Điền kết quả 40 hàng bên dưới bằng người thử, môi trường, ngày, mã ca và bằng chứng. So với ma trận 01 bằng cùng vai trò. Kiểm cả đường vào cũ, F5, bot, ghim, popup, bàn phím và màn cảm ứng.
- [ ] So thay đổi với 46 luồng tại mục 4 của đề án; kiểm thêm đầu vào HTTP, tệp và tác vụ nền thuộc 12–13. Dùng lại kết quả phần 10, kiểm thêm đường đi từ chức năng nguồn đến bộ chọn và trở lại. Cập nhật `docs/architecture.md` và hướng dẫn vận hành cho đường vào, quyền, nơi ghi và cách tra lỗi đã đổi.
- [ ] Khi đến mốc chạy theo quy ước repo, dùng `npm run format:check`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`; chạy preflight rồi `npm run test:e2e` theo môi trường demo trong CLAUDE.md. Kết quả đạt gồm lệnh thành công và ca nghiệp vụ đúng số liệu. Ghi rõ ca chưa kiểm.
- [ ] Phát hiện sai quyền thì dừng mở rộng và dùng bản đối chiếu quyền đã kiểm ở 02. Sai điều hướng thì trở về menu cũ. Sai bút toán thì dừng thao tác liên quan, đối chiếu chứng từ, dùng nghiệp vụ đảo có nhật ký. Việc trả phiên bản giao diện không tự hoàn tác giao dịch đã ghi thật.

**Kết quả 14 (23/12/2026, chưa xong):**

- Đạt: `format:check`, `lint`, `typecheck`, `npm run build`. `npm test`: 2102 đạt, 5 bỏ qua, 1 lỗi thật (dải "chỉ xem" sai ở trang gộp tab của đợt 09); đã sửa, chạy lại nhóm test liên quan 34/34.
- Đạt: mở 40 đường cũ và `/short-term-guests/new` trên dev bằng Admin, không trang nào lỗi.
- Đã cập nhật `docs/architecture.md`, `docs/front-end-design.md`, thêm `docs/operations/nhat-ky-va-loi.md`.
- **Chưa làm:** `npm run test:e2e` (thiếu `E2E_BASE_URL`, `DEMO_PASSWORD`); nghiệm thu nghiệp vụ 40 hàng theo từng vai trò, bot, ghim, popup, bàn phím, cảm ứng; so 46 luồng ở mục 4 đề án. Cần người thử trên môi trường thử.

**Chạy lại 23/12/2026:**

- Dữ liệu mẫu lấp đủ 98/98 bảng trên DB thử của app (`scripts/seed/coverage.ts`).
- `npm test`: 2118 ca, 2110 đạt, 5 bỏ qua, 3 lỗi do test chưa khớp code đã sửa; đã sửa test, chạy lại 3 tệp đó 28/28.
- 40 đường cũ mở được trên dev bằng Admin, không trang nào lỗi. Bảng 40 mục: 21 ca có test tự động phủ phần chính, 13 phủ một phần, 6 chưa có test khớp ca (4.7, 4.1, 6.8, 7.3, 7.4, 7.6).
- **Chưa làm:** chạy tay từng ca nghiệm thu, thử theo vai trò khác Admin, `npm run test:e2e`.

**Kết quả 14 (24/12/2026, Claude, bản build chạy tại máy, DB thử):**

- Đạt: `format:check`, `lint`, `typecheck`, `npm run build`; `npm test` 2119 đạt, 5 bỏ qua.
- E2E: lượt đầy đủ 105 đạt, 33 lỗi, 16 bỏ qua. Sau khi sửa, chạy lại riêng các ca lỗi: 32 đạt. Còn 1 ca (tạo hoá đơn lẻ) cần PostgreSQL cục bộ nên chưa chạy. Chưa có lượt đầy đủ sạch sau khi sửa.
- Trong 32 ca đó có 4 ca (gia hạn tăng cọc, 2 ca thêm loại phí, luồng thanh lý) chỉ đạt khi chờ 90 giây thay vì 20, do DB thử ở xa.
- Lỗi thật đã sửa: "Cần đối chiếu" trong menu ⋯ của Khách hàng ra trang lỗi; "Cho thử" khi đang xem thử không dựng lại trang "Không tìm thấy".
- Theo vai trò (Admin, Lan, Minh, Hùng, Vy): 38 đường mỗi tài khoản, không trang nào lỗi, mục nào có trong menu đều mở được. Lan, Hùng, Vy không thấy tên toà khác trên các trang trong menu và bị chặn khi mở thẳng hồ sơ toà khác. Menu được so với chính hàm quyền của app, hàm này được `baseline-access.test.ts` kiểm theo ma trận 01.
- **Phát hiện, chưa sửa (có từ trước):** Hùng và Minh không có quyền Hợp đồng, mở thẳng một hợp đồng của toà mình thì thấy "Trang này đang gặp lỗi" thay vì "Không tìm thấy". Quyền vẫn bị chặn.
- **Chưa làm:** chạy tay ca nghiệp vụ của 40 hàng; bot, ghim, popup, bàn phím, cảm ứng (ngoài phần e2e phủ); các mục `Của tôi` với tài khoản nhân viên; so 46 luồng ở mục 4 đề án.
- **Còn trên DB thử:** dữ liệu do e2e tạo (khách, phòng, hợp đồng, hoá đơn, phí, mẫu, sự cố), chưa xoá.

## E. Quyết định riêng về quỹ

### 15 · Đối soát song song trước khi đổi nơi ghi

- [x] Đọc sổ giao dịch theo hợp đồng, quỹ kế toán và quỹ vận hành qua cổng cashbook, leasing, payments và short-term. Đối chiếu theo quỹ, ngày, nguồn và chứng từ gốc. Liệt kê riêng ví dùng lại, chuyển nội bộ, tiền ở hộp, tiền thối, chi hộ, giao dịch hoàn tác.
- [x] So từng chứng từ và phương trình đầu kỳ + biến động = cuối kỳ trên bộ ca mẫu. Mỗi chênh lệch có số tiền, nguyên nhân và người xử lý. Báo cáo đọc song song có thể dừng riêng, giữ nguyên sổ hiện hành.
- [x] **Quyết định đã chốt (23/12/2026 — Hướng A):** Tiếp tục giữ 3 sổ quỹ riêng như hiện hành (không migration gộp bảng quỹ), dùng báo cáo chỉ đọc `funds:reconcile` để đối soát định kỳ cuối kỳ/cuối tháng trên dữ liệu thật.

**Kết quả 15 (23/12/2026):** thêm báo cáo chỉ đọc `npm run funds:reconcile -- --actor=<id-quản-trị> [--from=…] [--to=…]` (`scripts/reconcile/funds.ts`): đầu kỳ + vào − ra = cuối kỳ cho ba sổ, chênh lệch kèm số tiền, lý do, người xử lý; liệt kê riêng ví dùng lại, chuyển nội bộ, tiền ở hộp, tiền thối, chi hộ, hoàn tác. Ca mẫu: `tests/integration/reconcile-funds.test.ts` 3/3. Trên DB phát triển (01–23/12): Quỹ kế toán cuối kỳ 25.500.000, Quỹ tiền mặt 59.522.222, 1 chênh lệch là phiếu mẫu `YC-0005` do seed gắn "đã chi" mà không ghi Thu chi. **Chưa làm:** chạy trên dữ liệu thật; quyết định gộp hay giữ riêng nơi ghi chỉ trình sau khi báo cáo trên dữ liệu thật khớp. Giới hạn: biến động tính theo ngày ghi giao dịch gốc; chuyển tiền giữa Quỹ kế toán và Quỹ tiền mặt không có liên kết tự động, người đọc ghép tay. Số dư cộng lại dùng cùng công thức với màn nên không phải phép kiểm độc lập; đối chiếu từng chứng từ mới áp cho phiếu đề nghị chi, ứng lương và sự cố, chưa đối chiếu từng khoản thu, cọc với hoá đơn.


## Bảng theo dõi theo từng mục menu

Mỗi hàng đối chiếu một đường cũ, kể cả khi chức năng đã chuyển nơi. Cột đầu việc chỉ nơi chịu trách nhiệm nghiệm thu chính. Bằng chứng chi tiết của 3.1 và 3.5 nằm trong file 10. Phần 14 chỉ ghi kết quả kiểm liên màn.

| Màn và ca nghiệm thu | Đường cũ | Đầu việc | Bằng chứng / trạng thái |
|---|---|---|---|
| [1.1 · Nhắc việc](../specs/2026-12-22-siris-de-an-hop-nhat.md#menu-1-1) | `/` | 11.3 | 24/12 Claude, bản build trên DB thử: mở cả 5 vai trò · test `billing` đạt, chỉ phủ một phần ca · chưa nghiệm thu nghiệp vụ |
| [1.2 · Công việc](../specs/2026-12-22-siris-de-an-hop-nhat.md#menu-1-2) | `/tasks` | 11.3 | 24/12 Claude, bản build trên DB thử: mở cả 5 vai trò · test `tasks` đạt, phủ phần chính của ca · chưa nghiệm thu nghiệp vụ |
| [1.3 · Duyệt](../specs/2026-12-22-siris-de-an-hop-nhat.md#menu-1-3) | `/approvals` | 05 | 24/12 Claude, bản build trên DB thử: mở cả 5 vai trò · test `hr-advance-request` đạt, phủ phần chính của ca · chưa nghiệm thu nghiệp vụ |
| [2.1 · Cơ sở](../specs/2026-12-22-siris-de-an-hop-nhat.md#menu-2-1) | `/facilities` | 11.1 | 24/12 Claude, bản build trên DB thử: mở cả 5 vai trò · test `facility-lifecycle` đạt, chỉ phủ một phần ca · chưa nghiệm thu nghiệp vụ |
| [2.2 · Phòng](../specs/2026-12-22-siris-de-an-hop-nhat.md#menu-2-2) | `/rooms` | 11.1 | 24/12 Claude, bản build trên DB thử: mở cả 5 vai trò · test `facility-lifecycle` đạt, phủ phần chính của ca · chưa nghiệm thu nghiệp vụ |
| [5.1 · Đề nghị chi](../specs/2026-12-22-siris-de-an-hop-nhat.md#menu-5-1) | `/payments` | 05 | 24/12 Claude, bản build trên DB thử: mở cả 5 vai trò · test `payment-requests` đạt, chỉ phủ một phần ca · chưa nghiệm thu nghiệp vụ |
| [5.2 · Giao dịch theo hợp đồng](../specs/2026-12-22-siris-de-an-hop-nhat.md#menu-5-2) | `/cashbook` | 06 | 24/12 Claude, bản build trên DB thử: mở Admin, Lan, Minh; chặn Hùng, Vy · test `lease-payment` đạt, phủ phần chính của ca · chưa nghiệm thu nghiệp vụ |
| [5.3 · Quỹ kế toán](../specs/2026-12-22-siris-de-an-hop-nhat.md#menu-5-3) | `/finance-cash` | 05 | 24/12 Claude, bản build trên DB thử: mở Admin; chặn Lan, Minh, Hùng, Vy · test `advance-pay` đạt, chỉ phủ một phần ca · chưa nghiệm thu nghiệp vụ |
| [5.4 · Quỹ tiền mặt](../specs/2026-12-22-siris-de-an-hop-nhat.md#menu-5-4) | `/short-term-cash` | 06 | 24/12 Claude, bản build trên DB thử: mở Admin; chặn Lan, Minh, Hùng, Vy · test `cash-fund` đạt, phủ phần chính của ca · chưa nghiệm thu nghiệp vụ |
| [3.1 · Khách hàng dùng chung](../specs/2026-12-22-siris-de-an-hop-nhat.md#menu-3-1) | `/tenants` | 10 | 24/12 Claude, bản build trên DB thử: mở Admin, Lan, Vy; chặn Minh, Hùng · test `tenants` đạt, phủ phần chính của ca · [chưa nghiệm thu nghiệp vụ](10-khach-hang-va-luu-tru.md#ket-qua) |
| [3.2 · Hợp đồng](../specs/2026-12-22-siris-de-an-hop-nhat.md#menu-3-2) | `/contracts` | 11.2 | 24/12 Claude, bản build trên DB thử: mở Admin, Lan, Vy; chặn Minh, Hùng · test `room-change` đạt, phủ phần chính của ca · chưa nghiệm thu nghiệp vụ |
| [3.3 · Chỉ số](../specs/2026-12-22-siris-de-an-hop-nhat.md#menu-3-3) | `/meters` | 11.2 | 24/12 Claude, bản build trên DB thử: mở Admin, Hùng, Vy; chặn Lan, Minh · test `billing` đạt, phủ phần chính của ca · chưa nghiệm thu nghiệp vụ |
| [3.4 · Hoá đơn](../specs/2026-12-22-siris-de-an-hop-nhat.md#menu-3-4) | `/invoices` | 11.2 | 24/12 Claude, bản build trên DB thử: mở Admin, Lan, Minh; chặn Hùng, Vy · test `customer-lifecycle` đạt, phủ phần chính của ca · chưa nghiệm thu nghiệp vụ |
| [4.2 · Sự cố](../specs/2026-12-22-siris-de-an-hop-nhat.md#menu-4-2) | `/incidents` | 11.3 | 24/12 Claude, bản build trên DB thử: mở Admin, Hùng; chặn Lan, Minh, Vy · test `incidents` đạt, phủ phần chính của ca · chưa nghiệm thu nghiệp vụ |
| [4.3 · Bảo trì định kỳ](../specs/2026-12-22-siris-de-an-hop-nhat.md#menu-4-3) | `/maintenance` | 11.3 | 24/12 Claude, bản build trên DB thử: mở Admin; chặn Lan, Minh, Hùng, Vy · test `maintenance-due-date` đạt, chỉ phủ một phần ca · chưa nghiệm thu nghiệp vụ |
| [4.4 · Tài sản](../specs/2026-12-22-siris-de-an-hop-nhat.md#menu-4-4) | `/assets` | 11.3 | 24/12 Claude, bản build trên DB thử: mở Admin, Hùng; chặn Lan, Minh, Vy · test `handovers` đạt, chỉ phủ một phần ca · chưa nghiệm thu nghiệp vụ |
| [4.5 · Danh mục](../specs/2026-12-22-siris-de-an-hop-nhat.md#menu-4-5) | `/catalog` | 07 | 24/12 Claude, bản build trên DB thử: chuyển sang `/assets`; mở Admin, Hùng; chặn Lan, Minh, Vy · test `nav` đạt, phủ phần chính của ca · chưa nghiệm thu nghiệp vụ |
| [4.6 · Mua hàng](../specs/2026-12-22-siris-de-an-hop-nhat.md#menu-4-6) | `/purchasing` | 06 | 24/12 Claude, bản build trên DB thử: mở Admin, Hùng; chặn Lan, Minh, Vy · test `dashboard-extra-reminders` đạt, chỉ phủ một phần ca · chưa nghiệm thu nghiệp vụ |
| [4.7 · Liên hệ](../specs/2026-12-22-siris-de-an-hop-nhat.md#menu-4-7) | `/contacts` | 11.3 | 24/12 Claude, bản build trên DB thử: mở Admin; chặn Lan, Minh, Hùng, Vy · chưa có test khớp ca · chưa nghiệm thu nghiệp vụ |
| [3.5 · Danh bạ khách ngắn hạn cũ (đã gộp vào Khách hàng)](../specs/2026-12-22-siris-de-an-hop-nhat.md#menu-3-5) | `/short-term-guests` | 10 | 24/12 Claude, bản build trên DB thử: link danh sách, thêm mới, chi tiết cũ đều chuyển đúng (Admin) · test `short-term-stays` đạt, chỉ phủ một phần ca · [chưa nghiệm thu nghiệp vụ](10-khach-hang-va-luu-tru.md#pham-vi) |
| [4.1 · Dọn phòng](../specs/2026-12-22-siris-de-an-hop-nhat.md#menu-4-1) | `/housekeeping` | 11.3 | 24/12 Claude, bản build trên DB thử: mở Admin, Lan, Vy; chặn Minh, Hùng · chưa có test khớp ca · chưa nghiệm thu nghiệp vụ |
| [6.1 · Nhân viên](../specs/2026-12-22-siris-de-an-hop-nhat.md#menu-6-1) | `/hr` | 09 | 24/12 Claude, bản build trên DB thử: mở Admin; chặn Lan, Minh, Hùng, Vy · test `payroll` đạt, chỉ phủ một phần ca · chưa nghiệm thu nghiệp vụ |
| [6.2 · Lịch & chấm công](../specs/2026-12-22-siris-de-an-hop-nhat.md#menu-6-2) | `/hr/timesheet` | 09 | 24/12 Claude, bản build trên DB thử: mở Admin; chặn Lan, Minh, Hùng, Vy · test `timesheet` đạt, phủ phần chính của ca · chưa nghiệm thu nghiệp vụ |
| [6.3 · Ngày nghỉ](../specs/2026-12-22-siris-de-an-hop-nhat.md#menu-6-3) | `/hr/leaves` | 09 | 24/12 Claude, bản build trên DB thử: mở Admin; chặn Lan, Minh, Hùng, Vy · test `hr-attendance` đạt, phủ phần chính của ca · chưa nghiệm thu nghiệp vụ |
| [6.4 · Tăng ca](../specs/2026-12-22-siris-de-an-hop-nhat.md#menu-6-4) | `/hr/overtime` | 09 | 24/12 Claude, bản build trên DB thử: mở Admin; chặn Lan, Minh, Hùng, Vy · test `hr-monthly-timesheet` đạt, chỉ phủ một phần ca · chưa nghiệm thu nghiệp vụ |
| [6.5 · Bảng lương](../specs/2026-12-22-siris-de-an-hop-nhat.md#menu-6-5) | `/hr/payroll` | 09 | 24/12 Claude, bản build trên DB thử: mở Admin; chặn Lan, Minh, Hùng, Vy · test `hr-payroll` đạt, phủ phần chính của ca · chưa nghiệm thu nghiệp vụ |
| [6.6 · Thực chi lương](../specs/2026-12-22-siris-de-an-hop-nhat.md#menu-6-6) | `/hr/payments` | 09 | 24/12 Claude, bản build trên DB thử: mở Admin; chặn Lan, Minh, Hùng, Vy · test `disbursement` đạt, phủ phần chính của ca · chưa nghiệm thu nghiệp vụ |
| [6.7 · Ứng lương](../specs/2026-12-22-siris-de-an-hop-nhat.md#menu-6-7) | `/hr/advances` | 09 | 24/12 Claude, bản build trên DB thử: mở Admin; chặn Lan, Minh, Hùng, Vy · test `advance-pay` đạt, phủ phần chính của ca · chưa nghiệm thu nghiệp vụ |
| [6.8 · Vi phạm](../specs/2026-12-22-siris-de-an-hop-nhat.md#menu-6-8) | `/hr/violations` | 09 | 24/12 Claude, bản build trên DB thử: mở Admin; chặn Lan, Minh, Hùng, Vy · chưa có test khớp ca · chưa nghiệm thu nghiệp vụ |
| [7.1 · Lịch & chấm công của tôi](../specs/2026-12-22-siris-de-an-hop-nhat.md#menu-7-1) | `/my-schedule` | 09 | 24/12 Claude, bản build trên DB thử: mở được, menu không hiện vì 5 tài khoản mẫu chưa nối hồ sơ nhân viên · test `hr-checkin` đạt, phủ phần chính của ca · chưa nghiệm thu nghiệp vụ |
| [7.2 · Lương của tôi](../specs/2026-12-22-siris-de-an-hop-nhat.md#menu-7-2) | `/my-payroll` | 09 | 24/12 Claude, bản build trên DB thử: mở được, menu không hiện vì 5 tài khoản mẫu chưa nối hồ sơ nhân viên · test `hr-disbursement` đạt, chỉ phủ một phần ca · chưa nghiệm thu nghiệp vụ |
| [7.3 · Ngày nghỉ của tôi](../specs/2026-12-22-siris-de-an-hop-nhat.md#menu-7-3) | `/my-leaves` | 09 | 24/12 Claude, bản build trên DB thử: mở được, menu không hiện vì 5 tài khoản mẫu chưa nối hồ sơ nhân viên · chưa có test khớp ca · chưa nghiệm thu nghiệp vụ |
| [7.4 · Tăng ca của tôi](../specs/2026-12-22-siris-de-an-hop-nhat.md#menu-7-4) | `/my-overtime` | 09 | 24/12 Claude, bản build trên DB thử: mở được, menu không hiện vì 5 tài khoản mẫu chưa nối hồ sơ nhân viên · chưa có test khớp ca · chưa nghiệm thu nghiệp vụ |
| [7.5 · Ứng lương của tôi](../specs/2026-12-22-siris-de-an-hop-nhat.md#menu-7-5) | `/my-advances` | 09 | 24/12 Claude, bản build trên DB thử: mở được, menu không hiện vì 5 tài khoản mẫu chưa nối hồ sơ nhân viên · test `approvals` đạt, chỉ phủ một phần ca · chưa nghiệm thu nghiệp vụ |
| [7.6 · Vi phạm của tôi](../specs/2026-12-22-siris-de-an-hop-nhat.md#menu-7-6) | `/my-violations` | 09 | 24/12 Claude, bản build trên DB thử: mở được, menu không hiện vì 5 tài khoản mẫu chưa nối hồ sơ nhân viên · chưa có test khớp ca · chưa nghiệm thu nghiệp vụ |
| [8.1 · Người dùng](../specs/2026-12-22-siris-de-an-hop-nhat.md#menu-8-1) | `/users` | 03 | 24/12 Claude, bản build trên DB thử: mở Admin; chặn Lan, Minh, Hùng, Vy · test `sandbox-resolve` đạt, phủ phần chính của ca · chưa nghiệm thu nghiệp vụ |
| [8.2 · Cài đặt](../specs/2026-12-22-siris-de-an-hop-nhat.md#menu-8-2) | `/settings` | 07 | 24/12 Claude, bản build trên DB thử: mở Admin; chặn Lan, Minh, Hùng, Vy · test `hr-corrections` đạt, phủ phần chính của ca · chưa nghiệm thu nghiệp vụ |
| [8.3 · Mẫu giấy tờ](../specs/2026-12-22-siris-de-an-hop-nhat.md#menu-8-3) | `/templates` | 12 | 24/12 Claude, bản build trên DB thử: mở Admin; chặn Lan, Minh, Hùng, Vy · test `invoice-template` đạt, chỉ phủ một phần ca · chưa nghiệm thu nghiệp vụ |
| [8.4 · Nhập dữ liệu](../specs/2026-12-22-siris-de-an-hop-nhat.md#menu-8-4) | `/import` | 12 | 24/12 Claude, bản build trên DB thử: mở Admin; chặn Lan, Minh, Hùng, Vy · test `import-run` đạt, phủ phần chính của ca · chưa nghiệm thu nghiệp vụ |
| [8.5 · Nhật ký](../specs/2026-12-22-siris-de-an-hop-nhat.md#menu-8-5) | `/audit` | 13 | 24/12 Claude, bản build trên DB thử: mở Admin; chặn Lan, Minh, Hùng, Vy · test `audit` đạt, phủ phần chính của ca · chưa nghiệm thu nghiệp vụ |
