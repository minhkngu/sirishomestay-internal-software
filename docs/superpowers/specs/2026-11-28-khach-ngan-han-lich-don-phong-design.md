# Thiết kế: Hồ sơ khách Check-in ngắn hạn & Lịch dọn phòng (Housekeeping)

Ngày tạo: 2026-11-28  
Trạng thái: Chờ duyệt thiết kế  
Phạm vi: Giai đoạn 1 — Phân hệ Khách ngắn hạn (`short-term`)

---

## 1. Mục đích & Lý do (Intent & Why)

Triển khai giai đoạn 1 của phân hệ **Khách ngắn hạn** trên hệ thống Siris PMS, tập trung vào hai nhu cầu vận hành cấp thiết nhất:
1. **Hồ sơ khách Check-in ngắn hạn:** Cho phép lễ tân/CSKH ghi nhận nhanh lượt khách lưu trú theo ngày trên danh mục Cơ sở & Phòng hiện có (`facilities`, `rooms`), lưu thông tin và giấy tờ của **tất cả khách** trong phòng tách biệt hoàn toàn với bảng khách dài hạn (`tenants`).
2. **Lịch dọn phòng (Housekeeping):** Tự động hoá lịch dọn định kỳ mỗi 4 ngày từ ngày nhận phòng (và khi gia hạn), cung cấp giao diện lịch theo tháng hỗ trợ kéo thả, liên kết trực tiếp tới hồ sơ khách, cùng tab **Lịch dọn ngày mai** để lễ tân thông báo trước cho khách và đồng bộ trạng thái *Đã dọn* / *Báo không dọn* cho bộ phận buồng phòng.

---

## 2. Mục tiêu, Ngoài phạm vi & Tránh phạm phải

### Mục tiêu
- Tạo lượt lưu trú ngắn hạn gắn với Cơ sở & Phòng hiện có; **không chặn trùng phòng** với hợp đồng dài hạn hoặc giữa các lượt ngắn hạn.
- Lưu hồ sơ cho **tất cả khách** trong cùng lượt lưu trú (tách hoàn toàn với `tenants` dài hạn): họ tên, quốc tịch, SĐT/email, số & ảnh Passport/CCCD, ảnh dấu nhập cảnh, tick `Visa-free` (bỏ qua thông tin & ảnh Visa khi tick), và kênh nhắn tin liên hệ chính của lượt ở. Nhập liệu gọn nhẹ: chỉ bắt buộc cơ sở, phòng, ngày đến/đi và họ tên khách; mọi trường và ảnh khác đều tuỳ chọn, có thể bổ sung sau.
- Tự động sinh lịch dọn mỗi 4 ngày từ ngày check-in (`D+4, D+8... < checkOutDate`, không tạo vào ngày check-out); khi gia hạn sinh tiếp `+4` từ ngày của lượt dọn gần nhất (hoặc từ `checkInDate` nếu chưa có lượt nào); khi rút ngắn ngày ở / check-out sớm / huỷ thì xoá các lượt dọn tự động chưa làm.
- Hỗ trợ **đổi phòng** cho lượt lưu trú ngắn hạn và hiển thị **nút cảnh báo trên Lịch dọn phòng** khi phát hiện lượt dọn cũ chưa được xoá sau khi khách đã đổi phòng, cho phép nhân viên bấm xoá nhanh lịch cũ.
- Giao diện **Lịch dọn theo tháng** hỗ trợ kéo thả (drag & drop) để dời ngày hoặc đổi thứ tự ưu tiên trong ngày, gán nhân viên buồng phòng, tick `Đã dọn` / `Báo không dọn`, ghi chú, và có **link liên kết sang thông tin khách**.
- Tab **Lịch dọn ngày mai** (`todayVN() + 1`) hiện sẵn kênh nhắn tin, nút copy mẫu tin nhắn báo lịch dọn, tick `Đã thông báo khách`, tick `Khách báo không dọn` và ghi chú đồng bộ sang buồng phòng.
- Phân quyền tách riêng `short_term_guests` và `housekeeping`.

