# Quản lý nhân sự và bảng lương Siris

## Mục tiêu

Quản lý hồ sơ nhân viên buồng phòng và chăm sóc khách hàng (CSKH), nhập chấm công và các khoản phát sinh, rồi đối soát và chốt lương từng tháng. Từ mỗi dòng lương có thể tra về hồ sơ, công, đơn giá và khoản phát sinh đã dùng để tính.

Bản đầu cho phép quản lý phân ca và nhập liệu, kể cả dữ liệu các tháng trước. Nhân viên có tài khoản liên kết được xem lịch làm việc của chính mình. Nhập Excel và nhân viên tự chấm công được để cho các đợt sau. Chuyển khoản, thuế, bảo hiểm và tích hợp sổ Thu chi nằm ngoài phạm vi bản đầu.

## Cách đã chọn

Cách người dùng chọn là **lấy lịch chuẩn làm mặc định cho buồng phòng**. Quản lý chỉ nhập ngày nghỉ thực tế, tăng ca, đi làm ngày lễ hoặc giờ vào và ra nếu lệch lịch chuẩn. CSKH ghi giờ vào và giờ ra từng ca. Cách này giảm thao tác cho nhóm hưởng lương tháng.
Phương án đã cân nhắc là **xác nhận công từng ngày cho cả hai nhóm**. Cách này lưu được xác nhận trực tiếp cho từng ngày làm bình thường của buồng phòng và cần nhập hoặc duyệt nhiều hơn mỗi tháng.

## Hồ sơ và quyền

- Hồ sơ gồm họ tên, nhóm công việc, ngày bắt đầu và kết thúc làm việc nếu có, ngân hàng, số tài khoản và tên chủ tài khoản. Lưu số tài khoản dạng chữ để giữ số 0 đầu. Hồ sơ liên kết với tài khoản đăng nhập để cấp quyền xem lịch cá nhân.
- Đề xuất quyền ở bản đầu: admin và người được cấp quyền Nhân sự mới đọc được hồ sơ, lịch sử, thông tin ngân hàng và bảng lương. Quyền Nhân sự Xem chỉ đọc dữ liệu và lịch phân ca cấp công ty. Quyền Nhân sự Sửa cho phép tạo, sửa và xóa ca, cùng các thao tác nhập liệu, cấu hình và chốt kỳ. Phạm vi nhân sự cấp công ty. Mặc định chỉ admin có quyền này. Quyền xem lịch cá nhân chỉ trả về các ca hiện hành của hồ sơ gắn với tài khoản hiện tại.
- Dùng kiểm quyền phía server theo từng thao tác. Nhật ký ghi người, thời điểm, thao tác và mã hồ sơ. Số tài khoản ngân hàng đầy đủ chỉ hiển thị trong hồ sơ khi người có quyền chủ động xem. Nhật ký không chứa số tài khoản đầy đủ.

## Phân ca và lịch cá nhân

- Quản lý chọn tuần, nhân viên, ngày làm và giờ bắt đầu, kết thúc. Với ca đêm, ghi ngày kết thúc hôm sau. Buồng phòng có thể tạo ca từ lịch chuẩn, rồi sửa các ngày cần đổi. CSKH được phân từng ca. Chặn ca trùng giờ của cùng nhân viên, kể cả ca kéo sang ngày hôm sau.
- Quản lý có thể thêm ca, sửa nhân viên, ngày và giờ, hoặc xóa ca. Mọi thay đổi hiện ngay trên lịch cá nhân khi lưu. Nếu chuyển ca sang người khác, lịch của cả người cũ và người mới cập nhật ngay. Kiểm tra trùng ca khi lưu. Lưu người, thời điểm và nội dung chỉnh sửa trong nhật ký. Xóa ca khỏi lịch giải phóng khung giờ cho ca mới, đồng thời giữ dữ liệu chấm công và bảng lương đã ghi để đối soát.
- Quản lý và nhân viên xem lịch dạng tuần, chọn ngày để lọc danh sách ca. Người có quyền Sửa bấm một ca trên lịch để mở hộp thoại sửa hoặc xóa, hoặc bấm nút thêm trên ô ngày để tạo ca với ngày đã chọn. Nhân viên chỉ xem ca hiện hành gắn với mình, gồm ngày, giờ bắt đầu và giờ kết thúc, cùng ghi chú nếu có. Ca qua đêm xuất hiện trong cả hai ngày liên quan và hiển thị rõ ngày kết thúc.
- Chấm công lấy giờ dự kiến từ ca được phân. Khi đã ghi giờ thực tế, lưu giờ dự kiến cùng bản ghi để thay đổi lịch sau đó vẫn đối soát được. Riêng buồng phòng tiếp tục dùng lịch chuẩn cho các ngày làm bình thường và nhập giờ thực tế khi có ngoại lệ.

