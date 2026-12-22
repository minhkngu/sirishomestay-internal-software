# Tái cấu trúc phân quyền kiểu Lark Base, hướng dẫn trực quan & lộ trình gom gọn vận hành — thiết kế

Trạng thái: bản đề xuất chờ duyệt. Ngày: 22/12/2026. Nhánh hiện tại: `feat/quyen-tai-chinh`.

---

## 1. Mục đích và nguyên tắc cốt lõi

Hệ thống phân quyền của Siris hiện có **68 mã quyền phẳng** gọi ở **~600 vị trí trên 142 file**. Tầng chặn ở service rất chặt, nhưng khi nghiệp vụ mở rộng nhanh (4 tab Tài chính, Phiếu nội bộ, Duyệt tập trung, Ứng lương, Sửa chấm công, Mua hàng, Ngắn hạn, Xem thử quyền), hệ thống bộc lộ 5 điểm rối lớn:

1. **Vai trò (`roles`) chỉ là mẫu chép 1 lần:** sửa vai trò không cập nhật cho nhân viên đang mang vai trò đó; lâu ngày những người cùng chức danh có quyền thực tế lệch nhau.
2. **Quyền thực tế tản mát ở 5 lớp:** `user_permissions` (`/users`), `user_facilities` + phép đếm ngầm `count(*)` cơ sở, danh sách người duyệt trong `app_settings` (`/settings`), luật riêng theo bản ghi ở từng module (`internalOk`, `task_members`, `canViewTenantIdentity`), và `ctx.isAdmin` cứng ở ~30 chỗ.
3. **Bảng tick quyền ép mọi thứ vào 3 cột `Xem / Sửa / Xoá`:** các quyền hành động/phê duyệt (`payments_approve`, `payments_pay`, `finance_internal`, `tasks`, `import`, `audit`) bị nhét vào cột **Sửa**, khó hiểu cho người cấp quyền.
4. **Lệch ngữ nghĩa & bẫy `facilityId ?? undefined`:**
   - `seesAllFacilities` đếm `count(*)` gồm cả cơ sở ngừng hoạt động (`is_active = false`), lệch với thanh Xem thử (`includeInactive: false`) và lệch với `assertGlobalSettings` (chỉ cho `isAdmin`).
   - Truyền `row.facilityId ?? undefined` vào `assertCan`/`assertCanDelete` ở `short-term` vô tình bỏ qua kiểm cơ sở cho bản ghi `facility_id = null`; ở `tenants/page.tsx` và `short-term-guests/page.tsx` hiện nút **Thêm** và cờ xoá cho cả người không đủ quyền.
   - `cashbook_delete` mô tả là *"Xoá giao dịch thu, cọc của khách dài hạn"*, nhưng trang `/cashbook` nay xoá cọc bằng `invoices_delete`.
   - Hai danh sách người duyệt ở `/settings` (`attendanceCorrectionApprovers`, `salaryAdvanceApprovers`) trộn chung *"quyền bấm Duyệt"* với *"nhận tin Telegram riêng"*, vô tình chặn luôn cả Admin trên web nếu quên tích tên Admin.
5. **Thiếu hướng dẫn tại chỗ cho nhân viên & thiếu giải thích lý do chặn khi debug:** nhân viên vào trang chỉ xem không có dải báo rõ ràng, gặp nút khoá/ẩn không biết vì sao; admin dùng Xem thử quyền thấy kết quả nhưng chưa thấy nguyên nhân gốc.

### Nguyên tắc bất di bất dịch: "Hoàn thành là nhân viên dùng được ngay"

1. **Bảo toàn 100% quyền đang chạy:** Migration tự chuyển đổi toàn bộ vai trò, quyền lẻ, phạm vi cơ sở và danh sách người duyệt hiện có sang cấu trúc mới sao cho **tập quyền hiệu lực của từng tài khoản trước và sau nâng cấp khớp nhau tuyệt đối**. Không nhân viên nào bị mất màn hình hay mất nút đang làm việc.
2. **Tự giải thích ngay trên từng nút và từng trang:**
   - Màn phân quyền giải thích bằng tiếng Việt đời thường ngay dưới từng mục, từng mức quyền và từng công tắc (thấy trang nào, làm được gì, dữ liệu nhạy cảm nào bị che).
   - Màn làm việc của nhân viên có **dải báo nhẹ "Chế độ chỉ xem"** khi chỉ có quyền Xem, ẩn sạch các nút Thêm/Sửa không dùng được, và hiện **lý do tiếng Việt ngay cạnh/trên nút** (hỗ trợ cả chạm trên điện thoại Telegram Mini App lẫn rê chuột trên máy tính) khi nút bị khoá bởi quy tắc nghiệp vụ.
3. **Debug 1 chạm:** Thanh **Xem thử quyền** có thêm nút **Soi quyền** liệt kê trực tiếp các điều kiện `Đạt` / `Bị chặn` của trang vừa mở kèm nguồn quyền (từ vai trò nào, cấp riêng, hay vướng cơ sở / phiếu nội bộ / đơn tự gửi) và nút **"Bật thử"** ngay tại dòng bị chặn.

---

