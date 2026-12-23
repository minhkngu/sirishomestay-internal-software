# Kế hoạch thực hiện đề án Siris PMS

> Khi triển khai theo từng đầu việc, dùng quy trình `superpowers:executing-plans` hoặc `superpowers:subagent-driven-development`. Đánh dấu ô hoàn tất sau khi có bằng chứng của bước tương ứng.

**Mục tiêu.** Dùng một mã khách cho hợp đồng dài hạn và lượt ở ngắn hạn. Đưa 40 mục hiện hành vào tám nhóm menu, sửa các luồng nhập trùng và cho phép lần từ màn hình, quyết định quyền hoặc số tiền về đúng hồ sơ nguồn.

**Kiến trúc.** Dùng các module đang sở hữu nghiệp vụ trong modular monolith. Nhiều góc xem cùng đọc một bản ghi. Mọi thao tác ghi đi qua service hiện hữu của phân hệ, kiểm quyền và trạng thái trong lần ghi. Tầng cao điều phối giao dịch nhiều module. Lark là chuẩn hành vi cho góc xem, duyệt, công việc và quyền.

**Công nghệ.** Next.js 16 App Router, React 19, TypeScript, Drizzle/PostgreSQL, Vitest/PGlite và Playwright.

**Nguồn đặc tả.** [Đề án Siris PMS hợp nhất, gồm 40 đặc tả màn hình, 46 luồng và hồ sơ kỹ thuật của 12 gói](../specs/2026-12-22-siris-de-an-hop-nhat.md). Trạng thái kế hoạch: chưa triển khai. Khi nội dung lịch sử trong phụ lục khác mục 5 hoặc 7 của đề án, dùng quyết định ở mục 5 và 7.

## Quy ước thực hiện

- Đọc `CLAUDE.md`, `docs/architecture.md` và hướng dẫn tương ứng trong `node_modules/next/dist/docs/` trước khi sửa mã. Giữ tiếng Việt, popup có URL, quyền trên máy chủ và luật tầng module.
- Mỗi đầu việc dưới đây gồm một thay đổi có thể nghiệm thu riêng. Dùng ca nêu trong đầu việc và ca của từng màn ở bảng cuối để cập nhật test khi thực hiện. Chạy kiểm định theo quy ước repo khi chuẩn bị PR hoặc khi được yêu cầu. Dùng PGlite hoặc môi trường demo cô lập cho ca ghi.
- Trước khi sửa một chức năng, đánh dấu từng tiêu chí của màn là **đã đạt / thiếu / cần quyết định** bằng mã nguồn và bằng chứng kiểm tra. Tái sử dụng hành vi đã đạt. Mỗi lần bàn giao ghi đầu việc, thay đổi thực tế, ca đã kiểm, kết quả và vấn đề còn mở ngay tại kế hoạch.
- Ba quyết định nghiệp vụ mở chỉ chặn bước phụ thuộc. Khi chưa chốt phòng trống, hiển thị “Cần kiểm tra”; khi chưa chốt quyền cơ sở tương lai, bảo toàn phạm vi hiện có; khi chưa chốt chi hỗn hợp, duy trì khả năng đọc và xử lý chứng từ cũ.

## Năm trường hợp cần rà riêng

| Trường hợp | Kết quả bắt buộc | Đầu việc |
|---|---|---|
| Nhân viên từng bị rút quyền, người chỉ quản lý mẫu, toà ngừng hoạt động | Quyền hiệu lực không tăng hoặc giảm ngoài quyết định đã duyệt | 01–04 |
| Hai kế toán cùng chi hoặc bấm lại sau khi mất mạng | Chỉ một lần đổi trạng thái và một khoản ghi quỹ | 05, 13 |
| Ghim đích con, mở bot hoặc F5 tại popup | Đúng hồ sơ và phạm vi, quay về đúng bộ lọc | 08, 14 |
| Hai loại lưu trú giao ngày hoặc dữ liệu người xem chỉ bao phủ một phần | Trạng thái phòng có ngày và căn cứ; thiếu căn cứ thì yêu cầu kiểm tra | 10B |
| Ca qua đêm, sửa công sau chốt hoặc đã thực chi | Phân biệt ngày làm, phiên bản chốt và khoản thực trả | 09 |

## Thứ tự bàn giao

| Đợt | Đầu việc | Phụ thuộc và kết quả có thể dùng |
|---|---|---|
| A · Chốt hiện trạng | 01 | Có bộ tình huống chuẩn và danh sách ngoại lệ để so trước/sau. |
| B · Quyền và tiền | 02–07 | 02 → 03 → 04. Sau 03 triển khai 05–06; 07 cần kết quả 02–04. Bàn giao được trên menu hiện tại. |
| C · Điều hướng và các màn nghiệp vụ | 08–12 | 08 sau 04 và 07. Thí điểm 09 trước, tiếp đến 10A → 10B và 11. 12 dùng các đích liên kết đã thống nhất ở 05–11. |
| D · Truy lỗi và nghiệm thu | 13–14 | Chốt mã truy vết ở 13 cùng lúc thiết kế 05; hoàn thiện tra cứu sau khi có luồng thật. 14 sau 01–13. |
| E · Đối soát quỹ | 15 | Chạy báo cáo đọc song song trên các nguồn đã xác định. Quyết định chuyển nơi ghi là một mốc phê duyệt riêng. |

## A. Chốt hiện trạng

### 01 · Bộ ca chuẩn trước thay đổi

- [x] **Menu và quyền theo hồ sơ (đã có mốc).** `tests/integration/baseline-access.test.ts` dựng 12 hồ sơ thử (quản trị, lễ tân một toà, buồng phòng, kế toán chỉ chi, người duyệt, người chỉ xem, chỉ quản lý mẫu, nhân viên đã liên kết, không gắn cơ sở, từng bị rút quyền, quản lý hai toà mở, quản lý đủ mọi toà) trong DB cô lập và đọc quyền bằng chính `loadAccessContext`. Kết quả ghi ở [mốc quyền hiện trạng](2026-12-22-thuc-hien-de-an-siris-ma-tran-hien-trang.md): menu 40 mục × 12 hồ sơ và 10 thao tác × 5 phạm vi bản ghi (Thảo Điền, Bình Thạnh, toà đã đóng, khoản Chung, mất cơ sở). Quy tắc lọc menu được tách thành `navHrefsFor` trong `nav.ts` để thanh bên và bộ kiểm dùng chung.
- [ ] **Chưa có trong mốc:** nút ghi cụ thể trên từng trang, dữ liệu bị che theo trang và kết quả thao tác thật trên bản demo. Làm ở đầu việc tương ứng (04, 08) bằng cách mở rộng bộ hồ sơ này, vì các nút nằm trong từng component.
- [x] **Đối chiếu `access.ts`, `users.ts`, `load-context.ts`.** Quyền hiệu lực chỉ lấy từ `user_permissions`; vai trò (`roles`) chỉ là mẫu khi gán, nên người bị rút quyền riêng không lấy lại quyền của vai trò. Chi tiết ở mục phát hiện bên dưới.
- [ ] **Số lần chọn lại, chuyển màn, thời gian truy chứng từ** và **ba quyết định nghiệp vụ mở** cần người vận hành thật; không đo được bằng mã nguồn. Đang chờ người dùng chốt ba quyết định (xem phát hiện 3–5).
- [x] **Bàn giao một phần:** có mốc so sánh cho quyền và menu, dựng lại được trong môi trường cô lập (PGlite). Chưa có mốc cho công, đường dẫn từng nút và thao tác trên điện thoại.