## Buồng phòng

- Cấu hình làm việc có ngày hiệu lực, gồm lương tháng, lịch làm và ngày nghỉ chuẩn theo tuần, giờ bắt đầu và kết thúc theo ngày làm, thời gian nghỉ giữa ca nếu có, phụ cấp cố định và đơn giá tăng ca theo giờ. Bản đầu dùng lịch lặp theo thứ. Khi thay đổi giữa tháng, ghép lịch theo ngày hiệu lực thành một lịch chuẩn cho cả tháng và dùng một mẫu số chung. Áp dụng mức lương và phụ cấp hiệu lực của từng ngày. Nhân viên vào hoặc nghỉ việc giữa tháng chỉ hưởng phần tương ứng với ngày chuẩn trong thời gian làm việc.
- **Lương ngày = lương tháng ÷ số ngày công chuẩn của tháng.** Số ngày công chuẩn lấy theo lịch làm và nghỉ chuẩn của tháng. Ngày lễ trùng ngày làm chuẩn vẫn nằm trong mẫu số. Ngày nghỉ thực tế, tăng ca và việc đi làm ngày lễ giữ nguyên mẫu số.
- Ngày làm bình thường được tính theo lịch chuẩn. Nghỉ có lương giữ nguyên phần lương ngày đã tính. Nghỉ không lương vào ngày có công chuẩn trừ một ngày lương. Một ngày nghỉ giữa hai ngày làm được ghi theo ngày thực tế. Bản đầu dùng ngày nghỉ trọn ngày.
- Ghi khoảng giờ tăng ca theo ngày, dùng giờ bắt đầu và kết thúc để xác định phần giờ ban đêm hoặc qua ngày. Hiển thị số giờ, đơn giá hiệu lực và thành tiền. Phụ cấp cố định được tính theo tỷ lệ ngày công chuẩn trong thời gian làm việc nếu vào hoặc nghỉ giữa tháng. Quản lý có thể nhập thêm phụ cấp phát sinh theo ngày.
- Cảnh báo các trường hợp dữ liệu xung đột, ví dụ xác nhận nghỉ cả ngày và xác nhận đi làm lễ cùng ngày. Kỳ thiếu cấu hình hoặc có mẫu số bằng 0 cần được sửa trước khi chốt.

## CSKH

- Quản lý chọn nhân viên và ca dự kiến, rồi nhập ngày giờ vào và ra thực tế. Lưu ngày giờ bắt đầu và kết thúc dự kiến cùng bản ghi để chỉnh mẫu ca về sau vẫn đối chiếu được lịch sử. Hỗ trợ nhiều ca trong ngày và ca qua đêm. Báo lỗi khi giờ ra không sau giờ vào hoặc thời gian làm trùng với ca khác của cùng nhân viên.
- Đơn giá theo giờ có ngày bắt đầu hiệu lực. Mức mới thay mức cũ kể từ ngày đó. Có thể nhập các mốc lịch sử. Khi đọc lương, chia ca qua nửa đêm theo ngày Việt Nam và chọn mức giá, hệ số ngày, tháng lương cho từng phần.
- Lương ca bằng tổng số phút làm được trả lương chia 60, nhân với đơn giá và hệ số tương ứng. Nếu có nghỉ giữa ca không tính lương, quản lý nhập thời điểm bắt đầu và kết thúc khoảng nghỉ để trừ đúng phần giờ theo ngày. Ca thiếu mức lương hiệu lực phải được bổ sung trước khi chốt.
- Lịch sử nghỉ ghi ngày và loại nghỉ. Nghỉ không lương chỉ làm giảm số giờ được ghi nhận. Khoản nghỉ có lương có thể ghi số giờ được trả riêng để đưa vào kỳ lương.

## Đi trễ, về sớm và ca đêm

