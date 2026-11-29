# Liên hệ, Mua hàng, Bảo trì và vệ sinh định kỳ — thiết kế chung

Ngày: 2026-11-29. Làm một lần cho cả ba phần.

## 1. Mục đích

Nhân viên hiện ghi danh bạ thợ và việc lặp lại trên Lark, tiền mua đồ chi từ quỹ nhưng không gắn với món hàng. Hậu quả: không biết việc này nên gọi ai, ai đã làm lần trước, món đồ nào đã chi bao nhiêu, việc định kỳ nào sắp đến hạn.

Ba phần cần làm:

1. **Liên hệ**: danh bạ thợ, nhà cung cấp, đối tác. Gắn vào sự cố, mua hàng, việc định kỳ. Hồ sơ mỗi người cho thấy họ đã xử lý những việc gì.
2. **Mua hàng**: món hàng là một tài sản tạo trước. Chi tiền luôn gắn với món hàng, chưa có hàng thì chi là đặt cọc. Tiền lấy thẳng từ Quỹ tiền mặt. Có bước nhập kho và phân bổ riêng, và lịch sử mua hàng cho từng món.
3. **Bảo trì, vệ sinh định kỳ**: việc lặp lại gắn với toà hoặc phòng, ghi người làm, giá, ảnh xác minh, và nhắc khi đến hạn.

## 2. Mục tiêu, không làm, và điều coi là thất bại

Mục tiêu
- Mở một sự cố, một món hàng, hoặc một việc định kỳ là thấy ngay người liên quan và gọi được.
- Số dư Quỹ tiền mặt luôn đúng, chỉ có một nơi ghi tiền.
- Việc định kỳ đến hạn hiện ở Nhắc việc trên trang tổng quan.

Không làm (lần này)
- Không có luồng duyệt chi, tạm ứng hay hoàn tiền cho mua hàng (nhân viên chi thẳng từ quỹ).
- Không tự nhập danh bạ từ Lark (nhập tay hoặc nhập Excel sẽ để sau).
- Không gắn việc định kỳ vào từng tài sản (chỉ toà hoặc phòng).
- Không đánh giá, xếp hạng nhà cung cấp.

Coi là thất bại
- Số dư quỹ lệch vì tiền mua hàng nằm ở hai nơi.
- Người chỉ có quyền Tài sản thấy được các giao dịch quỹ không phải của mua hàng.
- Nhắc việc ồn: nhắc việc đã làm rồi hoặc việc đã tắt.

## 3. Ràng buộc từ repo

- Modular monolith, module chỉ import tầng thấp hơn qua cổng công khai (`index.ts`, `actions.ts`, `ui.ts`). Tầng hiện có: 1 platform; 2 users, tenants, facilities, documents; 3 assets, meters; 4 leasing, short-term; 5 import, dashboard, cashbook.
- Quỹ tiền mặt thuộc `short-term` (tầng 4); `assets` ở tầng 3 không gọi lên được.
- Service nhận `(db, ctx, input)`, kiểm quyền bằng `can()/assertCan/assertCanDelete`; action bọc `toActionResult` + `revalidatePath`.
- Mỗi menu có quyền "Dùng" và "Xoá" riêng (`*_delete`); admin qua `is_admin`.
- Thêm mới luôn bằng popup (RouteModal/FormDialog). Sửa, xem, xoá làm trong popup, không tải lại trang.
- Migration sinh bằng `npm run db:generate`, không sửa tay `drizzle/`; chú ý mốc thời gian migration.
- File `register*` phải import trong `src/modules/registrations.ts`; `src/modules/*/server/**/actions.ts` theo quy ước hiện có.
- Cập nhật `MODULE_TIERS` trong `eslint.config.mjs`, bảng module trong `docs/architecture.md` và CLAUDE.md (danh sách mảng và tầng).

## 4. Các cách đã cân nhắc