### Ngoài phạm vi (làm ở đợt sau)
- Đặt phòng trước & Booking Calendar / quản lý kênh OTA.
- Thu tiền phòng/phụ thu theo lượt, kiểm minibar/vật tư và đồng bộ Thu chi (`cashbook`).
- Chặn trùng phòng 2 chiều với phân hệ dài hạn (`leasing`, `/contracts`, `/rooms`).
- Cảnh báo thiếu giấy tờ hay cảnh báo sắp hết hạn visa.
- Tự động gửi tin nhắn qua API Zalo/WhatsApp/OTA (chỉ copy mẫu tin nhắn và đánh dấu đã thông báo).

### Tránh phạm phải (Anti-goals)
- Không lộ số/ảnh Passport, dấu nhập cảnh, Visa cho nhân viên chỉ có quyền `housekeeping`.
- Không trộn khách ngắn hạn vào bảng `tenants` dài hạn.
- Không sửa luồng hay dữ liệu của phân hệ dài hạn (`leasing`).
- Không phá vỡ luật tầng/import của modular monolith (`eslint-plugin-boundaries`, `tests/unit/architecture/modules.test.ts`).

---

## 3. Ràng buộc kỹ thuật

- **Kiến trúc modular monolith:** Tổ chức theo `src/modules/<tên>/` gồm `domain/`, `server/`, `ui/` và 3 cổng `index.ts`, `actions.ts`, `ui.ts`; khai báo thứ tự tầng trong `MODULE_TIERS` tại `eslint.config.mjs`; đăng ký side-effect (nếu có `register*`) trong `src/modules/registrations.ts`.
- **Lưu trữ ảnh giấy tờ:** Dùng bảng `files` và cơ chế `STORAGE_DRIVER` hiện có; thêm `ownerType = 'short_term_guest_document'` trong `src/modules/platform/server/files/owners.ts` (gắn quyền `short_term_guests`, thêm vào `IMAGE_OWNERS`, `ALLOWED_TYPES` chỉ nhận WebP/JPEG/PNG).
- **Popup thêm mới theo quy ước repo:**
  - Form tạo lượt lưu trú cần dữ liệu cơ sở/phòng từ server: dùng `RouteModal` qua `@modal/(.)short-term-guests/new` bọc component dùng chung với `/short-term-guests/new`.
  - Form ngắn tự chứa (sửa ngày ở/gia hạn, thêm lượt dọn thủ công, chi tiết lượt dọn): dùng `FormDialog` / `Dialog`.
- **Giao diện & Ngôn ngữ:** Tuân thủ `docs/front-end-design.md` (`Select` của app, không dùng `<select>` native cho bộ lọc, bảng `rounded-2xl border`, thiết kế responsive trên điện thoại). Toàn bộ chuỗi giao diện, comment và commit bằng tiếng Việt; ngày hiện tại dùng múi giờ `VN_TIME_ZONE` (`todayVN()`).

---

## 4. Các hướng kiến trúc đã cân nhắc (Approaches)

1. **Hướng 1 — Một module mới `short-term` ở tầng 4 (Đã chọn):**
   - Đặt `short-term` ở tầng 4 trong `MODULE_TIERS` (ngang hàng `leasing`, dưới `dashboard` tầng 5), gom `stays`, `guests` và `housekeeping`.
   - Cài `@dnd-kit/core` + `@dnd-kit/sortable` cho kéo thả trên lịch tháng (hỗ trợ cả chuột và cảm ứng).
   - *Lý do chọn:* Tạo lượt ở / Gia hạn / Trả phòng ghi nguyên tử vào cả lượt ở, danh sách khách và chuỗi lịch dọn trong cùng 1 transaction; lịch dọn đọc trực tiếp thông tin khách & kênh nhắn tin; dễ mở rộng thêm Booking/Thu phí ngắn hạn ở đợt sau.
   - *Đánh đổi:* Nếu sau này muốn dùng chung lịch dọn cho phòng dài hạn thì mới cần tách hoặc mở rộng thêm.