## 2. Mục tiêu, không phải mục tiêu, điều không được xảy ra

**Mục tiêu (Đợt 1 — triển khai ngay)**
- Chuyển từ "vai trò chép mẫu" sang **Vai trò sống (Live RBAC)** kết hợp **Quyền cấp riêng**: gán 1 hoặc nhiều vai trò cho mỗi tài khoản; sửa vai trò tự cập nhật ngay cho mọi thành viên.
- Thay phép đếm cơ sở ngầm bằng cờ tường minh **`user_profiles.all_facilities`**, đồng nhất toàn bộ quy tắc "thấy mọi toà / khoản Chung / danh mục chung".
- Thiết kế lại giao diện phân quyền thành **3 khối đúng bản chất** (kiểu Lark Base): **Phạm vi cơ sở** · **Trang dữ liệu (4 bậc: Không / Chỉ xem / Sửa / Sửa & Xoá)** · **Quyền nghiệp vụ & Phê duyệt (công tắc độc lập)**.
- Tách dứt điểm **"Quyền bấm Duyệt"** (2 quyền mới `hr_attendance_approve`, `hr_advance_approve` nằm ngay trên bảng quyền) khỏi **"Người nhận tin Telegram riêng"** (ở `Cài đặt → Telegram`).
- Vá trọn 6 điểm lệch quyền và bẫy `facilityId = null` đã phát hiện trong code.
- Bổ sung bộ hướng dẫn trực tiếp trên giao diện nhân viên (`ReadOnlyBanner`, `ActionHint`) và công cụ **Soi quyền (X-Ray)** trên thanh Xem thử quyền + thẻ **Tổng hợp quyền thực tế** trên hồ sơ người dùng.

**Không phải mục tiêu của Đợt 1**
- Không viết lại ~600 lời gọi `can` / `canView` / `canDelete` sang một rule engine động lưu điều kiện JSON trong DB.
- Không đổi URL hay gom menu 36 mục trong Đợt 1 (phần đó tách sang **Đợt 2** ở Mục 7 để không xáo trộn giao diện điều hướng cùng lúc).
- Không gộp bảng dữ liệu của các sổ tiền mặt trong Đợt 1 (phần đó tách sang **Đợt 3** ở Mục 7).

**Điều không được xảy ra**
- Một nhân viên đang làm việc bình thường bị mất quyền xem/sửa/duyệt hoặc ngược lại được mở rộng quyền ngoài ý muốn sau khi chạy migration.
- Nút **Soi quyền** sinh chi phí bộ nhớ hay làm chậm request của người dùng thật (chỉ ghi nhận khi `ctx.sandbox` tồn tại).
- Trên điện thoại (Telegram Mini App), hướng dẫn của nút bị khoá chỉ dùng `title` HTML native (điện thoại không có chuột nên không đọc được `title`).
- Người dùng chỉ có quyền `Chỉ xem` vẫn thấy nút **Thêm mới** hoặc bấm được vào form tạo mới rồi mới gặp trang 404.

---

## 3. Các cách tiếp cận đã cân nhắc

| Cách | Mô tả | Ưu | Nhược | Quyết định |
|---|---|---|---|---|
| **1. Dọn tại chỗ** | Giữ vai trò copy 1 lần; chỉ tách bảng UI 2 phần, thêm `all_facilities` và vá bug lẻ | Nhanh, ít đụng DB | Sửa vai trò vẫn không cập nhật cho nhân viên cũ; người duyệt vẫn rải ở `/settings`; debug vẫn phải đoán | Không chọn |
| **2. Vai trò sống kiểu Lark Base + Giao diện 3 khối + Hướng dẫn nút/trang + Soi quyền Sandbox** | Giữ nguyên API `can/canView/canDelete` ở 142 file; nâng cấp tầng nạp `AccessContext` thành `Hợp các Vai trò ∪ Quyền riêng` + `all_facilities`; khai báo quyền từ 1 catalog duy nhất; gom quyền duyệt; thêm hướng dẫn UI & X-Ray trên Sandbox | Dễ cấp quyền, sửa vai trò ăn ngay, gom 100% quyền về 1 chỗ, debug thấy tận gốc, không phải đập 142 file nghiệp vụ | Cần 1 migration chuyển đổi dữ liệu vai trò, quyền và người duyệt cũ | **Chọn** |
| **3. Rule Engine động toàn diện (Bảng × Điều kiện dòng × Cột lưu DB)** | Cấu hình điều kiện lọc SQL và ẩn/che từng cột động trong DB như Lark Base bản đầy đủ | Tuỳ biến tối đa không cần sửa code | Phải viết lại phần lớn 142 file; xung đột mạnh với state-machine hợp đồng, thanh lý, kỳ lương chốt; rủi ro bug bảo mật cao | Không chọn |

---

## 4. Các quyết định thiết kế chốt (Đợt 1)

> Các quyết định dưới đây được chốt rõ để người thực hiện không phải đoán; nếu bạn muốn đổi điểm nào trước khi chạy kế hoạch thì chỉ cần sửa tại mục này.