- Lưu giờ ca dự kiến và giờ vào, ra thực tế. Tính riêng số phút đi trễ so với đầu ca và số phút về sớm so với cuối ca. Buồng phòng chỉ cần nhập giờ thực tế khi có lệch lịch. CSKH đối chiếu giờ chấm công từng ca với giờ dự kiến.
- Tính riêng từng đầu ca. Làm tròn số phút đi trễ hoặc về sớm lên bội số gần nhất của 30 phút. Lệch từ 1 đến 30 phút tính 30 phút thiếu công, 31 đến 60 phút tính 60 phút, 61 đến 90 phút tính 90 phút. Đúng giờ tính 0 phút. Lưu cả số phút lệch thực tế và số phút dùng để tính lương.
- Với CSKH, lấy thời gian ca dự kiến được trả lương làm cơ sở, rồi trừ số phút theo quy chế ở đầu ca và cuối ca. Với buồng phòng, quy đổi số phút thiếu thành tiền theo lương ngày và số phút làm việc chuẩn của ca. Cắt khoảng thiếu ở đúng đầu hoặc cuối ca rồi phân bổ phần còn lại theo ngày, mức lương, hệ số và khung giờ ban đêm. Giờ tăng ca đã xác nhận được tính riêng. Khoảng nghỉ không lương và khoảng thiếu công trùng nhau chỉ tính một lần. Số phút được trả lương của ca có mức thấp nhất là 0.
- Ca qua đêm lưu cả ngày và giờ của hai đầu ca. Đối chiếu giờ vào và ra một lần cho cả ca. Ví dụ, ca 22:00–06:00, vào 22:15 và ra 05:40 hôm sau thì trừ 30 phút ở đầu ca và 30 phút ở cuối ca. Ca 8 giờ được tính 7 giờ nếu không có giờ nghỉ không lương. Tách thời gian còn lại theo nửa đêm, mốc 22:00 và 06:00, ngày lễ, tháng lương và đơn giá có hiệu lực. [Bộ luật Lao động hợp nhất 18/VBHN-VPQH, Điều 98 và 106](https://vanban.chinhphu.vn/?classid=0&docid=217002&pageid=27160)
- Khi ca thiếu giờ vào hoặc giờ ra, người nhập cung cấp thông tin còn thiếu trước khi chốt. Trường hợp nghỉ cả ca được ghi theo loại nghỉ để áp dụng chế độ tương ứng.

## Ngày lễ và tăng ca

- Bạn thiết lập từng ngày lễ bằng ngày, tên và hệ số lương, ví dụ ×2 hoặc ×3. Mỗi giờ tính lương nằm trong ngày đó dùng đơn giá giờ hiệu lực nhân đúng hệ số đã lưu. Cùng một hệ số áp dụng cho giờ ngày và giờ đêm. Tiền nghỉ lễ hưởng lương, nếu có, vẫn là khoản riêng.
- Buồng phòng mặc định đi làm ngày lễ: không ghi nhận nghỉ thì bảng lương tự tính theo lịch chuẩn nhân hệ số, không có bước ghi công lễ thủ công (đổi ngày 2026-12-05). Đi trễ, về sớm lấy từ bản ghi lệch giờ. Quy đổi đơn giá giờ từ lương ngày chia cho số giờ làm chuẩn. CSKH dùng số phút được tính lương của ca với đơn giá giờ hiệu lực. Với ca qua nửa đêm, chỉ phần giờ thuộc ngày lễ áp hệ số của ngày đó.
- Giờ đêm vẫn hiển thị để đối chiếu. Theo yêu cầu của Siris, bản đầu không tự cộng hệ số hoặc phụ trội vì ca nằm trong khung giờ đêm. Tăng ca ngày thường của buồng phòng vẫn tính theo đơn giá tăng ca đã cấu hình. Giờ tăng ca thuộc ngày lễ áp công thức ngày lễ một lần. [Bộ luật Lao động hợp nhất 18/VBHN-VPQH, Điều 98 và 106](https://vanban.chinhphu.vn/?classid=0&docid=217002&pageid=27160)

## Vi phạm và ứng lương

- Danh mục vi phạm gồm mã, tên, cách xử lý theo nội quy và mức tiền nếu quy chế quy định. Quản lý xác nhận sự kiện trước khi phần mềm đưa mức tiền đã cấu hình vào dòng trừ lương của kỳ phát sinh. Mỗi lần ghi nhận lưu ngày, nhân viên, nội dung quy chuẩn và mức tiền tại thời điểm áp dụng, ghi chú và người ghi. Lịch sử giữ nội dung cũ khi sửa danh mục. Với cùng một lần đi trễ hoặc về sớm, áp dụng quy tắc thiếu phút công một lần. Tài liệu ghi nhận yêu cầu nghiệp vụ này và giới hạn về khấu trừ, phạt tiền hoặc cắt lương khi xử lý kỷ luật theo Điều 102 và 127. [Bộ luật Lao động hợp nhất 18/VBHN-VPQH](https://vanban.chinhphu.vn/?classid=0&docid=217002&pageid=27160)
- Ghi khoản ứng đã chi, ngày chi, số tiền, nhân viên và kỳ bắt đầu thu hồi. Khi chốt kỳ, ghi rõ số đã thu hồi theo từng khoản ứng. Nếu số còn phải trả nhỏ hơn số cần thu hồi, thu hồi đến số còn phải trả và đưa số dư sang kỳ sau theo thứ tự khoản ứng cũ trước. Bảng lương hiển thị số ứng được thu hồi và số còn lại. Khoản ứng lương nằm trong hồ sơ nhân sự. Khoản hoàn ứng chi hộ hiện có vẫn được xử lý trong quỹ tiền mặt ngắn hạn.

## Bảng lương và lịch sử

- Chọn tháng để tính nháp và đối soát từng người. Kết quả liệt kê lương cơ bản hoặc lương ca, nghỉ không lương, điều chỉnh thiếu công, phụ cấp, tăng ca, tiền lễ, khoản trừ theo quy chuẩn, khoản thu hồi ứng và tổng còn phải trả. Hiển thị ngày công chuẩn và đơn giá đã áp dụng. Tính thời lượng theo phút, giữ độ chính xác trong khi tính và làm tròn đến đồng trên từng khoản được hiển thị.
- Một bản chốt cho mỗi tháng. Thao tác chốt tính lại trong cùng giao dịch, lưu mỗi dòng và dữ liệu dùng để đối soát, đồng thời ghi sử dụng khoản ứng. Chặn chốt thiếu hoặc chốt trùng. Bắt đầu chốt từ tháng nhập lương đầu tiên, rồi theo thứ tự để bảo toàn số dư ứng.
- Kỳ đã chốt giữ nguyên kết quả khi cấu hình tháng sau thay đổi. Chỉ mở lại kỳ đã chốt gần nhất để sửa, có lý do và nhật ký. Hoàn số ứng đã ghi nhận trong cùng giao dịch và giữ lịch sử bản chốt cũ. Sau khi sửa, tính lại và chốt bản mới.
- Giữ hồ sơ của người đã nghỉ và dữ liệu từng kỳ. Lưu người tạo và nguồn nhập chấm công để có thể bổ sung nguồn Excel hoặc nhân viên tự nhập sau này.

## Tích hợp và nghiệm thu

Đề xuất module Nhân sự riêng theo cấu trúc hiện có của Siris. Giữ phần tính lương trong domain thuần. Service sở hữu hồ sơ, cấu hình theo thời gian, sự kiện công, vi phạm, ứng và kỳ lương. Tích hợp quyền, nhật ký và giao diện với các thành phần dùng chung. Tách bản ghi chấm công khỏi dữ liệu bảng lương đã chốt.

Kiểm thử tối thiểu gồm thêm, sửa và xóa ca cập nhật ngay trên lịch cá nhân, nhân viên chỉ xem lịch của mình, ca trùng qua đêm, tháng có số ngày nghỉ chuẩn khác nhau, nghỉ không lương, tăng ca, ngày lễ đi làm hoặc nghỉ, nhân viên vào hoặc nghỉ giữa tháng, thay mức CSKH giữa tháng, ca qua tháng, đi trễ và về sớm trong cùng ca đêm, lệch 0, 1, 15, 20, 30, 31, 60 và 61 phút, khoảng thiếu trùng giờ nghỉ, lịch sử mức trừ khi sửa quy chuẩn, nghỉ giữa ca, thu hồi nhiều khoản ứng, mở lại kỳ, hai yêu cầu chốt đồng thời và quyền xem thông tin ngân hàng. Kiểm tra đường đi từ nhập công qua bảng lương nháp đến chốt kỳ.