| Cách | Nội dung | Đánh đổi |
|---|---|---|
| **1 (chọn)** | Ba module mới đúng tầng: `contacts` (2), `maintenance` (4), `purchasing` (5). Mỗi lần chi mua hàng là một dòng chi trong bảng giao dịch quỹ. | Số dư quỹ chỉ một nguồn. Phải mở thêm một đường vào ở `short-term` cho `purchasing`. |
| 2 | Sổ mua hàng riêng, quỹ cộng thêm khi tính số dư. | Làm nhanh hơn nhưng số dư có hai nguồn, dễ lệch, khó kiểm toán. |
| 3 | Nhét vào module có sẵn (`leasing`, `assets`, `facilities`). | Ít file nhất nhưng phạm quy tắc tầng, module vốn đã lớn. |

Người dùng chọn Cách 1 (2026-11-29).

## 5. Phần A — Liên hệ (`contacts`, tầng 2)

**Bảng `contacts`**: tên, số điện thoại (bắt buộc), số điện thoại phụ, nhóm, ghi chú, đang dùng hay lưu trữ, cơ sở phục vụ (tuỳ chọn, trống nghĩa là tất cả).

**Nhóm**: danh mục cố định trong `domain/` (thợ điện, thợ nước, điều hoà, vệ sinh, nhà cung cấp, đối tác, khác). Đây là lựa chọn của mình (calls #1); nhóm có thể mở rộng thành bảng sau nếu cần.

**Bảng liên kết `contact_links`**: `contactId`, `entityType` (`incident` | `asset_purchase` | `maintenance_log`), `entityId`, `role` (vd. "thợ sửa", "nhà cung cấp"), `createdAt`, `createdBy`. Một liên kết đa hình, không khoá ngoại tới bảng của tầng khác (tránh phụ thuộc ngược); module tầng cao hơn tự kiểm tồn tại khi ghi.

**Cổng công khai**: `listContacts`, `getContact`, `linkContact`, `unlinkContact`, `listContactLinks(entityType, ids)`, `listLinksOfContact(contactId)`; UI `ContactPicker` (popup tìm, lọc theo nhóm, giống `picker-dialog`) và `ContactChip` (tên + bấm gọi `tel:`).

**Màn hình** `/contacts`: danh sách dạng dòng, tìm theo tên hoặc số, lọc theo nhóm và cơ sở. Bấm một người mở popup hồ sơ: thông tin, nút gọi, và **lịch sử xử lý** là danh sách mọi liên kết (sự cố, mua hàng, việc định kỳ) theo ngày, mỗi dòng bấm xem nhanh. Sửa, lưu trữ, xoá làm trong popup. Xoá bị chặn nếu đã có liên kết (gợi ý lưu trữ).

**Gắn vào**: sự cố (form báo và sửa sự cố có ô "Người xử lý", chọn nhiều), món mua hàng ("Nhà cung cấp"), lần làm việc định kỳ ("Người làm bên ngoài"). Hồ sơ sự cố hiện chip liên hệ.

## 6. Phần B — Mua hàng (`purchasing`, tầng 5)

### Nguyên tắc
- **Tài sản tạo trước.** Không có khoản chi nào không gắn tài sản. Chưa có hàng thì khoản chi là đặt cọc.
- Tiền lấy thẳng từ Quỹ tiền mặt, không tạm ứng, không duyệt.

### Dữ liệu
- `assets` (tầng 3) thêm: `locationKind = 'unassigned'` (vị trí "chưa xếp", `locationId` = id cơ sở), `status` thêm `ordered` (đã đặt, chưa nhận). Cột mới `receivedOn` (ngày nhập kho), `receivedBy`, `supplierNote` không cần: nhà cung cấp lấy từ `contact_links`.
- `short_term_cash_transactions` (tầng 4) thêm cột nullable `asset_id` (uuid, không khoá ngoại sang `assets` vì short-term không được phụ thuộc lên trên; chỉ là id, ràng buộc kiểm ở service của `purchasing`) và `purchase_kind` (`deposit` | `payment`). Giao dịch có `kind = cash_out`, `categoryId` là danh mục chi "Mua hàng" (tạo sẵn khi seed). CHECK: `purchase_kind` chỉ có khi `asset_id` có, và ngược lại.
- Bảng `asset_purchase_events` (của `purchasing`): lịch sử mua hàng theo từng tài sản. Cột: `assetId`, `type` (`created` | `deposit` | `payment` | `received` | `allocated` | `supplier_set`), `occurredOn`, `amount` (nếu có), `cashTransactionId` (nếu có), `actorId`, `note`, `createdAt`. Số tiền gốc nằm ở giao dịch quỹ; bảng này là dòng thời gian, tiền chỉ để hiển thị và đối chiếu.

### Luồng
1. **Tạo món hàng**: popup "Thêm món cần mua" (tên, loại, cơ sở, giá dự kiến, nhà cung cấp tuỳ chọn). Tạo `assets` ở `unassigned`, `ordered`, ghi event `created`.
2. **Chi tiền**: popup "Chi tiền cho món này": số tiền, ngày, loại (đặt cọc hoặc thanh toán), ghi chú. Hệ thống ghi **một** dòng `cash_out` vào quỹ kèm `asset_id` và `purchase_kind`, đồng thời ghi event. Hai thao tác trong một giao dịch DB.
3. **Nhập kho**: popup "Nhận hàng": ngày nhận, người nhận (mặc định người đang đăng nhập). Tài sản chuyển `ordered` → `in_stock` (đã nhận, chưa xếp), ghi event `received`. Có thể nhập kho khi chưa thanh toán đủ.
4. **Phân bổ**: dùng thao tác chuyển tài sản có sẵn (kho, phòng, khu chung), ghi thêm event `allocated`. Được làm sau, kể cả khi hàng đã dùng.
5. **Chỉnh, huỷ chi**: sửa số tiền hoặc xoá một khoản chi thì sửa chính dòng giao dịch quỹ và event. Xoá khoản chi cần quyền Xoá của Tài sản. Xoá món hàng bị chặn nếu còn khoản chi (phải xoá khoản chi trước).

### Lịch sử mua hàng
Tab "Mua hàng" (cho các món `ordered`/chưa phân bổ, có tổng đã chi) và panel "Lịch sử mua hàng" trong chi tiết tài sản: dòng thời gian các event, tổng đã cọc, tổng đã trả, nhà cung cấp (chip liên hệ), người nhận. Tab Tài sản có bộ lọc "Chưa xếp".

### Quyền (quan trọng)
- Quyền `assets` mới đủ để tạo món hàng và chi tiền cho món hàng thuộc cơ sở của mình, **kể cả khi không có quyền `short_term_cash`**.
- `short-term` mở một hàm công khai hẹp `recordAssetPurchaseCash(db, ctx, input)` chỉ tạo dòng `cash_out` có `asset_id` (không đọc quỹ, không sửa dòng khác). `purchasing` gọi hàm này sau khi tự kiểm quyền `assets` và phạm vi cơ sở.
- Người chỉ có `assets` không thấy danh sách giao dịch quỹ, không thấy số dư; chỉ thấy các khoản chi của chính món hàng. (Giới hạn này là đề xuất của mình.)
- Người có `short_term_cash` thấy các dòng mua hàng trong quỹ như chi bình thường, kèm tên món hàng bấm xem được.
- Xoá khoản chi mua hàng: quyền `assets_delete`. Sửa số tiền: quyền `assets`.

## 7. Phần C — Bảo trì, vệ sinh định kỳ (`maintenance`, tầng 4)

### Dữ liệu
- `maintenance_jobs`: `name`, `facilityId`, `roomId` (null nghĩa là cả toà), `intervalValue` + `intervalUnit` (`day` | `week` | `month` | `year`), `scheduleMode` (`from_completion` | `fixed`), `anchorDate` (mốc cho lịch cố định), `note`, `isActive`, `nextDueOn` (tính sẵn để lọc nhanh), `createdBy`.
- `maintenance_logs`: `jobId`, `doneOn`, `doneByUserId` (nhân viên) hoặc người ngoài qua `contact_links` (`entityType = maintenance_log`), `cost` (nullable), `note`, `createdBy`.
- `maintenance_log_photos`: `logId`, `fileId` (dùng module `documents` / bảng files hiện có để lưu ảnh).

### Quy tắc đến hạn (mỗi việc chọn một)
- **Tính từ ngày làm xong**: hạn kế tiếp = `doneOn` của lần gần nhất + chu kỳ. Chưa làm lần nào: hạn = `anchorDate` (hoặc ngày tạo).
- **Lịch cố định**: hạn nằm trên lưới `anchorDate + k × chu kỳ`, làm trễ không đẩy lưới. Hạn hiện tại là mốc lưới đầu tiên chưa được "phủ" bởi lần làm gần nhất; một lần làm phủ mốc đang chờ nếu `doneOn` rơi vào khoảng từ mốc trước đó đến mốc đang chờ (làm sớm vẫn tính là xong mốc đó). Làm trễ nhiều chu kỳ chỉ tính một lần nợ, các mốc đã trôi bị bỏ qua, không dồn nhắc. Đây là quyết định của mình (mục 11, số 2).
- Logic thuần nằm trong `domain/due-date.ts` có unit test (tháng 28/29/30/31 cắt về ngày cuối tháng).

### Màn hình
- `/maintenance`: danh sách việc, nhóm theo hạn (quá hạn, sắp đến hạn trong 7 ngày, còn lại, đã tắt); lọc theo cơ sở, toà/phòng, trạng thái; bấm một dòng mở popup chi tiết với lịch sử các lần làm.
- Nút nhanh "Ghi đã làm" ngay trên dòng: popup nhỏ gồm ngày (mặc định hôm nay), người làm (tôi, nhân viên khác, hoặc người ngoài chọn từ Liên hệ), giá (tuỳ chọn), ảnh xác minh (tuỳ chọn nhiều ảnh), ghi chú. Ghi xong tính lại `nextDueOn`.
- Trang chi tiết toà, phòng có mục "Bảo trì định kỳ" với lịch sử; hồ sơ liên hệ có các lần người đó làm.
- Ảnh xác minh: **tuỳ chọn mỗi lần ghi**, không bắt buộc (mình đề xuất; nếu bạn muốn bắt buộc cho việc vệ sinh thì cờ theo từng việc `requirePhoto` thêm được dễ).

### Nhắc việc
`dashboard` (tầng 5) đọc `listDueMaintenance(db, ctx, { withinDays })` từ cổng `maintenance` và hiện thành mục trong khối Nhắc việc có sẵn (`domain/reminders.ts`): quá hạn đỏ, sắp đến hạn vàng; bấm vào mở popup "Ghi đã làm". Chỉ hiện việc thuộc cơ sở người dùng được quyền.

## 8. Quyền và menu

Quyền mới (mỗi cái kèm bản `*_delete`): `contacts` (Liên hệ), `maintenance` (Bảo trì định kỳ). Mua hàng dùng quyền `assets`/`assets_delete`, không thêm quyền riêng. Cập nhật `PERMISSION_GROUPS`: thêm nhóm menu "Liên hệ" và "Bảo trì định kỳ" (mình đề xuất đặt chung nhóm "Vận hành" cùng `assets_incidents`; builder chọn chỗ hợp với `nav.ts`). Cập nhật `PERMISSION_LABELS`, `DELETE_PERMISSION_OF`, bảng vai trò mẫu, seed người dùng, và lưới quyền ở form người dùng.

Phạm vi cơ sở: mọi truy vấn liên hệ-liên kết, việc định kỳ, mua hàng lọc theo `facilityIds` của người dùng (liên hệ không cơ sở thì ai có quyền `contacts` đều thấy).

## 9. Thiết kế giao diện

Hướng thiết kế đã có sẵn: `docs/front-end-design.md` (nền `#F6F8F7`, card trắng viền `border-border/70`, không shadow, không gradient, xanh thương hiệu chỉ cho nút chính, tab đang chọn, mục đang chọn và chip trạng thái; Be Vietnam Pro, tiêu đề 20px, số 24px `tabular-nums`, nội dung 14px, nhãn 12–13px chữ thường). Ba màn hình mới **theo đúng hệ này**, không thêm kiểu mới. Chỗ duy nhất được nhấn mạnh riêng là **dòng thời gian mua hàng** (9.2), vì đó là thứ nhân viên cần đọc nhất khi hỏi "món này đã chi bao nhiêu, tới đâu rồi".

### 9.1 Quy tắc chung cho ba màn hình
- Bố cục danh sách: tiêu đề + một dòng mô tả → dải tổng quan → tab → một thanh lọc → bảng → phân trang. Mỗi tab một nút chính, nút phụ dạng outline.
- Mọi ô lọc cao 36px, dùng `Select`/`OptionSelect`. Lọc vị trí là hai dropdown phẳng Toà → Vị trí (phòng, kho, khu chung, chưa xếp).
- Thêm, sửa, xem, xoá đều trong popup (`RouteModal`/`FormDialog`), nhãn trên ô, nút chính ở footer, lỗi hiện trong hộp thoại. Tiền nhập bằng `MoneyInput`, hiện bằng `formatVND`.
- Dưới `lg` bảng thành dòng 2 dòng, không tràn ngang, đủ trường.
- Màu trạng thái chỉ là chip nhạt: xanh (xong, đúng hạn), vàng (sắp đến hạn, còn thiếu), đỏ nhạt (quá hạn), xám (đã tắt, lưu trữ). Không dùng màu để mã hoá thứ khác; vị trí vẫn dùng chip màu theo toà như sự cố (`facility-color`).
- Chữ trong nút và thông báo giữ cùng một động từ: nút "Ghi đã làm" cho ra thông báo "Đã ghi", nút "Chi tiền" cho ra "Đã chi".
- Trạng thái rỗng nói việc cần làm kế tiếp, không than phiền, ví dụ "Chưa có liên hệ nào. Thêm người đầu tiên để gắn vào sự cố." Lỗi nói rõ chuyện gì sai và cách sửa.
- Bàn phím: mọi dòng bấm được là một phần tử focus được, có vòng focus; popup đóng bằng Esc; không dùng chuyển động nào ngoài hiệu ứng mở popup có sẵn.

### 9.2 Mua hàng

**Danh sách** (tab "Mua hàng" trong menu Tài sản). Dải tổng quan 4 ô: đang chờ hàng (số món), tổng đã chi, còn thiếu so với giá dự kiến, hàng đã nhận chưa xếp. Thanh lọc: tìm theo tên, Toà, trạng thái (đã đặt, đã nhận chưa xếp, đã xếp), nhà cung cấp. Nút chính: "Thêm món cần mua".

Bảng:

```
 Món hàng                    Nhà cung cấp     Đã chi / Dự kiến        Trạng thái          Vị trí
 ─────────────────────────────────────────────────────────────────────────────────────────────────
 ☐  Máy lạnh Daikin 1.5HP    Điện lạnh Phát   ████████░░  8.000.000 / 12.000.000   Đã đặt · cọc    Chưa xếp · Bình Thạnh
    TS-0412                  0903 112 233                                                         
 ☐  Nệm Kim Cương 1m6        Nệm Hưng Phú     ██████████  3.500.000 / 3.500.000    Đã nhận chưa xếp   Chưa xếp · Thảo Điền
```
- Cột định danh 2 dòng (tên đậm, mã nhỏ). Nhà cung cấp là chip liên hệ, bấm gọi được.
- "Đã chi / Dự kiến" là thanh tiến độ mảnh 4px màu xanh thương hiệu trên nền xám nhạt, kèm số `tabular-nums` căn phải. Chi vượt dự kiến thì thanh đầy và số chuyển sang đỏ nhạt. Đây là thứ duy nhất ở bảng có dấu hiệu hình ảnh riêng.
- Trạng thái là chip: "Đã đặt" (cọc) vàng khi chưa trả đủ, "Đã đặt" xanh khi đã trả đủ chưa nhận, "Đã nhận chưa xếp" xám, "Đã xếp" xanh.
- Hành động nhanh ngay trên dòng (không giấu trong menu): "Chi tiền" (nút chính của dòng khi chưa trả đủ), "Nhập kho" (khi đã đặt), "Phân bổ" (khi đã nhận chưa xếp). Mỗi dòng chỉ hiện đúng hành động kế tiếp cùng một ghi chú nhỏ "Xem" để mở chi tiết.

**Popup chi tiết món hàng** là chỗ thể hiện nét riêng. Bố cục hai cột trên desktop, một cột trên điện thoại:

```
┌────────────────────────────────────────────────────────────┐
│ Máy lạnh Daikin 1.5HP                      [Chi tiền] [⋯]  │
│ TS-0412 · Điện lạnh Phát  0903 112 233  [Gọi]              │
├───────────────────────────┬────────────────────────────────┤
│ Tổng quan                 │ Lịch sử mua hàng               │
│ Dự kiến      12.000.000   │                                │
│ Đã đặt cọc    5.000.000   │ ● 29/11  Phân bổ vào P.201      │
│ Đã thanh toán 3.000.000   │ │        Minh · chuyển từ Chưa xếp│
│ Còn thiếu     4.000.000   │ ● 27/11  Nhập kho                │
│ ───────────────────────   │ │        nhận bởi Lan             │
│ Vị trí  Chưa xếp          │ ● 25/11  Thanh toán  −3.000.000 │
│ Nhận    27/11 bởi Lan     │ │        từ Quỹ tiền mặt          │
│                           │ ● 20/11  Đặt cọc     −5.000.000 │
│                           │ │        từ Quỹ tiền mặt          │
│                           │ ● 20/11  Tạo món hàng           │
└───────────────────────────┴────────────────────────────────┘
```
- Dòng thời gian: mới nhất ở trên, một trục dọc 1px xám với chấm tròn 8px; chấm xanh cho bước hàng (tạo, nhập kho, phân bổ), chấm xám đậm cho khoản chi. Số tiền chi căn phải, `tabular-nums`, có dấu trừ vì là tiền ra. Mỗi dòng 2 hàng: sự kiện + số tiền, rồi người làm và ghi chú (13px muted).
- Sự kiện chi hiện nút sửa và xoá nhỏ khi rê chuột (luôn hiện trên điện thoại), theo quyền `assets` và `assets_delete`.
- Đây là dòng thời gian thật (có thứ tự thời gian), nên được dùng trục và chấm; các màn hình khác không dùng trang trí này.
- Cột trái cố định khi cuộn cột phải trên desktop.

**Popup "Chi tiền cho món này"**: trường theo thứ tự: loại (hai nút chọn "Đặt cọc" / "Thanh toán", mặc định Đặt cọc nếu chưa nhận hàng, ngược lại Thanh toán), số tiền (MoneyInput, gợi ý "Còn thiếu: 4.000.000" bấm để điền), ngày (hôm nay), ghi chú. Dưới form hiện một dòng nhỏ "Trừ từ Quỹ tiền mặt · cơ sở Bình Thạnh". Người không có quyền xem quỹ thì không thấy số dư quỹ, chỉ thấy dòng đó. Nút chính "Chi tiền". Chi quá số dự kiến vẫn cho nhưng hiện cảnh báo vàng trong form, không chặn.

**Popup "Nhận hàng"**: ngày nhận, người nhận (mặc định tôi), ghi chú. Nút "Nhập kho". Cảnh báo vàng nhẹ nếu chưa trả đủ, không chặn.

**Phân bổ**: dùng popup chuyển vị trí có sẵn của tài sản, thêm ghi chú "đã dùng từ trước" tuỳ chọn.

### 9.3 Liên hệ

**Danh sách** (`/contacts`). Dải tổng quan 4 ô: tổng liên hệ, đang dùng, đã lưu trữ, việc đã xử lý trong 30 ngày. Thanh lọc: tìm theo tên hoặc số, Nhóm, Cơ sở. Nút chính "Thêm liên hệ".

Bảng: cột định danh 2 dòng (tên đậm; nhóm nhỏ), điện thoại (bấm `tel:` trên điện thoại), cơ sở phục vụ (chip, trống = "Tất cả"), "Lần gần nhất" (ngày + loại việc, ví dụ "20/11 · sửa điều hoà P.201"), số lần xử lý căn phải. Dòng bấm mở popup hồ sơ.

**Popup hồ sơ**: đầu popup là tên lớn 20px, nhóm là chip, số điện thoại 16px cùng nút "Gọi" và "Sao chép". Dưới là hai tab "Lịch sử" và "Thông tin".
- "Lịch sử": danh sách dòng mỗi liên kết: ngày, loại (chip: Sự cố, Mua hàng, Bảo trì), tiêu đề việc, vị trí. Bấm một dòng mở xem nhanh bên cạnh (cùng cách xem sự cố cũ đã làm). Tối đa 20 dòng, nút "Xem thêm".
- "Thông tin": chỉnh sửa trực tiếp, lưu trữ, xoá (nút xoá đỏ nhạt cuối popup, mờ nếu đã có liên kết kèm lý do).

**Chọn liên hệ** (`ContactPicker`): popup tìm giống chọn tài sản ở sự cố: ô tìm, lọc nhóm, danh sách dòng "tên · nhóm · số điện thoại", chọn nhiều cho sự cố. Gợi ý lên đầu: người đã xử lý việc tương tự (cùng nhóm theo loại sự cố) và người dùng gần đây. Nút "Thêm liên hệ mới" ngay trong popup chọn, tạo xong tự chọn.

**Chip liên hệ** (`ContactChip`): "Tên · 0903 112 233", bấm để gọi, rê chuột hiện nhóm. Nhỏ, dùng nền xám nhạt, không màu thương hiệu.

### 9.4 Bảo trì định kỳ

**Danh sách** (`/maintenance`). Dải tổng quan 4 ô: quá hạn, đến hạn trong 7 ngày, đã làm trong tháng, tổng chi trong tháng. Số "quá hạn" in màu đỏ nhạt khi > 0, không icon. Tab: "Cần làm" (mặc định), "Tất cả", "Đã tắt". Thanh lọc: tìm, Toà → Vị trí (cả toà hoặc phòng), chu kỳ, người phụ trách. Nút chính "Thêm việc định kỳ".

Tab "Cần làm" nhóm dòng theo hạn, tiêu đề nhóm là chữ thường 13px muted kèm số đếm: "Quá hạn", "Trong 7 ngày", "Sau đó". Mỗi dòng:

```
 Vệ sinh máy lạnh · Phòng 201 · Bình Thạnh        Mỗi 3 tháng, tính từ ngày làm xong
 Hạn 02/12  [Quá hạn 3 ngày]                         Lần trước 02/09 · Anh Tư (thợ ngoài)      [Ghi đã làm]
```
- Dòng 1: tên việc đậm, vị trí là chip màu theo toà. Dòng 2: hạn, chip trạng thái (đỏ nhạt quá hạn, vàng sắp tới, xanh còn xa), lần trước và người làm, nút "Ghi đã làm" là nút nhỏ chính của dòng (xanh).
- Quy tắc đến hạn hiện bằng chữ ngắn ("Mỗi 3 tháng, tính từ ngày làm xong" hoặc "Mỗi 3 tháng, cố định ngày 2"), không dùng icon.
- Đã tắt: dòng mờ 60%, nút "Bật lại".

**Popup "Ghi đã làm"**: một cột, thứ tự: ngày làm (hôm nay), người làm (ba lựa chọn dạng nút phân đoạn "Tôi" / "Nhân viên khác" / "Người ngoài", chọn "Người ngoài" thì hiện `ContactPicker`), giá (tuỳ chọn), ảnh xác minh (vùng thả ảnh, xem trước thu nhỏ 64px, xoá từng ảnh, tải nhiều ảnh), ghi chú. Dưới form hiện dòng xem trước kết quả: "Hạn kế tiếp: 02/03/2027" (tính theo quy tắc của việc) để nhân viên thấy tác dụng trước khi lưu. Nút chính "Ghi đã làm".

**Popup chi tiết việc**: đầu: tên, vị trí, quy tắc, hạn kế tiếp. Nội dung: lịch sử các lần làm dạng danh sách dòng (ngày, người làm là tên hoặc chip liên hệ, giá, số ảnh bấm mở xem). Ảnh mở trong khung xem lớn có mũi tên trái phải. Có nút "Sửa việc", "Tắt việc", "Xoá".

**Form thêm, sửa việc**: tên, vị trí (Toà bắt buộc, Phòng tuỳ chọn, trống = cả toà), chu kỳ (số + đơn vị trong một hàng), quy tắc hạn (hai nút phân đoạn: "Tính từ ngày làm xong" / "Lịch cố định" kèm một dòng giải thích dưới nút đang chọn; chọn "Lịch cố định" thì hiện ô "Ngày bắt đầu"), ghi chú.

**Trên toà, phòng**: mục "Bảo trì định kỳ" là danh sách dòng gọn (tên việc, hạn, lần trước) kèm nút "Ghi đã làm"; không thêm bảng mới.

**Nhắc việc ở tổng quan**: mỗi việc đến hạn là một dòng trong khối Nhắc việc có sẵn, cùng chip và nút "Ghi đã làm" như danh sách; quá hạn xếp trước. Tối đa 5 dòng, nút "Xem tất cả" mở `/maintenance`.

### 9.5 Chỗ gắn liên hệ ở nơi khác
- Form và popup sự cố: ô "Người xử lý" cạnh ô tài sản, cùng kiểu mở popup chọn; trên thẻ sự cố hiện tối đa hai chip liên hệ, vượt thì "+n".
- Chi tiết món hàng: nhà cung cấp là chip ở đầu popup (9.2).
- Lần làm việc định kỳ: người ngoài là chip liên hệ (9.4).

### 9.6 Điện thoại
Dải tổng quan 2 cột. Bảng thành dòng 2 dòng. Nút hành động nhanh nằm ở dòng dưới, rộng đủ ngón tay (cao 40px). Số điện thoại luôn là liên kết gọi. Popup chiếm gần toàn màn hình, nút chính dính đáy popup. Dòng thời gian mua hàng thành một cột, tiền ở cuối dòng.

### 9.7 Điều không làm về giao diện
Không icon trong ô màu, không gradient, không thẻ card bo tròn cho từng việc (dùng dòng), không số thứ tự trang trí, không nhãn in hoa, không chuyển động ngoài hiệu ứng mở popup có sẵn.

## 10. Kiểm thử cần có
- Unit: `due-date` (hai chế độ, tháng ngắn, làm trễ, làm sớm), nhóm liên hệ, quy tắc đặt cọc/thanh toán.
- Integration (PGlite): tạo món hàng → cọc → thanh toán → nhập kho → phân bổ, số dư quỹ đúng; người chỉ có `assets` chi được nhưng không đọc được quỹ; người khác cơ sở bị chặn; xoá khoản chi cập nhật số dư; liên hệ có liên kết không xoá được; ghi việc định kỳ cập nhật `nextDueOn`; nhắc việc chỉ trả việc đến hạn trong phạm vi.
- E2E: popup tạo món hàng, chi tiền, nhập kho; ghi đã làm việc định kỳ kèm ảnh (viết, chưa chạy theo quy trình repo).

## 11. Điều để người xây quyết

- Chi tiết điểm ảnh còn lại của từng màn hình (khoảng cách, thứ tự cột trên điện thoại) theo mục 9 và `docs/front-end-design.md`.
- Tên nhóm menu và vị trí trong sidebar.
- Danh mục chi "Mua hàng" tạo ở migration hay seed (khuyến nghị: seed nếu thiếu khi gọi hàm chi lần đầu).
- Cách kiểm `asset_id` hợp lệ khi `short-term` không import `assets` (khuyến nghị: `purchasing` kiểm trước khi gọi).

## 12. Các lựa chọn mình đã tự quyết (để bạn soát)

1. Nhóm liên hệ là danh mục cố định, chưa phải bảng cấu hình.
2. Lịch cố định: làm trễ nhiều chu kỳ chỉ tính một lần nợ, không dồn.
3. Ảnh xác minh tuỳ chọn.
4. Người chỉ có quyền Tài sản không thấy quỹ ngoài các khoản mua hàng.
5. Người làm việc định kỳ có thể là nhân viên hoặc người ngoài từ Liên hệ.
6. Không cần quyền riêng cho Mua hàng, dùng quyền Tài sản.
7. Nhập kho khi chưa trả đủ là được.