1. **Quy tắc gộp quyền cộng dồn (Additive Live RBAC, không có luật "trừ quyền"):**
   - Quyền hiệu lực của người dùng thường = `(Hợp tất cả quyền của các Vai trò được gán) ∪ (Các quyền cấp riêng cho cá nhân)`.
   - Không làm cơ chế "cấm ngược" (`revoke`) trên từng người vì dễ gây hiểu nhầm *"đã gán vai trò Kế toán sao vẫn không vào được?"*. Nếu 1 người cần ít quyền hơn vai trò chuẩn, admin gán vai trò nền nhẹ hơn rồi bật thêm vài quyền riêng.
2. **Tách hẳn "Quản trị viên toàn hệ thống" khỏi "Vai trò":**
   - Admin chỉ do cột `user_profiles.is_admin` quyết định (trên form Người dùng là một công tắc rõ ràng kèm hộp xác nhận và cảnh báo).
   - Bỏ việc dùng dòng vai trò hệ thống `roles.is_system = true` để suy ra `isAdmin`. Dòng vai trò `Admin` cũ trong bảng `roles` được dọn trong migration sau khi đã đảm bảo mọi người từng gắn nó đều có `is_admin = true`.
3. **Quản lý Người dùng & Vai trò thuộc về Admin; giữ `users_view` chỉ để tra cứu:**
   - Tạo, sửa, khoá người dùng **và** tạo, sửa, xoá Vai trò đều yêu cầu `ctx.isAdmin` (xoá bỏ nhánh `holdsPermission` + `assertCanGrant` cho nhân viên thường tự tạo vai trò mẫu).
   - Bỏ quyền `users` (Sửa vai trò cho non-admin); giữ `users_view` (*"Xem danh sách tài khoản và vai trò trong hệ thống, không chỉnh sửa được"*) để ai đang được cấp xem danh sách đồng nghiệp vẫn giữ nguyên.
4. **Phạm vi cơ sở tường minh bằng `user_profiles.all_facilities`:**
   - `all_facilities = true`: truy cập mọi cơ sở đang có **và cả cơ sở mở mới trong tương lai**, thấy khoản chi **Chung**, và khi có quyền `settings` thì sửa được danh mục dùng chung mọi cơ sở (`assertGlobalSettings` dùng `seesAllFacilities(ctx)` thay vì chỉ `ctx.isAdmin`).
   - Xoá bỏ câu truy vấn `SELECT count(*)::int FROM facilities` khỏi `loadAccessContext` và bỏ trường `facilityCount` khỏi `AccessContext`.
5. **Tách "Quyền bấm Duyệt" khỏi "Người nhận tin Telegram riêng":**
   - Thêm 2 quyền hành động chính thức vào catalog:
     - `hr_attendance_approve`: **Duyệt sửa chấm công** (duyệt/từ chối yêu cầu sửa công của nhân viên; xem được các yêu cầu chờ duyệt và lịch sử mình đã xử lý trên `/approvals` và `/hr/timesheet`; không tự duyệt đơn của chính mình trừ Admin).
     - `hr_advance_approve`: **Duyệt ứng lương** (duyệt/từ chối yêu cầu ứng lương của nhân viên trên `/approvals` và Telegram; không tự duyệt đơn của chính mình trừ Admin).
   - Admin (`ctx.isAdmin`) **luôn có quyền duyệt trên web và Telegram** cho cả 3 loại đơn (không còn chuyện danh sách ở `/settings` khoá mất nút Duyệt của Admin).
   - Hai ô chọn người ở `Cài đặt → Telegram` được đổi tên và mô tả đúng bản chất: **"Người nhận tin Telegram riêng khi có đơn mới"** (chỉ lọc những ai có quyền duyệt tương ứng hoặc là Admin để bắn tin nhắn riêng; để trống = gửi cho mọi người có quyền duyệt đã liên kết Telegram).
6. **Dọn quyền `cashbook_delete` gây hiểu nhầm:**
   - Trang `/cashbook` (*Giao dịch khách dài hạn*) chỉ còn hiển thị khoản thu và cọc của hợp đồng dài hạn (thao tác gỡ/xoá thuộc nghiệp vụ hoá đơn `invoices_delete`), không còn tạo hay xoá khoản chi trực tiếp.
   - Bỏ `cashbook_delete` khỏi bảng phân quyền (chuyển `cashbook` thành trang chỉ có 2 bậc `Chỉ xem` / `Sửa`); hàm `deleteExpense` nội bộ ở `cashbook/service.ts` kiểm `payments_pay` (hoặc `skipPermission` trong transaction hoàn phiếu chi như hiện tại). Trên mô tả của `cashbook` và `invoices_delete` ghi chú rõ mối liên hệ này để admin không bao giờ tick nhầm.

---

## 5. Thiết kế chi tiết (Đợt 1)

### 5.1. Mô hình dữ liệu & Chiến lược Migration không gián đoạn

#### Thay đổi Schema (`src/db/schema/users.ts`)
1. **`user_profiles`:**
   - Thêm `allFacilities: boolean('all_facilities').notNull().default(false)`.
   - Bỏ cột `roleId` sau khi chép dữ liệu sang `user_roles` (trong cùng migration).
