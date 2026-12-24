# Quy tắc thiết kế giao diện

### Bố cục trang danh sách
- Thứ tự: tiêu đề + dòng mô tả ngắn → dải tổng quan → tab → một thanh lọc → bảng → phân trang. Không thêm panel/cây lọc bên cạnh.
- Mỗi tab chỉ một nút chính; nút phụ dùng outline/ghost.
- Tab là liên kết tới trang khác thì dùng `LinkTabs` (`src/components/link-tabs.tsx`); các trang gộp chung một mục menu khai ở `SPACES` và hiện tab qua `SpaceTabs`, giữ `?month=` khi đổi tab.
- Dải tổng quan là một khung chia ô (2 cột trên điện thoại, 4 cột trên desktop): nhãn 13px, số 24px `tabular-nums`, đơn vị nhỏ màu muted. Không icon trong ô, không lặp lại số đếm ở toolbar hay tab.
- Số trong dải tổng quan và bảng luôn tính từ dữ liệu đang lọc, không viết cứng.

### Bộ lọc
- Dùng `Select` trong `src/components/ui/select.tsx` cho mọi menu lọc và ô "Số dòng"; không dùng `<select>` native cho menu nổi vì menu native theo hệ điều hành, lệch thiết kế. Mọi chỗ chọn một giá trị đều dùng `Select`; không còn `<select>` native. Trong form, dùng `OptionSelect` (`src/components/option-select.tsx`): có kiểm soát hoặc `defaultValue`, có `name` thì gửi kèm form qua ô ẩn.
- Các bộ lọc cùng chiều cao 36px (`h-9`), cùng bo góc; mũi tên do `Select` vẽ, không tự thêm mũi tên native.
- Lọc vị trí là hai dropdown phẳng, phụ thuộc: **Toà → Vị trí**. Chưa chọn toà chỉ có Tất cả, Kho, Khu chung, Chưa xếp trên toàn bộ toà; chọn toà mới hiện danh sách phòng. Đổi toà phải reset vị trí.
- Không dựng lại cây vị trí; không lặp cùng một bộ lọc ở nhiều nơi.
- "Chưa xếp" = tài sản thuộc toà nhưng chưa gán phòng/kho; luôn lọc được trên tất cả toà. Không có tài sản không thuộc toà (`facility_id` NOT NULL; xoá toà/phòng thì tài sản bị xoá theo).
- Tìm kiếm/lọc xử lý tại trình duyệt, không gọi server; giữ trạng thái lọc trong state của trang hoặc URL như hiện có.

### Bảng
- Tab "Hôm nay" và "Lịch dọn ngày mai" ở Dọn phòng không dùng bảng: danh sách gom theo toà, số phòng to như biển cửa (trắng cần dọn, xanh đã dọn, xám gạch không dọn), hai nút bấm đổi trạng thái; màu vàng chỉ dành cho lời khách dặn.
- Điện thoại không biến bảng thành "nhãn: giá trị" ở Duyệt: mỗi đơn đọc từ trên xuống (loại và số tiền, nội dung, nơi và người nhận, người gửi, hai nút to). Nhắc việc gom theo loại, mở từng nhóm.
- Bảng nằm trong một card `rounded-2xl border`, không shadow; header chữ thường 13px màu muted, không in hoa.
- Cột định danh 2 dòng: mã đậm + tên nhỏ. Vị trí một dòng dạng "Phòng 101 · Bình Thạnh" hoặc "Kho · ...". Trạng thái là chip nhạt (Tốt / Trầy xước / Hỏng / Đã thanh lý). Tiền căn phải, `tabular-nums`, dùng `formatVND`.
- Không lặp cột "Toà" nếu đã nằm trong cột vị trí; không hiện cột rỗng ở mọi dòng.
- Có checkbox chọn dòng; header có checkbox "chọn tất cả" (indeterminate khi chọn một phần). Thanh thao tác hàng loạt là overlay cố định, không đẩy layout bảng.
- Dưới `lg`, bảng chuyển thành dòng 2 dòng, không tràn ngang; vẫn đủ trường, không cắt số.
- Từ `lg` trở lên, bảng có `data-cards` không cho tiêu đề cột và ô số (`tabular-nums`) xuống dòng (`globals.css`). Ô nhãn ngắn (vai trò, trạng thái, email, Telegram) thêm `whitespace-nowrap`; chỉ tên, ghi chú dài mới được xuống dòng. Riêng trang Duyệt từ `lg` không ô nào xuống dòng: bảng cuộn ngang, chữ rất dài cắt ở 28rem. Khung nội dung chính lề `md:px-6`, `2xl:px-8`; thanh menu `w-56`, từ `xl` là `w-60`.
- Phân trang dùng `Pager` chung; ô "Số dòng" dùng `Select` của app.

### Hộp thoại và biểu mẫu
- Form thêm/sửa ngắn (thêm tài sản, thêm vật tư, cập nhật kho) đặt trong `Dialog`, không nhét form thô vào đầu trang.
- Nhãn nằm trên ô, ô cao 36px; nút chính ở footer; lỗi hiện trong hộp thoại.
- Thiết kế lại không được đổi dữ liệu, quyền hay hành vi nghiệp vụ.

### Màu, chữ, trạng thái
- Nền `#F6F8F7`, card trắng, viền `border-border/70`. Xanh thương hiệu chỉ trên nút chính, tab active, mục đang chọn và chip trạng thái.
- Không gradient, glow, icon trong ô màu. Shadow chỉ cho overlay thật (dialog/menu/thanh nổi); ưu tiên border hoặc ring.
- Manrope (giao diện; PDF vẫn dùng Be Vietnam Pro): tiêu đề trang 20px (điện thoại 30px), số tổng 24px, nội dung 14px, nhãn 12–13px. Biểu tượng dùng Phosphor (`@phosphor-icons/react/ssr`).
- Trạng thái tài sản: `disposed` → Đã thanh lý, `broken` → Hỏng, `in_use` → hiện tình trạng (Hư/Hỏng gộp thành Hỏng). Số 0 in là 0; thiếu dữ liệu dùng "—"; dữ liệu cũ thiếu toà ghi "Không rõ toà".
- Chế độ ban đêm: nút ở thanh đầu trang và menu điện thoại (`ThemeToggle`, `src/components/theme.ts`). Bảng màu Tailwind được đảo trong `.dark` của `globals.css`, nên không thêm biến thể `dark:` cho các lớp màu như `bg-amber-50`; nền khung dùng `bg-card`, không dùng `bg-white`.