**Phát hiện từ mốc (đợt A):**

1. Quản trị thấy 34/40 mục: sáu trang "Của tôi" chỉ hiện khi tài khoản có hồ sơ nhân sự liên kết.
2. Menu lọc theo quyền, không theo toà: hồ sơ "Không gắn cơ sở" vẫn thấy 9 mục nhưng mọi thao tác trên toà đều bị chặn.
3. "Tất cả cơ sở" tính bằng số toà gán ≥ số toà trong hệ thống, kể cả toà đã đóng. Vì vậy "Quản lý hai toà mở" không thấy khoản Chung, còn "Quản lý đủ mọi toà" (được gán cả toà đã đóng) thì thấy. Cần quyết định (ngoại lệ 2 của kế hoạch): có tính toà đã đóng hay không, và toà mở sau này có tự vào phạm vi không.
4. Chỉ quản trị thao tác được hồ sơ "mất cơ sở"; người quản lý đủ mọi toà vẫn không.
5. Vai trò chỉ là mẫu lúc gán: sửa vai trò không đổi quyền của người đã gán, và người bị rút quyền không tự lấy lại. Đầu việc 02 phải giữ đúng hành vi này khi chuyển sang nhiều vai trò sống.

### 02 · Danh mục, schema và chuyển quyền (gói kỹ thuật 1–2)

- [x] Trong `src/domain/access.ts`, lập danh mục 23 nhóm dữ liệu và 8 hành động theo mục 5 của đề án, sinh ánh xạ tương thích cho `can/canView/canDelete`. Định nghĩa quyết định theo bản ghi với chính sách thiếu cơ sở tường minh.
- [x] Trong `src/db/schema/users.ts`, bổ sung liên kết nhiều vai trò, cờ phạm vi tương lai và quyền riêng. Sinh migration theo thứ tự thật. Tách thêm cấu trúc, chuyển dữ liệu, rồi mới thu hồi cấu trúc cũ sau đối chiếu; lưu ánh xạ để phục hồi.
- [~] Chạy thử chuyển đổi trên bản demo khi đến mốc kiểm: vai trò đủ quyền, từng bị rút quyền, cộng thêm quyền, quản trị cũ, người chỉ có mẫu, người duyệt đích danh/danh sách rỗng. So ma trận 01, dừng chuyển nếu còn một sai lệch chưa giải thích. Mở rộng `tests/integration/permission-migration.test.ts`.

**Kết quả 02 (đã làm, đã kiểm):** `PERMISSION_CATALOG` (23 dữ liệu, 8 hành động, 1 tương thích `catalog`), `pageLevelOf/applyPageLevel`, `canOnRecord*` với hai chính sách thiếu cơ sở (`all_facilities`, `admin_only`); migration `0109` (bảng `user_roles`, `permission_migration_snapshots`, cột `all_facilities`, hai quyền duyệt mới), `0110` (chụp ảnh trước chuyển, gắn vai trò sống chỉ khi người đủ mọi quyền của vai trò, cấp hai quyền duyệt theo danh sách người duyệt cũ), `0111` (bỏ bản sao quyền của vai trò). Kiểm: `tests/unit/permission-catalog.test.ts`, `tests/integration/permission-live-rbac-migration.test.ts` (6 ca: đủ quyền, bị rút quyền, cộng thêm, người duyệt đích danh, danh sách rỗng, quyền hiệu lực không đổi sau 0111). **Chưa làm:** chạy thử `0108→0111` trên bản demo thật và so lại ma trận 01 bằng dữ liệu thật; chưa thu hồi `user_profiles.role_id`, `roles.is_system` (giữ để phục hồi, mã không còn đọc `role_id`).

### 03 · Phiên, người dùng và Soi quyền (gói 3–4, 11)

- [x] Nạp quyền từ vai trò sống và cấp riêng tại `src/modules/platform/server/load-context.ts`; dùng chung kết quả đọc phiên thật trong `session.ts`. Trả nguồn cấp theo từng quyền và duy trì bối cảnh người thật khi xem thử.
- [~] Cập nhật form người dùng, vai trò và banner trong `src/modules/users/ui/`. Hiện ma trận ba khối, tác động sửa vai trò, quyền hiệu lực và nút Bật thử. Khi thoát mô phỏng, trở lại quyền/scope thật.
- [~] Kiểm người có hai vai trò cùng cấp một quyền: gỡ vai trò A vẫn thấy nguồn B. Kiểm trace chỉ hoạt động trong mô phỏng, giới hạn 20 phiên/10 phút và phân biệt lần đánh giá. Bổ sung vào `tests/integration/sandbox-resolve.test.ts`, `sandbox-side-effects.test.ts` và `tests/e2e/sandbox.spec.ts`.

**Kết quả 03:** `loadAccessContext` hợp quyền cấp riêng và quyền các vai trò đang gắn, trả `permissionSources` (nguồn từng quyền) và `allFacilities` (tự lấy cả toà mở sau); `session.ts` dùng chung một lần đọc người thật cho quyền thật và xem thử; cookie xem thử có `allFacilities`, chỉnh tạm cơ sở thì thôi phạm vi tất cả. Form người dùng chọn nhiều vai trò + quyền cấp riêng + "Tất cả cơ sở"; lưới quyền hiện nhãn nguồn và khoá ô đến từ vai trò; hộp thoại vai trò báo "đang áp dụng cho N người"; xoá vai trò chép quyền sang cấp riêng để không ai mất quyền. Kiểm: `roles.test.ts` (viết lại), `sandbox-resolve.test.ts` (+3 ca), hai vai trò cùng cấp một quyền. **Chưa làm:** ma trận ba khối, nút Bật thử từ form, trace Soi quyền (giới hạn 20 phiên/10 phút), `sandbox-side-effects.test.ts` và `tests/e2e/sandbox.spec.ts` chưa mở rộng.