2. **`user_roles` (bảng mới — liên kết sống nhiều-nhiều):**
   - `userId: uuid('user_id').notNull().references(() => userProfiles.id, { onDelete: 'cascade' })`
   - `roleId: uuid('role_id').notNull().references(() => roles.id, { onDelete: 'cascade' })`
   - Khóa chính kép `(userId, roleId)`, bật RLS (`.enableRLS()`).
3. **`roles`:**
   - Bỏ cột `isSystem` (sau khi đồng bộ `is_admin` và xoá dòng vai trò hệ thống giả).
   - Bỏ ràng buộc SQL viết tay `roles_permissions_check` và `user_permissions_permission_check` để không phải sinh migration mỗi lần thêm mã quyền; tính hợp lệ được kiểm bằng Zod khi ghi và lọc an toàn qua tập `PERMISSIONS` khi đọc `loadAccessContext`.
4. **`user_permissions`:**
   - Giữ nguyên bảng `(user_id, permission)`, đóng vai trò lưu **Quyền cấp riêng (ngoại lệ cộng thêm ngoài vai trò)** của tài khoản.

#### Thuật toán Migration bảo toàn 100% quyền đang chạy
Trong đúng 1 file migration SQL chạy tuần tự:
1. **Bảo toàn Admin:** `UPDATE user_profiles SET is_admin = true WHERE role_id IN (SELECT id FROM roles WHERE is_system = true);`
2. **Bảo toàn `all_facilities`:** Tài khoản không phải admin đang được gán đủ mọi cơ sở đang hoạt động (`is_active = true`, và hệ thống có ít nhất 1 cơ sở active) được cập nhật `all_facilities = true`.
3. **Chuyển `role_id` thành Vai trò sống không làm đổi quyền ai:**
   - Với người có `role_id` (vai trò thường) mà **tập `user_permissions` hiện tại chứa trọn bộ quyền của vai trò đó** (`roles.permissions <@ array_agg(user_permissions.permission)`):
     - Ghi `(user_id, role_id)` vào `user_roles`.
     - Xoá khỏi `user_permissions` các quyền đã có sẵn trong vai trò đó, **chỉ giữ lại phần quyền cộng thêm riêng** (nếu có).
   - Với người từng gắn `role_id` nhưng đã bị **bớt** một số quyền so với mẫu vai trò (`roleModified` theo kiểu giảm bớt):
     - **Không** tự động gắn vào `user_roles` (vì gắn sống sẽ tự cấp lại quyền đã bị admin gỡ trước đó!). Giữ nguyên toàn bộ quyền hiện tại của họ trong `user_permissions` dưới dạng quyền riêng — đảm bảo quyền thực tế trước và sau migration trùng khít 100%.
4. **Chuyển danh sách người duyệt từ `app_settings` sang 2 quyền mới (`hr_attendance_approve`, `hr_advance_approve`):**
   - Đọc `app_settings` khoá `'attendanceCorrectionApprovers'`:
     - Nếu có mảng `userIds` khác rỗng: cấp `hr_attendance_approve` vào `user_permissions` cho đúng các `userId` trong danh sách (trừ admin vì admin mặc nhiên có).
     - Nếu chưa cấu hình hoặc rỗng: cấp `hr_attendance_approve` cho mọi vai trò và tài khoản đang có `hr_attendance`.
   - Đọc `app_settings` khoá `'salaryAdvanceApprovers'`:
     - Nếu có mảng `userIds` khác rỗng: cấp `hr_advance_approve` vào `user_permissions` cho đúng các `userId` trong danh sách (trừ admin).
     - Nếu chưa cấu hình hoặc rỗng: cấp `hr_advance_approve` cho mọi vai trò và tài khoản đang có `payments_approve`.
5. **Quy đổi quyền thu gọn:**
   - Tài khoản/vai trò có `users` (không phải admin) chuyển thành `users_view`.
   - Dọn giá trị `'cashbook_delete'` và `'users'` khỏi `user_permissions` và `roles.permissions`.
   - Xoá dòng `roles` có `is_system = true`, xoá cột `user_profiles.role_id` và `roles.is_system`.

---

### 5.2. Catalog Quyền một nguồn duy nhất (`src/domain/access.ts`)

Thay vì 8 mảng/map rời rạc, định nghĩa duy nhất một mảng cấu trúc `PERMISSION_CATALOG` chia theo 7 nhóm nghiệp vụ, mỗi mục thuộc 1 trong 2 loại:

1. **Trang dữ liệu (`kind: 'page'` — 22 mục):**
   - Khai báo: `id` (mã Sửa, vd `'tenants'`), `section`, `label`, `hasView: boolean`, `hasDelete: boolean`, kèm mô tả **riêng cho từng bậc** (`viewDesc`, `editDesc`, `deleteDesc`) và trường `maskNote?: string` (cảnh báo dữ liệu bị che khi ở mức `Chỉ xem`, ví dụ: *"Mức Chỉ xem sẽ che số CCCD/Passport và ẩn ảnh giấy tờ"*).
   - Bốn bậc chuẩn trên UI:
     - `none` (**Không truy cập**): ẩn khỏi menu, không mở được trang.
     - `view` (**Chỉ xem**): lưu mã `<id>_view`; mở trang, lọc, tìm kiếm, xem chi tiết nhưng không thêm/sửa/xoá.
     - `edit` (**Sửa**): lưu mã `<id>`; tự bao gồm `Chỉ xem`.
     - `delete` (**Sửa & Xoá**): lưu `[<id>, '<id>_delete']`; tự bao gồm `Sửa` và `Chỉ xem`.