### Ô nhập tiền
- Ô tiền dùng `src/components/ui/money-input.tsx` (tự thêm dấu chấm, giữ con trỏ, cho phép số âm khi cần); không dùng `type="number"` cho tiền.
- Hiển thị tiền bằng `formatVND` (dấu chấm hàng nghìn, không đổi sang dấu phẩy).

### Dòng thời gian và thanh tiến độ (Mua hàng)
- Dòng thời gian chỉ dùng cho chuỗi sự kiện thật có thứ tự (lịch sử mua hàng): mới nhất ở trên, trục dọc 1px, chấm 8px (xanh = bước hàng, xám đậm = khoản chi), tiền chi có dấu trừ, căn phải, `tabular-nums`. Nút sửa, xoá hiện khi rê chuột, luôn hiện trên điện thoại.
- Thanh tiến độ "đã chi / dự kiến" cao 4px màu thương hiệu trên nền xám; chi vượt dự kiến thì thanh đỏ nhạt và số đỏ.
- Chip hạn việc định kỳ: đỏ nhạt (quá hạn), vàng (trong 7 ngày), xanh (còn xa), xám (đã tắt).

### Điện thoại
- Khung kiểu app (dưới `md`): thanh trên không có tên thương hiệu, có nút quay lại ở trang con, tiêu đề trang hiện lên khi tiêu đề lớn đã cuộn khuất, ảnh đại diện mở menu (đổi sáng, tối nằm trong menu); menu phủ toàn màn hình, đăng xuất nằm trong đó; thanh tab đáy dạng nổi.
- Menu điện thoại cho tuỳ chỉnh: ghim tối đa 4 mục xuống thanh tab, ẩn mục không dùng; lưu trên máy (`menu-prefs.ts`), không đổi quyền và không đổi sidebar máy tính.
- `DialogContent` tự thành tấm trượt từ đáy; không tự canh giữa popup riêng.
- Dải số liệu thêm `data-stats` (điện thoại: ô đầu tiên là số chính, chiếm cả hàng và chữ to; các ô sau chia 2 cột, ô lẻ cuối chiếm cả hàng, không vuốt ngang). Đặt số người dùng cần xử lý lên đầu; nhóm bộ lọc bọc bằng `data-filters` (một hàng vuốt ngang; dùng `className="contents"` để bản máy tính không đổi), ô tìm kiếm đặt ngoài nhóm và chiếm cả hàng.
- Thao tác "thêm" chính thêm `data-fab` hoặc `data-add` (vòng tròn + nổi ở góc dưới phải, trên thanh tab). Cụm nút đầu trang bọc bằng `data-actions` (`PageHeader` đã có sẵn): một nút lên thanh trên, nhiều nút chia đều một hàng. Mỗi trang chỉ một nút trên thanh. Trang có nhiều việc thêm mới, ghi mới thì dùng `AddMenu` (`PageHeader addMenu`): điện thoại gom vào một dấu +, bấm mới hiện menu chọn. `data-add` chỉ dùng cho nút thêm mới; thao tác đơn khác giữ nguyên chữ trên thanh trên.
- Nút Sửa, Xoá của dòng ẩn đi và hiện thành mục trong menu `⋯` (dùng `RowEditButton`, `RowDeleteButton`; nút biểu tượng riêng thì thêm `data-row-icon`, `data-row-label`). Menu trượt từ đáy lên.
- Mỗi dòng danh sách có link riêng (menu `⋯` → "Sao chép link", "Chia sẻ qua Telegram"). Dòng có trang chi tiết thì gắn `data-record-href="/<mục>/<id>"` lên `<tr>`/`<li>` (hoặc có thẻ `<a>` chứa mã bản ghi). Dòng không có trang chi tiết thì không phải làm gì: link tự thành `<trang>#dong=<mã dòng>`, mở ra sẽ cuộn tới và nháy sáng đúng dòng (mã lấy từ `data-record-id`, không có thì băm nội dung dòng; xử lý ở `telegram-record-share.tsx`). Dòng đổi nội dung hoặc nằm ở trang khác của danh sách thì link chỉ mở được trang và báo không thấy dòng.
- Mọi hàng chuyển mục (tab, `ParamChips`, `FilterChips`, chọn năm) cùng một kiểu chữ gạch chân, vuốt ngang; hàng tự viết thì thêm `data-tabrow`. Đổi kiểu xem thì truyền `icon` cho `ParamChips` để còn nút icon.
- Trong `data-filters`, chip cao 36px; nút "Bộ lọc" (`data-filter-button`) đứng đầu hàng và chỉ còn icon khi có chip khác. Phân trang chỉ hiện khi có hơn một trang.
- Lịch & chấm công: điện thoại dùng dải ngày và danh sách người theo bộ phận (`timesheet-mobile.tsx`, bấm hoặc vuốt ngang để đổi ngày); lịch tháng, bảng và kéo thả chỉ có trên máy tính.
- Bảng danh sách thêm `data-cards` và `<CardLabels />`, không để kéo ngang. Mô tả dưới tiêu đề trang ẩn bằng `max-md:hidden`.
- Theo `.claude/skills/landing-page-design` phần B: bo góc thang Tailwind, chuyển động dùng `ease-base`, vùng chạm tối thiểu 40–44px, không gradient nền. Phần dành riêng cho landing page không áp dụng.
- Ô trong bảng thẻ có nội dung dài thêm `data-wide` để chiếm cả hàng.
- Bộ lọc xuống dòng gọn, không tràn ngang; bảng thành dòng 2 dòng; nút chính vẫn ở đầu trang hoặc đầu tab.
- Khi đổi một `<select>` native sang `Select`, cập nhật e2e từ `selectOption` sang click trigger rồi `getByRole('option')`.

---

# Lỗi còn lại sau PR #60 (chuyển phòng hai bước, ví khách)

Bản review main tại commit `f117efa`. Các mục A1–A5, B1–B7, C1–C5, D1, D2 của bảng sửa lỗi trước đều đã làm. File này chỉ ghi những lỗi còn lại.

Tình trạng: chưa sửa và chưa chạy test. Mọi lỗi dưới đây đều tìm ra khi đọc code.

## Bảng duyệt

