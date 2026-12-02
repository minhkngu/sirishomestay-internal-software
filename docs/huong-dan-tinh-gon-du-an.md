# Hướng dẫn tinh gọn dự án Siris

**Ưu tiên đầu tiên là giảm số nơi phải sửa cho cùng một hành vi.** Bắt đầu với quyền và ảnh đính kèm của Sự cố, tiếp theo là cách đọc số tiền hóa đơn. Hai việc này có đầu ra cụ thể để đối chiếu. Việc tách các file tài chính lớn nên làm sau, mỗi lần theo một nghiệp vụ có thể kiểm tra độc lập.

## Phạm vi và căn cứ

Bản rà soát ngày 30/11/2026 trên nhánh `codex/hinh-anh`, commit `697318af`, gồm cả thay đổi ảnh local chưa commit. Đã khảo sát cây thư mục, kích thước và các đoạn lặp trong mã TypeScript, lịch sử thay đổi, quy tắc import, cấu trúc test, migration, script, CI và tài liệu vận hành. Các luồng bên dưới được đọc sâu hơn vì có nhiều trách nhiệm, thay đổi thường xuyên hoặc từng phát sinh lỗi thực tế. Đây là rà soát cấu trúc tĩnh. Tần suất lỗi của toàn hệ thống và thời gian chạy truy vấn chưa được đo.

| Khu vực | Hiện trạng | Ý nghĩa khi tinh gọn |
|---|---|---|
| Ứng dụng | 586 file TypeScript/TSX, 72.887 dòng trong `src`. Có 15 module nghiệp vụ và nền tảng, trong đó `leasing` có 103 file TS/TSX. | Giữ cách tổ chức theo nghiệp vụ. Có thể cải thiện từng luồng trong cùng một ứng dụng và một lần triển khai. |
| Điều hướng | 54 file `page.tsx`. Một số trang có cả đường dẫn trực tiếp và phiên bản popup. | Hai điểm vào có lý do tồn tại. Phần hay bị lệch là dữ liệu, quyền và thao tác được viết lại bên trong chúng. |
| Kiểm thử | 194 file trong `tests`, gồm cả fixture và helper. CI kiểm format, lint, kiểu, test, migration và build. | Tận dụng test nghiệp vụ hiện có để đối chiếu khi di chuyển logic. Hành vi điều hướng, xem và xóa ảnh cần kiểm trong trình duyệt. |
| Dữ liệu và vận hành | 63 file SQL, 64 file JSON trong `drizzle`, 26 file trong `scripts`. | Tách số liệu về lịch sử migration và snapshot sinh tự động khỏi đánh giá độ dài của mã viết tay. Giữ lịch sử đã triển khai để dựng và nâng cấp DB. |

## 1. Gộp hành vi ảnh và quyền thao tác tại các điểm vào

**Vấn đề đã thấy thực tế.** Sau khi nhập PR #62, người có quyền sửa sự cố mở được ảnh nhưng nút xóa bị ẩn. Trang gọi `canDelete` trong khi mục Sự cố không có quyền Xóa riêng. Dịch vụ xóa tệp dùng quyền Sửa trong trường hợp này. Điều kiện ở trang chi tiết đã được sửa và kiểm trên trình duyệt. Tuy nhiên, `src/modules/leasing/ui/incidents/incident-dialog.tsx` vẫn tự dựng phần ảnh ở cả chế độ xem và sửa. Popup cũng là đường người dùng thường đi từ danh sách. Kiểm một màn hình sẽ bỏ sót màn hình còn lại.

**Thay đổi đề xuất.** Bắt đầu bằng một bảng đối chiếu nhỏ cho từng loại ảnh: quyền xem, thêm, xóa, phạm vi cơ sở và trạng thái hồ sơ. Lấy quy tắc từ `src/domain/access.ts`, `src/modules/platform/server/files/owners.ts` và `service.ts` cùng thư mục. Dùng cùng phép quyết định cho server và trạng thái nút trên giao diện. Server vẫn kiểm quyền ở thời điểm ghi. Trang và popup dùng chung `AttachmentPhotos` cho xem ảnh, phóng to và xác nhận xóa. Kiểm tiếp hồ sơ khách ngắn hạn ở cả màn hình xem và form sửa. Khi xem xét bộ ảnh Bảo trì, giữ thao tác chuyển ảnh trước/sau của `photo-viewer.tsx`; chỉ gom phần thực sự trùng.