2. **Quyền nghiệp vụ & Phê duyệt (`kind: 'action'` — 8 công tắc độc lập):**
   - `payments_approve` — **Duyệt đề nghị chi**: duyệt/từ chối phiếu Đề nghị chi chờ duyệt tại cơ sở được cấp; thấy số tài khoản đầy đủ trên phiếu; không tự duyệt phiếu mình lập (trừ quản trị viên).
   - `payments_pay` — **Chi tiền & Quỹ kế toán**: xác nhận chi các phiếu đã duyệt, quản lý Quỹ kế toán (`/finance-cash`: nạp, rút, đổi phương thức chi, hoàn phiếu đã chi).
   - `finance_internal` — **Tài chính nội bộ**: đánh dấu phiếu lập là "Nội bộ", thấy và xử lý (duyệt/chi theo quyền tương ứng) các phiếu nội bộ của người khác.
   - `hr_advance_approve` — **Duyệt ứng lương**: duyệt/từ chối yêu cầu ứng lương nhân viên gửi; không tự duyệt đơn của mình (trừ quản trị viên).
   - `hr_attendance_approve` — **Duyệt sửa chấm công**: duyệt/từ chối yêu cầu sửa giờ vào/ra ca của nhân viên; không tự duyệt đơn của mình (trừ quản trị viên).
   - `tasks` — **Giao việc**: tạo công việc mới và giao cho nhân viên khác ở trang Công việc (không có quyền này nhân viên vẫn thấy và cập nhật các việc mình được giao hoặc theo dõi).
   - `import` — **Nhập dữ liệu Excel**: nhập hàng loạt phòng, khách, hợp đồng, công nợ, chỉ số, tài sản vào các cơ sở được cấp.
   - `audit` — **Nhật ký toàn hệ thống**: mở trang `/audit` xem toàn bộ lịch sử thao tác của mọi người (không có quyền này vẫn xem được lịch sử sửa của từng dòng ở các trang mình có quyền).

Từ `PERMISSION_CATALOG`, file `access.ts` **tự động sinh ra** `USE_PERMISSIONS`, `VIEW_PERMISSIONS`, `DELETE_PERMISSIONS`, `PERMISSIONS`, `VIEW_PERMISSION_OF`, `DELETE_PERMISSION_OF`, `PERMISSION_LABELS`, `PERMISSION_DESCRIPTIONS` — giữ tương thích 100% cho toàn bộ 142 file đang import.

#### Khóa bẫy `facilityId = null` ở hàm kiểm quyền
Bổ sung quy tắc rõ ràng cho bản ghi có `facilityId: string | null` ngay trong `src/domain/access.ts`:
- `canOnRecord(ctx, perm, facilityId: string | null, nullPolicy: 'all_facilities' | 'admin_only')` (và các bản `canViewOnRecord`, `canDeleteOnRecord`, `assertCanOnRecord`, `assertCanDeleteOnRecord`):
  - Khi `facilityId !== null`: kiểm như `can(ctx, perm, facilityId)`.
  - Khi `facilityId === null` và `nullPolicy === 'all_facilities'` (khoản chi chung, lô mua hàng chung, giao dịch quỹ ngắn hạn không gắn toà): đòi `seesAllFacilities(ctx)` và có quyền `perm`.
  - Khi `facilityId === null` và `nullPolicy === 'admin_only'` (khách mất cơ sở `homeFacilityId = null`): chỉ `ctx.isAdmin`.
- Tuyệt đối không còn truyền `row.facilityId ?? undefined` ở `short-term`, `purchasing`, `cashbook`, `tenants`.

---

### 5.3. Giao diện Phân quyền 3 Khối & Hồ sơ Người dùng tự giải thích

#### Trên Form Người dùng (`UserForm`) và Form Vai trò (`RoleDialog`)
1. **Phần đầu Form Người dùng:**
   - Thông tin cơ bản (`Email`, `Họ tên`, `Mật khẩu`).
   - Công tắc riêng **Quản trị viên toàn hệ thống** (kèm mô tả: *"Toàn quyền trên mọi trang và mọi cơ sở, kể cả cơ sở mở mới; quản lý người dùng, vai trò và chế độ Xem thử quyền"*). Khi bật thì ẩn/khoá phần chọn cơ sở và quyền chi tiết.
   - **Chọn Vai trò (chọn được nhiều vai trò bằng chip bấm bật/tắt):** mỗi chip hiện tên vai trò + số quyền trong vai trò đó (vd: `Kế toán (9)` · `Duyệt ứng lương (1)`), kèm dòng hướng dẫn: *"Khi sửa quyền của một vai trò ở tab Vai trò, mọi tài khoản đang gắn vai trò đó sẽ tự động cập nhật theo."*