2. **Hướng 2 — Tách 2 module `short-term` (tầng 3) và `housekeeping` (tầng 4) (Đã loại):**
   - *Lý do loại:* Tầng 3 không gọi trực tiếp được tầng 4 nên khi tạo lượt ở / gia hạn phải viết cơ chế hook đăng ký qua `registrations.ts`, tăng độ phức tạp không cần thiết khi chưa có nhu cầu lịch dọn cho dài hạn.

3. **Hướng 3 — Nhét vào module `leasing` hiện có (Đã loại):**
   - *Lý do loại:* Làm phình module dài hạn và lẫn ranh giới nghiệp vụ cũng như phân quyền.

---

## 5. Thiết kế chi tiết

### 5.1. Phân quyền (`src/domain/access.ts`)

Thêm 2 nhóm quyền mới vào `PERMISSIONS`:
- `short_term_guests` — nhãn `"Khách ngắn hạn"`, mô tả `"Xem và sửa hồ sơ khách ngắn hạn, giấy tờ tuỳ thân"`.
- `housekeeping` — nhãn `"Dọn phòng"`, mô tả `"Xem lịch dọn phòng, phân công, đánh dấu đã dọn / báo không dọn"`.

**Quy tắc truy cập (Đề xuất thiết kế):**
- Mọi dữ liệu đều kiểm tra phạm vi cơ sở (`user_facilities`) qua `assertCan` / `facilityScope`.
- Trang `/short-term-guests`, `/short-term-guests/[id]` và API tải/xem tệp `short_term_guest_document`: yêu cầu `short_term_guests`.
- Trang `/housekeeping`: mở cho người có `housekeeping` **HOẶC** `short_term_guests` (cập nhật `NavItem` hỗ trợ `requires?: Permission | Permission[]`).
- Trong `/housekeeping`:
  - Thao tác buồng phòng (`Đã dọn`, kéo thả dời ngày/đổi thứ tự, gán nhân viên, thêm/xoá lượt dọn): yêu cầu `housekeeping`.
  - Thao tác báo khách trên tab `Lịch dọn ngày mai` (`Đã thông báo khách`, `Khách báo không dọn`, ghi chú): cho phép cả `housekeeping` và `short_term_guests` để lễ tân thao tác mà không cần cấp quyền buồng phòng.
  - **Bảo mật giấy tờ:** Link bấm sang `/short-term-guests/[stayId]` chỉ hiện khi người dùng có quyền `short_term_guests`. Người chỉ có `housekeeping` chỉ nhận về tên khách đại diện, mã phòng, kênh nhắn tin và ghi chú dọn phòng — tuyệt đối không trả số/ảnh Passport, dấu nhập cảnh hay Visa trong payload server.

### 5.2. Mô hình dữ liệu (`src/db/schema/short-term.ts`)

1. **`short_term_stays`** (Lượt lưu trú ngắn hạn):
   - `id`: `uuid` PK `defaultRandom()`
   - `facilityId`: `uuid` NOT NULL FK → `facilities.id`
   - `roomId`: `uuid` NOT NULL FK → `rooms.id`
   - `checkInDate`: `date` (`mode: 'string'`) NOT NULL
   - `checkOutDate`: `date` (`mode: 'string'`) NOT NULL *(check `check_out_date > check_in_date`)*
   - `status`: `text` (`'checked_in' | 'checked_out' | 'cancelled'`) NOT NULL default `'checked_in'`
   - `contactChannel`: `text` (`'zalo' | 'whatsapp' | 'kakaotalk' | 'line' | 'telegram' | 'messenger' | 'ota' | 'other'`) NOT NULL default `'zalo'`
   - `contactHandle`: `text` NOT NULL default `''`
   - `note`: `text` NOT NULL default `''`
   - `checkedOutAt`: `timestamp` (`withTimezone: true`) nullable
   - `createdBy`: `uuid` NOT NULL
   - `isDemo`: `boolean` NOT NULL default `false`
   - `createdAt`, `updatedAt`: `timestamp` (`withTimezone: true`) NOT NULL `defaultNow()`
   - *Không chặn trùng phòng:* Cho phép chọn trực tiếp cơ sở và phòng từ danh mục `facilities` / `rooms` hiện có mà không kiểm tra xung đột với `leases`, `deposit_contracts` hay các `short_term_stays` khác.