**Nghiệm thu.** Mở cùng sự cố từ danh sách và từ URL trực tiếp, thử với tài khoản chỉ xem và tài khoản có quyền sửa tại cơ sở đó. Kiểm thêm trường hợp ngoài phạm vi cơ sở. Với tài khoản được phép, hủy xóa phải giữ ảnh, xác nhận xóa phải gỡ ảnh chính và ảnh thu nhỏ. Với biên bản bàn giao đã hoàn tất, kiểm riêng quy tắc khóa sửa của biên bản.

## 2. Gom phần đọc số tiền hóa đơn trước khi tách dịch vụ hóa đơn

**Dấu hiệu.** Truy vấn cộng `invoiceLines.amount` theo hóa đơn xuất hiện trong bốn file: `leasing/server/invoices/service.ts`, `leasing/server/addenda/finalize.ts`, `cashbook/server/cashbook/service.ts` và `dashboard/server/dashboard/service.ts` dưới `src/modules`. Một số nơi còn đọc song song tổng hóa đơn và tổng đã thu. Đây là chỗ dễ phát sinh sai lệch khi sửa một màn hình. Sự giống nhau của một đoạn SQL chưa chứng minh bốn màn hình có cùng định nghĩa “còn nợ”.

**Thay đổi đề xuất.** Với cùng một bộ hóa đơn mẫu, ghi lại đầu vào và kết quả của từng nơi, gồm trạng thái hóa đơn, khoản đã thu, phạm vi cơ sở, ngày chốt và cách xử lý tiền ví. Gom phép tổng hợp giống nhau vào phần đọc của `leasing`, hỗ trợ danh sách ID và kết nối giao dịch hiện tại. Để dashboard quyết định khoản nào cần nhắc và để thanh lý quyết định khoản nào cần chốt. Chuyển từng nơi gọi rồi đối chiếu số liệu trước khi xóa truy vấn cũ.

**Nghiệm thu.** So sánh số của một hóa đơn nháp, một hóa đơn đã duyệt thu một phần, một hóa đơn có dùng ví và một hợp đồng đang thanh lý. Tổng tiền, số đã thu và số còn phải thu phải khớp các kết quả đã ghi nhận cho từng màn hình. Danh sách nhiều hóa đơn vẫn đọc theo lô.

## 3. Tách các file lớn theo việc người dùng thực hiện

| Điểm cần xem | Nhiều trách nhiệm đang ở chung | Bước tách đầu tiên |
|---|---|---|
| `src/modules/leasing/server/invoices/service.ts` · 2.564 dòng | Lập nháp, duyệt, cập nhật chỉ số, ghi và gỡ thanh toán, tính nợ, xuất biên nhận. | Sau bước 2, chuyển nhóm đọc danh sách và chi tiết ra trước. Sau đó xét nhóm ghi/sửa/gỡ thanh toán cùng phần kiểm tra ví liên quan. Giữ cổng gọi hiện tại trong lúc chuyển. |
| `src/modules/short-term/server/cash-fund/service.ts` · 1.475 dòng | Danh mục, báo cáo quỹ, giao dịch tiền mặt, hoàn ứng nhân viên, tiền có của khách. | Tách truy vấn tổng quan trước. Xét nhóm tiền có của khách như một nghiệp vụ gồm tạo, dùng, gỡ lần dùng và xóa. Giữ mỗi cặp thao tác và hoàn tác trong cùng phạm vi. |
| `src/modules/leasing/server/addenda/service.ts` · 1.356 dòng | Tạo nhiều loại phụ lục, đọc dữ liệu form, xem trước và xuất. Đã có `finalize.ts` và `room-change.ts`. | Chuyển phần đọc dữ liệu form/xem trước độc lập trước. Khi sửa chuyển phòng hoặc thanh lý, bám ranh giới giao dịch đang có và kiểm ảnh hưởng tới cọc, ví, hóa đơn. |
| `src/modules/meters/server/meters/service.ts` · 1.268 dòng | Quản lý đồng hồ, nhập chỉ số kỳ, chỉ số đầu hợp đồng và lịch sử. | Tách phần đọc lịch sử. Khi xử lý phần ghi, giữ kiểm tra chuỗi chỉ số và mốc thay đồng hồ ở nơi mọi đường sửa đều đi qua. |
| `src/modules/leasing/ui/invoices/invoice-editor.tsx` · 1.377 dòng | Nhập chỉ số, sửa dòng phí, ngày hạn, ghi chú và trạng thái lưu trên cùng màn hình. | Tách bảng chỉ số đang có thành một phần tự quản việc nhập/lưu và báo lỗi. Màn hình cha điều phối hóa đơn. Kiểm việc đổi hóa đơn hoặc lưu một mục khi mục khác đang sửa. |
| `src/modules/leasing/ui/contracts/contract-edit-actions.tsx` · 1.179 dòng và `src/modules/short-term/ui/cash-fund/cash-fund-page.tsx` · 1.159 dòng | Nhiều thao tác trên hợp đồng hoặc giao dịch cùng sống trong một giao diện lớn. | Khi sửa một thao tác, chuyển trọn form, trạng thái chờ và lỗi của thao tác đó. Dùng hộp thoại và nút có sẵn. Tránh tạo một bộ dựng form chung phải cấu hình lại cho từng nghiệp vụ. |

