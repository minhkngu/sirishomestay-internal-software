# Thiết kế: Sự cố giao việc như Công việc

Ngày 24/12/2026. Trạng thái: **đã làm đợt 1 và đợt 2** (chưa commit, chưa chạy test). Đợt 3 đã bỏ.

## Mục tiêu

Sự cố có người chịu trách nhiệm ngay từ lúc báo, giao việc và thông báo giống Công việc. Quy tắc quyền mới áp dụng cho cả Sự cố và Công việc.

## Đã chốt

- Công việc và Sự cố giống nhau, đều có nhiều người thực hiện và người theo dõi, bắt buộc có người thực hiện, có ngày báo và hạn.
- Riêng Sự cố gắn thêm được sự cố cũ và tài sản.
- Người giao (người báo) chỉ có quyền tạo. Không gắn vai thì không xem, không sửa được. Áp dụng cả hai.
- Nút "Nhận xử lý" đổi thành "Đang xử lý".
- Mọi thông báo của Công việc và Sự cố, kể cả mọi lần đổi trạng thái, gửi riêng cho người thực hiện và người theo dõi. Không gửi nhóm.

## Quyền

| Vai | Xem, trao đổi | Sửa, đổi người, đổi trạng thái, xoá |
|---|---|---|
| Người giao, người báo (không gắn vai) | không | không |
| Người thực hiện | có | có |
| Người theo dõi | có | không |
| Quản trị viên có tên trong việc (vai nào cũng được) | có | có |
| Quản trị viên không có tên | không | không |

- Người không gắn vai không thấy việc hay sự cố đó, kể cả người có quyền Sự cố ở cơ sở và quản trị viên (thay cho lựa chọn trước đó).
- Tạo việc vẫn cần quyền "Giao việc". Báo sự cố cần quyền "Sự cố" ở cơ sở; người báo chọn người thực hiện lúc báo.
- Người giao muốn tiếp tục xem thì tự thêm mình vào người theo dõi.
- Người được chọn làm thực hiện hoặc theo dõi một sự cố: người có quyền "Sự cố" ở cơ sở đó, và quản trị viên.
- Mỗi người một vai trong một việc hoặc một sự cố.
- Tick xong vị trí, liên kết sự cố cũ: người thực hiện và quản trị viên.
- Quản trị viên có tên trong sự cố thì xoá được, kể cả sự cố đã gắn khoản thu của khách; khoản thu vẫn giữ. Người thực hiện thì không xoá được sự cố đã gắn khoản thu.
- Ảnh chọn trong form tạo được lưu cùng lúc tạo; sau đó người không gắn vai không xem hay thêm được nữa.

## Ô thông tin

| Ô | Công việc hiện nay | Sự cố hiện nay | Sau khi sửa |
|---|---|---|---|
| Ngày báo (ngày giao) | tự ghi, không sửa | chọn được | cả hai |
| Hạn | có | chưa có | cả hai |
| Người thực hiện, người theo dõi | nhiều người | 1 người xử lý | cả hai |
| Sự cố cũ, tài sản | không | có | chỉ Sự cố |
| Ảnh, nhiều vị trí có tick xong, thợ ngoài | không | có | cả hai (đợt 2) |
| Chi phí | không | có | chỉ Sự cố |
| Đề nghị chi | không | có | chỉ Sự cố |
| Trạng thái Đã huỷ | không | có | chỉ Sự cố |

Chia đợt: (1) quyền, vai, thông báo, ngày báo, hạn; (2) ảnh, nhiều vị trí, thợ ngoài. Thu tiền khách từ sự cố hiện không có chức năng nào tạo ra, nên không đưa vào.

## Tạo và xử lý

- Ô "Người thực hiện" bắt buộc, ô "Người theo dõi" tuỳ chọn, giống form Công việc.
- Cả Công việc và Sự cố: ghi thêm được thợ, nhà cung cấp bên ngoài (chọn từ Liên hệ), không thay cho người thực hiện. Người không có quyền "Liên hệ" thấy tên, số điện thoại, không thấy số tài khoản.
- Công việc có ô này từ đợt 2.
- Nút "Đang xử lý" hiện khi sự cố còn mới; người thực hiện hoặc quản trị viên bấm để đổi trạng thái. Bỏ hộp thoại "Nhận xử lý".

## Ảnh

- Công việc thêm ảnh giống Sự cố (đợt 2): chọn trong form tạo, thêm ở chi tiết, đính trong trao đổi. Cùng loại tệp và cách nén ảnh đang dùng.

## Cảnh báo ở ô chọn người

Áp dụng cho form tạo và sửa của cả Công việc và Sự cố.

- Hiện ngay dưới ô "Người thực hiện" khi người đang thao tác chưa có tên trong ô thực hiện hoặc ô theo dõi: "Bạn chưa có tên trong việc này. Lưu xong bạn sẽ không xem được nữa. Thêm mình vào ít nhất Người theo dõi nếu muốn xem tiếp." (Sự cố thì ghi "sự cố này".)
- Kèm nút "Thêm tôi vào theo dõi" (đề xuất). Thêm mình vào một trong hai ô thì cảnh báo mất.
- Chỉ cảnh báo, không chặn lưu.
- Quản trị viên chưa có tên thấy cùng cảnh báo như mọi người.

## Thông báo Telegram

| Sự kiện | Công việc | Sự cố |
|---|---|---|
| Được giao, được thêm theo dõi | tin riêng (mới) | tin riêng (mới), thay tin "Sự cố mới" vào nhóm |
| Trao đổi mới | tin riêng (hiện chỉ gửi người theo dõi) | tin riêng |
| Mọi lần đổi trạng thái | tin riêng (mới) | tin riêng, thay tin "Cập nhật sự cố" vào nhóm |

