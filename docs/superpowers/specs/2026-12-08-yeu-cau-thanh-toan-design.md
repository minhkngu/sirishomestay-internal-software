# Yêu cầu thanh toán — bản thiết kế

Ngày: 08/12/2026. Trạng thái: đã duyệt 08/12/2026; sửa cùng ngày thành **một đợt nhiều khoản**, bỏ ứng lương và chi lương, thêm thông tin người được chi.

## Mục đích

Bộ phận tài chính, kế toán cần một nơi nhận đề nghị chi, biết ai đã duyệt, còn phải chi gì. Hiện app chủ yếu ghi lại sau khi đã chi.

Ba mục: sửa chữa; thanh toán mua hàng; hoàn ứng. Ứng lương và chi lương làm ở Nhân sự, không qua phiếu.

## Mục tiêu

- Một danh sách phiếu với trạng thái rõ: Chờ duyệt, Cần xem lại, Chờ chi, Đã chi.
- Tích nhiều khoản đang có (sự cố, lần bảo trì, lô mua, khoản ứng) vào một đợt; số tiền và người nhận được điền sẵn.
- Mỗi khoản ghi rõ người được chi: tên, điện thoại, ngân hàng, số tài khoản, chủ tài khoản.
- Đánh dấu đã chi thì số tự ghi vào màn nghiệp vụ sẵn có, không nhập hai lần.
- Duyệt và từ chối được ngay trong Telegram.

## Không làm (đợt này)

- Duyệt nhiều cấp, hạn mức theo số tiền.
- Chuyển khoản tự động qua ngân hàng, tạo mã QR chuyển khoản.
- Chi một phần đợt, hoặc chi một đợt làm nhiều lần (muốn chi tiếp thì lập đợt mới).
- Thêm vào Nhắc việc, báo cáo tổng hợp chi.

## Làm xong mà vẫn coi là hỏng nếu

- Một phiếu bị chi hai lần.
- Số tiền đổi được sau khi đã duyệt.
- Người không có quyền duyệt hoặc chi được; số tài khoản lộ cho người chỉ được xem hoặc vào nhóm Telegram.

## Các hướng đã cân nhắc

| Hướng | Đánh đổi |
|---|---|
| A. Bảng "còn phải chi" tự gom | Nhanh làm, không có đề nghị và duyệt |
| **B. Phiếu đề nghị → duyệt → chi, nối với dữ liệu sẵn có** (đã chọn) | Làm nhiều nhất |
| C. Phiếu độc lập | Nhập hai lần, lệch số |

## Luồng

```
Lập phiếu → Chờ duyệt → Chờ chi → Đã chi
                │            │
                └────┬───────┘
                     ▼
        Cần xem lại (bắt buộc lý do)
                     │ người lập sửa, gửi lại
                     ▼
                 Chờ duyệt
```