**Điều kiện để tách.** Một người sửa luồng thu tiền phải tìm được nơi kiểm tra, ghi và hoàn tác khoản thu. Nếu phải lần qua nhiều lớp chuyển tham số hơn trước, việc tách chưa đạt. Đặc biệt giữ ranh giới giao dịch khi thay đổi đồng thời hóa đơn, ví, cọc và nhật ký. Dùng các bài hiện có như `tests/integration/invoices.test.ts`, `wallet.test.ts`, `short-term-cash.test.ts` và `contract-restore-concurrency.test.ts` để đối chiếu những luồng liên quan.

## 4. Giảm phần dựng lại dữ liệu và trạng thái ở giao diện

- **Trang tạo và sửa hóa đơn.** `src/app/(app)/invoices/[id]/page.tsx` và `src/app/(app)/invoices/new/new-invoice.tsx` có đoạn chuyển đổi dữ liệu loại phí trùng nhau. Đưa việc chuẩn bị các lựa chọn dùng chung về một nơi trong nghiệp vụ hóa đơn. Giữ riêng giá trị khởi tạo của bản nháp và dữ liệu đã lưu của hóa đơn cũ. Kiểm một loại phí đã đổi giá sau ngày lập.
- **Chi tiết hợp đồng.** `src/app/(app)/contracts/contract-detail.tsx` dài 748 dòng và phục vụ cả hợp đồng cọc lẫn hợp đồng thuê. Giữ URL và bước nhận diện loại hợp đồng. Tách phần chuẩn bị dữ liệu và hiển thị của từng loại khi chỉnh màn hình. Tránh để hợp đồng cọc phải tải dữ liệu chỉ hợp đồng thuê mới dùng.
- **Sự cố.** Trong 70 commit gần nhất có thay đổi dưới `src`, bảng sự cố xuất hiện ở 12 commit, danh sách và dạng dòng mỗi nơi xuất hiện ở 8 commit. Ưu tiên thống nhất cách mở chi tiết, vị trí và thao tác hợp lệ giữa thẻ, dòng và popup. Giữ cách trình bày riêng cho từng dạng. Nghiệm thu bằng cách báo một sự cố từ danh sách, mở lại từ thẻ rồi đổi sang dạng dòng và kiểm cùng dữ liệu.
- **Bộ lọc tòa/phòng.** Đã có `src/components/list/facility-filter.tsx`, `room-filter.tsx` và `use-list-params.ts`. Khi một trang còn xử lý riêng, so sánh ba hành vi trước khi gom: đổi tòa khi đang chọn phòng, mở URL có sẵn bộ lọc và dùng nút quay lại. Các test `place-filters*.spec.ts` là điểm bắt đầu để giữ hành vi theo từng trang.

## 5. Giảm phụ thuộc vào thứ tự import và làm rõ việc xóa tệp

**Khởi tạo module.** `src/modules/registrations.ts` nạp 10 file bằng import để đăng ký bộ tìm chủ sở hữu tệp, bộ nạp tài liệu và các hàm xử lý khác. Có 32 file trong `src` import điểm khởi tạo này. Quên một import có thể khiến một route vừa khởi động không nhận ra loại tệp dù cùng thao tác đã chạy ở route khác. Test kiến trúc hiện có phát hiện một phần lỗi này.

Đầu tiên, lập danh sách theo chức năng được đăng ký, module sở hữu và những điểm vào cần nó. Thử chuyển riêng nhóm tìm chủ sở hữu tệp sang khởi tạo tường minh tại điểm ghép ứng dụng. Kiểm một action và một API route ngay sau khi bật server. Chỉ bỏ các import rải rác sau khi xác nhận Next.js thực sự nạp đúng phần cần thiết ở từng điểm vào. Duy trì hướng phụ thuộc hiện tại giữa 15 module.