- Không gửi cho chính người vừa thao tác. Chỉ tới được người đã liên kết Telegram.
- Người giao, người báo không nhận tin, không được nhắc việc nếu không gắn vai.
- Tin riêng chỉ gửi cho người có ít nhất vai theo dõi (người thực hiện hoặc người theo dõi). Quản trị viên không gắn vai không nhận tin.
- Danh sách @ chỉ hiện người thực hiện và người theo dõi. Muốn gọi người khác, kể cả quản trị viên, thì người thực hiện hoặc quản trị viên thêm họ vào người theo dõi trước.
- Người được @ nhận một tin, mở đầu "<tên> nhắc bạn" thay cho "Trao đổi mới".
- Loại quy tắc "Sự cố mới", "Cập nhật sự cố" và "Trao đổi sự cố" (vừa thêm, chưa commit) gỡ khỏi Cài đặt.

## Ảnh hưởng tới dữ liệu đang có

- Bản thật (đọc ngày 24/12/2026): cả 92 sự cố (8 đang mở) chưa có người thực hiện. Nếu chuyển dữ liệu mà không thêm ai, không ai mở được chúng, kể cả quản trị viên.
- Lúc chuyển dữ liệu, mọi quản trị viên đang hoạt động (bản thật hiện có 2) làm người thực hiện cho các sự cố cũ.
- Khi một người nghỉ việc (khoá tài khoản) mà việc không còn người thực hiện nào đang làm, người theo dõi đang làm được thêm vào sớm nhất tự chuyển thành người thực hiện và nhận tin riêng.
- Không có người theo dõi đang làm: khoá tài khoản như thường, không chuyển cho ai.
- Trang danh sách, lịch sử phòng, trang tài sản và tab "Tất cả" chỉ hiện việc người xem có tên.
- Bản thật đang bật quy tắc "Sự cố mới" và "Cập nhật sự cố": cả hai ngừng gửi, nhóm không còn nhận tin sự cố nào.
- Người xử lý đã gán ở sự cố cũ được chuyển sang người thực hiện.
- Công việc đã giao: người giao mà không gắn vai sẽ không còn thấy việc đó; tab "Tôi đã giao" và nhắc "Việc bạn giao đã xong" chỉ còn việc họ có vai.

## Cách làm

| Cách lưu người của sự cố | Được | Mất |
|---|---|---|
| **A. Bảng `incident_members` giống `task_members`** (chọn) | cùng một kiểu với Công việc, lọc và nhắc việc dễ | thêm một migration |
| B. Cột mảng trên `incidents` | ít bảng | khác cách Công việc làm, khó ràng buộc mỗi người một vai |
| C. Một bảng người chung cho việc và sự cố | một chỗ | buộc hai module phụ thuộc nhau |

- Migration chép `assignee_id` sang bảng mới; mã ngừng dùng cột cũ.
- Hàm gửi tin riêng cho một danh sách người đặt ở `platform`, để `tasks` và `leasing` cùng dùng.
- `platform` báo khi khoá tài khoản qua một chỗ đăng ký, để `tasks` và `leasing` tự chuyển người; `platform` không import hai module này.
- Cập nhật theo: nhắc việc trong app (thực hiện, theo dõi, người được nhắc), thẻ sự cố của bot, bộ lọc theo người, mô tả quyền "Giao việc" và "Sự cố", dữ liệu mẫu, test.

## Đợt 1: điều cần biết khi dùng

- Quyền "Xem sự cố" (chỉ xem) không còn thấy sự cố nào, vì không chọn được làm người thực hiện hay theo dõi.
- Người duyệt, kế toán không có tên trong sự cố thì không xem được chi tiết sự cố trong phiếu chi. Sửa, gửi lại phiếu cũ có sự cố mà người sửa không có tên sẽ báo lỗi.
- Ô chọn sự cố ở Quỹ tiền mặt và Đề nghị chi chỉ liệt kê sự cố người chọn có tên; số trên trang tổng quan cũng vậy.
- Người báo không gắn vai có 15 phút sau khi tạo để ảnh chọn trong form tải lên xong.
- Người theo dõi thêm được ảnh (đính trong trao đổi), không xoá được.

## Đợt 2: điều cần biết khi dùng

- Công việc chọn được tối đa 20 vị trí trong một cơ sở; người thực hiện (và quản trị viên có tên) tick từng vị trí, người theo dõi chỉ xem. Đổi cơ sở thì chọn lại vị trí. Vị trí đã chọn ở việc cũ được chuyển sang.
- Ảnh: chọn trong form tạo (tối đa 10), thêm trong chi tiết, đính trong trao đổi. Người có tên đều thêm được, người thực hiện mới xoá được.
- Tin trao đổi chỉ có ảnh vẫn gửi được; tin Telegram kèm ảnh.
- Ô chọn thợ chỉ hiện với người xem được "Liên hệ"; người khác sửa việc thì thợ giữ nguyên.
- Lịch sử của một liên hệ có thêm công việc (chỉ người có tên thấy), bấm mở thẳng việc đó.
- Xoá việc thì ảnh và liên kết thợ bị xoá theo.

## Không làm

Công việc không ghi chi phí (bỏ đợt 3).

Công việc không đưa vào Đề nghị chi.

Công việc không có trạng thái "Đã huỷ": việc không làm nữa thì xoá.

Chưa thêm tải video cho Công việc và Sự cố.

Không đổi các trạng thái, cách tính chi phí và liên hệ thợ đang có ở Sự cố.