- "Từ chối" đưa phiếu về **Cần xem lại** kèm lý do bắt buộc. Người duyệt từ chối khi chờ duyệt. Chờ chi thì người chi chỉ còn Đã chi; quản trị viên vẫn từ chối được.
- Chỉ sửa phiếu khi ở Cần xem lại hoặc Chờ duyệt (người lập, người có quyền Yêu cầu thanh toán ở cơ sở). Đã duyệt (Chờ chi) thì người gửi và người chi không sửa, không xoá, không từ chối, chỉ còn Đã chi. Quản trị viên có quyền cao nhất: từ chối, xoá, và sửa được: lưu xong phiếu về Chờ duyệt, mất lần duyệt cũ, có tin duyệt mới và tin cũ đổi thành "đã sửa".
- Người gửi xoá được phiếu của mình khi còn Chờ duyệt hoặc Cần xem lại. Phiếu đã duyệt chỉ quản trị viên xoá được. Đã chi thì không sửa; chỉ quản trị viên xoá được và việc xoá hoàn tác các khoản đã ghi: gỡ khoản chi ở Thu chi, đặt cọc hoặc thanh toán của lô mua hàng (khớp theo mã phiếu ở đầu ghi chú, số tiền), huỷ trạng thái đã hoàn của khoản ứng, và xoá dòng chi ở sổ Tiền mặt tài chính (số dư tăng lại), khi quản trị chọn **Hoàn** ở popup hỏi khoản tiền đã chi xử lý thế nào. Chọn **Giữ nguyên** thì chỉ xoá phiếu: mọi khoản đã ghi còn nguyên, dòng chi ở sổ Tiền mặt được đánh dấu "Phiếu đã xoá, tiền không hoàn về". Popup luôn hỏi, không chọn sẵn. Khoản đã bị xoá tay ở màn gốc thì bỏ qua; khoản không gỡ được (vd. đã vào kỳ lương) thì từ chối cả việc xoá.
- Xoá phiếu: hỏi xác nhận; xoá cả tệp đính kèm; khoản gốc lập phiếu mới được; nhật ký thao tác vẫn ghi ai xoá, loại, số tiền.
- Mỗi bước ghi lịch sử: ai, lúc nào, lý do.
- Một khoản gốc chỉ nằm trong một phiếu đang mở. Sự cố, lần bảo trì đã chi thì không lập lại được; lô mua hàng trả tiếp được.

## Quyền

| Quyền | Được làm |
|---|---|
| Không cần quyền | Lập đợt hoàn ứng của chính mình (tài khoản đã gắn hồ sơ nhân viên), người nhận luôn là mình; xem phiếu mình lập |
| Yêu cầu thanh toán — xem | Xem phiếu; số tài khoản bị che, chừa 4 số cuối |
| Yêu cầu thanh toán — sửa | Lập, sửa đợt gồm sửa chữa, mua hàng, hoàn ứng |
| Duyệt chi | Duyệt, từ chối |
| Chi tiền | Đánh dấu đã chi |

- Một đợt gồm nhiều cơ sở thì phải có quyền ở **mọi** cơ sở đó. Quản trị viên có tất cả.
- Xoá phiếu không cần quyền riêng: người gửi xoá phiếu của mình khi chưa duyệt; quản trị viên xoá được mọi phiếu, kể cả đã chi (xem trên).
- Không ai tự duyệt phiếu mình lập, trừ quản trị viên.
- **Người chi cần cả quyền của màn được ghi vào** (Thu chi, Tài sản, Quỹ tiền mặt). Phiếu không đi vòng qua quyền sẵn có.

## Các khoản trong một đợt

| Mục | Chọn từ | Điền sẵn | Khi bấm Đã chi |
|---|---|---|---|
| Sửa chữa | Sự cố, lần bảo trì, hoặc nhập tay | Chi phí; người xử lý từ Liên hệ | Thêm khoản chi "Sửa chữa" vào Thu chi |
| Mua hàng | Lô mua hàng còn phải trả; chọn đặt cọc hay thanh toán | Số còn lại; nhà cung cấp | Ghi thanh toán của lô; chi tiền mặt thì trừ sổ tiền mặt của tài chính |
| Hoàn ứng | Khoản nhân viên ứng chưa hoàn | Số tiền; người ứng và tài khoản trong hồ sơ | Đánh dấu hoàn ở Quỹ tiền mặt |
| Hoàn ứng nhập tay | Nhân viên tự trả ngoài quỹ, kèm hoá đơn | Hồ sơ của người lập khi họ tự đề nghị | Thêm khoản chi "Khác" vào Thu chi |

- Mỗi phiếu chỉ một loại khoản chi và một người nhận; gồm được nhiều khoản, nhiều cơ sở; tối đa 50 khoản.
- Chọn loại khoản chi trước (ba nút), rồi mới hiện ô liên kết kiểu Lark Base của loại đó; đã có khoản thì khoá hai loại còn lại, bỏ hết khoản mới đổi được. Người chỉ được hoàn ứng thấy luôn ô Hoàn ứng. Trong ô liên kết: bấm vào ô thì danh sách xổ ngay dưới, tìm không dấu, lọc theo điều kiện, tích nhiều dòng; khoản nhập tay thêm từ danh sách đó. Không mở popup đè lên phiếu.
- Tài khoản ngân hàng của thợ, nhà cung cấp lưu ở Liên hệ.
- Ghi mọi khoản và đổi trạng thái trong **một transaction**; một khoản lỗi thì cả đợt không ghi gì và báo tên khoản lỗi.
- Phiếu đính kèm được ảnh hoá đơn, báo giá, chứng từ chuyển khoản.