**Xóa tệp.** `src/modules/platform/server/files/service.ts` xóa bản ghi và ghi nhật ký trong DB, sau đó mới xóa ảnh chính và ảnh thu nhỏ ở kho tệp. Nếu kho tệp lỗi sau khi DB đã ghi xong thì lần thử lại bằng ID có thể mất thông tin đường dẫn. Đây là rủi ro suy ra từ thứ tự thực hiện. Phép thử xóa thành công trước đó chưa mô phỏng lỗi giữa chừng. Đối chiếu cơ chế dọn tệp chờ có sẵn trong `leasing/server/contracts/restore.ts`. Chọn cách còn giữ được khóa tệp để thử lại sau lỗi, tránh dựng thêm hệ thống hàng đợi nếu cơ chế hiện có đáp ứng được. Nghiệm thu bằng tình huống xóa được ảnh chính, xóa thumbnail thất bại rồi thử lại.

## 6. Dọn phần dư thừa có bằng chứng

1. **Các cổng xuất của module.** `leasing/server/contracts/service.ts` chủ yếu xuất lại hàm từ các file con. Kiểm ai đang import cổng này và tác dụng khởi tạo khi nạp file. Nếu hai cổng liên tiếp chỉ chuyển tiếp cùng một tập hàm, cho nơi dùng nội bộ đi thẳng tới file sở hữu, còn module khác tiếp tục qua cổng công khai. Xóa cổng trung gian khi đã xác minh không còn nơi dùng và không mất đăng ký lúc khởi động.
2. **Quy tắc kiến trúc.** `eslint.config.mjs` và `tests/unit/architecture/modules.test.ts` cùng kiểm một phần quan hệ import. Lập bảng quy tắc nào do lint bắt, quy tắc nào cần phân tích đồ thị hoặc phân biệt client/server. Chỉ bỏ một kiểm tra khi chứng minh kiểm tra còn lại bắt đúng vi phạm. Giữ các test nghiệp vụ vốn phát hiện sai số tiền hoặc sai quyền.
3. **Tài liệu và vận hành.** `CLAUDE.md` và `docs/architecture.md` đều mô tả tầng module. Chọn tài liệu kiến trúc làm nơi duy trì bản đồ chi tiết, còn hướng dẫn làm việc trỏ tới đó. `docs/operations/backup-restore.md` nêu ảnh ở R2, trong khi local đã xác nhận dùng Supabase Storage. Workflow backup chạy `pg_dump` cho DB. Cập nhật hướng dẫn theo driver thực tế và mô tả cách kiểm khôi phục một ảnh cùng bản ghi của nó. Đây là việc vận hành riêng, không cần ghép vào PR chia nhỏ dịch vụ.

## Thứ tự thực hiện và cách đo

| Đợt | Phạm vi đề nghị | Dấu hiệu hoàn thành |
|---|---|---|
| 1 | Ảnh, quyền và hai đường vào của Sự cố | Cùng một ảnh và một tài khoản cho cùng kết quả ở trang và popup. Luồng tạo mới → danh sách → xem chi tiết được kiểm đúng như người dùng thao tác. |
| 2 | Phần đọc tổng hóa đơn | Bốn nơi dùng đã được đối chiếu bằng cùng dữ liệu. Phép tính thực sự giống nhau có một nơi sở hữu. Các ngoại lệ nghiệp vụ có tên và có ví dụ. |
| 3 | Một dịch vụ hoặc một màn hình lớn mỗi PR | Người duyệt theo được toàn bộ một nghiệp vụ. Các số dư, trạng thái và nhật ký liên quan giữ kết quả đã đối chiếu. |
| 4 | Đăng ký module, dọn tệp lỗi, tài liệu vận hành | Route chạy được từ lúc server vừa bật. Có thể thử lại một lần xóa dở. Người vận hành khôi phục được một tệp mẫu từ bản sao phù hợp. |

Theo dõi ba số trước và sau mỗi đợt: số nơi phải sửa cho cùng một thay đổi, số cách triển khai riêng của cùng quy tắc và số lỗi hồi quy tái hiện được qua các điểm vào. Số dòng giúp tìm nơi cần đọc, còn ba số này cho biết công sức bảo trì có thực sự giảm hay không.