2. **`short_term_guests`** (Khách trong lượt lưu trú — tách hoàn toàn với `tenants`):
   - `id`: `uuid` PK `defaultRandom()`
   - `stayId`: `uuid` NOT NULL FK → `short_term_stays.id` (`onDelete: 'cascade'`)
   - `isPrimary`: `boolean` NOT NULL default `false`
   - `fullName`: `text` NOT NULL
   - `nationality`: `text` NOT NULL default `''`
   - `phone`: `text` NOT NULL default `''`
   - `email`: `text` NOT NULL default `''`
   - `idType`: `text` (`'passport' | 'cccd'`) NOT NULL default `'passport'`
   - `idNumber`: `text` NOT NULL default `''`
   - `isVisaFree`: `boolean` NOT NULL default `false`
   - `visaExpiry`: `date` (`mode: 'string'`) nullable
   - `note`: `text` NOT NULL default `''`
   - `createdAt`, `updatedAt`: `timestamp` (`withTimezone: true`) NOT NULL `defaultNow()`
   - *Trường bắt buộc tối thiểu:* Chỉ bắt buộc `facilityId`, `roomId`, `checkInDate`, `checkOutDate` (`checkOutDate > checkInDate`) và `fullName` của ít nhất 1 khách. Mọi thông tin khác (`nationality`, `phone`, `email`, `idNumber`, `visaExpiry`) và ảnh giấy tờ đều tuỳ chọn, không chặn lưu.
   - *Quy tắc Visa:* Khi `isVisaFree = true`, ẩn phần nhập ngày hết hạn & ảnh visa trên giao diện và service tự ép `visaExpiry = null`.
   - *Ảnh giấy tờ:* Lưu qua bảng `files` với `ownerType = 'short_term_guest_document'`, `ownerId = guest.id`, `facilityId = stay.facilityId`, `meta = { docKind: 'id_front' | 'entry_stamp' | 'visa' }`.

3. **`housekeeping_tasks`** (Lượt dọn phòng):
   - `id`: `uuid` PK `defaultRandom()`
   - `facilityId`: `uuid` NOT NULL FK → `facilities.id`
   - `roomId`: `uuid` NOT NULL FK → `rooms.id`
   - `stayId`: `uuid` nullable FK → `short_term_stays.id` (`onDelete: 'set null'`)
   - `scheduledDate`: `date` (`mode: 'string'`) NOT NULL
   - `sortOrder`: `integer` NOT NULL default `0`
   - `source`: `text` (`'auto' | 'manual'`) NOT NULL default `'auto'`
   - `status`: `text` (`'pending' | 'done' | 'declined'`) NOT NULL default `'pending'`
   - `assignedTo`: `uuid` nullable FK → `user_profiles.id` (`onDelete: 'set null'`)
   - `completedBy`: `uuid` nullable
   - `completedAt`: `timestamp` (`withTimezone: true`) nullable
   - `guestNotifiedAt`: `timestamp` (`withTimezone: true`) nullable
   - `guestNotifiedBy`: `uuid` nullable
   - `note`: `text` NOT NULL default `''`
   - `isDemo`: `boolean` NOT NULL default `false`
   - `createdAt`, `updatedAt`: `timestamp` (`withTimezone: true`) NOT NULL `defaultNow()`

### 5.3. Quy tắc tự động sinh & cập nhật lịch dọn (`src/modules/short-term/domain/housekeeping-schedule.ts`)