### 04 · Quyền duyệt, bản ghi Chung và hướng dẫn nút (gói 5–6, 10)

- [x] Trong `src/modules/hr-attendance/server/corrections/` và `src/modules/hr-payroll/server/adjustments/`, dùng hai quyền duyệt mới trên web và bot. Cài đặt nhận tin chỉ thay đổi danh sách đích nhận; kiểm cả trường hợp người gửi là người duyệt.
- [~] Áp dụng kiểm quyền theo bản ghi ở short-term, purchasing và danh bạ Khách hàng và danh sách Lượt ở. Hồ sơ mất cơ sở chỉ quản trị được xét xoá sau kiểm tra mọi tham chiếu. Người có một cơ sở không sửa được khoản Chung. Dùng cùng quyết định ở trang, nút thêm nhanh và service ghi.
- [ ] Cho hiển thị chế độ chỉ xem; với thao tác bị khoá do trạng thái, cho chạm đọc lý do và mở hồ sơ đang chặn. Kiểm tài khoản bị gỡ khỏi danh sách nhận tin vẫn duyệt được khi đủ quyền. Dùng `tests/integration/delete-permissions.test.ts` và `hr-advance-request-telegram.test.ts`.

**Kết quả 04:** `canDecideAdvance(ctx, request)` dùng `hr_advance_approve`, `canDecideCorrection(ctx, request)` dùng `hr_attendance_approve` (không tự duyệt của mình trừ quản trị) trên web, bot, feed Duyệt; danh sách người duyệt ở Cài đặt chỉ chọn người nhận tin (`receivesAdvanceNotice`, `receivesCorrectionNotice`), người đủ quyền ngoài danh sách vẫn duyệt được. Mua hàng: lô Chung (không cơ sở) chỉ tạo, hoàn nhận, xoá được bởi người có phạm vi tất cả cơ sở (`assertCanOnRecord`, chính sách `all_facilities`), xem giữ như cũ. Kiểm: `advance-request-domain`, `hr-advance-request(+telegram)`, `hr-corrections`, `approvals`, `purchasing` (+1 ca Chung). **Chưa làm:** áp bản ghi Chung cho short-term, danh bạ Khách hàng, danh sách Lượt ở; xét xoá hồ sơ mất cơ sở; chế độ chỉ xem và hướng dẫn nút bị khoá.

### 05 · Duyệt, chi ứng và chi phiếu (gói 7–8)

- [ ] Trong `src/modules/approvals/ui/approval-actions.tsx` và feed của các module nguồn, nối Chờ duyệt → Chờ chi → Đã chi. Cho người chỉ chi mở bản đơn tối thiểu, còn người chỉ duyệt xem lịch sử quyết định.
- [ ] Tại tầng approvals, điều phối cập nhật ứng lương và ghi Quỹ kế toán cùng giao dịch khi chọn tiền mặt quỹ kế toán. Giữ hai lựa chọn chuyển khoản/tiền mặt ngoài quỹ. Khoá hoặc kiểm phiên bản và trạng thái trong lần ghi để hai yêu cầu đồng thời chỉ chi một lần. Biên nhận, kết quả gửi tin truy theo đúng lần chi.
- [ ] Trong `src/modules/payments/ui/request-dialogs.tsx` và `request-form.tsx`, dùng một phương thức mặc định, hỗ trợ dữ liệu hai trường cũ và phiếu chỉ có tổng. Giữ nhánh hỗn hợp nếu 01 xác nhận cần. Tổng Đã chi tính từ cùng bộ lọc và quyền với danh sách.
- [ ] Nghiệm thu bằng `tests/integration/approvals.test.ts`, `tests/e2e/approvals.spec.ts` và ca phiếu chỉ tổng của đề án: thiếu quỹ rollback cả đơn lẫn tiền, hai lần bấm sinh một khoản, lỗi gửi tin chỉ gửi lại tin. Ngừng nút báo tổng thủ công sau khi đối chiếu đúng người nhận.

**Kết quả 05 (một phần):** khoá dòng `for('update')` khi đổi trạng thái chi khoản ứng, ca "hai lần bấm Chi đồng thời chỉ ghi một lần" (`hr-advance-status.test.ts`). **Chưa làm** và cần quyết định nghiệp vụ trước: chi ứng lương bằng tiền mặt quỹ kế toán cùng giao dịch (hiện Chi chỉ đánh dấu trạng thái, chưa có lựa chọn nguồn tiền hay ghi sổ quỹ); nối Chờ duyệt → Chờ chi → Đã chi cho mọi nguồn; bản đơn tối thiểu cho người chỉ chi; tổng Đã chi cùng bộ lọc.

### 06 · Lần về dòng tiền và bỏ cửa nhập chi lặp

- [ ] Sửa đích trong `src/modules/payments/domain/payment-request.ts` cùng các màn nhận ở purchasing, maintenance và short-term. Liên kết mang mã nguồn và mã khoản khi có; quay lại phiếu giữ dòng đang xem. Kiểm quyền tại đích và hiển thị trạng thái nguồn cũ đã mất.
- [ ] Trong cashbook và purchasing, phân biệt tiền thuê/cọc/ví, nguồn chi hộ và hai quỹ. Hiện tiến độ nhận/phân bổ độc lập với đã trả/còn trả. Trước khi bỏ form và action chi tay cũ, rà tất cả nơi gọi, báo cáo Telegram và hoàn tác phiếu.
- [ ] Kiểm lô 3 triệu đã cọc 1 triệu, nhận hàng vẫn còn trả 2 triệu. Gỡ phiếu thu phải xem trước nợ, ví, tiền thật. Kiểm `tests/integration/cashbook.test.ts`, `cashbook-common-expense.test.ts`, `cash-asset-purchase.test.ts` và `short-term-cash.test.ts`.

### 07 · Mẫu sản phẩm và cấu hình có một nơi sửa (gói 9)