2. **Khối 1 — Phạm vi cơ sở (`FacilityScopePicker`):**
   - Hai lựa chọn radio/công tắc rõ ràng:
     - **Tất cả cơ sở (`allFacilities = true`):** mô tả ngay bên dưới *"Truy cập mọi cơ sở hiện tại và cơ sở mở thêm về sau; được thấy và thao tác các khoản Chung không gắn cơ sở."*
     - **Chỉ các cơ sở được chọn:** danh sách chip bật/tắt từng cơ sở (cơ sở ngừng hoạt động ghi nhãn `(ngừng)`), kèm cảnh báo rõ nếu chưa chọn cơ sở nào (*"Chưa chọn cơ sở nào: tài khoản sẽ không thấy dữ liệu gắn theo toà"*).
3. **Khối 2 — Quyền trên các trang dữ liệu (`PermissionMatrix` — phần Trang):**
   - Bảng gom theo nhóm nghiệp vụ, có ô tìm nhanh và nút lọc `Chỉ hiện mục đã cấp`.
   - Mỗi dòng trang có:
     - Cột trái: **Tên trang** + badge nguồn quyền (`Từ vai trò: Kế toán` màu trung tính, hoặc `Cấp riêng` màu nhấn, hoặc `Vai trò + Nâng mức riêng`) + **mô tả của mức đang chọn** + **ghi chú bảo mật** (nếu đang ở mức `Chỉ xem` trên trang có che CCCD / Số TK / giờ công).
     - Cột phải: thanh chọn 1 trong 4 bậc (`Không` · `Chỉ xem` · `Sửa` · `Sửa & Xoá`). Nếu vai trò đã cấp mức `Chỉ xem`, nút `Không` tự khoá và ghi chú *"Đã có từ vai trò [Tên]"*; admin có thể bấm lên `Sửa` để nâng mức riêng cho cá nhân đó (hệ thống tự lưu phần chênh vào `user_permissions`), hoặc bấm `Theo vai trò` để bỏ phần nâng riêng.
4. **Khối 3 — Quyền nghiệp vụ & Phê duyệt (`PermissionMatrix` — phần Hành động):**
   - Danh sách 8 thẻ công tắc gạt (`Switch` / checkbox lớn), mỗi thẻ có tiêu đề đậm, badge nguồn (`Từ vai trò ...` / `Cấp riêng`), và 1–2 câu mô tả rõ ràng ngay bên dưới (không phải rê chuột mới đọc được).
5. **Thẻ "Tổng hợp quyền thực tế" (ngay đầu trang sửa Người dùng & xem nhanh từ bảng Người dùng):**
   - Tóm tắt bằng ngôn ngữ tự nhiên trong 4 dòng để admin đọc lướt 3 giây là nắm trọn:
     - **Phạm vi:** `Tất cả cơ sở (gồm khoản Chung)` hoặc `2 cơ sở: Bình Thạnh, Quận 1`.
     - **Trang sửa/xoá được (N):** liệt kê chip tên trang.
     - **Trang chỉ xem (M):** liệt kê chip tên trang.
     - **Phê duyệt & nghiệp vụ đặc biệt:** `Duyệt đề nghị chi`, `Duyệt ứng lương`, ... + trạng thái `Telegram: @username` + `Hồ sơ nhân sự: Đã liên kết (Nguyễn Văn A)`.

---

### 5.4. Hướng dẫn trực tiếp trên các trang & nút bấm cho Nhân viên

Để nhân viên mở app dùng ngay mà không bỡ ngỡ:

1. **Dải thông báo `<ReadOnlyBanner />` (`src/components/read-only-banner.tsx`):**
   - Đặt ngay dưới `PageHeader` ở các trang danh sách/chi tiết khi người xem có `canView(ctx, perm)` nhưng **không có** `can(ctx, perm)`.
   - Nội dung ngắn gọn, nhất quán theo chuẩn `docs/front-end-design.md` (`rounded-xl border border-border/70 bg-muted/40 px-3.5 py-2 text-[13px] text-muted-foreground`, không màu mè):
     > *"Chế độ chỉ xem — bạn có thể xem và lọc dữ liệu trên trang này. [Câu bổ sung nếu có che dữ liệu, vd: Số CCCD/Passport và ảnh giấy tờ được ẩn bảo mật.] Cần quyền **Sửa [Tên mục]** để thêm hoặc chỉnh sửa."*
2. **Nút kèm lý do khoá `<ActionHint>` (`src/components/action-hint.tsx`) — chạy tốt trên cả điện thoại lẫn máy tính:**
   - Khi một thao tác không làm được vì **luật nghiệp vụ theo tình huống** (khác với thiếu quyền trang — thiếu quyền trang thì ẩn hẳn nút Thêm/Sửa/Xoá):
     - Ví dụ thực tế: nút *Duyệt* trên đơn do chính mình gửi (*"Đơn do chính bạn gửi — cần người duyệt khác xử lý"*); nút *Gửi yêu cầu ứng lương* khi đang có 1 đơn chờ (*"Bạn đang có một yêu cầu chờ duyệt; rút hoặc đợi xử lý xong để gửi mới"*); nút *Xoá phòng* khi còn hợp đồng hiệu lực; nút *Lưu thay đổi* trên hoá đơn thanh lý đã duyệt.
   - Trên máy tính: rê chuột hoặc focus bàn phím vào vùng nút hiện `Popover`/`Tooltip` giải thích lý do.
   - Trên điện thoại (không có hover): bên cạnh nút đang khoá hiện nút biểu tượng nhỏ `?` (`aria-label="Xem lý do chưa thao tác được"`, vùng chạm đủ chuẩn) bấm mở `Popover` giải thích ngay tại chỗ, hoặc hiện dòng chú thích nhỏ `text-xs text-muted-foreground` ngay dưới cụm nút chính.
