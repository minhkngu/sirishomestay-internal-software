# Hồ sơ khách dùng chung (đầu việc 10A) — thiết kế

**Bản cập nhật sau rà soát 10A.** Thiết kế gốc được ghi nhận đã duyệt ngày 23/12/2026. Năm điều chỉnh bên dưới là yêu cầu cho đợt kế tiếp. Tiến độ thực tế ở mục 15. D5 còn chờ chỉ định người đối chiếu, cơ sở và ngày cắt chuyển. [Đề án hợp nhất](2026-12-22-siris-de-an-hop-nhat.md) · [Kế hoạch 10A](../plans/2026-12-22-thuc-hien-de-an-siris.md#khach-chung)

| Mã | Điều kiện bắt buộc trước thí điểm | Quy tắc |
|---|---|---|
| 10A.1 | Khớp ngoài phạm vi chỉ vào hàng chờ. Kiểm quyền từng trường khi đọc. | Mục 7 |
| 10A.2 | Excel nhận diện đúng người cả khi trùng số điện thoại. | Mục 8 |
| 10A.3 | Chạy lại giữ liên kết đã có, kể cả lượt mới phát sinh. | Mục 9 |
| 10A.4 | Một người xuất hiện hai lần trong một lượt được đối chiếu mà vẫn giữ lịch sử. | Mục 6 và 9 |
| 10A.5 | Mọi đường ký hoặc tạo hợp đồng có hiệu lực đều kiểm hồ sơ trên máy chủ. | Mục 6 và 8 |

## 1. Ý định

Một người là **một mã khách**, dù họ ở ngắn ngày, ký hợp đồng dài hạn, hay làm cả hai. Hôm nay lễ tân phải nhập lại họ tên, hộ chiếu, visa mỗi lần khách quay lại, và khách ngắn hạn quay lại ký hợp đồng thì thành hai người khác nhau trong hệ thống. Sau 10A:

- Từ cọc, hợp đồng, người ở cùng và lượt ở đều dùng một bộ tìm/chọn/tạo; một người chỉ có một hồ sơ.
- Lượt ở cũ, hợp đồng cũ, ví, tiền dư và ảnh giấy tờ giữ nguyên, không mất liên kết.
- Chuyển dữ liệu chạy lại được, đối soát được, quay lui được. Không gộp người theo tên hoặc số điện thoại.

## 2. Hiện trạng trước khi triển khai 10A

| Phần | Cách đang làm | Hệ quả |
|---|---|---|
| Dài hạn | Bảng `tenants`: loại (nước ngoài, trong nước, doanh nghiệp), điện thoại duy nhất toàn hệ thống, hộ chiếu/CCCD/mã số thuế duy nhất theo loại, CHECK bắt buộc đủ điện thoại và giấy tờ. Hợp đồng, cọc, người ở cùng, ví đều trỏ `tenants.id`. | Không tạo được người chỉ có tên, hoặc hai người cùng số điện thoại (gia đình). |
| Ngắn hạn | Bảng `short_term_guests`: mỗi lượt có bản sao riêng của họ tên, quốc tịch, điện thoại, giấy tờ, visa. Không có khoá sang `tenants`, không ràng buộc trùng. | Một người ở 5 lượt thành 5 dòng. Không nhận ra khách cũ. |
| Ảnh giấy tờ | Chủ sở hữu tệp `tenant_document` (theo mã khách) hoặc `short_term_guest_document` (theo dòng người trong lượt). | Hai nơi, hai quyền. |
| Tiền dư ngắn hạn | `short_term_guest_credits` chỉ lưu tên và liên hệ, không trỏ người. | Không thể gán an toàn cho một mã khách. |
| Quyền | `tenants` (khách dài hạn, lọc theo cơ sở nhà) tách biệt với `short_term_guests`. Nhân viên chỉ làm ngắn hạn không thấy khách dài hạn. | Bộ chọn chung phải trả ít trường nhất cần thiết. |
| Số liệu thật | **Chưa đo.** Không có bản sao dữ liệu thật trong phiên này. | Việc đo là bước đầu tiên (mục 9). |

## 3. Mục tiêu và ngoài phạm vi

Mục tiêu gồm một hồ sơ cho mọi lần ở; hồ sơ tối thiểu tạo được từ lượt ở; chặn tạo trùng định danh mạnh kể cả khi hai quầy cùng lúc; mọi liên kết cũ truy được; chuyển dữ liệu an toàn.

Không làm trong 10A: đổi tên bảng `tenants`; gộp ví dài hạn với tiền dư ngắn hạn; tự gán tiền dư theo tên; thu gọn cột nhận diện cũ của lượt ở (xem điều kiện tại mục 9); 10B (phòng trống, lịch dọn); bộ lọc theo URL mới ở menu (đã xong ở 08).

## 4. Các cách làm đã cân nhắc

| Cách | Nội dung | Đánh giá |
|---|---|---|
| A. Giữ hai bảng, thêm bảng nối | Bảng `customers` nối hai phía bằng một bảng liên kết. | Mọi truy vấn phải qua bảng nối; hai nguồn sự thật cho họ tên, giấy tờ. **Loại.** |
| **B. Mở rộng `tenants`, thêm khoá vào dòng người ở (chọn)** | `tenants.id` là mã khách. `short_term_guests` thành "lần tham gia" có `tenant_id`. | Hợp đồng, phụ lục, ví giữ nguyên UUID, không phải đụng vào. Chỉ phía ngắn hạn đổi. |
| C. Bảng khách mới thay `tenants` | Đổi khoá ngoại ở hợp đồng, cọc, ví, phụ lục, tệp. | Rủi ro lớn nhất, lợi ích như B. **Loại.** |

## 5. Mô hình dữ liệu

**Bảng `tenants` (sửa, giữ UUID):**

- `kind` thêm giá trị `unclassified` (chưa phân loại) cho người chưa biết là nước ngoài hay trong nước. Thêm giá trị enum nằm ở migration riêng, tách khỏi migration dùng giá trị đó.
- `profile_status` (`complete` | `needs_info`, mặc định `complete`). Các CHECK hiện có (điện thoại, hộ chiếu, CCCD, tên) chỉ áp khi `complete`. Ràng buộc: `unclassified` ⇒ `needs_info`.
- `is_visa_free`, `archived_at` (lưu trữ thay cho xoá), `created_via` (`contract` | `stay` | `import` | `backfill`).
- Bỏ ràng buộc duy nhất của `phone`, thay bằng chỉ mục thường: điện thoại không còn là định danh, chỉ là **gợi ý trùng**.
- Giữ nguyên chỉ mục duy nhất của hộ chiếu (loại nước ngoài), CCCD (loại trong nước), mã số thuế (doanh nghiệp).

**Bảng `short_term_guests` (sửa, giữ ID dòng):** thêm `tenant_id` (khoá ngoại, `restrict`), chỉ mục duy nhất `(stay_id, tenant_id)` khi có `tenant_id` để một khách chỉ vào một lượt một lần. Các cột nhận diện cũ giữ làm **ảnh chụp lúc ở** và vẫn được ghi khi check-in; giá trị hiện hành đọc từ hồ sơ.

**Bảng mới, thuộc module `tenants`:**

| Bảng | Vai trò |
|---|---|
| `customer_link_map` | Khoá duy nhất `(source_table, source_id)`; ghi tenant đích, cách nối (`strong_id`, `new_profile`, `manual`, `existing_link`), mã đợt chạy. Là cơ sở của việc chạy lại và quay lui. |
| `customer_review_items` | Thêm lý do ngoài phạm vi, trùng trong lượt và lệch ánh xạ. Cho ghi ID dòng nguồn, ID lượt và hồ sơ ứng viên giới hạn quyền. Cho phép mục chỉ có một dòng nguồn khi chưa có hồ sơ thứ hai. Chống tạo lặp theo nguồn và lý do đang mở, lưu quyết định, người xử lý và thời điểm. |
| `customer_merges` | Mỗi lần gộp hai hồ sơ: nguồn, đích, danh sách bản ghi đã chuyển, người làm, thời điểm, trạng thái hoàn tác. |

Tiền dư (`short_term_guest_credits`), giao dịch quỹ và tệp **không đổi** trong 10A; tệp vẫn giữ nguyên loại chủ sở hữu và ID, hồ sơ khách chỉ liệt kê chúng qua liên kết.

## 6. Quy tắc nhận diện và ghép

1. **Định danh mạnh** là hộ chiếu, CCCD hoặc mã số thuế đã chuẩn hoá (bỏ khoảng trắng, chữ hoa), cùng loại. Tên và số điện thoại chỉ là gợi ý.
2. **Tự nối** khi có đúng một ứng viên theo định danh mạnh đã kiểm chứng, trong phạm vi được phép liên kết, tên nhất quán theo R2 và quốc tịch phù hợp. Hộ chiếu thiếu dữ liệu phân biệt, nhiều ứng viên hoặc đang có tranh chấp đều cần đối chiếu. Với chuyển dữ liệu, xét theo cơ sở của dòng nguồn, kể cả khi tài khoản chạy có quyền toàn hệ thống.
3. Trùng định danh mạnh nhưng họ tên hoặc quốc tịch khác → **không nối**, tạo mục `id_conflict` cho người đối chiếu. Hộ chiếu trùng số nhưng khác quốc tịch rõ ràng cũng vào đây (số hộ chiếu của hai nước có thể trùng).
4. Với dòng mới chưa chọn khách, chưa có liên kết và không thuộc diện chờ hoặc trùng cùng lượt, nếu thiếu định danh mạnh thì tạo hồ sơ riêng `needs_info`. Nếu trùng tên chuẩn hoá hoặc điện thoại với hồ sơ khác → mục `possible_duplicate`, **không gộp tự động**.
5. Phân loại từ dữ liệu cũ: loại giấy tờ CCCD ⇒ trong nước; hộ chiếu kèm quốc tịch khác Việt Nam ⇒ nước ngoài; còn lại ⇒ `unclassified`. Không suy quốc tịch từ giá trị mặc định của loại giấy tờ.
6. **Đủ để ký (10A.5).** Dùng chung quy tắc `missingForContract` cho bên đứng tên. Cá nhân cần họ tên, điện thoại hợp lệ và loại đã xác định. Người trong nước cần CCCD 12 chữ số, người nước ngoài cần số hộ chiếu hợp lệ. Doanh nghiệp cần tên pháp nhân và mã số thuế. Giá trị trống sau chuẩn hoá tính là thiếu. Hồ sơ chưa phân loại cần chọn loại trước. Trạng thái “Đủ” trên màn hình chỉ là gợi ý. Máy chủ đọc lại hồ sơ và kết quả đối chiếu trong giao dịch lưu trước khi tạo hợp đồng có hiệu lực, chuyển cọc thành hợp đồng, đổi người đứng tên, xác nhận ký hoặc nhập hợp đồng. Áp dụng cho cả hợp đồng mới do chuyển phòng. Nếu thiếu, trả lỗi từng trường, giữ dữ liệu đang nhập và chặn toàn bộ thay đổi phụ thuộc. Lượt ở tối thiểu và việc lưu cọc chưa chuyển vẫn theo điều kiện riêng.
7. **Gộp hai hồ sơ** (thao tác của người đối chiếu): chỉ làm trên giao diện khi hồ sơ nguồn không có hợp đồng, cọc, người ở cùng, ví hay tệp `tenant_document`; khi đó chuyển các lần tham gia sang hồ sơ đích, lưu vào `customer_merges`, lưu trữ hồ sơ nguồn (không xoá). Nếu hai bên đều có hợp đồng hoặc ví thì chỉ đánh dấu "cần kỹ thuật xử lý", không có nút gộp.

**Trùng trong cùng lượt (10A.4, thay R5 cũ).** Khi nhập mới, từ chối chọn lại cùng mã trong một lượt, chỉ đúng dòng đã có. Với dữ liệu cũ, giữ nguyên ID, ảnh, vai trò và giá trị gốc của tất cả các dòng. Dòng đến sau có cùng ứng viên để trống liên kết, gắn mục chờ theo ID dòng và lượt. Không tạo mã khách phụ để vượt ràng buộc duy nhất. Nếu đã có một hồ sơ tạm theo R5 cũ, đưa vào đối chiếu trước khi xử lý tiếp.

- Nếu đúng một người, người đối chiếu chọn dòng tham gia chính thức. Dòng dư lưu trạng thái “Trùng đã xác nhận” và tham chiếu dòng chính. Dòng dư giữ lịch sử, loại khỏi số người đang ở và các phép tính mới. Bảo đảm đúng một người chính trong lượt đang hoạt động sau xử lý.
- Nếu là hai người, sửa căn cứ nhận diện rồi chọn hoặc tạo hồ sơ riêng đã xác minh. Khi gộp hay hoàn tác, kiểm lại trùng trong lượt ở cả hai phía. Lưu quyết định trước/sau để phục hồi, giữ nguyên chứng từ đã chốt.

## 7. Quyền và phạm vi

| Thao tác | Quyền cần | Ghi chú |
|---|---|---|
| Tìm/chọn khách cho lượt ở | `short_term_guests` tại cơ sở | Chỉ trả trường tối thiểu: tên, quốc tịch, giấy tờ đã che, tình trạng hồ sơ. Không trả hợp đồng, ví, ảnh. |
| Tìm/chọn cho cọc, hợp đồng, người ở cùng | `tenants` hoặc `contracts` (xem) tại cơ sở | Như hiện nay. |
| Tạo hồ sơ tối thiểu từ lượt ở | `short_term_guests` | Chỉ các trường thực biết, `needs_info`. |
| Sửa nhận diện hồ sơ có sẵn | `tenants` tại phạm vi của hồ sơ | Nhân viên ngắn hạn chỉ **điền vào ô còn trống**, không ghi đè ô đã có. |
| Mở ảnh giấy tờ | Theo từng loại chủ sở hữu tệp | Không đổi. |
| Xem dòng thời gian | Từng đoạn theo quyền nguồn | Cọc/Hợp đồng cần quyền hợp đồng; Lượt ở cần quyền ngắn hạn, đúng cơ sở. Số đếm cũng lọc như vậy. |
| Đối chiếu, gộp | `tenants` (sửa) và nhìn thấy cả hai hồ sơ; hoặc quản trị | Không thêm quyền mới. |

**Phạm vi nhìn thấy (10A.1, D3).** Chỉ xét cơ sở nhà và các quan hệ đã xác nhận trước thao tác. Tài khoản ở B nhập giấy tờ khớp khách chỉ thuộc A thì lưu lượt với dữ liệu B vừa cung cấp, để trống liên kết và chuyển đối chiếu. Trả thông báo “Đã ghi nhận thông tin, chờ xác minh”. Ẩn mã khách ứng viên, cơ sở, số kết quả và thông tin của A. Với cọc hoặc hợp đồng cần mã khách đã xác nhận, giữ dữ liệu nhập và chặn bước tạo liên kết. Người được phép đối chiếu cả hai phía mới có thể xác nhận. Ghi nhận người, lý do, thời điểm và nguồn quyết định. Từ chối ghép thì xử lý lại nhận diện trong phạm vi cho phép.

**Quyền đọc sau khi nối.** Kiểm trên máy chủ trước khi trả dữ liệu cho bộ chọn, chi tiết lượt, danh sách, nhắc visa, lịch dọn, Telegram, xuất tệp và truy cập trực tiếp. Quyền lượt ở cho đọc dữ liệu gốc của lượt theo quyền hiện có. Các trường hiện hành từ hồ sơ chung như điện thoại, email, số giấy tờ, visa và ảnh cần quyền đọc tương ứng tại nguồn. Trường ngoài quyền bị loại khỏi phản hồi hoặc che theo chính sách. Tệp vẫn kiểm chủ sở hữu gốc. Điền ô trống chỉ thực hiện sau khi xác nhận liên kết và kiểm quyền ghi đúng cơ sở. Mục chờ không tạo quyền xem, kể cả qua gợi ý, số đếm hoặc nhật ký.

**Chống tạo trùng đồng thời.** Khoá theo định danh đã chuẩn hoá. Khi gặp xung đột duy nhất, đọc lại và áp lại đầy đủ điều kiện mục 6–7, bao gồm quyền, quốc tịch, số ứng viên và tính nhất quán. Kiểm lại trường còn trống tại thời điểm ghi.

## 8. Bộ chọn và các điểm đọc

Cổng mới trong `src/modules/tenants/index.ts` (module tầng 2, `short-term` tầng 4 gọi được):

- `searchCustomers(db, ctx, { q, purpose, facilityId })` → danh sách tối thiểu.
- `resolveCustomer(tx, ctx, { purpose, facilityId, pickId | draft })` → kết quả đã xác nhận có mã khách, hoặc kết quả chờ đối chiếu chỉ có tham chiếu an toàn. Lưu hàng chờ cùng lượt được phép ghi. Với nghiệp vụ bị chặn, lưu yêu cầu đối chiếu độc lập để tránh mất khi giao dịch hợp đồng huỷ.
- `fillBlankCustomerFields(tx, ctx, tenantId, patch, { purpose })`.
- `findDuplicateSuggestions(db, ctx, tenantId)`.

`purpose` là một trong `deposit`, `contract`, `occupant`, `stay`; mỗi mục máy chủ kiểm cả quyền lẫn cơ sở. Một thành phần giao diện `CustomerPicker` dùng cho cả năm nơi (cọc, hợp đồng, người ở cùng, tạo lượt ở, thêm người vào lượt). Tạo mới trong bộ chọn mở bằng popup, giữ phòng và dữ liệu đang nhập.

Các nơi đọc cần chuyển sang đọc theo liên kết (chỉ lấy trường hồ sơ đã được cấp quyền theo mục 7, giữ riêng dữ liệu lúc ở): chi tiết lượt ở, danh sách ngắn hạn, lịch dọn và quỹ ngắn hạn (hiện tên khách), nhắc visa, chia sẻ Telegram, nhập Excel (khách, phòng), mẫu giấy tờ, hồ sơ phòng. Đường dẫn `/tenants/[id]` và `/short-term-guests/[id]` (mã lượt) giữ nguyên.

### Nhập Excel (10A.2)

Bản xem trước và bước ghi thật dùng chung quy tắc cho khách, hợp đồng và các dòng cần xác định khách. Ưu tiên mã khách đã xác nhận trong phạm vi hoặc định danh mạnh kèm loại. Điện thoại chỉ gợi ý, kể cả khi tra được đúng một người. Nếu có nhiều kết quả, thiếu căn cứ, mã và giấy tờ chỉ hai người khác nhau hoặc giấy tờ không khớp, báo lỗi theo sheet, dòng và cột. Nhân viên chọn lại người được phép hoặc bổ sung dữ liệu. Không tự chọn dòng đầu, không dùng số điện thoại thay cho giấy tờ bị sai. Khi xác nhận, kiểm lại quyền, mã đích, dữ liệu thay đổi sau xem trước và điều kiện ký 10A.5. Dòng chưa xác minh không được ghi hợp đồng hoặc cập nhật nhầm hồ sơ.

## 9. Chuyển dữ liệu

```
 0 Đo ──► 1 Mở rộng ──► 2 Chạy thử ──► 3 Ghi kép ──► 4 Bật theo đợt ──► 5 Thu gọn (đợt sau)
 (bản sao)  (thêm cột,    (--dry-run,    (code ghi cả   (cờ theo cơ sở,    (khoá NOT NULL,
            không đổi      báo cáo)       hai, đọc       đối soát trước    bỏ cột cũ)
            dữ liệu)                      theo liên kết) khi mở rộng)
```

0. **Đo trước khi chuyển dữ liệu.** Truy vấn chỉ đọc trên bản sao cô lập: số khách dài hạn, số lượt, số dòng người theo lượt, số dòng có/không giấy tờ, nhóm trùng giấy tờ, số hộ chiếu trùng giữa hai quốc tịch, số lượt có nhiều hơn một người chính, số tệp mỗi loại chủ, số khoản tiền dư không có lượt. Kết quả quyết định số ngoại lệ ước tính và người đối chiếu.
1. **Mở rộng.** Migration cộng thêm (cột, bảng, enum, nới CHECK, bỏ unique điện thoại). Không đụng dữ liệu; mã cũ vẫn chạy.
2. **Chạy thử và chạy thật (10A.3).** Dùng cùng dịch vụ theo lô cho báo cáo thử và ghi thật. Khoá và đọc lại dòng nguồn trong giao dịch trước khi quyết định. Cập nhật liên kết, bản đồ và hàng chờ một cách nguyên tử. Dùng các trường hợp sau theo thứ tự ưu tiên.

   | Tình trạng dòng người ở | Xử lý |
   |---|---|
   | Đang chờ hoặc đã xác nhận trùng | Giữ quyết định hiện có. Bỏ qua khi chọn lô tiếp theo cho tới khi có quyết định mới. |
   | Đã có mã khách, bản đồ cùng đích | Bỏ qua. |
   | Đã có mã khách, thiếu bản đồ | Kiểm đích và trùng trong lượt, bổ sung bản đồ với nguồn `existing_link`. Giữ mã đã chọn kể cả khi thiếu giấy tờ. |
   | Bản đồ khác đích, mất đích hoặc có bản đồ nhưng dòng đã mất liên kết | Giữ nguyên dữ liệu, đưa đối chiếu và dừng cắt chuyển các hồ sơ bị ảnh hưởng. |
   | Chưa có cả hai | Áp dụng mục 6–7 và kiểm trùng trong lượt trước khi ghi. Ghi bản đồ cho dòng được nối, lưu lý do chờ cho các dòng còn lại. |

3. **Ghi kép.** Khi bật cờ cho cơ sở, lượt mới ghi dữ liệu lúc ở cùng mã khách và bản đồ trong một giao dịch, hoặc giữ trạng thái chờ theo mục 7. Đối soát bổ sung các dòng được tạo trong thời gian chuyển đổi trước khi mở rộng.
4. **Bật theo đợt.** Khoá cài đặt `sharedCustomerFacilities` (tắt | danh sách cơ sở | tất cả) quyết định giao diện tạo lượt ở dùng bộ chọn chung. Chỉ mở rộng sau khi đối soát đợt trước xong và các ngoại lệ ảnh hưởng đợt đó đã xử lý.
5. **Thu gọn ở đợt sau.** Chỉ xem xét bắt buộc mã khách trên dòng tham gia chính thức đã xác nhận. Dòng chờ và dòng trùng lưu lịch sử cần chính sách riêng. Chỉ thu hồi cột cũ khi đã có cách giữ và đọc lại dữ liệu tại thời điểm ở.

**Đối soát (so trước và sau, in thành bảng):** số hồ sơ `tenants` trước + hồ sơ tạo mới = sau; hợp đồng, cọc, người ở cùng, bút toán ví và tổng tiền giữ nguyên theo ID; mỗi dòng nguồn thuộc đúng một nhóm đã nối khớp bản đồ, chờ có lý do hoặc trùng đã xác nhận có tham chiếu dòng chính; số lượt, ID dòng gốc và ảnh giữ nguyên, mọi thay đổi người chính có quyết định đối chiếu; số tệp mỗi loại chủ sở hữu không đổi và chủ tồn tại; tiền dư và giao dịch quỹ ngắn hạn không đổi; lần chạy thứ hai không thay đổi gì.

**Quay lui.** Tắt cờ: giao diện quay về nhập trực tiếp; các liên kết đã xác nhận tiếp tục chịu kiểm quyền theo mục 7. Tắt cờ giao diện không tự sửa liên kết sai. Nối sai: dùng bản đồ và `customer_merges` để trả các lần tham gia về hồ sơ cũ, giữ nguyên chứng từ phát sinh sau. Hồ sơ không còn tham chiếu thì lưu trữ, không xoá.

Dữ liệu mẫu để diễn tập chỉ nằm trên cơ sở dữ liệu cục bộ cô lập và phải xoá sạch sau đó; tuyệt đối không chạy lên cơ sở dữ liệu chính.

## 10. Giao diện thay đổi

- `/tenants`: cột Tình trạng (Đủ, Cần bổ sung), bộ lọc Lịch sử (Dài hạn, Ngắn hạn, Cả hai, suy từ giao dịch người xem được thấy), tab **Cần đối chiếu** cho người có quyền.
- Hồ sơ khách: dòng thời gian có nhãn Cọc, Hợp đồng, Lượt ở kèm ngày, phòng, vai trò; gợi ý trùng; ảnh giấy tờ hiện từ cả hai loại chủ sở hữu theo quyền.
- Form hợp đồng và cọc: hiện danh sách trường còn thiếu theo loại khách thay cho báo lỗi chung.
- Tạo lượt ở: chọn người chính và người cùng ở bằng bộ chọn; gỡ một người khỏi lượt chỉ gỡ lần tham gia.
- Xoá khách bị chặn khi còn bất kỳ liên kết nào (hợp đồng, cọc, phụ lục, lượt ở, tệp); thay bằng Lưu trữ.

## 11. Kiểm thử

Ca bắt buộc của kế hoạch → nơi kiểm:

| Ca | Loại |
|---|---|
| Ở ngắn → ký dài → ngắn lại: một mã, hai lượt, một hợp đồng | PGlite, `tests/integration` |
| Người đi cùng thành người chính lần sau | PGlite |
| Hai người cùng số điện thoại không bị gộp, không bị chặn | PGlite |
| Thiếu giấy tờ lúc check-in, bổ sung lúc ký | PGlite + đơn vị cho `missingForContract` |
| Doanh nghiệp đứng tên, cá nhân thực ở | PGlite |
| Hồ sơ ở hai toà khác quyền: không lộ hợp đồng, ví, số đếm, ảnh; trùng ngoài phạm vi chỉ chuyển đối chiếu | PGlite, bậc thang quyền |
| Xoá lượt, gỡ người không mất khách | PGlite |
| Chạy chuyển đổi hai lần cho cùng kết quả; bảng đối soát khớp | PGlite với dữ liệu cũ dựng bằng `migrateUntil` |
| Hai lần tạo cùng hộ chiếu song song chỉ ra một hồ sơ | PGlite, `Promise.all` |
| Cùng hộ chiếu khác họ tên hoặc quốc tịch không tự nối | Đơn vị cho miền nhận diện |
| Ca xuyên màn: tạo lượt ở → mở hồ sơ → lập hợp đồng | Playwright (chạy khi có môi trường e2e cô lập) |

### Ca hồi quy bắt buộc bổ sung

| Mã | Tình huống | Điều kiện đạt |
|---|---|---|
| 10A.1 | B nhập giấy tờ của khách A, sau đó đối chiếu xác nhận | Trước xác nhận chỉ có dữ liệu B cung cấp. Sau xác nhận kiểm cả phản hồi máy chủ, ảnh, số đếm và link trực tiếp theo quyền. |
| 10A.2 | Hai khách cùng số, giấy tờ sai hoặc đổi quyền sau xem trước | Excel chỉ đúng dòng lỗi, không ghi nhầm người. Chọn lại mã đúng và đủ quyền thì ghi đúng một lần. |
| 10A.3 | Tạo lượt mới giữa hai lần chuyển, thiếu hoặc lệch bản đồ, dừng giữa lô rồi chạy tiếp | Giữ mã đã chọn, bổ sung bản đồ thiếu, cách ly sai lệch. Chạy lại lần nữa không tăng hồ sơ hay mục chờ. |
| 10A.4 | Hai dòng chung một người trong lượt, mỗi dòng có ảnh | Một người được tính, đủ hai ảnh gốc theo quyền. Thử cả xác nhận trùng, tách người và hoàn tác. |
| 10A.5 | Gọi thẳng máy chủ, chuyển cọc và nhập hợp đồng khi thiếu giấy tờ hoặc hồ sơ vừa đổi | Cùng lỗi theo trường. Không sinh hợp đồng hiệu lực, hoá đơn hay biến động tiền. Bổ sung đủ rồi mới thành công. |

## 12. Thứ tự thực hiện

| # | Việc | Kiểm khi xong |
|---|---|---|
| 1 | Đo trên bản sao cô lập, viết báo cáo số liệu | Báo cáo duyệt được; điều chỉnh mục 6 nếu số liệu lạ |
| 2 | Migration mở rộng (enum riêng, cột, bảng, nới CHECK) | Test schema, migrate sạch |
| 3 | Miền nhận diện thuần (chuẩn hoá, khoá mạnh, nhất quán, phân loại, thiếu để ký) | Test đơn vị |
| 4 | Cổng tenants: tìm, resolve, điền chỗ trống, gợi ý trùng, chống song song | Test tích hợp + bậc thang quyền |
| 5 | Dịch vụ chuyển dữ liệu và lệnh chạy thử/thật | Idempotent, đối soát |
| 6 | Ghi kép và đọc theo liên kết trong short-term, rồi các nơi đọc khác | Test hiện có của lượt ở, dọn phòng, quỹ vẫn xanh |
| 7 | Bộ chọn, danh sách `/tenants`, hồ sơ, hàng chờ đối chiếu, form hợp đồng | Kiểm bằng trình duyệt trên DB cục bộ cô lập |
| 8 | Diễn tập trọn vẹn trên bản sao, bảng đối soát, báo cáo ngoại lệ | Duyệt trước khi bật cờ ở cơ sở thật |

Hoàn thành đo hiện trạng trước chuyển dữ liệu. Rà lại các việc 2–7 theo năm điều chỉnh 10A.1–10A.5, diễn tập và đối soát ở việc 8 trước khi bật cờ.

## 13. Quyết định cần duyệt

| | Nội dung | Đề xuất | Nếu chọn khác |
|---|---|---|---|
| D1 | Tự nối theo định danh, phạm vi và tính nhất quán | Như mục 6 | Nối chỉ theo số giấy tờ → nhanh hơn nhưng nối nhầm khi gõ sai số; hoặc không tự nối gì → hàng chờ rất dài |
| D2 | Bỏ ràng buộc duy nhất của số điện thoại | Bỏ; thành gợi ý trùng | Giữ → gia đình dùng chung số không tạo được hồ sơ (trái đề án) |
| D3 | Phạm vi theo cơ sở nhà hoặc quan hệ đã xác nhận | Ngoài phạm vi chuyển đối chiếu theo 10A.1 | Nối ngay có thể mở dữ liệu trước khi xác minh. |
| D4 | Dòng ngắn hạn chưa có định danh mạnh | Áp dụng mục 6.4 sau khi loại các dòng đã nối hoặc đang đối chiếu | Không tạo hồ sơ cho đến khi có giấy tờ → `tenant_id` không bao giờ bắt buộc được |
| D5 | Người đối chiếu và nhịp xử lý hàng chờ; cơ sở thí điểm đầu tiên; thời điểm cắt chuyển | Người duyệt chỉ định | Không có người → hàng chờ tồn đọng, không mở rộng đợt sau |
| D6 | Toà đã đóng và cơ sở mở sau (liên quan quyền ở bước D3) | Hồ sơ chỉ còn lần tham gia ở toà đóng thì chỉ người xem tất cả cơ sở thấy | Cần trả lời cùng quyết định "quyền cơ sở tương lai" của đề án |

## 14. Chưa biết và rủi ro

- Số liệu thật chưa đo: khối lượng ngoại lệ có thể làm đổi D1 và D4.
- Thêm giá trị enum `unclassified` đòi mọi nơi dùng `kind` (nhãn, biểu mẫu, che số giấy tờ, nhập Excel) xử lý giá trị mới; việc 3 và 6 phải rà `kind` bằng tìm kiếm trước khi làm.
- Bỏ unique điện thoại đổi hành vi hiện tại của nhân viên dài hạn (không còn báo "số điện thoại đã tồn tại").
- Truy vấn "nhìn thấy theo lần tham gia" nặng hơn lọc theo cơ sở nhà; cần `EXPLAIN` trên bản sao ở việc 8.
- Gộp hồ sơ ở hai bên đều có hợp đồng hoặc ví không có công cụ trong 10A, chỉ đánh dấu.

## 15. Quyết định khi thực hiện (tiến độ 23/12/2026)

**Đã thực hiện P01–P08 và một phần P09 (23/12/2026).** Đã có bước đo, migration, cổng nhận diện, ghi lượt, chuyển dữ liệu chạy lại được, kiểm hồ sơ khi ký ở mọi đường ghi hợp đồng, nhập Excel dùng chung quy tắc, hàng chờ đối chiếu, gộp và hoàn tác. Còn thiếu: bộ chọn ở cọc/hợp đồng/người ở cùng, dòng thời gian, nút lưu trữ, rà hết nơi đọc, e2e, diễn tập và quyết định D5. Điều kiện nghiệm thu hiện hành là 10A.1–10A.5.

- **R1.** Không có CHECK "loại chưa phân loại ⇒ cần bổ sung" ở cơ sở dữ liệu: giá trị enum mới chưa dùng được trong cùng giao dịch migration. Quy tắc nằm ở cổng tenants (hồ sơ tạo từ lượt ở luôn là cần bổ sung) và có test. Giá trị enum nằm ở migration `0112` riêng.
- **R2.** Hai họ tên "nhất quán" khi có cùng các từ, bất kể dấu, hoa thường hay thứ tự từ (họ trước hay sau), vì hộ chiếu hay đảo thứ tự.
- **R3.** Điền vào ô trống chỉ gồm quốc tịch, điện thoại, email, miễn visa, hạn visa. Số giấy tờ không điền qua đường này: bổ sung giấy tờ khi ký hợp đồng đi qua form khách thuê có quyền `tenants`.
- **R4.** Chuyển dữ liệu là dịch vụ `backfillShortTermGuests` (có `dryRun` chạy trọn trong một giao dịch rồi huỷ) cùng `countsForReconciliation`; lệnh `npm run customers:backfill` (mặc định chạy thử, ghi thật cần `--apply` và `ALLOW_CUSTOMER_BACKFILL_WRITE=1`, `--baseline` chỉ đọc).
- **R5 đã thay thế.** Cách cũ tạo hồ sơ phụ khi một người trùng trong cùng lượt. Chuyển sang quy trình 10A.4 ở mục 6, gồm kiểm tra hồ sơ phụ đã tạo trước đây.
- **R6.** Khi cờ `sharedCustomerFacilities` bật, nhập thông tin điện thoại sai định dạng ở lượt ở không chặn check-in: hồ sơ bỏ qua số đó, dòng người ở vẫn giữ bản gốc.
- **R7.** Xoá khách bị chặn khi còn lượt ở; chưa có nút Lưu trữ (cột `archived_at` đã có).
- **R8.** Chuyển dữ liệu duyệt dòng theo thời gian tạo lượt, người chính trước; con trỏ chỉ để quét một lượt, tiếp tục sau khi ngắt chỉ cần chạy lại cùng mã đợt vì dòng đã xử lý tự rời khỏi tập cần xét.
- **R9.** Số hộ chiếu tự nối chỉ khi cả hai quốc tịch có và nhất quán; xung đột, mơ hồ hoặc ngoài phạm vi đều thành "chờ", không tạo hồ sơ mới hay hồ sơ phụ.
- **R10.** Hợp đồng đã kết thúc khi nhập Excel là lịch sử, không bị kiểm điều kiện ký; hợp đồng còn hiệu lực bị kiểm. Hồ sơ là bên thứ hai của mục xung đột giấy tờ đang mở chưa được dùng để ký.
- **R11.** Excel: số điện thoại chỉ cho gợi ý mã khách (chỉ trong phạm vi nhập); mã khách hoặc giấy tờ ngoài phạm vi báo cùng một thông báo như không tồn tại. Hồ sơ đích đổi giữa xem trước và ghi được đọc lại và khoá ở bước ghi; một dòng lỗi làm cả lần nhập dừng, không ghi dòng nào.
- **R12.** Xử lý mục chờ ở tầng tenants đọc/ghi thẳng bảng người ở (cùng schema chung, không import module short-term) và tự giữ ràng buộc một người chính; mục "hai người khác nhau" bắt buộc nhập giấy tờ đúng, nếu vẫn trùng thì không đổi gì. Gộp chỉ khi hồ sơ nguồn không có hợp đồng, cọc, phụ lục, người ở cùng, ví hay tệp giấy tờ.
- **R13.** Chưa làm: lưu yêu cầu đối chiếu độc lập khi nghiệp vụ ký bị từ chối (hiện mục chờ chỉ sinh ở đường lượt ở, nhập Excel và chuyển dữ liệu).