- [ ] Đưa quản lý mẫu vào `src/modules/assets/ui/assets-view.tsx`; từ `src/app/(app)/catalog/page.tsx` mở đúng tab. Giữ quyền chọn/tạo nhanh mẫu của người mua và ngoại lệ tài khoản chỉ quản lý mẫu theo 02.
- [ ] Trong `src/app/(app)/settings/settings-tabs.tsx`, lập mục lục các quy tắc; dùng lại trình chỉnh tại phân hệ sở hữu cho tiện ích, loại/giá phí, công tơ, nhóm thu chi, ca/GPS, lễ và quy chuẩn. Giữ ngân hàng, Telegram và cài đặt chung đúng phạm vi.
- [ ] Kiểm một lần đổi mẫu phản ánh ở bộ chọn của lô đang lập, người chỉ xem mẫu không sửa được tài sản, link cấu hình cũ vào đúng mục và đủ quyền mới lưu được.

## C. Điều hướng và chức năng theo màn

### 08 · Khung tám nhóm, ghim và link cũ

- [x] Dùng `src/components/app-shell/nav.ts` làm nguồn ánh xạ đích; đồng bộ `nav-routes.ts`, `menu-prefs.ts` và layout. Mỗi mục lưu mã ổn định, đích mặc định và quyền hiển thị. Nhóm có ít nhất một đích hợp quyền mới xuất hiện.
- [~] Ánh xạ từng URL cũ ở bảng cuối sang đúng góc xem mới, giữ mã hồ sơ, tháng, bộ lọc, mục ẩn và tối đa bốn mục ghim. Trang trực tiếp, popup, nút quay lại và Telegram deep link cùng mở đúng đích.
- [ ] Thử bật menu mới trên nhóm demo trước khi dùng rộng. Quay về menu cũ bằng lựa chọn điều hướng trong giai đoạn thí điểm; bảo toàn URL và dữ liệu phát sinh. Dùng `tests/unit/components/menu-prefs.test.ts`, `tests/e2e/phone-add-menu.spec.ts` và ca link bot.

**Kết quả 08 (một phần):** `NavSection` đổi sang đúng tám nhóm của đề án (Hôm nay, Phòng & cơ sở, Khách & lưu trú, Vận hành, Tài chính, Nhân sự, Của tôi, Quản trị); mỗi mục có `id` ổn định; `NAV_ITEMS` xếp liền theo nhóm; nhóm không còn đích nào được phép thì không hiện (đã có sẵn ở thanh bên và menu điện thoại). Ruling: **mọi URL giữ nguyên** (chỉ đổi cách xếp nhóm và tên nhóm), nên không có link cũ nào vỡ và chưa cần cờ quay về menu cũ; ghim/ẩn vẫn lưu theo đường dẫn. Ma trận mốc 01 đổi thứ tự dòng nhưng giữ nguyên tập dòng (kiểm bằng so sánh sắp xếp), tức không đổi quyền. Kiểm: `tests/unit/components/nav.test.ts` (6 ca), `menu-prefs.test.ts`, `baseline-access.test.ts`. **Chưa làm:** xem trực quan trên trình duyệt (DB dev chưa chạy migration `0109–0111` nên trang báo lỗi cột `all_facilities`; cần `npm run db:migrate` trước), gộp URL con thành "Khách hàng / Dài hạn / Ngắn hạn" và các tab trong nhóm, đích mặc định/quyền hiển thị theo từng mục, link bot Telegram, `phone-add-menu.spec.ts`.

### 09 · Thí điểm Nhân sự và Của tôi

- [ ] Tổ chức ba không gian quản lý Nhân viên, Lịch & công, Lương. Sáu URL cá nhân quy về ngày/kỳ của người đăng nhập. Tại `src/app/(app)/hr/timesheet/page.tsx` và `my-schedule/page.tsx`, lấy bản ghi nhân viên/ngày làm điểm nối nghỉ, tăng ca, ca, đơn sửa. Tách truy vấn cá nhân khỏi quản lý.
- [ ] Đồng bộ lối mở từ phiếu lương tới điều khoản theo hiệu lực, vi phạm, phân bổ ứng và từng lần thực trả tại `src/modules/hr-payroll/ui/`. So số đang tính, bản chốt và số đã trả đầu tiên. Số giữ lại thuộc tổng chưa trả.
- [ ] Chạy nghiệm thu 6.1–6.8 và 7.1–7.6 trong bảng cuối. Ca 22h–6h chỉ tính một lần; phải trả 10 triệu, đã trả 7 triệu, giữ lại 2 triệu thì còn xử lý 1 triệu, tổng chưa trả 3 triệu. Kiểm `tests/integration/hr-payroll.test.ts` và `hr-module-permissions.test.ts`.

<a id="khach-chung"></a>

**Kết quả 09 (chỉ ca nghiệm thu có sẵn):** thêm ca phải trả 10 triệu, đã trả 7 triệu, giữ lại 2 triệu thì còn xử lý 1 triệu, tổng chưa trả 3 triệu (`tests/unit/hr/disbursement.test.ts`); ca 22h–6h đã có ở `tests/unit/hr/payroll.test.ts`. **Chưa làm:** gộp 13 URL Nhân sự thành ba không gian, sáu URL cá nhân quy về ngày/kỳ của người đăng nhập, tách truy vấn cá nhân khỏi quản lý, lối mở từ phiếu lương, nghiệm thu 6.1–6.8 và 7.1–7.6 đầy đủ.

### 10A · Hợp nhất hồ sơ khách, chuyển dữ liệu và nghiệm thu trước khi chuyển nơi ghi

**[Kế hoạch thực hiện chi tiết 10A](2026-12-23-ho-so-khach-chung.md)** gồm 12 gói P01–P12, ca kiểm và phiếu kết quả từng cơ sở. Theo dõi các bước chi tiết ở file này và cập nhật kết quả tổng hợp tại đây.

**Phụ thuộc.** Bắt đầu khảo sát cùng 01, chốt quyền cùng 02–04. Bàn giao đầu ra cho 10B, nhập Excel ở 12 và kiểm toàn hệ thống ở 14. Nguồn hiện tại: `src/db/schema/tenants.ts`, `short-term.ts`, `contracts.ts`, `wallet.ts`, `files.ts` trong cùng thư mục schema, cùng các service tenants, stays và files. Hồ sơ chung do tenants sở hữu; short-term gọi cổng module để tìm/tạo khách trong giao dịch ghi lượt.