- **Khi tạo lượt lưu trú:** Sinh các ngày `checkInDate + 4k` (`k >= 1`) sao cho `< checkOutDate`. Không tạo lượt vào ngày `checkOutDate`.
- **Gia hạn (`newCheckOutDate > oldCheckOutDate`):** Lấy ngày lớn nhất (`maxScheduledDate`) trong tất cả lượt dọn hiện có của `stayId` (kể cả lượt đã kéo thả, đã dọn hoặc báo không dọn); nếu chưa có lượt nào thì lấy `checkInDate`. Sinh tiếp `+4, +8...` sao cho `< newCheckOutDate`.
- **Rút ngắn ngày ở / Check-out sớm / Huỷ lượt ở:** Xoá các lượt có `source = 'auto'` và `status = 'pending'` với `scheduledDate >= effectiveEndDate` (giữ nguyên lượt đã `done`/`declined` và lượt `manual`). Khi huỷ lượt ở (`cancelled`), xoá toàn bộ lượt `source = 'auto'` và `status = 'pending'` của lượt đó.
- **Chuyển trạng thái lượt dọn:** `done` và `declined` loại trừ nhau (tick cái này tự bỏ cái kia; bỏ tick quay về `pending`). Khi tick `done` lưu `completedBy = ctx.userId`, `completedAt = now`; bỏ `done` thì xoá 2 trường đó.
- **Cảnh báo lịch cũ khi khách đổi phòng (Đề xuất thiết kế):** Phát hiện 2 trường hợp lượt dọn `pending` bị sót ở phòng cũ:
  1. *Đổi phòng trên cùng lượt lưu trú:* `task.roomId !== stay.roomId` (lượt dọn `pending` vẫn còn nằm ở phòng cũ sau khi lượt ở đã đổi sang phòng mới).
  2. *Tạo lượt mới ở phòng khác mà quên xoá lịch/lượt cũ:* lượt dọn `pending` thuộc một lượt ở có khách đại diện trùng định danh (trùng `idNumber` không rỗng, hoặc trùng `contactHandle` không rỗng, hoặc trùng `fullName` chuẩn hoá) với một lượt `checked_in` mới hơn ở phòng khác trong cùng cơ sở có khoảng ngày giao nhau.
  Khi phát hiện, hệ thống gắn cờ cảnh báo kèm phòng mới (`P.xxx`) để giao diện hiển thị **nút cảnh báo** ngay trên thẻ/dòng dọn phòng cho phép xoá nhanh lịch cũ.

### 5.4. Giao diện & Luồng người dùng

1. **Trang `/short-term-guests` (Khách ngắn hạn):**
   - Bố cục theo `docs/front-end-design.md`: tiêu đề → dải tổng quan gọn (Đang ở, Trả phòng hôm nay, Tổng khách đang ở) → thanh lọc (Cơ sở, Trạng thái, ô tìm kiếm) → bảng danh sách lượt lưu trú (Phòng · Cơ sở, Khách đại diện + tổng số khách, Check-in – Check-out, Kênh nhắn tin, Trạng thái).
   - Nút `+ Thêm khách ngắn hạn` mở `RouteModal` (`/short-term-guests/new` + `@modal/(.)short-term-guests/new`) cho phép chọn cơ sở/phòng, nhập ngày đến/đi, kênh nhắn tin và thêm 1 hoặc nhiều khách (họ tên bắt buộc; giấy tờ, ảnh Passport/CCCD, dấu nhập cảnh, Visa / `Visa-free` đều tuỳ chọn).
   - **Trang chi tiết `/short-term-guests/[id]` (Đề xuất thiết kế):** Hiển thị thông tin lượt ở, danh sách từng khách + ảnh giấy tờ (có thể thêm/sửa/xoá khách và tải/xoá ảnh), nút **Đổi phòng** (`FormDialog` chọn phòng mới, kèm tuỳ chọn chuyển/xoá lịch dọn `pending` cũ hoặc giữ nguyên để tự xử lý trên lịch dọn), nút **Sửa ngày ở / Gia hạn** (`FormDialog` hiện preview các ngày dọn mới sẽ sinh hoặc lượt dọn tự động sẽ cắt bớt), nút **Đã trả phòng** (`checked_out`), nút **Huỷ lượt ở** (`cancelled`), và danh sách lượt dọn phòng gắn với lượt ở này.