| # | Lỗi | Mức | Hướng sửa đề xuất | Duyệt |
|---|---|---|---|---|
| 1 | Sửa được khoản "Gộp vào thanh lý" thành tiền mặt | Cao (thu giả trong sổ quỹ) | Chặn sửa phiếu `carry` | ☐ |
| 2 | Gỡ phiếu hoàn tiền (phiếu âm) làm ví bị trừ | Trung bình | Phiếu âm bỏ qua ví, gỡ thì xoá như nhập nhầm | ☐ |
| 3 | Huỷ chuyển phòng xoá phần dư trong ví mà không kiểm ví đã dùng chưa | Trung bình | Kiểm số dư như `undoTransferSurplus` | ☐ |
| 4 | Bỏ duyệt thanh lý tìm khoản "Gộp vào thanh lý" bằng ghi chú | Thấp | Lưu id hoá đơn thanh lý vào một cột hoặc trường riêng | ☐ |
| 5a | Sửa thanh lý chuyển phòng đã duyệt: khoản chuyển sang hợp đồng mới vẫn giữ số cũ | Cao (mất tiền) | Khoá hoá đơn thanh lý đã duyệt | ☐ |
| 5b | Sửa dòng ví hoặc dòng cọc ở thanh lý thường đã duyệt | Cao | Khoá hoá đơn thanh lý đã duyệt | ☐ |
| 5c | Xoá được dòng "Số dư chuyển vào ví" ở hoá đơn đã duyệt | Cao (trả khách hai lần) | Khoá dòng hệ thống trên hoá đơn đã duyệt | ☐ |
| 5d | Sửa hoá đơn đã thu cho tổng nhỏ hơn số đã thu | Thấp (có thể có từ trước) | Không cho tổng thấp hơn số đã thu | ☐ |
| 6 | Server không chặn xoá hoá đơn đã duyệt | Trung bình | Chặn ở server khi hoá đơn không phải nháp | ☐ |
| 7 | Bỏ duyệt thanh lý không đảo dòng cọc `deduct` và `forfeit` | Thấp (có từ trước) | Xoá các dòng cọc do lần duyệt đó ghi | ☐ |

---

## 1. Sửa được khoản "Gộp vào thanh lý" thành tiền mặt

**Vị trí:** `updatePayment`, [src/modules/leasing/server/invoices/service.ts:2021](../src/modules/leasing/server/invoices/service.ts)

**Vấn đề:** Hàm chỉ chặn phiếu trả bằng ví (`method === 'wallet'`) và phiếu có liên kết ví. Phiếu `carry` không bị chặn.

**Ví dụ:** Hoá đơn tháng 12 còn nợ 3.000.000. Khi duyệt thanh lý, hệ thống ghi một phiếu `carry` 3.000.000 với ghi chú "Gộp vào thanh lý TL-001". Nhân viên mở phiếu đó và đổi hình thức sang "Tiền mặt". Sổ quỹ lập tức có một khoản thu 3.000.000 mà khách chưa hề trả. Nếu nhân viên đổi cả ghi chú, bỏ duyệt thanh lý sẽ không tìm thấy phiếu này để xoá (xem lỗi 4), nên nợ cũ không mở lại.

**Hướng sửa:** Chặn khi `before.method === 'carry'`. Báo lỗi: "Khoản gộp vào thanh lý không sửa được; muốn đổi thì bỏ duyệt hoá đơn thanh lý."

**Test cần thêm:** `updatePayment` trên phiếu `carry` báo lỗi, và sổ quỹ không đổi.

## 2. Gỡ phiếu hoàn tiền (phiếu âm) làm ví bị trừ

**Vị trí:** `settleRemovedPayments`, [src/modules/leasing/server/wallet/service.ts:63](../src/modules/leasing/server/wallet/service.ts). Có ảnh hưởng tới `removePayment`, `deleteContract` và `restoreContract`.

**Vấn đề:** `addPayment` cho ghi phiếu âm khi hoá đơn thanh lý có tổng âm, tức là Siris hoàn tiền cho khách. Khi gỡ phiếu này theo mặc định "chuyển vào ví", hệ thống ghi một dòng `reallocate` mang số âm.

**Ví dụ:** Hoá đơn thanh lý −2.000.000, nhân viên ghi phiếu hoàn −2.000.000. Sau đó gỡ phiếu với lựa chọn "chuyển vào ví":
- Ví ghi −2.000.000. Nếu ví đang 0, hệ thống báo "tiền dư đã được dùng", một thông báo sai và khó hiểu.
- Nếu không bị chặn, sổ quỹ hiện một dòng "Chuyển phiếu thu vào ví" mang số âm.
- `restoreContract` chạy với `allowNegative`, nên ví bị âm mà không có gì báo.

**Hướng sửa:** Phiếu âm thì bỏ qua phần ví. Gỡ phiếu âm tương đương "nhập nhầm": xoá phiếu, hoá đơn quay lại trạng thái còn phải hoàn. Popup gỡ phiếu ẩn các lựa chọn ví khi phiếu âm.

**Test cần thêm:** Gỡ phiếu âm thì ví không đổi, và hoá đơn thanh lý quay lại còn phải hoàn đủ số. Khôi phục hợp đồng có phiếu âm thì ví không âm.

## 3. Huỷ chuyển phòng xoá phần dư trong ví mà không kiểm

**Vị trí:** `undoApprovedTransfer`, [src/modules/leasing/server/addenda/room-change.ts:265](../src/modules/leasing/server/addenda/room-change.ts)

**Vấn đề:** Hàm xoá dòng `carry_surplus` của hợp đồng mới nhưng không kiểm số dư ví. Ví dùng chung cho mọi cơ sở, nên phần dư này có thể đã được tiêu ở hợp đồng khác.

**Ví dụ:** Sau khi chuyển phòng, ví được cộng 1.500.000 dư. Khách dùng 1.500.000 đó trả hoá đơn ở cơ sở B. Sau đó admin huỷ chuyển phòng: dòng +1.500.000 bị xoá, còn dòng −1.500.000 vẫn ở lại, nên ví còn −1.500.000 mà không có cảnh báo nào.

**Hướng sửa:** Kiểm giống `undoTransferSurplus`: nếu `walletBalance − entry.amount < 0` thì báo "Số dư chuyển vào ví đã được dùng: gỡ các khoản dùng ví trước". Cũng có thể gọi thẳng `undoTransferSurplus(tx, invoiceId)` cho hoá đơn đầu của hợp đồng mới.

**Test cần thêm:** Huỷ chuyển phòng sau khi phần dư đã dùng ở cơ sở khác thì báo lỗi, ví không đổi.

## 4. Bỏ duyệt thanh lý tìm khoản "Gộp vào thanh lý" bằng ghi chú