## Telegram

- Một loại sự kiện **Yêu cầu thanh toán** trong Cài đặt → Thông báo Telegram, chọn nhóm hoặc topic riêng. Tin không bao giờ kèm số tài khoản.
- Phiếu mới hoặc gửi lại: tin có mã, loại, cơ sở, tối đa 10 khoản kèm người nhận, tổng tiền, người lập và nút **Duyệt**, **Từ chối**, **Mở phiếu**.
- Bấm nút: xác định người bấm qua tài khoản Telegram đã liên kết, kiểm đúng quyền như trong app.
- **Từ chối**: bot hỏi lý do, người duyệt trả lời ngay tin đó. Không có lý do thì phiếu giữ nguyên.
- Sau khi xử lý: tin gốc đổi thành "Đã duyệt bởi …" hoặc "Cần xem lại: lý do" và bỏ nút. Bấm lại tin cũ thì báo phiếu đã xử lý.
- Duyệt xong gửi tin "Chờ chi". Từ chối thì nhắn riêng người lập kèm lý do; không nhắn riêng được thì nhắc tên trong nhóm.
- Phiếu bị xoá: tin gốc đổi thành "Đã xoá bởi …" và bỏ nút.
- Gửi Telegram lỗi không làm hỏng thao tác trong app.

## Một người nhận

- Mỗi phiếu chỉ chi cho một người. Form có một khối "Người được chi" chung, điền theo khoản chọn đầu tiên; khoản ghi cho người khác không tích được.
- Máy chủ chặn phiếu có hai tên người nhận. Phiếu có khoản hoàn ứng thì người nhận là người đã ứng.

## Điều chỉnh giá

- Số tiền khác giá cũ thì bắt buộc lý do; phiếu và tin Telegram hiện cả giá cũ, giá mới. Giá cũ là giá ở khoản gốc, khoản không có giá gốc thì là số đã gửi lần trước. Đặt cọc mua hàng không so với số còn phải trả.
- Người lập chỉnh khi lập hoặc sửa phiếu. Người duyệt (chờ duyệt) và người chi (chờ chi) chỉnh ngay trên phiếu, trạng thái giữ nguyên, `revision` tăng. Người chi chỉnh sau khi duyệt không phải duyệt lại.
- Khoản ứng lấy từ Quỹ tiền mặt không chỉnh được, vì Quỹ hoàn đúng số đã ứng.
- Mỗi lần chỉnh ghi một dòng vào lịch sử phiếu và nhật ký.

## Giao diện

- Mục menu **Thanh toán**: tab theo trạng thái, lọc loại, toà, tháng; nút lập phiếu mở popup.
- Trang chi tiết: thông tin, chứng từ, lịch sử, nút theo quyền và trạng thái.
- Theo `docs/front-end-design.md`, gồm quy tắc điện thoại và chế độ ban đêm.

## Ràng buộc kỹ thuật

- Module mới `src/modules/payments`, tầng 6 (cần đọc `cashbook`, `purchasing`, `short-term`, `leasing`, `maintenance`, `contacts`, `hr`); ghi dữ liệu module khác chỉ qua cổng công khai của họ.
- Có migration mới. Chạy lên DB đang dùng chỉ khi bạn đồng ý.
- Test dùng PGlite; không để dữ liệu thử trong DB chính.

## Để người làm tự quyết

Tên cột, mã phiếu, cách chia component, câu chữ chi tiết.

## Nhân viên ứng tiền trả trước (bổ sung 08/12/2026)

