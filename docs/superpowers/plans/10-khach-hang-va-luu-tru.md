# 10 · Hợp nhất hai danh bạ khách thành một mục Khách hàng duy nhất

**Chốt nghiệp vụ gốc (23/12/2026):**
1. Siris **không quản lý đặt phòng / check-in / check-out / xếp phòng khách ngắn hạn** (phần đặt phòng ngắn hạn không nằm trên phần mềm này).
2. Trang `/short-term-guests` trước đây thực chất chỉ là **một danh bạ lưu hồ sơ & giấy tờ khách thứ hai** (có thêm Kênh nhắn tin Zalo/WhatsApp/OTA, Miễn thị thực, Ảnh dấu nhập cảnh) để phục vụ lưu giấy tờ khách, chọn tên khách khi xếp **Dọn phòng (`/housekeeping`)** và khi ghi **Quỹ tiền mặt / Tiền dư khách (`/short-term-cash`)**.
3. Nhân viên quản lý khách dài hạn và ngắn hạn **không phân biệt**. Vì vậy hệ thống **chỉ có một menu `Khách hàng` (`/tenants`), một nút `[+ Thêm khách]`, một form hồ sơ khách và một nhóm quyền `Khách hàng` (`tenants` / `tenants_view` / `tenants_delete`) duy nhất**.
4. **Tuyệt đối không vẽ thêm** bất kỳ nút, form hay trạng thái *"Đăng ký ở ngắn hạn"*, *"Tạo lượt ở"*, *"Lượt ở ngắn hạn"*, *"Xếp phòng / Nhận khách"*, hay khung *"Ở ngắn hạn"* trên trang Phòng.