**Vị trí:** `unapproveInvoice`, [src/modules/leasing/server/invoices/service.ts:1340](../src/modules/leasing/server/invoices/service.ts)

**Vấn đề:** Hàm tìm phiếu bằng `like(payments.note, '%' + code)`. Cách này hỏng khi ghi chú bị sửa (lỗi 1). Nó cũng có thể khớp nhầm khi một mã là đuôi của mã khác, ví dụ `TL-1` khớp cả `...TL-11`.

**Hướng sửa:** Khi ghi `carry`, lưu id hoá đơn thanh lý vào một cột riêng, ví dụ `payments.source_invoice_id` (cần migration), rồi xoá theo cột đó. Nếu làm lỗi 1 trước thì rủi ro ghi chú bị sửa không còn. Riêng việc khớp nhầm thì có thể chữa tạm bằng `eq(note, 'Gộp vào thanh lý ' + code)`.

## 5. Hoá đơn đã duyệt vẫn sửa dòng được

**Vị trí:** `updateLines`, [src/modules/leasing/server/invoices/service.ts:1477](../src/modules/leasing/server/invoices/service.ts). Hàm không kiểm trạng thái, và giao diện vẫn hiện nút "Lưu thay đổi" khi hoá đơn đã duyệt.

**Vấn đề chung:** Lúc duyệt, hệ thống ghi sổ theo số trên hoá đơn: khoản chuyển sang hợp đồng mới, ví, cọc, nợ cũ. Sửa dòng sau khi duyệt không cập nhật các sổ đó.

### 5a. Thanh lý chuyển phòng đã duyệt

Sửa số điện thêm 100.000. Dòng chuyển tự cân lại (`rebalanceTransferLine`) để hoá đơn vẫn bằng 0, nhưng khoản chờ `transfer:<oldLeaseId>` ở hợp đồng mới vẫn giữ số cũ, vì `onConflictDoNothing` không ghi đè. Thế là 100.000 đó không ai thu.

### 5b. Thanh lý thường đã duyệt

Dòng "Số dư ví khách" (`meta.wallet`) và dòng trừ cọc sửa hoặc xoá được tự do. Chỉ hoá đơn chuyển phòng có khoá `savedSystem` cho các dòng này. Ví đã trừ (`use_termination`) và sổ cọc đã ghi `deduct` theo số lúc duyệt, nên sửa xong thì lệch.

### 5c. Dòng "Số dư chuyển vào ví" xoá được

Hoá đơn đầu của hợp đồng mới có tổng âm. Lúc duyệt, hệ thống thêm dòng `meta.surplus` để đưa hoá đơn về 0 và cộng phần dư vào ví. Dòng này không được bảo vệ, nên xoá được. Xoá đi thì hoá đơn âm trở lại, mà ví vẫn giữ tiền dư. Nhân viên bấm "Hoàn tiền" trên hoá đơn âm, vậy là khách nhận tiền hai lần.

### 5d. Tổng nhỏ hơn số đã thu

Hoá đơn 5.000.000 đã thu đủ, sửa còn 4.000.000. Phần 1.000.000 thừa nằm kẹt trên hoá đơn, không vào ví, cũng không hiện là nợ. Lỗi này có lẽ có từ trước khi có ví.

**Hướng sửa:**
- Hoá đơn thanh lý đã duyệt thì không sửa dòng được, muốn sửa phải bỏ duyệt. Áp cho cả 5a và 5b. Ẩn nút "Lưu thay đổi" cho trường hợp này.
- Hoá đơn tháng đã duyệt thì giữ nguyên các dòng có `meta.surplus`, `meta.transfer`, `meta.wallet`, `meta.unpaid`, cùng dòng cọc và dòng trừ cọc.
- Chặn lưu khi tổng mới nhỏ hơn tổng đã thu. Báo: "Gỡ bớt khoản thu trước khi giảm hoá đơn".

**Test cần thêm:** Mỗi trường hợp 5a–5d một test, kiểm lỗi được báo và sổ ví, cọc, khoản chờ không đổi.

## 6. Server không chặn xoá hoá đơn đã duyệt

**Vị trí:** `deleteInvoice`, [src/modules/leasing/server/invoices/service.ts:1395](../src/modules/leasing/server/invoices/service.ts)

**Vấn đề:** Giao diện chỉ hiện nút xoá cho hoá đơn nháp, nhưng server chỉ kiểm xem chính hoá đơn có khoản thu không. Các khoản "Gộp vào thanh lý" lại nằm trên các hoá đơn tháng cũ, nên một hoá đơn thanh lý đã duyệt vẫn qua được bước kiểm này. Nếu ai gọi thẳng action, hoá đơn bị xoá mà nợ cũ vẫn bị đóng, không còn hoá đơn nào đòi. Hợp đồng vẫn ở trạng thái đã kết thúc, sổ cọc vẫn giữ các dòng đã ghi.

**Hướng sửa:** Báo lỗi khi `inv.status !== 'draft'`: "Bỏ duyệt hoá đơn trước khi xoá". Kiểm xem `createInvoiceFromEditor` (dòng 761) có gọi `deleteInvoice` cho hoá đơn không phải nháp không. Chỗ đó đang nuốt lỗi bằng `.catch`.

**Test cần thêm:** Xoá hoá đơn đã duyệt thì báo lỗi.

## 7. Bỏ duyệt thanh lý không đảo dòng cọc (có từ trước)

**Vị trí:** `finalizeTermination` ghi dòng cọc `forfeit` và `deduct`, còn `unapproveInvoice` không xoá chúng.

**Vấn đề:** Bỏ duyệt rồi sửa số trừ cọc, duyệt lại thì `alreadySettled` bỏ qua bước ghi cọc. Sổ cọc giữ số của lần duyệt đầu.

**Hướng sửa:** Gắn mã hoá đơn vào dòng cọc khi ghi, rồi xoá các dòng đó khi bỏ duyệt. Muốn vậy cần một trường liên kết, giống lỗi 4.

---

## Đã xem, không thấy lỗi

- `recordLeasePayment`: có khoá người thuê, kiểm số dư ví và dư nợ, phần thừa vào ví (`overpay`).
- `updatePayment`: chặn số âm, chặn phiếu dùng ví và phiếu có liên kết ví (ngoài lỗi 1).
- `unapproveInvoice`: khi bị chặn, giao dịch hoàn lại nên không mất khoản "Gộp vào thanh lý".
- `settleWalletAndTransfer`: kiểm lại số dư ví dưới khoá khi duyệt. Chạy lại không ghi trùng nhờ `sourceKey`.