- [~] **Hợp đồng dữ liệu.** Giữ mã tenants làm mã khách, bổ sung trạng thái hồ sơ chưa đủ dữ liệu khi cần. Điều chỉnh CHECK hiện yêu cầu điện thoại/giấy tờ và ràng buộc điện thoại duy nhất để tiếp nhận người đi cùng chỉ có tên hoặc gia đình dùng chung số. Áp điều kiện đầy đủ ở lúc ký hợp đồng. Giữ định danh mạnh đã kiểm chứng; không suy quốc tịch từ giá trị mặc định loại giấy tờ. Lưu thông tin miễn visa, ngày hết hạn và lịch sử nguồn.
- [~] **Quan hệ.** Bổ sung khoá hồ sơ vào từng dòng người ở ngắn hạn. Giữ ID dòng, vai trò chính/đi cùng, ID lượt, kênh đặt và dữ liệu đã ghi lúc ở. Gắn một khách tối đa một lần trong một lượt, kiểm người chính khi đổi/gỡ. Cả người ký và người ở cùng dài hạn dùng lại cùng ID. Gỡ người khỏi lượt không xoá hồ sơ. Hồ sơ có liên kết lịch sử chỉ lưu trữ.
- [~] **Diễn tập dữ liệu.** Trên bản sao cô lập, đếm khách dài hạn, người theo lượt, liên kết, ảnh và chứng từ. Giữ nguyên mọi ID dài hạn. Chạy theo lô, lưu ánh xạ duy nhất theo ID nguồn để chạy lại an toàn. Tự nối chỉ khi đúng phạm vi, khớp định danh mạnh duy nhất, nhất quán và không trùng trong lượt. Hồ sơ thiếu thông tin giữ riêng với trạng thái cần bổ sung; trường hợp mâu thuẫn có danh sách chờ đối chiếu, người xác minh và quyết định lưu vết. Đủ bằng chứng mới ghép; không tự cộng ví hoặc gán tiền dư theo tên.
- [ ] **Bộ chọn và quyền.** Dùng một bộ tìm/chọn/tạo cho cọc, hợp đồng, thành viên hợp đồng và tất cả người trong lượt. Cổng tìm nhận ngữ cảnh nghiệp vụ và cơ sở, máy chủ kiểm cả quyền lẫn phạm vi. Demo người chỉ làm ngắn hạn vẫn tạo/chọn được khách tối thiểu. Kiểm sửa hồ sơ liên cơ sở, tìm theo giấy tờ, số đếm, tệp và truy cập link trực tiếp. Kiểm bản ghi đồng thời để tránh tạo hai hồ sơ cùng định danh mạnh.
- [ ] **Điểm đọc phụ thuộc.** Chuyển tìm khách, nhập Excel, nhắc visa, bộ chọn hoàn tiền, mẫu giấy tờ, Telegram và hồ sơ phòng sang phân giải mã chung. Giữ link `/tenants/[id]`, link lượt `/short-term-guests/[id]`, tệp `tenant_document` và `short_term_guest_document` theo đúng loại ID. Chứng từ đã ký dùng bản đã lưu. Những khoản short-term chỉ có tên/liên hệ vẫn tra được theo ID chứng từ.
#### Năm đầu việc cần hoàn tất trước khi thí điểm

Các mã dưới đây tương ứng mục 11 trong thiết kế. Thực hiện 10A.1 và 10A.4 trước khi chạy lại chuyển đổi 10A.3. Hoàn thiện 10A.5 trước khi nghiệm thu nhập hợp đồng ở 10A.2. Kiểm quy tắc nhận diện bằng unit test, thao tác ghi bằng PGlite và quyền trên màn bằng Playwright ở môi trường cô lập.

- [ ] **10A.1 · Quyền giữa cơ sở.** Trong `src/modules/tenants/server/customers/service.ts` và `src/modules/short-term/server/stays/service.ts`, kiểm phạm vi trước khi nối, kể cả nhánh xử lý trùng đồng thời. Lưu lượt và yêu cầu đối chiếu ngoài phạm vi, lọc từng trường ngay trên máy chủ. Sửa kỳ vọng tự nối trong `tests/integration/customers.test.ts`. Kiểm dữ liệu lượt, tệp, nhắc việc và Telegram trước/sau xác minh bằng hai tài khoản A/B.
- [ ] **10A.2 · Excel.** Rà `src/modules/import/server/import/{validate,ops,run}.ts`. Dùng chung bộ phân giải cho xem trước và ghi. Bỏ lấy dòng đầu và đường tìm thay thế theo điện thoại. Kiểm bằng `tests/integration/import-run.test.ts` với số dùng chung, chỉ có số điện thoại, mã và giấy tờ mâu thuẫn, quyền đổi giữa hai bước và một dòng hợp lệ sau khi sửa.
- [ ] **10A.3 · Chạy lại chuyển đổi.** Tại `src/modules/tenants/server/customers/backfill.ts` và service ghi lượt, thực hiện bảng quyết định mục 9. Ghi bản đồ và liên kết trong cùng giao dịch, giữ liên kết mới đã xác nhận. Mở rộng `tests/integration/customer-backfill.test.ts` với dòng có mã thiếu bản đồ, đích lệch, lượt phát sinh giữa hai lần chạy và lỗi giữa lô. So từng ID trước/sau, gồm cả lần chạy khi không còn việc.
- [ ] **10A.4 · Trùng cùng lượt.** Bổ sung trạng thái đối chiếu theo dòng nguồn, liên kết dòng chính và cách lưu vết quyết định trong schema tenants/short-term. Dùng migration bổ sung khi triển khai. Thay nhánh R5 tạo hồ sơ phụ. Giữ ảnh và ID gốc, loại trùng khỏi số người hiện hành. Kiểm xác nhận, tách, hoàn tác và hồ sơ phụ cũ trong `customer-backfill.test.ts` và `short-term-shared-customers.test.ts`.
- [ ] **10A.5 · Đủ điều kiện ký.** Dùng `missingForContract` từ `src/modules/tenants/domain/customer-identity.ts` qua cổng tenants trong leasing và import. Kiểm lại hồ sơ bên đứng tên tại giao dịch ghi qua tạo trực tiếp, chuyển cọc, thay người ký, chuyển phòng, xác nhận ký và Excel. Bổ sung ca gọi thẳng máy chủ với hồ sơ thiếu trường, vừa đổi sau xem trước và doanh nghiệp. Đối chiếu lỗi từng trường và xác nhận không có bút toán hoặc chứng từ phụ phát sinh khi bị chặn.

#### Điều kiện mở thí điểm