2. **Trang `/housekeeping` (Lịch dọn phòng):**
   - **Tab 1 — Lịch dọn (Theo tháng):**
     - Thanh lọc: Cơ sở, Trạng thái (`Cần dọn` / `Đã dọn` / `Không dọn`), Nhân viên phụ trách, điều hướng `< Tháng MM/YYYY >`, nút `Hôm nay`, và nút `+ Thêm lượt dọn` (`FormDialog`).
     - **Lượt dọn thủ công (`+ Thêm lượt dọn`) (Đề xuất thiết kế):** Cho phép chọn bất kỳ phòng nào trong cơ sở được phân quyền; nếu phòng đang có lượt ngắn hạn `checked_in` thì tự động gắn `stayId` của lượt đó (để hiện tên khách & kênh nhắn tin), nếu phòng không có lượt ở ngắn hạn thì `stayId = null`.
     - Lưới lịch tháng 7 cột (T2–CN): mỗi ô ngày hiển thị danh sách thẻ phòng (mã phòng, tên khách đại diện nếu có, chip trạng thái, nhân viên phụ trách). Nếu lượt dọn bị gắn cờ lịch cũ do khách đã đổi phòng, thẻ hiện **nút cảnh báo** (vd *"Khách đã đổi sang P.xxx — Xoá lịch cũ"*) và thanh đầu trang hiện số lượng cảnh báo để lọc/xử lý nhanh.
     - Kéo thả bằng `@dnd-kit`: kéo thẻ sang ô ngày khác để dời `scheduledDate`, hoặc kéo lên/xuống trong cùng ngày để đổi `sortOrder`.
     - Bấm vào thẻ mở `Dialog` chi tiết: tick `Đã dọn`, tick `Báo không dọn`, gán nhân viên (từ `user_profiles` có quyền tại cơ sở), sửa ghi chú, xoá lượt dọn (hoặc nút xoá nhanh lịch cũ nếu có cảnh báo đổi phòng), và link bấm tới `/short-term-guests/[stayId]` (khi có `stayId` và người dùng có quyền `short_term_guests`).
     - Trên màn hình nhỏ (`< lg`): hiển thị lịch tháng thu gọn để chọn ngày và danh sách thẻ của ngày đang chọn bên dưới để thao tác thuận tiện trên điện thoại.
   - **Tab 2 — Lịch dọn ngày mai:**
     - Tự động liệt kê các phòng có lịch dọn vào `todayVN() + 1` theo cơ sở.
     - Mỗi dòng hiện mã phòng · cơ sở, tên khách đại diện (link tới hồ sơ nếu có quyền), kênh nhắn tin + SĐT/ID, nút **Copy tin nhắn** (tự điền biến `{{room_code}}`, `{{guest_name}}`, `{{cleaning_date}}`), tick `Đã thông báo khách`, tick `Khách báo không dọn`, ô ghi chú nhanh, và **nút cảnh báo xoá lịch cũ** nếu phát hiện khách của phòng đó đã chuyển sang phòng khác.

3. **Cài đặt & Nhắc việc (Đề xuất thiết kế):**
   - Lưu trong `app_settings`: `housekeepingMessageTemplate` (mẫu tin nhắn mặc định song ngữ Việt/Anh, admin sửa được trong `/settings`) và `housekeepingReminderHour` (mốc giờ nhắc theo giờ VN, mặc định `17` = `17:00`).
   - `getDashboard` (`src/modules/dashboard`): sau mốc giờ cấu hình theo giờ VN, nếu `todayVN() + 1` còn lượt dọn `status = 'pending'` chưa `guestNotifiedAt`, hiển thị 1 thẻ nhắc việc cho người có quyền `housekeeping` hoặc `short_term_guests`, bấm vào mở `/housekeeping?tab=tomorrow`. Không sửa số liệu phòng hay logic khác trên Dashboard.

---

## 6. Phần để lại cho người triển khai (What's left to the builder)

- Chi tiết component/hook nội bộ cho `@dnd-kit` (`PointerSensor` + `TouchSensor`, optimistic UI khi kéo thả và xử lý lỗi rollback).
- Chi tiết màu sắc chip trạng thái theo `docs/front-end-design.md`.
- Cấu trúc unit tests (quy tắc sinh lịch 4 ngày, gia hạn, rút ngắn/check-out sớm, `Visa-free`) và integration tests (PGlite) trong `tests/`.
- Cập nhật `eslint.config.mjs` (`MODULE_TIERS`), `docs/architecture.md`, `CLAUDE.md` và `src/modules/registrations.ts`.