## Thứ tự sửa đề xuất

1. Lỗi 1, 5c, 5a, 5b: chặn việc sửa, ít code, ngăn được lệch tiền.
2. Lỗi 6, 3, 2: thêm bước kiểm ở server.
3. Lỗi 4 và 7: cần migration thêm trường liên kết, làm cùng một lần.
4. Lỗi 5d.

---

# Người dùng: admin đặt mật khẩu, quyền theo menu, quyền xoá, vai trò mẫu

Ngày: 2026-11-29. Trạng thái: đã duyệt.

## Mục đích

Admin cần giao tài khoản và chia quyền cho nhân viên mà không phải gửi mật khẩu ngẫu nhiên, đồng thời siết được quyền xoá dữ liệu. Có ba điểm đang vướng:

- **Mật khẩu:** hệ thống tự sinh mật khẩu ngẫu nhiên và chỉ hiện một lần. Admin không tự đặt được.
- **Quyền rộng:** 10 quyền hiện có gom nhiều trang vào một quyền, ví dụ "Hoá đơn, thu chi" hay "Cài đặt" (5 trang Hệ thống). Form hiện các quyền thành một cột phẳng, không theo menu.
- **Quyền xoá:** chỉ hợp đồng có quyền xoá riêng. Ở các mục khác, ai sửa được thì cũng xoá được.

Kết quả mong muốn:

- Admin tự gõ mật khẩu cho nhân viên.
- Quyền được chia theo từng trang trên menu, mỗi quyền có hai ô Dùng và Xoá.
- Có vai trò mẫu để tick sẵn các quyền khi thêm nhân viên, sau đó admin chỉnh riêng từng người.

## Mục tiêu

1. Admin đặt mật khẩu khi tạo người dùng và khi đặt lại mật khẩu.
2. Mỗi trang trên menu có quyền "Xem" (chỉ xem) và quyền "Sửa" (trước đây là "Dùng", đã gồm Xem). Những trang có thao tác xoá có thêm quyền "Xoá" riêng.
3. Form quyền xếp theo các khối của menu: Khách dài hạn, Khách ngắn hạn, Hệ thống.
4. Vai trò Admin có sẵn: mọi quyền luôn được tick, thấy mọi cơ sở.
5. Admin tạo, sửa và xoá được các vai trò mẫu. Khi thêm hoặc sửa nhân viên, chọn vai trò thì quyền được tick sẵn, sau đó vẫn chỉnh lẻ được.
6. Người đang dùng giữ nguyên các thao tác "Dùng" hiện có. Quyền Xoá thì không ai có, trừ admin, và người đang có "Xoá hợp đồng" vẫn giữ Xoá ở Hợp đồng.

## Không làm

- Nhân viên không tự đổi mật khẩu, không có "quên mật khẩu" qua email.
- Vai trò không gắn liền với người: sửa vai trò không đổi quyền của người đã gán.
- Vai trò không mang theo cơ sở. Cơ sở vẫn chọn riêng cho từng người.
- Không thêm thao tác xoá mới cho Tài sản hay Sự cố.
- Không đổi quyền của các thao tác "ngừng", "khoá", "lưu trữ".

## Phản mục tiêu (làm xong mà vẫn coi là hỏng)

- Sau khi deploy, một nhân viên mất thao tác "Dùng" đang có.
- Một thao tác xoá vẫn chạy được mà người làm không có quyền Xoá tương ứng.
- Mật khẩu lộ ra trong nhật ký, URL, log server, hoặc hiện lại sau khi đã lưu.
- Admin tự gỡ được quyền admin của chính mình, hoặc tự khoá tài khoản mình.

## Ràng buộc

- Theo kiến trúc trong `CLAUDE.md`: quyền là khái niệm dùng chung nên nằm ở `src/domain/access.ts`. Người dùng và vai trò thuộc module `users` (tầng 2). Service nhận `(db, ctx, input)` và kiểm quyền bằng `can()` hoặc `assertCan()`.
- Migration: sửa `src/db/schema/`, chạy `npm run db:generate`, không sửa tay file trong `drizzle/`. Bước chuyển dữ liệu quyền cũ sang quyền mới đặt trong migration được sinh bằng `drizzle-kit generate --custom`. Repo đã có tiền lệ: `0002`, `0003`, `0007` có `INSERT`/`UPDATE`.
- Supabase Auth giữ mật khẩu. App gọi `supabaseAdmin().auth.admin.createUser` và `updateUserById`, không tự lưu mật khẩu.
- Thao tác "thêm mới" mở popup (`FormDialog` hoặc route chặn). Giao diện theo `docs/front-end-design.md`.
- Chuỗi giao diện viết tiếng Việt.

## Các hướng đã cân nhắc

**Lưu quyền Xoá**

- **A (đã chọn):** mỗi quyền Xoá là một giá trị trong cùng bảng `user_permissions`, ví dụ `invoices_delete`. Code kiểm bằng hàm `assertCanDelete(ctx, 'invoices', facilityId)`. Lý do chọn: khớp với cách lưu quyền hiện nay, migration nhỏ, không đụng luồng nạp quyền.
- **B:** thêm cột `can_delete` vào `user_permissions`. Gọn về khái niệm, nhưng phải đổi `AccessContext`, chỗ nạp quyền, seed và demo, và phải chuyển `delete_contracts` thành cờ.

**Chia quyền:** người dùng chọn mỗi trang menu một quyền, thay vì giữ 10 quyền hiện có rồi chỉ xếp lại.

**Vai trò**

- **Mẫu (đã chọn):** chọn vai trò chỉ tick sẵn các ô quyền. Sửa vai trò không ảnh hưởng người đã gán. Lý do: người dùng muốn "tuỳ trường hợp mà cấp quyền lẻ", nên mỗi người cuối cùng có bộ quyền riêng.
- **Gắn liền:** sửa vai trò thì đổi quyền của cả loạt người, phải lưu phần chênh của từng người. Không chọn.

**Khi chuyển sang quyền mới:** người dùng chọn "Bỏ". Không ai có quyền Xoá mới, trừ admin và người đang có `delete_contracts`.

## Danh sách quyền mới

Danh sách nằm ở `src/domain/access.ts`, mỗi khái niệm một nguồn. Thứ tự và khối lấy theo menu (`src/components/app-shell/nav.ts`).