- [ ] Ghi kết quả từng ca 10A.1–10A.5, bảng so ID và số tiền, danh sách hồ sơ chờ, người đối chiếu, cơ sở, ngày cắt và kết quả diễn tập quay lui. Chỉ bật cờ cho cơ sở đã xử lý hết ngoại lệ ảnh hưởng đến đợt đó.
- [ ] **Đối soát và cắt chuyển.** So từng dòng người theo lượt có ánh xạ, lý do chờ hoặc quyết định trùng đã xác nhận, số lượt, người chính/người đi cùng, số tệp mở đúng quyền, hợp đồng, tổng cọc/ví/tiền dư từng sổ trước/sau. Hoàn thành đối chiếu ngoại lệ ảnh hưởng đợt thí điểm rồi mới bật đọc/ghi chung cho đợt đó. Duy trì khả năng đọc cũ và ghi thông tin tương thích theo giao dịch trong giai đoạn quay lui. Nếu sai, ngừng mở rộng, đối chiếu thay đổi sau thời điểm chuyển và dùng ánh xạ để phục hồi liên kết; giữ chứng từ mới phát sinh.
- [ ] **Ca bắt buộc.** Một người ở ngắn → ký dài → quay lại ngắn có một mã, hai lượt và một hợp đồng; người đi cùng thành khách chính lần sau; hai người cùng số điện thoại; thiếu giấy tờ lúc check-in rồi bổ sung lúc ký; doanh nghiệp đứng tên và cá nhân thực ở; hồ sơ ở hai toà khác quyền; xoá lượt không mất khách; chạy chuyển đổi hai lần cho cùng kết quả. Bổ sung ca chuyển đổi ở PGlite, cùng ca xuyên màn trong Playwright khi thực hiện.

**Kết quả 10A (một phần, 23/12/2026):** [Thiết kế cập nhật và các ca hồi quy](../specs/2026-12-23-ho-so-khach-chung-design.md). Đã làm: migration `0112` (enum) và `0113` (cột, bảng bản đồ/hàng chờ/gộp, nới CHECK, bỏ unique điện thoại); miền nhận diện thuần; cổng tenants (`searchCustomers`, `resolveCustomer`, `fillBlankCustomerFields`, `findDuplicateSuggestions`); dịch vụ chuyển dữ liệu có `dryRun` và đối soát; ghi kép trong lượt ở theo cờ `sharedCustomerFacilities`, chi tiết lượt đọc theo hồ sơ; chặn xoá khách còn lượt ở. Số ca ghi nhận trước rà soát: `customer-identity` (17), `customer-schema` (4), `customers` (10), `customer-backfill` (4), `short-term-shared-customers` (7). **Chưa làm:** đo số liệu thật (việc 1), lệnh `scripts` chạy chuyển dữ liệu, `CustomerPicker` và nối vào form cọc/hợp đồng/người ở cùng, cột Tình trạng và bộ lọc Lịch sử ở `/tenants`, hồ sơ có dòng thời gian, hàng chờ đối chiếu và nút gộp, danh sách trường thiếu ở form hợp đồng, chuyển các điểm đọc còn lại (nhắc visa, Telegram, nhập Excel, mẫu giấy tờ), diễn tập trên bản sao, e2e.

### 10B · Phòng, hai nghiệp vụ lưu trú và dọn phòng

- [ ] Ghép dữ liệu trạng thái phòng và ngày tại trang phòng, qua cổng đọc facilities, leasing, short-term ở tầng trang; giữ luật import. Bảo vệ tên và thông tin thuê. Thử phòng có cọc chờ, hợp đồng đang ở, lượt thiếu ngày, xung đột ngày hoặc toà đã ngừng. Chỉ xác nhận còn trống khi đã chốt quy tắc tại 01.
- [ ] Trong tenants và leasing, liên kết hồ sơ khách → cọc → hợp đồng → bàn giao → chỉ số → hoá đơn → phiếu thu/ví. Truyền phòng, khách, kỳ vào các form; hiển thị điều kiện chặn chuyển phòng và bản xem trước tác động thanh lý/khôi phục.
- [ ] Trong short-term, nối người cùng ở, lịch dọn và giao dịch vào lượt ở. Khi đổi phòng, dời đúng buổi còn chờ theo lựa chọn; trả sớm giải thích kết quả theo nguồn buổi dọn. Cùng mã buổi ở lịch tháng, lịch ngày mai và lượt ở.
- [ ] Nghiệm thu toàn bộ mục 2.1–3.5 và 4.1: chuyển ngày 15, thu dư 100 nghìn vào ví, phòng mới có điện/nước, trả sớm còn buổi tay, sửa/xoá hàng loạt trong đúng phạm vi. Dùng `tests/integration/room-change.test.ts`, `short-term-stays.test.ts` và `housekeeping.test.ts`.

**10B chưa thực hiện.** Phụ thuộc bộ chọn chung, quyền đọc hồ sơ và quyết định về phòng trống ở 01.

### 11 · Hôm nay, công việc và vận hành

- [ ] Tại `src/modules/dashboard/domain/reminders.ts` và từng provider, dùng cùng tập bản ghi sau lọc quyền cho số thẻ và danh sách. Nối tới hồ sơ/bước có thể xử lý. Với tasks và incidents, giữ người giao, thực hiện, theo dõi, trao đổi và quyền của bản ghi.
- [ ] Trong maintenance, contacts, assets và purchasing, nối lần bảo trì, sự cố, đối tác, tài sản cũ/mới, vị trí và lô mua theo ID. Lịch bảo trì phân biệt cố định với tính từ ngày làm. Kiểm nhập/xuất kho số lượng riêng với tài sản có mã.
- [ ] Nghiệm thu các mục 1.1–1.2 và 4.2–4.7: thiếu chỉ số 4 phòng xử lý 1 còn 3; sự cố hai vị trí; sửa số điện thoại thợ dùng ở hai hồ sơ; thay món tài sản còn lịch sử mã cũ; hoàn phân bổ giữ nguyên tiền. Kế thừa 06–07 cho mẫu và giao dịch mua.

**Kết quả 11 (chỉ ca nghiệm thu có sẵn):** thêm ca "4 phòng thiếu chỉ số, xử lý 1 còn 3, số thẻ bằng số dòng" (`tests/integration/dashboard.test.ts`). Ca sự cố hai vị trí và hoàn phân bổ giữ nguyên tiền đã có từ các thay đổi trước (`incidents`, `purchasing.test.ts`). **Chưa làm:** dùng chung tập bản ghi giữa thẻ và danh sách ở mọi provider, nối bảo trì/sự cố/đối tác/tài sản/lô mua theo ID, lịch bảo trì cố định so với tính từ ngày làm.

### 12 · Mẫu, nhập liệu, tệp và tài khoản

