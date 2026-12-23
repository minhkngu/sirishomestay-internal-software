# 10A · Kế hoạch triển khai hồ sơ khách dùng chung

> Khi triển khai theo từng bước, dùng `superpowers:executing-plans` hoặc `superpowers:subagent-driven-development`. Đánh dấu từng ô sau khi có bằng chứng.

**Mục tiêu.** Nhân viên chọn lại đúng người khi lập cọc, hợp đồng, thêm người ở cùng hoặc tạo lượt ngắn hạn. Một người có một mã xuyên suốt. Mọi liên kết, quyền, giấy tờ, chứng từ và giao dịch cũ phải đối chiếu được.

**Kiến trúc.** Module tenants sở hữu nhận diện và quyết định liên kết. Short-term sở hữu dòng tham gia và thông tin tại thời điểm ở. Leasing kiểm bên đứng tên khi ghi hợp đồng. Import dùng chung quy tắc với thao tác trên màn hình. Trang hồ sơ ghép dữ liệu qua các cổng đọc đúng tầng.

**Công nghệ.** Next.js 16, TypeScript, Drizzle, PostgreSQL, Vitest/PGlite và Playwright.

**Đặc tả.** [Thiết kế 23/12, nhất là mục 6–11 và 15](../specs/2026-12-23-ho-so-khach-chung-design.md) · [Kế hoạch tổng, mục 10A](2026-12-22-thuc-hien-de-an-siris.md#khach-chung).

## Phạm vi và cách theo dõi

Đã có một phần nền dữ liệu và xử lý phía máy chủ. Các ô dưới đây theo dõi phần cần hoàn thiện và xác minh lại. Chưa có kết quả đo dữ liệu thật hay diễn tập cắt chuyển trong kế hoạch này.

- Đọc `CLAUDE.md`, `docs/architecture.md`, tài liệu Next.js cục bộ có liên quan trước khi sửa mã. Giữ quy tắc module, cổng công khai, giao dịch, nhật ký, popup và tiếng Việt của repo.
- Bảo toàn UUID của khách dài hạn, ID người theo lượt, hai loại chủ tệp, số tiền và nguồn chứng từ. Đối soát từng sổ riêng. Phòng trống và lịch dọn thuộc 10B, ở đây chỉ cập nhật cách đọc người trong lượt.
- Với mỗi gói, bổ sung ca hồi quy trước khi sửa hành vi. Ghi rõ kết quả quan sát, ca chưa chạy và lý do. Thực hiện kiểm định theo quy ước repo ở mục cuối. Mọi ca ghi và diễn tập dùng DB cô lập.
- Các tên mới trong kế hoạch là đề xuất cho lần triển khai. Đối chiếu migration hiện có trước khi sinh bản bổ sung. Giữ tiến độ theo mã P01–P12 tại đây, cập nhật kết quả tổng hợp tại 10A của file tổng.

## Năm rủi ro cần kiểm trước thí điểm

| Mã thiết kế | Gói chịu trách nhiệm | Tình huống buộc dừng mở rộng |
|---|---|---|
| 10A.1 | P03, P04, P09 | Quan hệ chờ cho phép xem dữ liệu ngoài cơ sở, kể cả qua tệp, số đếm hay phản hồi máy chủ. |
| 10A.2 | P07 | Excel chọn nhầm khách khi chung điện thoại hoặc thông tin thay đổi sau xem trước. |
| 10A.3 | P05, P11 | Chạy lại thay mã đã xác nhận, tăng hồ sơ, tạo trùng hàng chờ hoặc bỏ sót dòng sau lần chạy trước. |
| 10A.4 | P02, P04, P08 | Cùng người được tính hai lần, tạo hồ sơ phụ, mất ảnh hoặc mất người chính khi sửa ghép. |
| 10A.5 | P06, P07 | Có đường ghi hợp đồng hiệu lực, tiền hoặc hoá đơn khi bên đứng tên chưa đủ điều kiện. |

## Thứ tự thực hiện

| Đợt | Gói và phụ thuộc | Kết quả bàn giao |
|---|---|---|
| 1 · Hiện trạng và dữ liệu | P01 → P02 | Bảng số nền, schema tương thích, dữ liệu mẫu tái hiện được lỗi. |
| 2 · Nhận diện và chuyển đổi | P03 → P04 → P05 | Có thể chạy thử trên bản sao, tạo lượt và kiểm liên kết trước/sau. |
| 3 · Hợp đồng và Excel | P06 sau P03, P07 sau P06 | Cùng điều kiện nhận diện và ký ở mọi đường ghi. |
| 4 · Vận hành | P08 sau P04–P05, P09 sau P06–P08, P10 sau P09 | Đối chiếu, hoàn tác và năm lối chọn khách dùng được trên màn thật. |
| 5 · Nghiệm thu | P11 sau P01–P10 → P12 | Báo cáo đạt/chưa đạt từng cơ sở và quyết định mở thử có phương án quay lui. |

## Đợt 1 · Hiện trạng và dữ liệu

### P01 · Xác định mốc so sánh trước chuyển đổi

**Điểm làm việc** gồm `src/modules/tenants/server/customers/backfill.ts`, `tests/integration/customer-backfill.test.ts` và báo cáo ở cuối kế hoạch. Dùng bản sao cô lập có mốc thời gian rõ ràng. Dữ liệu giả kiểm logic riêng khi chưa có bản sao.

- [x] Kiểm kê migration 0112 và 0113 theo từng môi trường. Đối chiếu 3 trạng thái của cờ `sharedCustomerFacilities` gồm thiếu khoá, danh sách ID cơ sở và `all`. Ghi riêng lượt chưa xác định toà.
- [x] Đếm khách, dòng người theo lượt, lượt không có hoặc có nhiều người chính, giấy tờ thiếu/trùng/khác quốc tịch, hồ sơ phụ do R5 cũ, liên kết đã có và bản đồ thiếu/lệch. Thống kê theo cơ sở và theo đợt.
- [x] Chụp danh sách ID quan hệ, chủ tệp, số dư/tổng theo từng sổ và từng cơ sở. Ghi mốc đối chiếu để nhận biết phát sinh hợp lệ sau thời điểm chụp. Chỉ lưu số tổng hợp trong báo cáo dùng chung.
- [ ] **Đạt khi** mỗi nguồn có tổng và cách truy ngược ngoại lệ. Khi thiếu số liệu thật, ghi rõ giới hạn và giữ bước thí điểm ở trạng thái chờ.

### P02 · Mở rộng trạng thái hàng chờ và dòng trùng

**Tệp** gồm `src/db/schema/tenants.ts`, `src/db/schema/short-term.ts`, migration bổ sung sinh từ schema và `tests/integration/customer-schema.test.ts`.

- [x] Viết ca tạo mục chờ khi mới có một dòng nguồn, chưa xác định hồ sơ thứ hai. Hai yêu cầu cùng nguồn/cùng lý do chỉ có một mục mở. Đóng rồi phát sinh sự kiện mới vẫn có lịch sử quyết định trước.
- [x] Bổ sung nguồn, ID dòng/lượt, lý do ngoài phạm vi, trùng lượt, lệch liên kết, trạng thái, người quyết và thời điểm. Bản đồ hỗ trợ nguồn `existing_link`. Giữ duy nhất theo bảng nguồn và ID nguồn. Rà chỉ mục cặp hồ sơ cũ khi một phía có thể trống.
- [x] Phân biệt dòng chưa chuyển, đã nối, chờ và trùng đã xác nhận. Dòng trùng giữ ID, ảnh và vai trò lịch sử, tham chiếu trực tiếp dòng chính cùng lượt. Chặn tự tham chiếu, tham chiếu chéo lượt và chuỗi vòng. Duy trì duy nhất một cặp lượt–mã khách đang có hiệu lực.
- [x] Kiểm DB mới và DB đi từ phiên bản trước. Các dòng cũ chưa có liên kết vẫn đọc được. Các trường lưu lịch sử và khoá cũ còn nguyên.

## Đợt 2 · Nhận diện và chuyển đổi

### P03 · Quyết định dùng chung khi tìm, chọn, tạo và bổ sung

**Tệp** gồm `src/modules/tenants/domain/customer-identity.ts`, `src/modules/tenants/server/customers/service.ts`, `src/modules/tenants/index.ts`, `tests/integration/customers.test.ts` và nhóm `tests/unit/tenants/`.

- [x] Thay ca đang mong tự nối hồ sơ ngoài phạm vi bằng ca chỉ nhận phản hồi chờ. Thử cả trường hợp truyền thẳng mã khách không được phép và khách có quan hệ ở toà đã đóng.
- [x] Chuẩn hoá số giấy tờ theo loại ở cả đọc và ghi. Đối chiếu tên theo R2 và quốc tịch theo mục 6. Giữ số điện thoại ở mức gợi ý. Chỉ tự nối ứng viên mạnh duy nhất, nhất quán và đủ quyền trước khi phát sinh quan hệ mới. Gặp nhiều ứng viên hoặc thiếu căn cứ hộ chiếu thì chuyển đối chiếu.
- [x] Chuẩn hoá kết quả `resolveCustomer` thành hai trường hợp. Đã nối trả mã khách, cách nối và cờ tạo mới. Đang chờ chỉ trả trạng thái và tham chiếu an toàn cho người nhập. Khách chưa có giấy tờ, chưa chọn hồ sơ và không thuộc diện chờ được tạo tối thiểu theo D4. Phân biệt giấy tờ nhập thực với loại giấy tờ mặc định.
- [x] Kiểm cả mục đích và cơ sở khi gọi `searchCustomers`, `resolveCustomer`, `fillBlankCustomerFields` và gợi ý trùng. Lượt chưa có toà áp chính sách thiếu cơ sở. Chỉ điền ô còn trống trong danh sách R3 sau xác nhận quan hệ, kiểm lại trạng thái tại lúc ghi. Không trả tên, ID, số đếm hay nguyên nhân nội bộ của hồ sơ bị giới hạn.
- [x] Thử hai phiên đồng thời tạo cùng giấy tờ, hai phiên bổ sung một ô và trường hợp xung đột duy nhất. Sau khi khoá hoặc đọc lại vẫn phải quyết định lại theo đầy đủ quyền và dữ liệu. Xác minh cạnh tranh bằng hai kết nối PostgreSQL cô lập khi nghiệm thu.

### P04 · Ghi lượt và giữ dấu vết từng người

**Tệp** gồm `src/modules/short-term/server/stays/{schemas,service}.ts`, `src/modules/tenants/domain/shared-customers.ts`, `tests/integration/short-term-shared-customers.test.ts`.

- [x] Tạo và cập nhật người trong lượt cùng dùng quyết định P03. Khi bật cờ, ghi dòng, thông tin tại lúc ở, liên kết và bản đồ hoặc yêu cầu đối chiếu trong cùng giao dịch. Khi tắt cờ, giữ đường ghi cũ và đưa dòng mới vào lần rà bổ sung.
- [x] Với khách B trùng hồ sơ ngoài quyền tại A, lưu được thông tin do B cung cấp, chưa gắn mã A. Trả “Đã ghi nhận thông tin, chờ xác minh”. Bảo toàn số điện thoại nhập ban đầu khi sai định dạng theo R6.
- [x] Khi nhập mới, báo đúng dòng nếu chọn một mã hai lần. Khi đổi/gỡ người chính phải còn đúng một người chính cho lượt đang hoạt động. Gỡ người hoặc huỷ lượt giữ hồ sơ và lịch sử các lượt khác. Kiểm cả trường hợp thao tác với dòng đang chờ hoặc có dòng trùng phụ thuộc.
- [x] Kiểm lỗi giữa lần ghi làm huỷ trọn bộ thay đổi. Dòng có liên kết không bị ghi đè khi sửa ngày hoặc ghi chú. Xem lại ở B chỉ trả thông tin được phép ngay cả sau khi có quyết định liên kết.

### P05 · Chạy lại chuyển đổi và đối soát từng dòng

**Tệp** gồm `src/modules/tenants/server/customers/backfill.ts`, `tests/integration/customer-backfill.test.ts`. Tạo lệnh dự kiến `scripts/backfill-shared-customers.ts` dùng cùng dịch vụ.

- [x] Thay điều kiện chỉ chọn dòng thiếu bản đồ bằng bảng quyết định mục 9 của thiết kế. Đọc lại sau khoá, áp phạm vi cơ sở nguồn kể cả khi người chạy là quản trị. Lưu vị trí xử lý theo lô và mã đợt để tiếp tục sau lỗi.
- [x] Nếu mã và bản đồ khớp thì giữ. Có mã hợp lệ thiếu bản đồ thì bổ sung `existing_link`. Mất đích, mất mã hoặc lệch đích thì giữ bằng chứng và chuyển đối chiếu. Dòng đang chờ hoặc trùng đã xác nhận không quay lại vòng chọn lô. Chỉ phân giải mới khi cả hai chưa có.
- [x] Thay nhánh R5 tạo hồ sơ phụ bằng mục chờ có ID dòng và lượt. Khi hai dòng cùng định danh trong một lượt, giữ hai ảnh gốc và một quan hệ được tính sau xác minh. Kiểm riêng các hồ sơ phụ đã tồn tại.
- [x] Lệnh mặc định chạy thử. Cho chọn cơ sở, kích thước lô dương, mã đợt và chế độ ghi tường minh trên bản sao. Báo số đã nối, tạo mới, bổ sung bản đồ, ngoài phạm vi, trùng lượt, lệch đích và lỗi. Chạy thử phải hoàn tác mọi thay đổi, kể cả audit và hàng chờ.
- [x] Thử chuỗi chạy thử → ghi một lô → ngắt → tạo lượt mới bằng P04 → chạy tiếp → chạy lại. Lần cuối có 0 hồ sơ mới, 0 đổi mã, 0 mục chờ lặp. So ID của từng dòng đã xác nhận, kể cả dòng từng được đối chiếu thủ công.

## Đợt 3 · Hợp đồng và nhập Excel

### P06 · Chặn hợp đồng thiếu căn cứ tại nơi ghi

**Tệp** gồm `src/modules/tenants/domain/customer-identity.ts`, cổng tenants, `src/modules/leasing/server/contracts/{lease-insert,leases,lifecycle}.ts`, `src/modules/leasing/server/addenda/{service,room-change}.ts`. Kiểm bằng `tests/integration/contracts.test.ts`, `contract-assignment.test.ts` và `room-change.test.ts`.

- [x] Dùng `missingForContract` và quy tắc kiểm dữ liệu hiện có cho bên đứng tên. Kiểm loại khách, họ tên, điện thoại, CCCD 12 số hoặc hộ chiếu. Doanh nghiệp cần tên và mã số thuế. Hồ sơ chưa phân loại yêu cầu bổ sung loại. Kiểm cả trạng thái đối chiếu của liên kết dùng để ký.
- [x] Cung cấp qua cổng tenants một kiểm tra trong giao dịch nhận mã khách, phạm vi và bối cảnh. Đọc lại hồ sơ trước khi tạo hợp đồng hiệu lực, chuyển cọc, đổi người đứng tên, chuyển phòng hoặc xác nhận ký. Trả lỗi theo trường. Lưu cọc chưa chuyển và tạo lượt tối thiểu giữ điều kiện riêng.
- [ ] Khi cần tạo yêu cầu đối chiếu mà nghiệp vụ ký bị từ chối, lưu yêu cầu độc lập và chống tạo lặp. Dữ liệu nhập giữ trên form. Trước/sau lần bị chặn phải có cùng cọc, trạng thái hợp đồng cũ, hoá đơn và biến động tiền.
- [x] Thử gọi trực tiếp từng đường ghi với hồ sơ vừa thiếu dữ liệu sau khi mở form. Khi được bổ sung đủ, cùng mã khách tiến tới ký được. Kiểm doanh nghiệp đứng tên với người ở là cá nhân.

### P07 · Excel dùng cùng quyết định với form

**Tệp** gồm `src/modules/import/domain/targets.ts`, `src/modules/import/server/import/{validate,ops,run}.ts`, `src/modules/import/ui/import-wizard.tsx`, `tests/integration/import-run.test.ts`.

- [x] Rà điểm chọn khách ở cả nhập khách và nhập hợp đồng. Hỗ trợ mã khách hoặc loại và số định danh mạnh. Chỉ dùng số điện thoại để gợi ý, kể cả khi duy nhất. Nếu hai căn cứ mâu thuẫn hoặc không đủ quyền, yêu cầu sửa dòng hoặc xác nhận mã được phép.
- [x] Dùng chung bộ phân giải khi xem trước và ghi thật. Ghi lỗi theo sheet, dòng, cột, giữ lựa chọn sửa. Kiểm lại mã, quyền và điều kiện P06 tại lúc ghi. Nếu hồ sơ đích đã đổi thì yêu cầu xem lại dòng.
- [x] Kiểm hai người chung số, một người khớp số duy nhất, số giấy tờ sai nhưng điện thoại đúng, thay quyền sau preview và mã hợp lệ sau sửa. Mọi dòng lỗi đều không gán sai người, không phát sinh hợp đồng hoặc tiền. Thử nhập lại dòng đã sửa để xác nhận chỉ có một hợp đồng.

## Đợt 4 · Màn hình vận hành

### P08 · Hàng chờ, gộp và hoàn tác

**Tệp dự kiến tạo** gồm `src/modules/tenants/server/customers/review.ts`, `src/modules/tenants/ui/customer-review.tsx` và `tests/integration/customer-review.test.ts`. Ghép thao tác thay đổi dòng lượt tại module short-term qua cổng tenants. Trang tổng hợp dùng quyền của từng nguồn.

- [x] Tại tab Cần đối chiếu hiển thị lý do, nguồn, bằng chứng được phép và quyết định gần nhất. Kiểm quyền sửa hồ sơ và quyền thấy cả hai phía trên máy chủ ở lúc mở và lúc xác nhận. Người nhập chỉ xem trạng thái an toàn.
- [x] Với trùng cùng lượt, cho chọn dòng chính hoặc xác minh là hai người. Ghi quyết định và dữ liệu trước/sau, giữ ID/ảnh từng dòng. Với ghép hồ sơ, kiểm các liên kết hợp đồng, cọc, người ở cùng, ví, tệp và va chạm trong lượt. Trường hợp vượt điều kiện mục 6 chuyển xử lý kỹ thuật.
- [x] Gộp hợp lệ cập nhật quan hệ, bản đồ, lịch sử và lưu trữ nguồn trong cùng giao dịch. Hoàn tác chỉ trả các quan hệ do lần đó chuyển. Nếu đã có thay đổi phụ thuộc, báo mục cần đối chiếu, bảo toàn chứng từ phát sinh sau.
- [x] Kiểm hai người cùng quyết định một mục, gộp rồi hoàn tác, trùng có hai ảnh, tách hai người và hồ sơ có ví. Mỗi quyết định có người, thời điểm và lý do.

### P09 · Bộ chọn chung và hồ sơ khách

**Tệp dự kiến tạo** gồm `src/modules/tenants/ui/customer-picker.tsx` và `tests/e2e/shared-customers.spec.ts`. Tích hợp qua `src/modules/tenants/ui.ts` và các màn sau.

- [ ] Đưa bộ chọn vào `src/modules/leasing/ui/contracts/{deposit-form,lease-wizard,person-picker}.tsx` và `src/modules/short-term/ui/stays/{new-stay-form,stay-edit-form}.tsx`. Truyền đúng mục đích cọc, hợp đồng, người ở cùng, tạo lượt hoặc thêm người. Tạo nhanh bằng popup và giữ phòng, ngày, dữ liệu đang nhập.
- [ ] Tại `src/app/(app)/tenants/page.tsx` và `tenant-detail.tsx`, bổ sung Đủ/Cần bổ sung, lịch sử Dài hạn/Ngắn hạn/Cả hai, dòng thời gian và hàng chờ. Lọc quyền trước khi tính số đếm. Giữ mã trong đường dẫn khách và lượt cũ.
- [ ] Dùng `src/modules/tenants/server/tenants/service.ts` cho lưu trữ và kiểm tham chiếu khi xoá đơn/hàng loạt. Chặn xoá hồ sơ có chứng từ, tệp hoặc quan hệ. Khi thiếu trường để ký, dẫn tới phần được phép bổ sung rồi trở về form hiện tại.
- [ ] Nghiệm thu hành trình ở ngắn hạn → ký dài hạn → quay lại ngắn hạn. Cho khách đi cùng ở lượt đầu và làm người chính ở lượt sau. Trên bộ dữ liệu có đúng hai lượt và một hợp đồng, xác nhận cùng mã khách, đúng vai trò từng lần, popup đóng đúng URL, giấy tờ riêng theo quyền.

### P10 · Đồng bộ tất cả nơi đọc

- [ ] Rà nơi còn đọc trực tiếp thông tin người theo lượt trong `src/modules/short-term/`, `dashboard/`, `payments/`, `leasing/`, `documents/` và `src/lib/telegram/`. Dùng cổng đọc giới hạn trường của P03 cho thông tin hiện hành. Chứng từ đã ký và thông tin tại thời điểm ở đọc bản đã lưu.
- [ ] Đối chiếu danh sách và chi tiết lượt, dọn phòng, quỹ, hoàn khách, nhắc visa, Telegram, hồ sơ phòng và mẫu xuất. Kiểm `src/modules/platform/server/files/{owners,service}.ts` với cả `tenant_document` và `short_term_guest_document`. Dùng đúng ID chủ tệp ngay cả khi gộp hoặc hoàn tác.
- [ ] Xem cùng một khách bằng hai tài khoản khác cơ sở. Kiểm nội dung phản hồi, đường dẫn thẳng, số đếm, tệp và nội dung tin trên môi trường giả lập. Khoản dư chỉ có tên vẫn gắn với chứng từ gốc. Thử cả khách chưa phân loại và cơ sở đã đóng.

## Đợt 5 · Kiểm định và bàn giao

### P11 · Diễn tập trên bản sao cô lập

- [ ] Kiểm lại số liệu P01 trước khi chạy. Dùng P05 chạy thử, chạy ghi theo cơ sở, chạy lại và diễn tập dừng giữa lô. Nếu có phát sinh trong thời gian thử, ghi riêng phần tăng hợp lệ theo mốc thời gian.
- [ ] Đối chiếu từng dòng nguồn thuộc đúng một nhóm: đã nối khớp bản đồ, đang chờ có lý do, hoặc trùng đã xác nhận có tham chiếu hợp lệ. Kiểm tổng hồ sơ trước cộng số tạo mới bằng tổng sau, có tính riêng phát sinh đồng thời. So chủ tệp, người chính từng lượt, ID hợp đồng, cọc, người ở cùng, ví, quỹ và tiền dư theo từng sổ.
- [ ] Dùng EXPLAIN cho truy vấn tìm khách theo cơ sở nhà và lần tham gia trên bản sao. Ghi thời gian và số dòng trước/sau. Kiểm tải trang tìm kiếm trên điện thoại.
- [ ] Tắt cờ thử nghiệm, xác nhận form cũ đọc được lượt vừa tạo. Diễn tập trả liên kết sai qua lịch sử quyết định, rồi kiểm các giao dịch phát sinh sau vẫn còn nguyên. Dọn dữ liệu thử sau khi lưu kết quả đối soát đã ẩn thông tin cá nhân.

### P12 · Mốc quyết định theo cơ sở

- [ ] Ghi D5 gồm người có quyền đối chiếu, nhịp xử lý, cơ sở đầu tiên, ngày cắt và người xác nhận kết quả. Khi chưa đủ thông tin, giữ trạng thái chờ thí điểm.
- [ ] Chỉ đề xuất bật cờ cho cơ sở có đủ bằng chứng 10A.1–10A.5, 0 sai lệch chưa giải thích về số tiền/quyền/ID/tệp và 0 ngoại lệ chặn đợt đó. Mở theo danh sách ID. Kiểm lại phát sinh sau cắt trước khi mở rộng.
- [ ] Khi phát hiện nối nhầm, lộ trường ngoài quyền, thiếu ảnh hoặc lệch sổ, dừng mở rộng và tắt cờ ở cơ sở liên quan. Khoanh vùng theo mã lô, sửa liên kết theo P08, đối soát lại P11. Tắt cờ giao diện chỉ thay đường nhập, dữ liệu đã ghi vẫn cần xử lý.
- [ ] Bàn giao cho 10B mã khách, quan hệ đã xác nhận, quy tắc đếm người và trạng thái chờ. Cập nhật `docs/architecture.md` và kế hoạch tổng sau nghiệm thu. Hoãn dỡ cột lịch sử và siết ràng buộc đại trà sang đợt sau.

## Kiểm định khi được yêu cầu hoặc chuẩn bị PR

| Phạm vi | Lệnh dự kiến | Đạt khi |
|---|---|---|
| Nhận diện và dữ liệu | `npm test -- tests/unit/tenants tests/integration/customer-schema.test.ts tests/integration/customers.test.ts tests/integration/customer-backfill.test.ts tests/integration/customer-review.test.ts` | Đạt ca hồ sơ tối thiểu, phạm vi, trùng, chạy lại, đối chiếu và hoàn tác. |
| Luồng ghi | `npm test -- tests/integration/short-term-shared-customers.test.ts tests/integration/contracts.test.ts tests/integration/contract-assignment.test.ts tests/integration/room-change.test.ts tests/integration/import-run.test.ts` | Mọi đường ghi đúng người và đúng điều kiện, kể cả tình huống bị chặn. |
| Xuyên màn | `node scripts/e2e-preflight.mjs` rồi `npm run test:e2e -- tests/e2e/shared-customers.spec.ts` | Preflight xác nhận môi trường demo cô lập theo CLAUDE.md. Đạt cả desktop và điện thoại. |
| Toàn repo | `npm run format:check`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run build` | Các lệnh thành công, không phát sinh lệch schema và ca cũ vẫn đạt. |

## Phiếu kết quả cho từng đợt

Cập nhật 23/12/2026. "Đạt" chỉ nghĩa là ca kiểm tự động bằng dữ liệu giả chạy đạt trong phiên làm việc; chưa có số liệu thật, chưa chạy e2e, chưa thử trên trình duyệt.

| Hạng mục | Bằng chứng | Trạng thái |
|---|---|---|
| P01–P02 | `customer-baseline` 4 ca, `customer-schema` 8 ca, `customer-migration-upgrade` 1 ca đạt. Số liệu nền thật chưa đo (cần bản sao cô lập). | Đạt phần mã; chưa đo dữ liệu thật |
| 10A.1 | `customers.test.ts` (ngoài phạm vi chỉ chờ, không lộ mã), `customer-review.test.ts` (mục chỉ hiện với người đủ quyền, bằng chứng che số giấy tờ) đạt. Chưa thử hai tài khoản trên trình duyệt, chưa kiểm tệp và tin Telegram. | Đạt phần máy chủ; chưa nghiệm thu |
| 10A.2 | `import-run.test.ts` có 9 ca mới: hai người chung số, một người khớp số duy nhất, giấy tờ sai điện thoại đúng, đổi quyền và đổi hồ sơ sau xem trước, nhập lại dòng đã sửa chỉ một hợp đồng. Đạt. | Đạt phần máy chủ; chưa nghiệm thu trên giao diện |
| 10A.3 | `customer-backfill.test.ts` 10 ca: chạy lại không đổi, ngắt rồi chạy tiếp cùng mã đợt, dòng mới chen giữa, dryRun không để lại gì. Đạt. Chưa diễn tập trên bản sao thật. | Đạt phần mã; chưa diễn tập |
| 10A.4 | `short-term-shared-customers.test.ts` và `customer-review.test.ts`: trùng cùng lượt, hai ảnh vẫn ở chủ cũ, tách hai người, gộp rồi hoàn tác, hai người cùng quyết định một mục. Đạt. | Đạt phần máy chủ; chưa nghiệm thu |
| 10A.5 | `contract-customer-readiness.test.ts` 7 ca và 1 ca ở `room-change.test.ts`: tạo hợp đồng, chuyển cọc, sửa đổi bên đứng tên, chuyển nhượng, xác nhận ký, chuyển phòng, Excel. Bị chặn thì số hợp đồng, cọc, hoá đơn, ví không đổi. | Đạt phần máy chủ |
| P09–P10 | Có bộ chọn khách ở form lượt ở mới, nhãn "Cần bổ sung" và bộ lọc ở danh sách khách, trang `/tenants/review`. Chưa làm: bộ chọn ở cọc, hợp đồng, người ở cùng; dòng thời gian và lọc lịch sử; nút lưu trữ; dẫn tới phần bổ sung rồi quay lại form; rà đủ nơi đọc; e2e. | Làm một phần |
| P11–P12 | Chưa làm: không có bản sao cô lập, người duyệt, cơ sở thí điểm và ngày cắt (D5) chưa được chỉ định. | Chưa thí điểm |