3. **Rà soát ẩn sạch nút Thêm / Xoá bị sót khi chỉ có quyền `Chỉ xem`:**
   - Vá ngay `src/app/(app)/tenants/page.tsx` (`can(ctx, 'tenants')` mới hiện nút *Thêm khách*; `canDeleteGlobal` chỉ `ctx.isAdmin`), `src/app/(app)/short-term-guests/page.tsx` (`can(ctx, 'short_term_guests')` mới hiện nút *Thêm khách ngắn hạn*; `deletableIds` dùng `canDeleteOnRecord`), `src/app/(app)/short-term-cash/page.tsx` (`canDeleteGlobal` dùng `seesAllFacilities(ctx) && canDelete(...)`), và bổ sung dải `ReadOnlyBanner` đồng bộ.

---

### 5.5. Công cụ `"Soi quyền"` (Permission X-Ray) trên thanh `Xem thử quyền`

Tận dụng hạ tầng `SandboxBanner` có sẵn trên nhánh `feat/quyen-tai-chinh`:

1. **Bộ ghi nhận không ảnh hưởng production (`src/domain/access-trace.ts` + `AsyncLocalStorage` ở `platform`):**
   - Trong `AccessContext` thêm callback tuỳ chọn `trace?: (entry: AccessTraceEntry) => void` — **chỉ được gắn khi `resolveSandbox` dựng ngữ cảnh Xem thử quyền** (`real` user bình thường có `ctx.trace === undefined`, các hàm `can`/`canView`/`canDelete` chỉ tốn đúng 1 phép kiểm `if (ctx.trace)`).
   - Mỗi lần `can`, `canView`, `canDelete`, `seesAllFacilities` hoặc các hàm luật bản ghi trọng tâm (`canSeeRequest`, `canApprove`, `canPay`, `canDecideAdvance`, `canDecideCorrection`, `canViewTenantIdentity`) chạy trong lúc Xem thử quyền, nó đẩy 1 bản ghi gọn vào bộ nhớ tạm của request/phiên xem thử (giới hạn 100 mục gần nhất, gộp trùng theo khoá `kind + permission + facilityId + rule + allowed`).
   - Mỗi mục ghi rõ:
     - `allowed: boolean`
     - `label`: tên quyền hoặc quy tắc tiếng Việt (vd: `Xem Khách thuê`, `Tài chính nội bộ`, `Duyệt đề nghị chi`)
     - `reason`: câu giải thích tiếng Việt cụ thể:
       - Nếu `allowed = true`: *"Đã cấp từ vai trò Kế toán"* / *"Đã cấp riêng"* / *"Phạm vi: Tất cả cơ sở"*.
       - Nếu `allowed = false`: *"Chưa được cấp quyền Tài chính nội bộ"* / *"Cơ sở Quận 3 nằm ngoài phạm vi được cấp"* / *"Cần phạm vi Tất cả cơ sở để thao tác khoản Chung"* / *"Không được tự duyệt đơn do chính mình lập"*.
     - `quickGrant?: { permission?: Permission; facilityId?: string; allFacilities?: boolean }`: gợi ý để bấm **Bật thử** ngay trên thanh Sandbox!
2. **Giao diện nút `"Soi quyền"` trên `SandboxBanner`:**
   - Cạnh nút `Quyền ▾` trên thanh vàng `Xem thử`, thêm nút **`Soi quyền`** (hiện số lượng quy tắc vừa bị chặn trên trang hiện tại, vd: `Soi quyền · 2 chặn ▾`).
   - Bấm mở Popover chia 2 mục rõ ràng:
     - **Đang bị chặn trên trang này** (màu hổ phách/đỏ nhạt): liệt kê từng lý do tiếng Việt; nếu chặn do thiếu quyền hoặc thiếu cơ sở, có nút nhỏ **`+ Bật thử`** ngay bên phải dòng đó để bật tạm trong Sandbox và tải lại trang tức thì!
     - **Đã cho phép trên trang này** (thu gọn được): liệt kê các quyền đã qua kèm nguồn cấp.
   - Chỉnh tạm trên `SandboxBanner` hỗ trợ luôn công tắc **`Tất cả cơ sở`** (`allFacilities` trong `SandboxCookie`) và ma trận 3 khối mới.

---

## 6. Rủi ro & Cách phòng ngừa