| Khối | Trang | Quyền Dùng | Quyền Xoá | Thao tác xoá được kiểm |
|---|---|---|---|---|
| Khách dài hạn | Khách hàng | `tenants` | `tenants_delete` | `deleteTenants` |
| | Hợp đồng | `contracts` | `contracts_delete` | `deleteContract`, huỷ chuyển phòng đã duyệt (đang dùng `delete_contracts`), xoá file giấy tờ (`deleteFile`) |
| | Chỉ số | `meters` | `meters_delete` | `deleteMeterReading`, `deleteMeterReadings` |
| | Hoá đơn | `invoices` | `invoices_delete` | `deleteInvoice`, `removePayment` khi chọn "nhập nhầm", `removeOneOff`, `deleteDepositEntry` |
| | Thu chi | `cashbook` | `cashbook_delete` | `deleteExpense`. Gỡ phiếu thu từ trang Thu chi khi chọn "nhập nhầm" dùng `invoices_delete`, vì đó là phiếu thu của hoá đơn |
| | Tài sản | `assets` | không có | |
| | Sự cố | `incidents` | không có | |
| Khách ngắn hạn | Lượt ở cũ (không còn màn hình, cùng nhóm quyền Khách hàng) | `tenants` | `tenants_delete` | `deleteShortTermStay`, `removeShortTermGuest` (nếu là xoá khách khỏi lượt ở) |
| | Dọn phòng | `housekeeping` | `housekeeping_delete` | `deleteHousekeepingTask` |
| | Quỹ tiền mặt | `short_term_cash` | `short_term_cash_delete` | `deleteCashTransaction`, `deleteGuestCredit`, `deleteGuestCreditUsage` |
| Hệ thống | Người dùng | `users` | | |
| | Mẫu giấy tờ | `templates` | | Xoá mẫu chỉ cần `templates` |
| | Nhập dữ liệu | `import` | | |
| | Cài đặt | `settings` | | Xoá cơ sở, phòng, loại phí, loại đồng hồ chỉ cần `settings` |
| | Nhật ký | `audit` | | |

Quy tắc:
- Có quyền Xoá thì phải có quyền Dùng của trang đó. Server từ chối lưu nếu thiếu, form tự bỏ tick Xoá khi bỏ tick Dùng.
- `removePayment` với "chuyển vào ví" hoặc "trả lại khách" chỉ cần `invoices`. Quy tắc hiện có vẫn giữ: "nhập nhầm" chỉ admin hoặc người lập phiếu trong cùng ngày được làm. Nay thêm điều kiện phải có `invoices_delete`, trừ khi là phiếu dùng ví.
- Mục Dọn phòng trên menu mở cho `housekeeping` hoặc `tenants` (Khách hàng gồm cả lượt ở ngắn hạn; không còn quyền `short_term_guests`).

## Admin

- Thêm cột `user_profiles.is_admin boolean not null default false`. `AccessContext.isAdmin` đọc từ cột này, không còn suy ra từ quyền `settings`.
- Admin luôn qua mọi kiểm quyền, kể cả quyền Xoá (`can()` đã trả `true` cho admin), và thấy mọi cơ sở.
- Trên form, chọn vai trò Admin thì mọi ô tick và khoá lại, phần cơ sở hiện "Tất cả cơ sở". Không lưu từng quyền cho admin. Bảng `user_permissions` của admin có thể để trống.
- Chặn tự gỡ quyền admin của chính mình và tự khoá tài khoản mình (giữ quy tắc `SELF_LOCK` hiện có, kiểm theo `is_admin`).
- Chỗ dùng `ctx.isAdmin` (khoảng 32 chỗ) giữ nguyên nghĩa "quản trị toàn hệ thống".

## Vai trò mẫu

- Bảng mới `roles(id, name unique, permissions text[] not null, is_system boolean, created_at, updated_at)`. Trong `permissions`, mỗi phần tử phải thuộc danh sách quyền (kiểm bằng zod ở service, DB kiểm bằng check `permissions <@ array[...]`).
- Có sẵn một dòng hệ thống "Admin" (`is_system = true`): không sửa, không xoá. Chọn vai trò này thì đặt `is_admin = true`.
- Cột `user_profiles.role_id uuid null references roles(id) on delete set null`: vai trò đã chọn gần nhất, chỉ để hiển thị.
- Danh sách người dùng hiện tên vai trò. Nếu quyền của người đó khác danh sách quyền hiện tại của vai trò thì kèm chú thích "đã chỉnh". Cơ sở không tính vào việc so sánh.
- Xoá vai trò: người đang trỏ tới vai trò đó chuyển về "Không vai trò", quyền của họ giữ nguyên.
- Quyền quản lý vai trò: `users`.

## Chuyển dữ liệu cũ (trong migration)

| Quyền cũ | Quyền mới |
|---|---|
| `tenants_contracts` | `tenants`, `contracts` |
| `delete_contracts` | `contracts_delete`, và thêm `contracts` nếu chưa có |
| `billing` | `invoices`, `cashbook` |
| `meters`, `assets`, `incidents`, `housekeeping`, `short_term_cash` | giữ nguyên |
| `short_term_guests`, `short_term_guests_view`, `short_term_guests_delete` | gộp 1–1 vào `tenants`, `tenants_view`, `tenants_delete` (migration 0116) |
| `settings` | đặt `is_admin = true`, và giữ cả 5 quyền Hệ thống |

Không cấp quyền `*_delete` nào khác. Thứ tự trong migration: thêm cột và bảng, chèn quyền mới, xoá quyền cũ, rồi mới thay check constraint bằng danh sách mới. Cũng chèn dòng vai trò "Admin".

Seed (`npm run db:seed`) và tài khoản demo đổi sang quyền mới. Bản seed chạy nạp thêm dần, nên phải chạy lại được nhiều lần.

## Mật khẩu

- **Form thêm người dùng:** có ô "Mật khẩu" (bắt buộc, tối thiểu 8 ký tự, ô kiểu password, có nút hiện/ẩn) và nút "Tạo ngẫu nhiên" để điền sẵn một mật khẩu ngẫu nhiên vào ô.
- **Trang sửa người dùng:** nút "Đặt lại mật khẩu" mở popup gồm hai ô "Mật khẩu mới" và "Nhập lại", cùng nút "Tạo ngẫu nhiên".
- **Server:** zod kiểm độ dài và kiểm hai ô khớp nhau, rồi gọi Supabase. Nếu Supabase từ chối vì chính sách mật khẩu thì báo "Mật khẩu chưa đủ mạnh theo cài đặt hệ thống". Hành động chỉ trả về `ok`, không trả mật khẩu.
- **Nhật ký:** chỉ ghi "Đặt mật khẩu người dùng", không ghi giá trị.
- Bỏ màn hình "Mật khẩu tạm (chỉ hiện một lần)". Sau khi tạo người dùng thì đóng popup và làm mới danh sách.
- Theo `ai-rules-security-basics`: không log mật khẩu, không đưa mật khẩu vào URL hay query.