- [ ] Tại documents, liên kết lựa chọn mẫu theo chứng từ/hợp đồng/mặc định với preview và bản xuất. Truy vấn hồ sơ theo quyền khi xuất. Tại import, giữ bảy đích, sheet, ánh xạ cột, kết quả xem trước và báo lỗi từng dòng; cho mở kết quả lần nhập khi thử lại.
- [ ] Trong platform, giữ quan hệ tệp với chủ sở hữu khi tải lên/xác nhận, đọc, dọn và thử lại. Giữ đích hợp lệ sau đăng nhập Mini App, gỡ liên kết Telegram và xử lý tài khoản bị khoá theo quyết định quyền 03.
- [ ] Nghiệm thu mục 8.2–8.4 cùng luồng ngoài menu ở mục 4 đề án: mẫu riêng ưu tiên đúng, import phòng trùng mã khác toà ghép đúng, lỗi ảnh chỉ thử lại tệp. Gồm `tests/integration/import-run.test.ts`, `tests/e2e/import.spec.ts` và ca preview/xuất trên môi trường thử.

**Kết quả 12 (chỉ ca nghiệm thu có sẵn):** thêm ca nhập Excel phòng trùng mã ở hai toà ghép đúng từng toà, chạy lại không trùng (`tests/integration/import-run.test.ts`). **Chưa làm:** chọn mẫu theo chứng từ/hợp đồng/mặc định kèm preview, mở kết quả lần nhập khi thử lại, quan hệ tệp với chủ sở hữu khi tải/dọn/thử lại, đích sau đăng nhập Mini App, tài khoản bị khoá, e2e import.

## D. Truy lỗi và bàn giao

### 13 · Nhật ký nghiệp vụ và nhật ký lần gửi

- [ ] Dùng `src/modules/platform/server/audit.ts`, nghiệp vụ ghi tiền/đổi phòng/sửa công và bộ gửi Telegram để truyền cùng mã thao tác từ lần xác nhận. Tách mã chứng từ, mã thao tác và mã lần gửi. Sự kiện nghiệp vụ đã thành công ở cùng transaction; lỗi rollback và lỗi hậu xử lý có dấu vết phân biệt.
- [ ] Tại `src/app/(app)/audit/page.tsx`, cho tra mã, thời gian, tài khoản, cơ sở, nguồn gọi và bước lỗi theo quyền. Lịch sử ở bản ghi mở cùng sự kiện. Che giấy tờ, ngân hàng và nội dung tệp, kiểm cả màn Soi quyền và dữ liệu trả về trình duyệt.
- [ ] Nghiệm thu mục 8.5: từ phản ánh “đã trừ nhưng chưa nhận tin” xác định giao dịch tiền đã hoàn tất, đúng lần gửi lỗi và thử lại chỉ sinh lần gửi mới. Kiểm `tests/integration/audit.test.ts`, `telegram-rule-recipients.test.ts` và ca ghi lặp của 05.

### 14 · Nghiệm thu 40 màn và phát hành từng nhóm (gói 12)