| Rủi ro | Cách phòng ngừa trong thiết kế |
|---|---|
| Tài khoản cũ có `role_id` nhưng từng bị admin bỏ bớt quyền so với vai trò gốc: nếu chuyển thẳng sang `user_roles` sống sẽ vô tình cấp lại quyền đã bỏ | Migration kiểm `roles.permissions <@ user_perms`: chỉ gắn `user_roles` sống khi user đang có **đủ hoặc nhiều hơn** quyền của vai trò; nếu thiếu hơn vai trò gốc thì giữ nguyên quyền hiện tại trong `user_permissions` (không tự tăng quyền của bất kỳ ai). |
| Danh sách người duyệt cũ ở `app_settings` đang rỗng (`null`) mang nghĩa "ai có `hr_attendance` / `payments_approve` cũng duyệt được" | Migration xử lý cả 2 nhánh: `app_settings` có danh sách → cấp quyền duyệt mới cho đúng danh sách đó; `app_settings` chưa chọn ai → cấp quyền duyệt mới cho mọi user & vai trò đang có quyền gốc tương ứng. |
| Bộ ghi `Soi quyền` chạy trong Server Component render xong làm sao truyền xuống Client `SandboxBanner` ở `AppLayout` (vì `AppLayout` render song song với `page.tsx`)? | Giải quyết triệt để bằng cách lưu bản chụp trace gần nhất theo `(adminUserId, targetUserId)` trong bộ nhớ tiến trình có TTL ngắn + đọc lại qua endpoint nhẹ hoặc nhúng script/header cuối stream, **và** ghi cả trace của Server Action vừa bấm — không phụ thuộc thứ tự stream giữa `layout.tsx` và `page.tsx`. |
| Quá nhiều dòng trace trùng khi bảng có 200 dòng (vd: `canDelete` gọi 200 lần cho 200 khách) | Gộp trùng theo khoá `(ruleKey, permission, facilityId, allowed)` kèm biến đếm `count` (vd: *"Xoá khách thuê · Cơ sở Bình Thạnh (42 dòng)"*). |

---

## 7. Thiết kế khung cho Đợt 2 & Đợt 3 (Lộ trình nối tiếp không gián đoạn)

> Phần này ghi sẵn định hướng kiến trúc để toàn bộ các đợt sau ăn khớp với Đợt 1, mỗi đợt đều triển khai độc lập và dùng được ngay sau khi xong.

### Đợt 2: Gom gọn 36 mục Menu thành các Không gian có Tab & Trả Cài đặt nghiệp vụ về đúng phân hệ
- **Mục tiêu:** Giảm số mục trên Sidebar và Menu điện thoại từ **36 xuống ~16 mục**, đặc biệt tối ưu cho nhân viên dùng Telegram Mini App trên điện thoại, kèm mô tả đầu mỗi tab.
- **Cách gom không làm gãy thói quen & link cũ:**
  1. **Cổng cá nhân `/me` (`Của tôi` — 1 mục menu thay cho 6 mục):** Gồm các tab `Lịch & Chấm công` · `Lương` · `Ứng lương` · `Nghỉ & Tăng ca` · `Vi phạm`. Mọi URL cũ (`/my-schedule`, `/my-payroll`, `/my-leaves`, `/my-overtime`, `/my-advances`, `/my-violations` — kể cả deep-link Telegram đang dùng) đều `redirect` sang đúng tab tương ứng của `/me`.
  2. **Nhân sự quản lý (3 mục thay cho 8 mục):**
     - `Nhân viên` (`/hr`)
     - `Lịch & Chấm công` (`/hr/timesheet` — có tab `Bảng công & Lịch`, `Ngày nghỉ`, `Tăng ca`, và nút `Cấu hình ca & GPS`)
     - `Bảng lương` (`/hr/payroll` — có tab `Tính lương`, `Thực chi`, `Ứng lương`, `Vi phạm`, và nút `Quy chuẩn ngày lễ & vi phạm`)
  3. **Tài sản & Mua sắm:** Đưa `Danh mục mẫu` (`/catalog`) và `Loại tài sản` thành tab bên trong `/assets` & `/purchasing` (vẫn giữ redirect từ `/catalog`).
  4. **Cài đặt (`/settings`):** Chỉ giữ cài đặt hệ thống toàn cục & tích hợp Bot Telegram; các danh mục nghiệp vụ có thể mở trực tiếp từ nút `Cấu hình` ở đầu phân hệ sở hữu nó.

### Đợt 3: Thống nhất tầng Sổ Quỹ (`Treasury` — tầng thấp)
- **Mục tiêu:** Gỡ kiến trúc "5 ốc đảo tiền tệ" và xoá việc `purchasing` phải ghi nhờ vào `short_term_cash_transactions` không khoá ngoại.
- **Cách làm:** Đặt module `treasury` (Tài khoản quỹ: Quỹ tiền mặt kế toán, Quỹ tiền mặt vận hành theo toà, Tài khoản ngân hàng) ở tầng 3; mọi nghiệp vụ thu khách dài hạn, thu ngắn hạn, chi phiếu thanh toán, chi mua hàng, thực chi lương khi phát sinh dòng tiền thật đều ghi 1 bút toán chuẩn có khoá ngoại vào `treasury_entries`, cho phép xem báo cáo Thu – Chi – Tồn quỹ tức thời toàn công ty hoặc theo từng toà.