[Thiết kế](#giao-dien) · [Phân công nghiệp vụ](#van-hanh) · [Dữ liệu và quyền](#thiet-ke) · [Kế hoạch](#thuc-hien) · [Nghiệm thu](#pham-vi) · [Kết quả cũ](#ket-qua)

<a id="giao-dien"></a>

## 1. Một danh bạ Khách hàng, một nút Thêm khách, một hồ sơ duy nhất

```text
Khách hàng                                              [+ Thêm khách]
[Tìm tên, SĐT, giấy tờ, Zalo/OTA, phòng hợp đồng…]   [Cơ sở] [Phòng] [Bộ lọc] [⋯]
Tên · Liên hệ (SĐT / Zalo / OTA) · Loại hồ sơ · Giấy tờ · Phòng thuê / Cọc · Toà · Visa · Tình trạng hồ sơ
```

- **Đầu trang Khách hàng (`/tenants`) chỉ có đúng một nút chính `[+ Thêm khách]`** (ẩn khi tài khoản chỉ có `tenants_view`). Không có nút *"Đăng ký ở ngắn hạn"*.
- **Một form `Thêm / Sửa khách` duy nhất (`TenantForm`):**
  - Lưu được ngay khi chỉ mới có **Họ tên** (trạng thái `Cần bổ sung` — `profileStatus = 'needs_info'`), không bắt bịa số CCCD/Passport hay SĐT khi khách mới nhắn qua Zalo/OTA. Khi đầy đủ trường bắt buộc để ký hợp đồng thì trạng thái tự thành `Đủ` (`complete`).
  - Gộp sẵn các trường trước đây nằm lẻ ở form khách ngắn hạn cũ: **Kênh nhắn tin** (`Zalo`, `WhatsApp`, `KakaoTalk`, `Line`, `Telegram`, `Messenger`, `OTA`, `Khác`) + **SĐT / ID liên hệ**, công tắc **Miễn thị thực (Visa-free)**, hạn Visa.
- **Một trang Hồ sơ khách duy nhất (`/tenants/[id]`):**

| Khối | Nội dung trong Hồ sơ khách |
|---|---|
| **Thông tin & Liên hệ** | Họ tên / Công ty, Quốc tịch, Ngày sinh, Địa chỉ, SĐT, Email, Kênh nhắn tin (Zalo/WhatsApp/OTA + ID liên hệ), Visa / Miễn thị thực, Ghi chú. |
| **Giấy tờ đính kèm** | Số CCCD / Passport / Mã số thuế và toàn bộ ảnh đính kèm: **CCCD / Passport**, **Visa**, **Dấu nhập cảnh** (bao gồm cả ảnh từ hồ sơ ngắn hạn cũ đã nối). Người chỉ có `tenants_view` bị che số giấy tờ (`maskId`) và không xem được ảnh. |
| **Ví khách & Tiền dư** | Hiển thị `Ví hợp đồng` (theo quyền `invoices`/`cashbook`) và `Tiền dư quỹ tiền mặt` (`guest_credits`, theo quyền `short_term_cash`) nếu có. |
| **Hợp đồng thuê** | Danh sách hợp đồng cọc và hợp đồng thuê dài hạn của khách (nếu khách có thuê hợp đồng), kèm `+ Tạo hợp đồng cọc` · `+ Tạo hợp đồng thuê` theo cơ sở nhân viên phụ trách. |
| **Lịch dọn phòng liên quan** | Chỉ hiển thị gọn khi khách có các buổi dọn phòng đã gắn tên ở `/housekeeping`, kèm liên kết mở trang Lịch dọn phòng. Không có khối hay nút *"Lượt ở / Tạo lượt ở"*. |

<a id="van-hanh"></a>

## 2. Cách các màn khác dùng chung mã Khách hàng (`tenants.id`)

| Phân hệ | Cách kết nối sau khi gộp danh bạ |
|---|---|
| **Phòng (`/rooms`)** | Giữ nguyên đúng bản chất: quản lý phòng và trạng thái suy từ **hợp đồng thuê đang hiệu lực & hợp đồng cọc đang chờ**. **Không** có khung *"Ở ngắn hạn"*, không có trạng thái phòng `short_stay`, không có nút *"Đăng ký ở ngắn hạn"*. |
| **Hợp đồng (`/contracts`)** | Chọn khách từ `Khách hàng` qua `CustomerPicker` / `PersonPicker`. Nếu khách đang ở mức `Cần bổ sung` (`needs_info`), mở hộp bổ sung đủ CCCD/Passport + SĐT rồi ký trên chính mã khách đó. |
| **Dọn phòng (`/housekeeping`)** | Khi tạo lịch dọn phòng tự động 4 ngày/lần (`AutoScheduleDialog`), chọn **Cơ sở + Phòng + Từ ngày → Đến ngày** và chọn **Khách hàng** (tuỳ chọn, qua `CustomerPicker` từ bảng `tenants` để lấy tên và kênh Zalo/WhatsApp nhắn báo khách trước ngày dọn). |
| **Quỹ tiền mặt (`/short-term-cash`)** | Khi ghi nhận **Tiền dư khách (`guest_credits`)** hoặc giao dịch liên quan khách, chọn khách từ `CustomerPicker` (`tenants.id`) hoặc nhập tên liên hệ, hiển thị ngược lại trong Hồ sơ khách. |
| **Nhập Excel, Nhắc việc & Telegram** | Nhắc hạn Visa quét trên bảng `tenants` duy nhất. Đường dẫn cũ `/short-term-guests` chuyển về `/tenants`; `/short-term-guests/new` chuyển về `/tenants/new`; `/short-term-guests/[id]` chuyển về `/tenants/[tenantId]` tương ứng. |

<a id="thiet-ke"></a>

## 3. Dữ liệu, dọn phần vẽ thừa và phân quyền

### Dữ liệu

1. **Mở rộng nhẹ bảng `tenants` (`src/db/schema/tenants.ts`):**
   - Thêm `contactChannel: text('contact_channel')` (tuỳ chọn: `'zalo' | 'whatsapp' | 'kakaotalk' | 'line' | 'telegram' | 'messenger' | 'ota' | 'other' | null`) và `contactHandle: text('contact_handle').notNull().default('')` để lưu trực tiếp kênh nhắn tin trên hồ sơ khách.
   - Cho phép `files.meta` của `tenant_document` lưu nhãn `docKind` (`'id_front' | 'visa' | 'entry_stamp'`) để phân loại ảnh Passport/CCCD, Visa và Dấu nhập cảnh ngay trên `TenantDocuments`.
2. **Nối `housekeeping_tasks` và `short_term_guest_credits` trực tiếp vào `tenants.id`:**
   - Thêm cột `tenant_id` (`FK → tenants.id ON DELETE SET NULL`) vào `housekeeping_tasks` và `short_term_guest_credits` (backfill `tenant_id` từ `stay_id → short_term_guests.tenant_id` cho các dòng cũ).
   - Ngừng tạo dòng mới trong `short_term_stays` và `short_term_guests`. Hai bảng cũ chỉ còn giữ dữ liệu lịch sử để tra cứu/phục hồi cho tới khi hoàn tất đối soát `customers:backfill`.
3. **Gỡ bỏ toàn bộ mã nguồn bị vẽ thừa từ giả định "Lượt ở / Xếp phòng ngắn hạn":**
   - Xoá `src/domain/room-overlap.ts`, `src/modules/leasing/server/contracts/stay-conflicts.ts`, `src/modules/short-term/server/stays/room-conflicts.ts`, `src/modules/tenants/domain/stay-chips.ts` cùng các file test của chúng (`room-overlap.test.ts`, `stay-chips.test.ts`).
   - Trả `src/domain/room-status.ts`, `room-view.ts`, `room-cell.tsx` và `src/app/(app)/rooms/[id]/page.tsx` về đúng trạng thái chỉ tính theo hợp đồng thuê và hợp đồng cọc (bỏ trạng thái `short_stay` và bỏ khung *"Ở ngắn hạn"*).
   - Bỏ nút `Đăng ký ở ngắn hạn` trên `src/app/(app)/tenants/page.tsx`, bỏ nút `+ Tạo lượt ở` và dòng *"Lượt ở"* trong `src/app/(app)/tenants/tenant-detail.tsx`, bỏ dải chip booking giả định (`Sắp vào / Chờ xếp phòng`, `ra dd/mm`) trên `tenant-list.tsx` / `tenant-table.tsx`.

<a id="quyen"></a>

### Phân quyền (đã gộp 1–1 về `tenants`)

- Giữ nguyên kết quả migration `0116_gop_quyen_luot_o_vao_khach_hang.sql`: toàn bộ `short_term_guests*` đã quy đổi sang `tenants`, `tenants_view`, `tenants_delete` (**22 nhóm quyền dữ liệu**).
- Trang `Khách hàng` (`/tenants`): mở khi `canView(ctx, 'tenants')`; thêm/sửa/lưu trữ/đối chiếu khi `can(ctx, 'tenants')`; xoá hồ sơ tạo nhầm chưa có tham chiếu khi `canDelete(ctx, 'tenants')` (hồ sơ `homeFacilityId = null` chỉ Admin xét xoá).
- Trang `Dọn phòng` (`/housekeeping`): mở cho `['housekeeping', 'tenants']` (nhân viên Buồng phòng chỉ có `housekeeping` chỉ thấy lịch dọn, không thấy menu và hồ sơ Khách hàng).

<a id="thuc-hien"></a>

## 4. Kế hoạch thực hiện (`P09C` — dọn sạch phần vẽ thừa & hoàn thiện 1 form Khách hàng)

- [x] **P01–P08 & P09B.0 (đã có nền):** Schema `tenants` hỗ trợ `unclassified` / `needs_info`, lưu trữ, đối chiếu, gộp/hoàn tác, `CustomerPicker`, và migration `0116` đã gộp quyền `short_term_guests* → tenants*`, menu chỉ còn 1 mục `Khách hàng`.
- [x] **P09C.1 · Gỡ toàn bộ luồng "Đăng ký ở ngắn hạn / Lượt ở / Trùng phòng" bị vẽ thừa.**
  - Xoá `room-overlap.ts`, `stay-conflicts.ts`, `room-conflicts.ts`, `stay-chips.ts` và các test đi kèm; gỡ `short_stay` khỏi `room-status.ts`, `room-view.ts`, `room-cell.tsx`; gỡ khung *"Ở ngắn hạn"* khỏi `rooms/[id]/page.tsx`.
  - Gỡ nút `Đăng ký ở ngắn hạn` khỏi `tenants/page.tsx` (chỉ hiện nút `Thêm khách` khi `can(ctx, 'tenants')`, sửa `canDeleteGlobal={ctx.isAdmin}`); gỡ nút `+ Tạo lượt ở` khỏi `tenant-detail.tsx`; gỡ chip lọc booking ngắn hạn khỏi `tenant-list.tsx` / `tenant-table.tsx`.
  - Chuyển `/short-term-guests/new` redirect thẳng về `/tenants/new`; `/short-term-guests/[id]` tìm `tenantId` đã nối để redirect về `/tenants/[tenantId]`.
- [x] **P09C.2 · Hợp nhất trường liên hệ & giấy tờ vào 1 form `TenantForm` duy nhất.**
  - Thêm `contactChannel`, `contactHandle` vào `tenants` (sinh migration mới), hiển thị trên `TenantForm`, `TenantTable` và `TenantDetail`.
  - Cho phép `TenantForm` lưu hồ sơ tối thiểu khi chỉ mới nhập Tên (`needs_info`) + bật/tắt `Miễn thị thực` + tải ảnh CCCD/Passport, Visa, Dấu nhập cảnh ngay trong hồ sơ khách.
  - Gỡ khoá cứng `homeFacilityId` khi chọn khách tạo Hợp đồng ở cơ sở khác mà nhân viên phụ trách.
- [x] **P09C.3 · Nối trực tiếp `Dọn phòng` và `Quỹ tiền mặt` vào `tenants.id`.**
  - Thêm `tenant_id` vào `housekeeping_tasks` và `short_term_guest_credits` (kèm backfill từ `stay_id` cũ).
  - Trong `AutoScheduleDialog` (`/housekeeping`) và `GuestCreditDialog` (`/short-term-cash`), dùng `CustomerPicker` chọn trực tiếp từ `tenants` (ngừng ghi mới vào `short_term_stays`).
  - Trong `TenantDetail`, hiển thị `Tiền dư quỹ tiền mặt` cạnh `Ví hợp đồng` và hiển thị danh sách buổi dọn phòng liên quan (nếu có).
- [x] **P09C.4 · Chạy `customers:backfill` nối hết hồ sơ khách ngắn hạn cũ về `tenants` và cập nhật bộ test.**
  - Đảm bảo mọi khách ngắn hạn cũ đều đã thành dòng `tenants` (kèm kênh liên hệ và ảnh giấy tờ/dấu nhập cảnh) hoặc nằm trong hộp `Đối chiếu (N)`.
  - Cập nhật `shared-customers.spec.ts` và các integration test theo đúng mô hình 1 danh bạ Khách hàng thuần khiết.

**Kết quả P09C (24/12/2026):** bốn mục đã xong. `customers:backfill` chạy trên DB thử: mọi khách ngắn hạn cũ đã nối (2/2), chép 2 kênh liên hệ sang hồ sơ, không còn hồ sơ thiếu kênh, không lỗi. DB thử không có ảnh giấy tờ cũ nên phần chuyển ảnh chưa kiểm được trên dữ liệu thật. `shared-customers.spec.ts` 7/7, `customer-backfill.test.ts` 11/11.

<a id="pham-vi"></a>

## 5. Nghiệm thu

| Ca | Tình huống | Kết quả bắt buộc |
|---|---|---|
| H1 | Mở thanh bên, trang `Khách hàng` (`/tenants`) và trang `Phòng` (`/rooms/[id]`) | Chỉ có 1 menu `Khách hàng`, đầu trang chỉ có 1 nút `Thêm khách` (ẩn khi `tenants_view`); trang `Phòng` hoàn toàn không có khung hay nút *"Ở ngắn hạn / Đăng ký ở ngắn hạn"*. |
| H2 | Bấm `Thêm khách`, chỉ nhập Tên + Zalo `@khachA` + tải ảnh Passport & Dấu nhập cảnh (chưa có SĐT hay ngày sinh) | Lưu thành công ngay một khách trạng thái `Cần bổ sung`, hiện đủ liên hệ Zalo và ảnh trong hồ sơ; tìm được theo tên hoặc nick Zalo. |
| H3 | Từ `Dọn phòng` (`/housekeeping`) tạo lịch dọn 4 ngày/lần cho Phòng 204 và chọn khách vừa tạo; từ `Quỹ tiền mặt` ghi 1 khoản Tiền dư cho khách đó | Cả hai gắn trực tiếp với mã khách `tenants.id`; mở Hồ sơ khách thấy ngay khoản Tiền dư và các buổi dọn phòng liên quan. |
| H4 | Khách đó quyết định ký `Hợp đồng thuê` dài hạn (ở cùng toà hoặc sang toà khác mà nhân viên phụ trách) | Chọn đúng mã khách đó, hệ thống báo bổ sung các trường còn thiếu để ký hợp đồng (`needs_info → complete`), ký xong hợp đồng nằm ngay trong cùng Hồ sơ khách. |
| H5 | Mở các link cũ `/short-term-guests`, `/short-term-guests/new`, `/short-term-guests/[id]` và kiểm dữ liệu khách ngắn hạn cũ sau backfill | Link danh sách về `/tenants`, link thêm mới về `/tenants/new`, link chi tiết cũ mở đúng hồ sơ `/tenants/[tenantId]` với đầy đủ ảnh Passport/Visa/Dấu nhập cảnh cũ. |

**Kết quả nghiệm thu (24/12/2026, Claude, DB thử):**

| Ca | Kết quả | Cách kiểm |
|---|---|---|
| H1 | Đạt, trừ ý "ẩn khi chỉ có `tenants_view`" chưa thử | Trên trình duyệt, Admin |
| H2 | Chưa thử tay | Phủ một phần bằng `customers.test.ts` |
| H3 | Chưa thử tay | Phủ bằng `customer-operations.test.ts` |
| H4 | Chưa thử tay | Phủ bằng `contract-customer-readiness.test.ts` |
| H5 | Đạt phần đường dẫn; ảnh giấy tờ cũ không có để kiểm | Trên trình duyệt, Admin |

<a id="ket-qua"></a>

### Ghi chú lịch sử các bước nền đã chạy (23/12/2026)

- **Giữ lại:** Schema nền `tenants` (`needs_info`, `archived_at`, `customer_link_map`, `customer_review_items`, `customer_merges`), `CustomerPicker`, khối `Tiền dư` cạnh `Ví` trong hồ sơ khách, gộp menu `/short-term-guests → /tenants` và migration `0116_gop_quyen_luot_o_vao_khach_hang.sql` (gộp quyền `short_term_guests* → tenants*`).
- **Thu hồi ở `P09C.1`:** Các phần phát sinh do hiểu nhầm `short_term_stays` là phân hệ đặt phòng (`Đăng ký ở ngắn hạn`, `short_stay`, `room-overlap`, `stay-conflicts`, `room-conflicts`, `stay-chips`, khung `Ở ngắn hạn` trên trang Phòng).