- [ ] Điền kết quả 40 hàng bên dưới bằng người thử, môi trường, ngày, mã ca và bằng chứng. So với ma trận 01 bằng cùng vai trò. Kiểm cả đường vào cũ, F5, bot, ghim, popup, bàn phím và màn cảm ứng.
- [ ] So thay đổi với 46 luồng tại mục 4 của đề án; kiểm thêm đầu vào HTTP, tệp và tác vụ nền thuộc 12–13. Cập nhật `docs/architecture.md` và hướng dẫn vận hành cho đường vào, quyền, nơi ghi và cách tra lỗi đã đổi.
- [ ] Khi đến mốc chạy theo quy ước repo, dùng `npm run format:check`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`; chạy preflight rồi `npm run test:e2e` theo môi trường demo trong CLAUDE.md. Kết quả đạt gồm lệnh thành công và ca nghiệp vụ đúng số liệu. Ghi rõ ca chưa kiểm.
- [ ] Phát hiện sai quyền thì dừng mở rộng và dùng bản đối chiếu quyền đã kiểm ở 02. Sai điều hướng thì trở về menu cũ. Sai bút toán thì dừng thao tác liên quan, đối chiếu chứng từ, dùng nghiệp vụ đảo có nhật ký. Việc trả phiên bản giao diện không tự hoàn tác giao dịch đã ghi thật.

## E. Quyết định riêng về quỹ

### 15 · Đối soát song song trước khi đổi nơi ghi

- [ ] Đọc sổ khách dài hạn, quỹ kế toán và quỹ vận hành qua cổng cashbook, leasing, payments và short-term. Đối chiếu theo quỹ, ngày, nguồn và chứng từ gốc. Liệt kê riêng ví dùng lại, chuyển nội bộ, tiền ở hộp, tiền thối, chi hộ, giao dịch hoàn tác.
- [ ] So từng chứng từ và phương trình đầu kỳ + biến động = cuối kỳ trên bộ ca mẫu. Mỗi chênh lệch có số tiền, nguyên nhân và người xử lý. Báo cáo đọc song song có thể dừng riêng, giữ nguyên sổ hiện hành.
- [ ] Khi đối soát khớp, trình quyết định có hợp nhất nơi ghi hay tiếp tục các sổ riêng. Nếu chọn chuyển, cần một kế hoạch migration tài chính có số dư đầu kỳ, ngày cắt chuyển và phục hồi được duyệt riêng.

## Bảng theo dõi theo từng mục menu

Mã đặc tả dẫn đến đúng màn trong đề án. Mỗi dòng ghi một đầu việc chịu trách nhiệm nghiệm thu chính; các thay đổi về quyền, điều hướng và nhật ký áp dụng chung. Điền bằng chứng thực tế khi triển khai.

| Màn và ca nghiệm thu | Đường cũ | Đầu việc | Bằng chứng / trạng thái |
|---|---|---|---|
| [1.1 · Nhắc việc](../specs/2026-12-22-siris-de-an-hop-nhat.md#menu-1-1) | `/` | 11 | Chưa thực hiện |
| [1.2 · Công việc](../specs/2026-12-22-siris-de-an-hop-nhat.md#menu-1-2) | `/tasks` | 11 | Chưa thực hiện |
| [1.3 · Duyệt](../specs/2026-12-22-siris-de-an-hop-nhat.md#menu-1-3) | `/approvals` | 05 | Chưa thực hiện |
| [2.1 · Cơ sở](../specs/2026-12-22-siris-de-an-hop-nhat.md#menu-2-1) | `/facilities` | 10B | Chưa thực hiện |
| [2.2 · Phòng](../specs/2026-12-22-siris-de-an-hop-nhat.md#menu-2-2) | `/rooms` | 10B | Chưa thực hiện |
| [5.1 · Đề nghị chi](../specs/2026-12-22-siris-de-an-hop-nhat.md#menu-5-1) | `/payments` | 05 | Chưa thực hiện |
| [5.2 · Giao dịch khách dài hạn](../specs/2026-12-22-siris-de-an-hop-nhat.md#menu-5-2) | `/cashbook` | 06 | Chưa thực hiện |
| [5.3 · Quỹ kế toán](../specs/2026-12-22-siris-de-an-hop-nhat.md#menu-5-3) | `/finance-cash` | 05 | Chưa thực hiện |
| [5.4 · Quỹ tiền mặt](../specs/2026-12-22-siris-de-an-hop-nhat.md#menu-5-4) | `/short-term-cash` | 06 | Chưa thực hiện |
| [3.1 · Khách hàng dùng chung](../specs/2026-12-22-siris-de-an-hop-nhat.md#menu-3-1) | `/tenants` | 10A | Chưa thực hiện |
| [3.2 · Hợp đồng](../specs/2026-12-22-siris-de-an-hop-nhat.md#menu-3-2) | `/contracts` | 10B | Chưa thực hiện |
| [3.3 · Chỉ số](../specs/2026-12-22-siris-de-an-hop-nhat.md#menu-3-3) | `/meters` | 10B | Chưa thực hiện |
| [3.4 · Hoá đơn](../specs/2026-12-22-siris-de-an-hop-nhat.md#menu-3-4) | `/invoices` | 10B | Chưa thực hiện |
| [4.2 · Sự cố](../specs/2026-12-22-siris-de-an-hop-nhat.md#menu-4-2) | `/incidents` | 11 | Chưa thực hiện |
| [4.3 · Bảo trì định kỳ](../specs/2026-12-22-siris-de-an-hop-nhat.md#menu-4-3) | `/maintenance` | 11 | Chưa thực hiện |
| [4.4 · Tài sản](../specs/2026-12-22-siris-de-an-hop-nhat.md#menu-4-4) | `/assets` | 11 | Chưa thực hiện |
| [4.5 · Danh mục](../specs/2026-12-22-siris-de-an-hop-nhat.md#menu-4-5) | `/catalog` | 07 | Chưa thực hiện |
| [4.6 · Mua hàng](../specs/2026-12-22-siris-de-an-hop-nhat.md#menu-4-6) | `/purchasing` | 06 | Chưa thực hiện |
| [4.7 · Liên hệ](../specs/2026-12-22-siris-de-an-hop-nhat.md#menu-4-7) | `/contacts` | 11 | Chưa thực hiện |
| [3.5 · Lượt ở ngắn hạn](../specs/2026-12-22-siris-de-an-hop-nhat.md#menu-3-5) | `/short-term-guests` | 10A–10B | Chưa thực hiện |
| [4.1 · Dọn phòng](../specs/2026-12-22-siris-de-an-hop-nhat.md#menu-4-1) | `/housekeeping` | 10B | Chưa thực hiện |
| [6.1 · Nhân viên](../specs/2026-12-22-siris-de-an-hop-nhat.md#menu-6-1) | `/hr` | 09 | Chưa thực hiện |
| [6.2 · Lịch & chấm công](../specs/2026-12-22-siris-de-an-hop-nhat.md#menu-6-2) | `/hr/timesheet` | 09 | Chưa thực hiện |
| [6.3 · Ngày nghỉ](../specs/2026-12-22-siris-de-an-hop-nhat.md#menu-6-3) | `/hr/leaves` | 09 | Chưa thực hiện |
| [6.4 · Tăng ca](../specs/2026-12-22-siris-de-an-hop-nhat.md#menu-6-4) | `/hr/overtime` | 09 | Chưa thực hiện |
| [6.5 · Bảng lương](../specs/2026-12-22-siris-de-an-hop-nhat.md#menu-6-5) | `/hr/payroll` | 09 | Chưa thực hiện |
| [6.6 · Thực chi lương](../specs/2026-12-22-siris-de-an-hop-nhat.md#menu-6-6) | `/hr/payments` | 09 | Chưa thực hiện |
| [6.7 · Ứng lương](../specs/2026-12-22-siris-de-an-hop-nhat.md#menu-6-7) | `/hr/advances` | 09 | Chưa thực hiện |
| [6.8 · Vi phạm](../specs/2026-12-22-siris-de-an-hop-nhat.md#menu-6-8) | `/hr/violations` | 09 | Chưa thực hiện |
| [7.1 · Lịch & chấm công của tôi](../specs/2026-12-22-siris-de-an-hop-nhat.md#menu-7-1) | `/my-schedule` | 09 | Chưa thực hiện |
| [7.2 · Lương của tôi](../specs/2026-12-22-siris-de-an-hop-nhat.md#menu-7-2) | `/my-payroll` | 09 | Chưa thực hiện |
| [7.3 · Ngày nghỉ của tôi](../specs/2026-12-22-siris-de-an-hop-nhat.md#menu-7-3) | `/my-leaves` | 09 | Chưa thực hiện |
| [7.4 · Tăng ca của tôi](../specs/2026-12-22-siris-de-an-hop-nhat.md#menu-7-4) | `/my-overtime` | 09 | Chưa thực hiện |
| [7.5 · Ứng lương của tôi](../specs/2026-12-22-siris-de-an-hop-nhat.md#menu-7-5) | `/my-advances` | 09 | Chưa thực hiện |
| [7.6 · Vi phạm của tôi](../specs/2026-12-22-siris-de-an-hop-nhat.md#menu-7-6) | `/my-violations` | 09 | Chưa thực hiện |
| [8.1 · Người dùng](../specs/2026-12-22-siris-de-an-hop-nhat.md#menu-8-1) | `/users` | 03 | Chưa thực hiện |
| [8.2 · Cài đặt](../specs/2026-12-22-siris-de-an-hop-nhat.md#menu-8-2) | `/settings` | 07 | Chưa thực hiện |
| [8.3 · Mẫu giấy tờ](../specs/2026-12-22-siris-de-an-hop-nhat.md#menu-8-3) | `/templates` | 12 | Chưa thực hiện |
| [8.4 · Nhập dữ liệu](../specs/2026-12-22-siris-de-an-hop-nhat.md#menu-8-4) | `/import` | 12 | Chưa thực hiện |
| [8.5 · Nhật ký](../specs/2026-12-22-siris-de-an-hop-nhat.md#menu-8-5) | `/audit` | 13 | Chưa thực hiện |