Ghi ngay lúc nhân viên trả, để lô hàng và sự cố tự cập nhật:

- Mua hàng: ở "Ghi thanh toán" chọn nguồn "Nhân viên ứng" và người ứng. Lô trừ số còn phải trả; chi tiết lô hiện ai ứng, đã hoàn chưa.
- Sự cố: ở Quỹ tiền mặt, "Chi tiền mặt" → "Nhân viên ứng tiền" → nội dung Sửa chữa → chọn sự cố. Sự cố hiện ai đã trả.
- Cả hai vào danh sách chờ hoàn; hoàn tiền chỉ trả cho nhân viên, không ghi thêm vào lô hay sự cố.
- Chống chi lặp: sự cố đã có khoản trả ở Quỹ không chọn được ở phiếu và phiếu cũ không duyệt, không chi được; lô được trả bớt sau khi lập phiếu thì phiếu phải lập lại.
- Khoản ứng đã hoàn thì không sửa, xoá được ở lô hàng.

## Gửi duyệt lại (bổ sung 08/12/2026)

- Phiếu đang chờ duyệt có nút "Gửi duyệt lại" ở danh sách và trang chi tiết, cho người sửa được phiếu.
- Mỗi lần gửi cách nhau 12 tiếng, tính cả lần lập phiếu và lần chỉnh giá nếu tin đã tới Telegram. Vừa sửa phiếu (hoặc vừa bị từ chối) thì tính lại từ đầu: gửi duyệt lại được ngay. Chưa gửi tới đâu thì gửi được ngay.
- Gửi lại thành công: tin cũ mất nút, lịch sử phiếu ghi "Gửi duyệt lại".

## Cài đặt duyệt chi (bổ sung 08/12/2026)

Mục **Cài đặt → Duyệt chi** gom những gì trước đây nằm rải rác. Người dùng đã duyệt bản mô phỏng.

- **Người duyệt, người chi:** là quyền `payments_approve`, `payments_pay` của từng người (cùng dữ liệu với trang Người dùng). Chỉ quản trị viên đổi được.
- **Cài một lần, áp cho mọi phiếu**, không hỏi lại lúc gửi. Mỗi lúc (chờ duyệt, đã duyệt chờ chi, bị từ chối, đã chi) chỉnh riêng ba thứ:
  - **Nhóm:** không gửi; theo quy tắc Telegram "Yêu cầu thanh toán" (mặc định, chia được theo cơ sở); hoặc một nhóm, topic cụ thể.
  - **Nhắn riêng:** người gửi phiếu; người duyệt hoặc người chi; và những người cụ thể.
  - **Mẫu tin:** sửa tự do, chèn biến, xem trước. Chỉ dùng thẻ `<b>`, `<i>`, `<u>`. Không bao giờ gửi số tài khoản.
- **Mặc định:** chờ duyệt vào nhóm; đã duyệt vào nhóm, nhắn người gửi và người chi; bị từ chối nhắn người gửi (không được thì nhắc tên trong nhóm); đã chi vào nhóm và nhắn người gửi.
- **Nhắn riêng** chỉ tới người đã liên kết Telegram. Người duyệt được nhận tin riêng có sẵn nút Duyệt, Từ chối; các tin đang mở được sửa thành kết quả khi phiếu đổi trạng thái.
- **Gửi duyệt lại:** số giờ giữa hai lần chỉnh được (1 đến 168, mặc định 12). Vừa sửa phiếu (kể cả phiếu bị từ chối) thì gửi duyệt lại được ngay, không phải chờ.
- **Thao tác ở danh sách:** đầu mỗi dòng là nút Duyệt cùng Từ chối, hoặc chỉ Đã chi khi chờ chi (phiếu cần xem lại: Sửa, gửi lại); gửi duyệt lại, Sửa, Xoá (và Từ chối của quản trị viên khi chờ chi) nằm trong ⋯. Trang chi tiết vẫn giữ đủ nút.
- Lưu trong `app_settings` (khoá `paymentApproval`), không cần migration.