## Giao diện

Trang `/users` có hai tab: **Người dùng** và **Vai trò**. Bố cục theo `docs/front-end-design.md`.

```
Người dùng                                   [Thêm người dùng]
[ Người dùng | Vai trò ]
[ Tìm tên, email…        ] [ Vai trò ▾ ] [ Trạng thái ▾ ]
┌──────────────────────────────────────────────────────────────┐
│ Họ tên / email      Vai trò            Cơ sở        Trạng thái│
│ Nguyễn A            Kế toán (đã chỉnh)  BT, Q1      Đang hoạt động│
│ a@siris.vn                                                    │
└──────────────────────────────────────────────────────────────┘
```

Form người dùng (popup khi thêm, trang khi sửa):

```
Email            [               ]   (khoá khi sửa)
Họ tên           [               ]
Mật khẩu         [••••••••   👁] [Tạo ngẫu nhiên]   (chỉ khi thêm)
Vai trò          [ Kế toán ▾ ]   → tick sẵn quyền, vẫn sửa được
Cơ sở            ☐ Bình Thạnh  ☐ Quận 1 …   (Admin: "Tất cả cơ sở")

Quyền                    Dùng  Xoá
Khách dài hạn
  Khách hàng             ☐    ☐
  …
Hệ thống
  Người dùng              ☐
  …
☐ Tài khoản đang hoạt động   (chỉ khi sửa)
[Lưu]  [Đặt lại mật khẩu]
```

- Đổi vai trò trong form thì thay toàn bộ các ô quyền bằng quyền của vai trò mới. Nếu admin đã chỉnh tay thì hỏi xác nhận trước.
- Tab Vai trò: bảng tên vai trò, số quyền, số người đang mang. Thêm hoặc sửa vai trò mở `FormDialog`, gồm ô tên và cùng bảng ô quyền Dùng/Xoá. Vai trò Admin chỉ xem.
- Popup "Thêm người dùng" giữ route chặn hiện có (`@modal/(.)users/new`).

## Thay đổi trong code (cho người lập kế hoạch)

- `src/domain/access.ts`:
  - danh sách quyền mới, nhãn, mô tả, khối menu;
  - bảng ghép quyền Dùng với quyền Xoá (`DELETE_PERMISSION_OF`);
  - hàm `canDelete` và `assertCanDelete`.
- `src/db/schema/users.ts`: `is_admin`, `role_id`, bảng `roles`, check constraint mới. Cùng với đó là migration sinh tự động và migration chuyển dữ liệu.
- `src/modules/platform/server/session.ts`: nạp `isAdmin` từ `is_admin`.
- `src/modules/users`: service vai trò (list, create, update, delete), `createUser`/`resetUserPassword` nhận mật khẩu, và `saveUserAccess` nhận `roleId` và `isAdmin`, kèm kiểm "có Xoá thì phải có Dùng".
- Thay mọi `can`/`assertCan` dùng quyền cũ (khoảng 300 chỗ) bằng quyền mới:
  - `tenants_contracts`: nơi nào là khách thuê thì dùng `tenants`, nơi nào là hợp đồng, phụ lục, bàn giao thì dùng `contracts`. `canViewTenantIdentity` dùng `tenants`.
  - `billing`: hoá đơn, phiếu thu, sổ cọc dùng `invoices`. Sổ thu chi và khoản chi dùng `cashbook`.
  - `settings`: tách theo trang (`users`, `templates`, `import`, `settings`, `audit`). Chỗ nào thật sự là quyền quản trị toàn hệ thống thì dùng `ctx.isAdmin`.
- Gắn `assertCanDelete` vào các thao tác xoá ở bảng trên. Ẩn nút xoá trên giao diện khi thiếu quyền. Server vẫn là nơi chặn chính.
- `nav.ts`: `requires` của từng mục đổi sang quyền mới.
- Test cần cập nhật (không chạy cho tới lúc chuẩn bị PR):
  - `tests/unit/architecture/constants.test.ts`;
  - test quyền ở `tests/unit` và `tests/integration`;
  - seed của test;
  - e2e tài khoản demo.

Test cần thêm:
- chuyển dữ liệu cũ sang mới theo bảng ở trên;
- mỗi thao tác xoá bị chặn khi thiếu quyền Xoá và chạy được khi có;
- có Xoá mà thiếu Dùng thì bị từ chối;
- tự gỡ quyền admin thì bị từ chối;
- tạo người dùng với mật khẩu ngắn hơn 8 ký tự thì báo lỗi;
- vai trò mẫu: sửa vai trò không đổi người đã gán, xoá vai trò thì người dùng còn quyền;
- chú thích "đã chỉnh" hiện đúng.

## Phần để người làm tự quyết

- Tên hàm, tên component, cách chia file trong module `users`.
- Cách sắp xếp hai cột Dùng/Xoá trên điện thoại (dưới `lg`).
- Lời thông báo lỗi cụ thể, miễn là tiếng Việt và nói rõ thiếu quyền gì.

## Các quyết định tôi tự đưa ra (cần bạn xem lại)

1. Admin là cột `is_admin` riêng, không còn là "có quyền Cài đặt".
2. Vai trò không mang theo cơ sở.
3. Tài sản và Sự cố không có ô Xoá vì hiện không có thao tác xoá.
4. Ai có `users` thì quản lý được vai trò. Người có `users` nhưng không phải admin thì không cấp được vai trò Admin, và chỉ cấp được những quyền chính mình đang có. Như vậy họ không tự nâng quyền được.
5. Admin không đổi được mật khẩu của chính mình ở đây. Việc này làm qua Supabase, vì nằm ngoài phạm vi lần này.
6. Gỡ phiếu thu "nhập nhầm" ở trang Thu chi dùng quyền Xoá của Hoá đơn.

## Nút thao tác trên dòng

Mọi danh sách dùng chung một kiểu (`src/components/row-actions.tsx`), không tự dựng nút Sửa, Xoá riêng:

- **Vị trí:** bảng ngắn: cột cuối của dòng, canh sát phải. Bảng rộng cuộn ngang (Hoá đơn, Hợp đồng, Khách thuê, Thu chi, Mua hàng, Ứng lương, Vi phạm, Duyệt): cột thao tác ở **đầu dòng** (sau ô chọn nếu có), canh trái, để không bị đẩy ra ngoài màn hình. Vẫn giữ thứ tự bên dưới, chỉ đổi chỗ cột.
- **Thứ tự:** việc chính bằng chữ (`RowPrimaryButton`: Thối tiền, Ghi đã làm, Giao xử lý, Duyệt, Thu tiền…) trước, rồi menu ⋯ (`RowMoreMenu`) gom các việc phụ (nhân bản, lưu trữ, thanh lý…), rồi biểu tượng **Sửa**, rồi biểu tượng **Xoá** ở ngoài cùng. Không dùng biểu tượng riêng cho việc chính.
- **Ngoại lệ, Quỹ tiền mặt ngắn hạn và Đề nghị chi:** mỗi dòng chỉ một việc chính; Sửa, Xoá (và Từ chối) nằm trong ⋯. Đề nghị chi đặt cụm này ở cuối dòng.
- **Hình thức:** Sửa và Xoá luôn là biểu tượng ghost cỡ `icon-sm` (`RowEditButton`, `RowDeleteButton`, hoặc `RowEditLink` khi sửa ở route riêng), có `aria-label` và tooltip. Xoá chỉ đỏ khi rê chuột. Nút chữ chỉ dành cho việc chính của dòng.
- **Trong popup hoặc trang chi tiết:** nút chữ không biểu tượng, dùng `DetailEditButton` rồi `DetailDeleteButton` (viền và chữ đỏ nhạt), việc chính (nếu có) sau cùng.
- **Gỡ một mục khỏi danh sách đang chọn** (tài sản đã chọn, ảnh, người ở, sự cố tham khảo): `RowRemoveButton` (dấu X). Không dùng cho xoá dữ liệu thật.
- Test `tests/unit/architecture/row-actions.test.ts` chặn việc tự dựng các nút này.
- Xoá luôn qua `ConfirmDialog`, không dùng `window.confirm`.

## Màu trạng thái, đầu trang, bảng trên điện thoại

- **Màu trạng thái:** dùng `StatusChip tone="ok|warn|danger|muted"` (`src/components/status-chip.tsx`), màu lấy từ biến `--status-*` trong `globals.css`. ok = tốt, đã thu đủ, còn xa; warn = sắp hạn, nợ một phần; danger = quá hạn, khẩn cấp, hỏng; muted = nháp, đã tắt, đã thanh lý. Chỗ mới không viết cứng `rose/amber/emerald`; chỗ cũ chuyển dần.
- **Cỡ chữ:** tối thiểu 12px (`text-xs`), kể cả chip và dòng phụ.
- **Thẻ (tag) trong bảng:** mọi thẻ cùng một cỡ `TAG_SIZE` (`status-chip.tsx`): bo tròn, cao 22px, `h-5.5 px-2 text-xs leading-none font-medium`, luôn có viền (không viền thì `border-transparent`), không xuống dòng. Trạng thái dùng `StatusChip tone="ok|warn|danger|muted|info"`; nhãn phân loại không có nghĩa trạng thái (loại đơn, vị trí, liên hệ) dùng `tone="plain"`; riêng cột Loại ở trang Duyệt tô mỗi loại một màu (`blue`, `violet`, `pink`, không trùng màu trạng thái) để nhìn là tách được. Thẻ là nút bấm (đổi trạng thái) lấy `TAG_SIZE` và `TAG_TONE`. Mỗi cột một ý: không ghép cơ sở vào vị trí, không ghép mã vào nội dung; thẻ chỉ chứa một giá trị. Trang Duyệt gộp ba loại đơn khác trường cũng mỗi cột một ý (loại, mã, nội dung, số tiền, cơ sở, chi tiết, người gửi, ngày — số tiền đứng sớm để thấy được mà không phải cuộn; tab Lịch sử thêm trạng thái, người xử lý, ngày xử lý, lý do từ chối), cột không dòng nào có dữ liệu thì ẩn. Chữ dài (cơ sở, chi tiết, nội dung) cắt gọn, rê chuột hiện đủ. Chỗ mới không tự viết `rounded-* px-* py-0.5`.
- **Đầu trang:** `PageHeader` (`src/components/page-header.tsx`): tiêu đề, một dòng mô tả, một nút chính đặc. Thứ tự cả trang: đầu trang, dải tổng quan, tab, bộ lọc, bảng.
- **Bảng thành thẻ dưới `lg`:** thêm thuộc tính `data-cards` vào `<table>`; `TableCards` gắn nhãn từ tiêu đề cột và CSS trong `globals.css` đổi mỗi dòng thành thẻ 2 cột. Ô không có tiêu đề (thao tác, ô chọn) chiếm cả hàng.
- **Biển phòng (`RoomPlate`, `src/components/room-plate.tsx`):** dòng nào gắn với một phòng thì trên điện thoại mở đầu bằng biển phòng (số phòng to, toà nhỏ), dùng chung ở Nhắc việc, Khách hàng, Hợp đồng, Chỉ số, Hoá đơn, Tài sản và hai sổ thu chi. Màu chỉ dùng cho trạng thái cần để ý (`danger`, `ending`, `deposit`); bình thường là `plain`, không có phòng là `none`.
- **Việc chính trên thẻ** là nút đủ to để bấm bằng ngón cái (Thu tiền, Gọi, Ghi đã làm, Chi tiền); trạng thái bình thường không nhắc lại.
- **Vai trò ô trong thẻ (`data-m` trên `<td>`):** bảng có nhiều cột thì gán vai trò để thẻ đọc được thay vì liệt kê "nhãn: giá trị". Hàng đầu: `check`, `title`, rồi `value` (số tiền) hoặc `aside` (chữ nhỏ) ở góc phải. Giữa: `line` (mỗi ô một hàng), `meta` (nối nhau). Cuối: `foot` (nối nhau), `tools` (nút, đẩy sang phải), `full` (cả hàng). `hide` ẩn trên điện thoại. Thẻ không hiện nhãn cột, nên ô nào số đứng một mình không hiểu được thì thêm chữ dẫn `<span className="lg:hidden">`. Bảng gán `data-m` vẫn cần `data-cards` và `<CardLabels />`.
- **Ô lọc Phòng:** chỉ hiện sau khi đã chọn toà.
- **Xác nhận xoá:** dùng `ConfirmDialog` hoặc `useConfirm` (`src/components/use-confirm.tsx`), không dùng `window.confirm`.
