# Siris PMS · Đề án hợp nhất thiết kế chức năng theo chuẩn tham chiếu Lark

**Bản trình duyệt ngày 22/12/2026.** Phạm vi gồm 40 mục menu hiện hành, các thao tác bên trong và ngoài menu, thiết kế phân quyền và 12 gói công việc triển khai. Hiện trạng lấy từ mã nguồn tại mốc 87680dd6 và các tài liệu trong workspace. Các màn, luồng và quyền sau đây là thiết kế đề xuất, chưa triển khai hoặc thử với nhân viên.

**Quyết định trình duyệt.** Dùng một hồ sơ Khách hàng cho mọi hình thức lưu trú. Dùng tám nhóm chức năng, cho ghim trực tiếp công việc hằng ngày và lấy hồ sơ nghiệp vụ làm điểm nối giữa các màn. Mỗi lần thu tiền, chi tiền, sửa công hoặc hoàn tất buổi dọn có một nơi ghi nhận. Nhân viên có thể tiếp cận cùng bản ghi từ phòng, nhắc việc, danh sách chuyên môn hoặc đường dẫn Telegram.

**Cách đọc:** Mục 1 là sơ đồ đích. Mục 2 giải thích các mẫu Lark. Mục 3 đối chiếu 40 menu cũ. Mục 4 mô tả hành trình liên phân hệ. Mục 4A đặc tả riêng từng màn theo tám nhánh menu mới. Mục 5 chốt mô hình quyền. Mục 6–7 dành cho xử lý lỗi, chuyển đổi và nghiệm thu. Phụ lục là chỉ mục truy mã nguồn.

## 1. Sơ đồ menu sau thiết kế

```text
Siris
├─ Hôm nay
│  ├─ Nhắc việc
│  ├─ Công việc · Tôi thực hiện / Tôi giao / Theo dõi
│  └─ Duyệt · Cần xử lý / Đã gửi / Lịch sử
├─ Phòng & cơ sở
│  ├─ Phòng · Sơ đồ / Danh sách / Hồ sơ phòng
│  └─ Cơ sở · Danh sách phòng / Tiện ích
├─ Khách & lưu trú
│  ├─ Khách hàng · Một danh bạ / Hồ sơ / Lịch sử lưu trú
│  ├─ Dài hạn · Hợp đồng & cọc / Chỉ số / Hoá đơn
│  │  └─ Từ hợp đồng · Người ở / Phí / Phụ lục / Bàn giao / Tiền / Giấy tờ
│  └─ Ngắn hạn · Lượt ở → Người ở / Ngày & phòng / Lịch dọn / Tiền liên quan
├─ Vận hành
│  ├─ Dọn phòng · Lịch tháng / Ngày mai
│  ├─ Sự cố / Bảo trì định kỳ
│  ├─ Tài sản & kho · Tài sản / Tồn kho / Mẫu sản phẩm
│  └─ Mua hàng / Đối tác
├─ Tài chính
│  ├─ Đề nghị chi · Theo trạng thái / Đã chi
│  ├─ Giao dịch khách dài hạn
│  ├─ Quỹ kế toán
│  └─ Quỹ tiền mặt vận hành · Sổ giao dịch / Tiền dư khách
├─ Nhân sự
│  ├─ Nhân viên · Hồ sơ / Điều khoản
│  ├─ Lịch & công · Ca / Công / Nghỉ / Tăng ca / Đơn sửa
│  └─ Lương · Bảng tính / Thực chi / Ứng lương / Vi phạm
├─ Của tôi
│  ├─ Lịch & công · Chấm công / Nghỉ / Tăng ca / Đơn sửa
│  ├─ Lương · Phiếu lương / Vi phạm
│  └─ Ứng lương
└─ Quản trị
   ├─ Người dùng & quyền · Tài khoản / Vai trò / Xem thử
   ├─ Cài đặt chung · Ngân hàng / Telegram / Lối tới cấu hình nghiệp vụ
   └─ Mẫu giấy tờ / Nhập Excel / Nhật ký
```

Thanh dưới điện thoại có tối đa bốn mục ghim và nút Thêm. Lễ tân có thể ghim Phòng và Lượt ở, buồng phòng ghim Ngày mai, kế toán ghim Cần xử lý. Mỗi người chỉ thấy nhánh có đích được phép mở. Những mục sau dấu “→” trong hồ sơ là lối vào bản ghi đã chọn. Ví dụ, mở quỹ từ lượt ở mang theo mã lượt; mở trực tiếp từ Tài chính phục vụ đối soát nhiều giao dịch.

## 2. Chọn phần phù hợp từ Lark

**Quyết định cho Siris.** Khi đề xuất một tab mới, trước hết xác định đối tượng đang xử lý. Nếu cùng đối tượng và cùng nghiệp vụ, ưu tiên một góc xem có bộ lọc. Nếu người dùng chuyển sang đối tượng khác, mở đúng bản ghi liên kết. Nếu cần người khác quyết định, tạo đơn có thể theo dõi. Nếu thao tác làm thay đổi tiền, hợp đồng hoặc kỳ lương, dùng quy trình chuyên dụng và cho xem tác động trước khi ghi. Đây là chuẩn để xét lại cả 40 menu và các chức năng trong phụ lục.

| Mẫu đã đối chiếu ở Lark | Dùng cho Siris | Ví dụ nghiệm thu |
|---|---|---|
| Base có nhiều góc xem cùng tập bản ghi. [Hướng dẫn Base](https://www.larksuite.com/hc/en-US/articles/182394504552-get-started-with-base) | Danh sách để nhập theo kỳ, lịch để điều phối theo ngày, bảng theo trạng thái để theo dõi xử lý. Chỉ thêm góc xem khi có một câu hỏi công việc cụ thể. | Ghi “Đã dọn” ở lịch ngày mai, mở lượt ở và lịch tháng đều thấy cùng buổi đã hoàn tất. |
| Chi tiết bản ghi Base mở được dữ liệu liên kết và áp dụng quyền ở nguồn. [Bản ghi liên kết](https://www.larksuite.com/hc/en-US/articles/137670923509-view-and-modify-linked-data-from-the-record-details-page) | Phòng mở đúng hợp đồng hoặc lượt ở. Sự cố mở khoản sửa chữa. Phiếu chi mở đúng lô mua hoặc lần bảo trì. Từ chi tiết quay về đúng bộ lọc và vị trí vừa chọn. | Từ dòng chi mua hàng, một lần mở tới đúng lô. Người dùng chỉ có quyền xem phiếu thấy thông tin được phép và trạng thái liên kết phù hợp. |
| Base phân quyền đến bản ghi, trường và góc xem, hỗ trợ quản trị xem thử theo vai trò. [Phân quyền](https://www.larksuite.com/hc/en-US/articles/669213017033-use-advanced-permissions-in-base) · [Xem thử](https://www.larksuite.com/hc/en-US/articles/221052981474-preview-advanced-permissions-configurations-in-base) | Áp dụng qua ma trận ngày 22/12. Dùng bộ quy tắc định sẵn cho cơ sở, người liên quan, trường nhạy cảm và trạng thái chứng từ. Soi quyền hiển thị quy tắc thực sự đã quyết định kết quả. | Kế toán chỉ có quyền chi mở được đơn ứng đã duyệt. Cả bảng lương tháng và số tổng ngoài phạm vi đều được bảo vệ khi truy cập từ tìm kiếm, biểu đồ hoặc link bot. |
| Approval tập trung đơn cần quyết định và đơn mình đã gửi. [Xử lý phê duyệt](https://www.larksuite.com/hc/en-US/articles/436323747859-get-started-with-handling-approvals) | Dùng chung hàng chờ cho đề nghị chi, ứng lương và sửa công. Dòng thời gian thể hiện ai gửi, ai quyết định, ai thực hiện bước kế. Từng loại đơn vẫn ghi vào nghiệp vụ nguồn. | Với một đơn ứng, duyệt xong chuyển sang Chờ chi. Sổ quỹ chỉ phát sinh khi xác nhận thực chi bằng phương thức ảnh hưởng quỹ. |
| Tasks tổ chức công việc theo người chịu trách nhiệm, người theo dõi, hạn và trao đổi. [Lark Tasks](https://www.larksuite.com/hc/en-US/articles/852016433850-get-started-with-tasks) | Dùng cho Công việc và cho cách hiển thị người phụ trách trong Sự cố. Một lần bảo trì hoặc buổi dọn đã có lịch, người làm và trạng thái thì trực tiếp hiện vào Hôm nay. Chỉ lập thêm việc khi có đầu ra và người chịu trách nhiệm riêng. | Buồng phòng đánh dấu hoàn tất một lần. Quản lý theo dõi kết quả từ cùng buổi dọn. |
| Attendance nối chấm vào/ra, yêu cầu chỉnh và kết quả cá nhân. [Lark Attendance](https://www.larksuite.com/hc/en-US/articles/812030062587-getting-started-with-using-attendance) | Từ Của tôi mở đúng ngày công để xem ca, giờ thực tế và gửi đơn sửa; từ Duyệt quay lại chính ngày đó. Giữ lịch chuẩn, cách tính tăng ca và phân bổ ứng theo quy tắc Siris. | Ca qua đêm mở theo ngày bắt đầu ca. Khi sửa công sau chốt lương, giải thích kỳ bị ảnh hưởng và điều kiện xử lý. |
| Dashboard của Base có bộ lọc và khả năng giới hạn dữ liệu theo người xem. Automation có lịch sử từng lần chạy. [Dashboard](https://www.larksuite.com/hc/en-US/articles/360048488504-use-dashboards-in-base) · [Automation](https://www.larksuite.com/hc/en-US/articles/360048488445-use-automations-in-base) | Hôm nay tính số từ tập bản ghi người dùng được xem. Với Telegram, nhắc lịch và báo cáo ca, cho tra sự kiện nguồn, quy tắc, lần chạy, bước lỗi và kết quả gửi. | Thẻ “3 khoản cần hoàn” mở ra đúng ba khoản theo cùng bộ lọc. Nếu tin đã chi gửi lỗi, thử lại bước gửi chỉ tạo thêm lần gửi, số dư quỹ giữ đúng. |

**Cách áp dụng cho các phân hệ còn lại.** Dùng góc xem và liên kết của Base cho danh bạ, tiện ích, mẫu sản phẩm, kho và lịch sử tài sản. Với mua hàng, trình bày hai trạng thái nhận hàng và trả tiền trên cùng lô. Với tệp, mẫu giấy tờ và nhập Excel, học cách mở từ bản ghi, xem trước và tra kết quả theo từng lần thực hiện. Bộ dựng chứng từ, phép tính công tơ, xử lý cọc/ví, chuyển phòng, thanh lý, hoàn tác và chốt lương tiếp tục do phân hệ Siris sở hữu. Những thao tác này cần ngày hiệu lực, điều kiện nghiệp vụ và khả năng đối soát riêng.

**Phạm vi chọn dùng.** Ưu tiên góc xem định sẵn, liên kết đúng chứng từ, hàng chờ duyệt và xem thử quyền trong đợt B–C. Hoãn trình tự tạo bảng/trường, công cụ kéo thả quy trình duyệt, duyệt hàng loạt phiếu tiền và bộ dựng tự động hoá cho người dùng cho tới khi có nhu cầu vận hành đã kiểm chứng. Đề án dùng Lark làm chuẩn hành vi; dữ liệu, quyền và xử lý nghiệp vụ chạy trong Siris. Các kênh Telegram hiện có tiếp tục mở đúng hồ sơ Siris theo quyền của người dùng.

## 3. Sổ quyết định giữ, gộp, bỏ

**Giữ** khi có đối tượng, trách nhiệm hoặc quy tắc xử lý riêng. **Gộp** khi nhiều lối vào dùng cùng bản ghi hoặc cùng thao tác. **Bỏ** ghi rõ thành phần dư và điều kiện thay thế. Một màn có thể giữ nghiệp vụ nhưng bỏ vị trí độc lập trên menu.

| Mục và đường dẫn cũ | Quyết định và lý do | Đích mới và cách sử dụng |
|---|---|---|
| [Nhắc việc](#menu-1-1) · `/` | Giữ · nhắc việc tự sinh theo điều kiện và hạn. | **Hôm nay**. Mỗi nhắc việc mở bản ghi và bước cần làm. Khi hết điều kiện nhắc, mục tự hết hiệu lực. |
| [Công việc](#menu-1-2) · `/tasks` | Giữ · việc giao có người chịu trách nhiệm và trao đổi riêng. | Hôm nay → Công việc. Chỉ tạo việc khi cần giao trách nhiệm riêng. Nhắc visa hoặc lịch dọn có thể dẫn thẳng tới hồ sơ gốc. |
| [Duyệt](#menu-1-3) · `/approvals` | Gộp hàng chờ · ba loại đơn đều cần biết ai xử lý tiếp. | Hôm nay → Cần xử lý / Đã gửi / Lịch sử. Mỗi dòng chỉ rõ loại đơn, trạng thái và người xử lý tiếp. Cho ghim riêng. |
| [Cơ sở](#menu-2-1) · `/facilities` | Giữ · toà sở hữu phạm vi phòng và cấu hình. | **Phòng & cơ sở** → Cơ sở. Chọn toà giữ nguyên bộ lọc khi mở phòng. |
| [Phòng](#menu-2-2) · `/rooms` | Giữ · phòng là điểm tra cứu chung cho hai loại khách. | Trang đầu của Phòng & cơ sở. Bổ sung lượt ở ngắn hạn có quyền xem và mốc ngày của trạng thái. Cho ghim từng cơ sở. |
| [Đề nghị chi](#menu-5-1) · `/payments` | Giữ · phiếu là chứng từ xuyên suốt lập, duyệt và thực chi. | **Tài chính** → Đề nghị chi. Giữ lối gửi cho nhân viên. Bổ sung tổng đã chi và lọc phương thức theo cùng tập bản ghi được xem. |
| [Giao dịch khách dài hạn](#menu-5-2) · `/cashbook` | Giữ · kế toán cần đối soát cọc, thu và hoàn của khách. | Tài chính → Giao dịch khách dài hạn. Liên kết từ hợp đồng với bộ lọc sẵn. Với chi đề nghị, tra phiếu đã chi tại Đề nghị chi. |
| [Quỹ kế toán](#menu-5-3) · `/finance-cash` | Giữ · có số dư và quyền chi của kế toán. | Tài chính → Quỹ kế toán. Mở phiếu nguồn từ dòng chi. Ghi rõ quỹ bị trừ khi xác nhận tiền mặt. |
| [Quỹ tiền mặt](#menu-5-4) · `/short-term-cash` | Giữ · tiền trong hộp, chi hộ và tiền dư có quy tắc riêng. | Tài chính → Quỹ tiền mặt vận hành. Từ lượt ở mở giao dịch của khách. Phân biệt tiền khách đã đưa, tiền thực nhập quỹ và tiền phải trả lại. |
| [Khách hàng](#menu-3-1) · `/tenants` | Gộp hồ sơ nhận diện dài hạn và ngắn hạn · mỗi khách có một mã dùng xuyên suốt. | Khách & lưu trú → Khách hàng. Từ hồ sơ chọn Lập cọc/hợp đồng hoặc Tạo lượt ở; xem lịch sử được phép. |
| [Hợp đồng](#menu-3-2) · `/contracts` | Giữ · ký kết, chuyển phòng và thanh lý có lịch sử riêng. | Dài hạn → Hợp đồng. Giữ danh sách nghiệp vụ, đưa bước tiếp theo lên đầu chi tiết. Bàn giao mở trong ngữ cảnh hợp đồng. |
| [Chỉ số](#menu-3-3) · `/meters` | Giữ · nhập hàng loạt theo cơ sở và kỳ. | Dài hạn → Chỉ số theo kỳ. Giữ đường nhập hàng loạt và ghim riêng. Từ hoá đơn mở chỉ số nguồn đúng phòng/kỳ. |
| [Hoá đơn](#menu-3-4) · `/invoices` | Giữ · kế toán làm việc theo kỳ và theo từng hoá đơn. | Dài hạn → Hoá đơn. Hai lối vào từ danh sách kỳ và hợp đồng dùng cùng thao tác thu. Sau thu hiện phiếu và dư ví nếu có. |
| [Sự cố](#menu-4-2) · `/incidents` | Giữ · sự cố có vị trí, người tiếp nhận và chi phí. | **Vận hành** → Sự cố. Từ phòng điền sẵn vị trí. Đề nghị chi chọn lại khoản nguồn, mở được phiếu đã lập. |
| [Bảo trì định kỳ](#menu-4-3) · `/maintenance` | Giữ · bảo trì có chu kỳ, lần thực hiện và hạn kế tiếp. | Vận hành → Bảo trì. Chỉ báo hạn vào Hôm nay. Khi phát hiện hỏng, đề xuất tạo sự cố có liên kết lần làm. |
| [Tài sản](#menu-4-4) · `/assets` | Giữ · phải tra được vòng đời từng món và tồn kho. | Vận hành → Tài sản & kho. Mỗi món có vị trí hiện tại và lối về nguồn mua khi có. |
| [Danh mục](#menu-4-5) · `/catalog` | Gộp mẫu, bỏ menu riêng · Tài sản và Mua hàng dùng chung mẫu. | Tab Mẫu sản phẩm trong Tài sản & kho. URL cũ vào thẳng tab. Quyền quản lý mẫu cần độc lập với quyền sửa món tài sản khi có tài khoản ngoại lệ. |
| [Mua hàng](#menu-4-6) · `/purchasing` | Giữ · lô có tiến độ nhận, phân bổ và trả tiền riêng. | Vận hành → Mua hàng. Tách trạng thái hàng và trạng thái thanh toán trên cùng lô. Hiện bên đã trả, quỹ liên quan và số còn trả trước khi chọn hành động. |
| [Liên hệ](#menu-4-7) · `/contacts` | Giữ · dùng một đối tác cho nhiều loại chứng từ. | Vận hành → Đối tác. Tra từ sự cố, bảo trì, mua hàng qua một bộ chọn. Cho quay lại chứng từ đang nhập. |
| [Khách ngắn hạn](#menu-3-5) · `/short-term-guests` | Giữ lượt ở, bỏ danh bạ ngắn hạn riêng · người chính và người đi cùng chọn từ Khách hàng. | Khách & lưu trú → Ngắn hạn → Lượt ở. Tra tên người hoặc phòng đều tới đúng lượt. Hiển thị rõ hồ sơ thiếu phòng/ngày. |
| [Dọn phòng](#menu-4-1) · `/housekeeping` | Giữ · buồng phòng xử lý theo lịch ngày và tháng. | Vận hành → Dọn phòng. Từ lượt ở mở lịch đã lọc. Cho buồng phòng ghim Lịch ngày mai và cập nhật trực tiếp từng buổi theo quyền. |
| [Nhân viên](#menu-6-1) · `/hr` | Giữ · hồ sơ và điều khoản có hiệu lực theo người. | **Nhân sự** → Nhân viên. Từ hồ sơ mở lịch và kỳ lương đã lọc nếu được phép. |
| [Lịch & chấm công](#menu-6-2) · `/hr/timesheet` | Giữ · ca dự kiến và công thực tế cần đối chiếu theo ngày. | Nhân sự → Lịch & công. Một hàng ngày/nhân viên mở ca, công và đơn sửa liên quan. Giữ bộ lọc tháng. |
| [Ngày nghỉ](#menu-6-3) · `/hr/leaves` | Gộp · nghỉ là một góc xem của dữ liệu công. | Góc xem Nghỉ của Lịch & công. Chỉ hiện tác động tiền khi được xem lương. |
| [Tăng ca](#menu-6-4) · `/hr/overtime` | Gộp · tăng ca có cùng ngày công nguồn. | Góc xem Tăng ca của Lịch & công. Mở đúng ngày công nguồn. |
| [Bảng lương](#menu-6-5) · `/hr/payroll` | Giữ · số lương theo kỳ có phiên bản và chốt. | Nhân sự → Lương → Bảng tính. Phân biệt số tính hiện tại và số tại lần chốt. |
| [Thực chi lương](#menu-6-6) · `/hr/payments` | Gộp vào Lương, giữ nghiệp vụ · số trả thực tế và số tính có thể khác. | Lương → Thực chi. Giữ lịch sử từng lần chi và chênh với bảng tính lại. |
| [Ứng lương](#menu-6-7) · `/hr/advances` | Gộp vào Lương, giữ đơn · cần theo dõi phân bổ ứng theo kỳ. | Lương → Ứng lương. Hộp chi dùng chung với Duyệt. Bỏ nút báo tổng thủ công sau khi xác nhận thông báo thay thế đúng người, đúng sự kiện. |
| [Vi phạm](#menu-6-8) · `/hr/violations` | Gộp vào Lương · vi phạm là nguồn điều chỉnh cần tra lại. | Lương → Vi phạm. Dòng phạt ngày nghỉ có nguồn ở công/lương, tránh tạo thêm vi phạm thủ công cho cùng sự kiện. |
| [Lịch & chấm công của tôi](#menu-7-1) · `/my-schedule` | Gộp vào Của tôi · nhân viên bắt đầu từ ngày của mình. | **Của tôi** → Lịch & công. Ghim được thao tác chấm công trên điện thoại. |
| [Lương của tôi](#menu-7-2) · `/my-payroll` | Gộp vào Của tôi · tra phiếu theo kỳ của bản thân. | Của tôi → Lương. Truy vấn chỉ theo nhân viên liên kết phiên. |
| [Ngày nghỉ của tôi](#menu-7-3) · `/my-leaves` | Gộp · lọc nghỉ trên lịch cá nhân. | Bộ lọc Nghỉ trong Lịch & công cá nhân. |
| [Tăng ca của tôi](#menu-7-4) · `/my-overtime` | Gộp · lọc tăng ca trên lịch cá nhân. | Bộ lọc Tăng ca trong Lịch & công cá nhân. |
| [Ứng lương của tôi](#menu-7-5) · `/my-advances` | Gộp lối vào · người gửi theo dõi cùng đơn qua Của tôi và Duyệt. | Của tôi → Ứng lương. Đã gửi ở Hôm nay mở cùng đơn. Gọi khoản nhân viên bỏ tiền túi mua đồ là “Hoàn tiền chi hộ”. |
| [Vi phạm của tôi](#menu-7-6) · `/my-violations` | Gộp · tra điều chỉnh từ phiếu lương cá nhân. | Của tôi → Lương → Vi phạm. Giữ liên kết thẳng tới kỳ/khoản. |
| [Người dùng](#menu-8-1) · `/users` | Giữ · quản trị cần quản lý tài khoản, phạm vi và vai trò. | **Quản trị** → Người dùng & quyền. Hiện quyền hiệu lực, nguồn cấp và phạm vi. Liên kết hồ sơ nhân viên theo quyền. |
| [Cài đặt](#menu-8-2) · `/settings` | Gộp cấu hình chuyên môn về phân hệ · tránh hai nơi sửa cùng quy tắc. | Quản trị giữ cài đặt chung, ngân hàng và Telegram. Chuyển lối chỉnh phí/công tơ sang Dài hạn, tiện ích sang Cơ sở, loại mẫu sang Tài sản, cấu hình quỹ sang Quỹ, ca/GPS/lễ/quy chuẩn sang Nhân sự. Giữ quyền cấu hình riêng tại mỗi đích. |
| [Mẫu giấy tờ](#menu-8-3) · `/templates` | Giữ · quản lý mẫu và xuất chứng từ có đối tượng quyền riêng. | Quản trị → Mẫu giấy tờ. Xuất từ hồ sơ nguồn, chỉ người quản lý mẫu có lối sửa mẫu. |
| [Nhập dữ liệu](#menu-8-4) · `/import` | Giữ · nhập hàng loạt cần ghép cột, xem trước và tra lỗi theo dòng. | Quản trị → Nhập Excel. Khi gọi từ nghiệp vụ, điền sẵn loại dữ liệu. Đề xuất báo lỗi theo dòng, trường và kết quả lần nhập. |
| [Nhật ký](#menu-8-5) · `/audit` | Giữ · tra chéo người, cơ sở và bản ghi khi xử lý sự cố. | Quản trị → Nhật ký. Giữ lịch sử tại bản ghi, cho người có quyền đi thẳng tới chuỗi thao tác liên quan. |

### Những phần bỏ và điều kiện bỏ

| Bỏ ở thiết kế đích | Thay bằng | Điều kiện bảo toàn |
|---|---|---|
| Danh bạ nhận diện riêng cho khách ngắn hạn | Một bộ chọn và một hồ sơ khách cho hai luồng | Giữ link lượt cũ, vai trò người ở, chứng từ, ảnh, phạm vi và lịch sử. |
| Menu Danh mục và màn quản lý mẫu lặp | Một tab Mẫu sản phẩm và bộ chọn trong Mua hàng | Link /catalog mở đúng tab. Kiểm ngoại lệ quyền mẫu trước khi bỏ mã quyền. |
| Nút/bộ xử lý nhập chi tay cũ trên sổ khách dài hạn và quyền xoá chi tay đã hết nơi dùng | Phiếu chi, lối tra Đã chi và thao tác ở chứng từ nguồn | Rà mọi nơi gọi. Giữ bảng expenses, lịch sử, báo cáo Telegram và nghiệp vụ đảo phiếu. |
| Nút báo ứng lương thủ công trùng thông báo sau chi | Thông báo theo sự kiện có kết quả gửi | Chỉ bỏ khi bot gửi đúng người, có thể thử lại bước gửi. |
| Hai ô phương thức chi mặc định trên phiếu hỗn hợp | Một ô Hình thức thực chi | Phiếu cũ đọc đúng từng nguồn. Chỉ mở chia theo khoản nếu kế toán xác nhận có chi hỗn hợp thực tế. |
| Công tắc Chỉ nhập tổng trên phiếu mới chỉ một khoản | Một ô tiền ở dòng khoản | Vẫn đọc/sửa được phiếu cũ chỉ có tổng. Phiếu nhiều khoản hợp lệ tiếp tục có tuỳ chọn. |
| Nút Thêm vượt quyền, liên kết quay vòng từ Duyệt và vai trò chỉ chép một lần | Nút theo quyền hiệu lực, đúng bước kế và vai trò sống | So quyền tại giao diện, lúc ghi và trên link bot; xem lịch sử quyết định. |
| Menu riêng cho từng lát cắt nghỉ, tăng ca, vi phạm cá nhân | Góc xem có đường dẫn trực tiếp và bộ lọc | Chuyển hướng URL cũ, giữ tháng, mục ghim, trạng thái ẩn và luồng quay lại. |

## 4. Luồng theo chức năng

### Hai hành trình khách

**Dài hạn.** Từ phòng, chọn khách có sẵn hoặc lập hồ sơ → ghi cọc nếu có → lập hợp đồng → bàn giao vào → lập hoá đơn đầu. Chu kỳ tháng đi từ bảng chỉ số của cơ sở sang danh sách hoá đơn cần lập, duyệt rồi thu. Chi tiết hợp đồng liên kết giấy tờ, phụ lục, tài sản bàn giao, cọc, hoá đơn và ví theo quyền. Tiền cọc đang giữ, dư ví và nợ hoá đơn cần ba nhãn riêng. Đối với chuyển phòng, hiện phòng cũ/mới, ngày chuyển, nợ và hoá đơn nháp đang chặn. Sau thanh lý đi thẳng tới hợp đồng mới. Trả phòng dẫn qua bàn giao ra và thanh lý, có giải thích khoản nợ cũ và tiền trả lại. Lịch sử cho biết phần nào đã duyệt và thao tác hoàn tác nào còn hợp lệ.

**Ngắn hạn.** Từ phòng chọn Tạo lượt ở → chọn người chính và người cùng ở từ Khách hàng, điền ngày và kênh liên hệ của lượt → theo dõi lịch dọn, giao dịch liên quan → trả phòng hoặc huỷ. Vẫn có lối tạo hồ sơ chưa xác định phòng theo chính sách phạm vi. Đổi ngày hoặc đổi phòng hiển thị các buổi dọn chịu tác động. Khi đổi phòng trong cùng cơ sở, nhân viên thấy số buổi chờ và chọn cách xử lý. Khi trả phòng, phân biệt buổi tự động đang chờ từ ngày hiệu lực với buổi thủ công/định kỳ và buổi đã làm. Khi có tiền dư, mở đúng giao dịch để xem tiền còn trong hộp, tiền đã nhập quỹ và cách trả khách. [Xử lý lượt ở](../../../src/modules/short-term/server/stays/service.ts) · [Quy tắc dọn](../../../src/modules/short-term/domain/constants.ts) · [Tính tồn quỹ](../../../src/modules/short-term/domain/cash-fund.ts)

**Dùng chung ở đâu.** Ô tìm Khách hàng trả một dòng cho mỗi mã khách được phép xem. Mở dòng đó để chọn đúng hợp đồng hoặc lượt ở theo phòng, cơ sở và ngày. Chọn phòng mang theo mã phòng và ngày. Hồ sơ phòng nên có dòng thời gian với nguồn cho từng khoảng ở. Khi thiếu ngày, dữ liệu xung đột hoặc người dùng chỉ thấy một phần dữ liệu, hiển thị “Cần kiểm tra tình trạng phòng” và chuyển việc đến người có quyền. Chỉ công bố “còn trống” khi đã có quy tắc thống nhất cho cọc, hợp đồng, lượt ở, ngày trả và phòng ngừng hoạt động. Đối chiếu trên dữ liệu mẫu trước khi dùng tín hiệu này để nhận khách.

**Khi khách ngắn hạn ký hợp đồng.** Từ hồ sơ khách chọn Lập hợp đồng, bổ sung các trường còn thiếu để ký, rồi gắn hợp đồng với mã khách đang mở. Lượt ở trước đó giữ ngày trả, người cùng ở và lịch sử. Khi khách dài hạn quay lại ở vài ngày, lễ tân chọn cùng mã để tạo lượt mới.

### Hồ sơ khách dùng chung

| Dữ liệu | Nơi ghi và cách dùng |
|---|---|
| Mã khách, họ tên hoặc tên pháp nhân, liên hệ, giấy tờ, quốc tịch và visa | Một hồ sơ Khách hàng do module tenants sở hữu. Cá nhân và doanh nghiệp là hai dạng thông tin nhận diện. “Dài hạn”, “Ngắn hạn”, “Cả hai” là bộ lọc suy từ giao dịch người xem được đọc. |
| Người ký, người ở cùng hợp đồng, người chính và người đi cùng lượt ở | Mỗi quan hệ trỏ về cùng mã khách. Một người có thể là người đi cùng hôm nay và người ký hợp đồng lần sau. Doanh nghiệp có thể đứng tên hợp đồng, từng người thực ở có hồ sơ cá nhân. |
| Phòng, ngày, vai trò, kênh đặt và ghi chú của lần ở | Ghi theo hợp đồng hoặc lượt ở. Bỏ một người khỏi lượt chỉ kết thúc/gỡ quan hệ theo luật của lượt. Trả hoặc huỷ lượt vẫn giữ hồ sơ khách và những lần ở khác. |
| Chứng từ, giấy tờ và tiền | Giá trị nhận diện hiện tại sửa một lần. Bản ký, tệp và thông tin đã lưu tại thời điểm giao dịch giữ nguồn, phiên bản và quyền đọc. Ví dài hạn, cọc và tiền dư ngắn hạn trình bày theo từng sổ; chuyển tiền giữa nghiệp vụ cần chứng từ riêng. |
| Khách mới thiếu điện thoại, quốc tịch hoặc giấy tờ | Cho tạo hồ sơ tối thiểu từ lượt ở theo các trường thực biết. Khi lập hợp đồng, hiện danh sách trường còn thiếu theo cá nhân trong nước, nước ngoài hoặc doanh nghiệp. Bổ sung ngay trên cùng mã, tránh điền giá trị giả. |

**Tìm, chọn và xử lý trùng.** Từ cọc, hợp đồng, người cùng ở và lượt ở đều mở một bộ chọn. Tìm theo tên, điện thoại hoặc giấy tờ trong phạm vi quyền; khi tạo mới giữ phòng và giao dịch đang nhập. Tên hoặc số điện thoại chung của gia đình chỉ là gợi ý. Chỉ liên kết tự động với một hồ sơ có định danh mạnh đã xác minh, cùng loại và thông tin nhất quán. Nhiều kết quả, số hộ chiếu thiếu thông tin phân biệt hoặc dữ liệu mâu thuẫn đưa vào danh sách đối chiếu có người chịu trách nhiệm. Khi sửa ghép nhầm, lưu người duyệt, lý do, nguồn trước/sau và kiểm tác động lên chứng từ.

**Quyền trên khách dùng chung.** Bộ chọn của nghiệp vụ chỉ cho xem trường tối thiểu và liên kết khách theo cơ sở/ngữ cảnh được cấp. Quyền sửa lượt cho phép thêm người vào lượt; sửa nhận diện dùng chung hoặc mở ảnh giấy tờ cần kiểm riêng. Tài khoản cũ chỉ làm ngắn hạn vẫn có thể ghi nhận khách mới và bổ sung thông tin được phép trong luồng đó. Lịch sử, số đếm, gợi ý tìm kiếm, tệp và tiền đều lọc theo quyền nguồn. Khi có khả năng trùng với hồ sơ ngoài phạm vi, chuyển đối chiếu nội bộ mà không tiết lộ khách ở toà nào. Chặn xoá hồ sơ đang được tham chiếu bởi bất kỳ hợp đồng, lượt ở, tài liệu hoặc chứng từ tiền nào; dùng lưu trữ khi ngừng sử dụng.

**Chuyển đổi.** Mở rộng hồ sơ tenants hiện hữu và giữ UUID dài hạn để hợp đồng, phụ lục và ví tiếp tục đúng chủ. Mỗi dòng khách ngắn hạn cũ giữ ID của lần tham gia và thêm liên kết mã khách chung; truy được cặp ID nguồn–đích và dữ liệu nhận diện lịch sử. Kiểm tệp theo cả hai loại chủ sở hữu cũ. Các khoản tiền dư chỉ có tên/liên hệ hoặc thiếu lượt ở tiếp tục tra theo chứng từ gốc đến khi xác minh. Quy trình chuyển dữ liệu, chạy lại và quay lui nằm ở [kế hoạch, đầu việc 10A](../plans/2026-12-22-thuc-hien-de-an-siris.md#khach-chung).

### Cơ sở, phòng và hồ sơ thuê dài hạn

| Chức năng hiện có | Luồng đề xuất | Quyết định thiết kế và lý do |
|---|---|---|
| Tạo/sửa/ngừng dùng/xoá cơ sở. Tạo phòng đơn lẻ hoặc hàng loạt, sửa, bật/tắt, xoá nhiều phòng. Xem sơ đồ phòng, lọc toà/tầng và chi tiết từng phòng | Chọn toà → tạo/sửa phòng → xác nhận phạm vi → xem sơ đồ | Giữ một màn danh sách và một màn sơ đồ dùng cùng bộ lọc. Trong thao tác hàng loạt hiện số phòng chịu tác động và danh sách ngoại lệ. Trước khi xoá phân biệt rõ dữ liệu lịch sử bị ảnh hưởng với việc ngừng khai thác phòng. |
| Tiện ích phòng, loại phí, đơn vị tính, giá, phí mặc định, cơ sở áp dụng. Sửa, lưu trữ, khôi phục hoặc xoá hàng loạt loại phí | Chọn loại → đặt đơn vị/giá/phạm vi → chọn cho hợp đồng → xem mức áp dụng | Từ cấu hình và từ trình lập hợp đồng dùng chung bộ chọn. Tại từng phí hợp đồng hiển thị mức áp dụng, nguồn giá và đơn vị. Giữ hành động sửa giá danh mục tách khỏi chỉnh riêng một hợp đồng. |
| Hồ sơ khách cá nhân/doanh nghiệp, người đại diện, liên hệ, giấy tờ và hạn visa, tìm và xoá một/nhiều hồ sơ | Tìm khách → kiểm trùng → tạo hoặc cập nhật → chọn hồ sơ cho cọc, hợp đồng hoặc lượt ở | Biểu mẫu đổi trường theo loại khách. Hợp đồng và cọc chọn hồ sơ có sẵn. Trước khi xoá nhiều hồ sơ cho xem các liên kết chịu ảnh hưởng và phạm vi được xoá. |
| Lập/sửa/huỷ cọc giữ phòng, chuyển cọc thành hợp đồng. Ghi, xác nhận, sửa, xoá dòng sổ cọc | Chọn phòng → lập cọc → ghi nhận biến động → chuyển hợp đồng hoặc huỷ | Tách tên “Cọc giữ phòng” (thoả thuận) và “Biến động tiền cọc” (giao dịch). Từ cọc chuyển tiếp qua hợp đồng, giữ mã tham chiếu. Nhắc cọc chờ xử lý dẫn đến đúng dòng sổ. |
| Tạo/sửa hợp đồng, người ở cùng, tài sản kèm, phí và đồng hồ, trạng thái ký, cập nhật giấy tờ, chọn mẫu, xuất hợp đồng | Chọn phòng và khách → lập điều khoản → ký → bàn giao → theo dõi | Đặt thông tin chung ở đầu hồ sơ, các phần tài sản, người ở, phí, giấy tờ thành mục con có đường dẫn thẳng. Xem trước tài liệu theo phiên bản dữ liệu và mẫu đang chọn. |
| Phụ lục đổi người ở, gia hạn, sang nhượng, chuyển phòng, thanh lý. Xem trước, ký, xuất phụ lục. Tra điều kiện chuyển phòng, chọn công tơ mới, huỷ chuyển phòng | Chọn thay đổi → nhập hiệu lực → xem tác động → xác nhận → mở hồ sơ kết quả | Dùng cùng trình xem trước tác động. Với thay người ở hiển thị danh sách trước/sau. Với chuyển phòng thể hiện hai hợp đồng, nợ cũ, phòng mới, chỉ số và ngày hiệu lực. Hồ sơ chuyển kiểu cũ mở được từ lịch sử. |
| Bàn giao vào/ra, khởi tạo, lưu dở, hoàn tất, xuất biên bản, xoá. Ghi tình trạng tài sản khi vào và đối chiếu khi trả | Khởi tạo → kiểm từng món → lưu dở/hoàn tất → xuất biên bản | Từ hợp đồng mở hiện trạng cùng ảnh và tài sản. Nhận phòng lấy danh sách đã thoả thuận. Trả phòng xem tình trạng đầu kỳ cạnh kết quả kiểm kê. Ghi rõ bản nháp và bản hoàn tất. |
| Xoá hợp đồng, xem trước khôi phục, khôi phục phiên bản, thử lại dọn tệp sau xoá hoặc sau khôi phục | Chọn phiên bản → xem tác động tới tiền và tệp → khôi phục → tra kết quả | Một màn lịch sử hiển thị thay đổi hồ sơ, tác động tới tiền và kết quả xử lý tệp riêng. Lỗi tệp có nút thử lại tệp đúng phiên bản. Không buộc người dùng khôi phục lại hợp đồng lần nữa. |

### Công tơ, hoá đơn, thu tiền và ví

| Chức năng hiện có | Luồng đề xuất | Quyết định thiết kế và lý do |
|---|---|---|
| Quản lý loại công tơ, thêm đồng hồ vào phòng, tạo điện/nước mặc định khi tạo phòng. Ghi số đầu, số kỳ, sửa/xoá từng số hoặc nhiều số, thay đồng hồ, gợi ý số cuối, xem lịch sử | Chọn cơ sở/kỳ → nhập chỉ số hoặc thay công tơ → kiểm chênh → lưu lịch sử | Tại phòng xem danh sách đồng hồ vật lý và thời gian hiệu lực. Tại kỳ có bảng nhập nhanh. Khi thay đồng hồ ghi rõ số cuối máy cũ và số đầu máy mới. Khi mất đồng hồ mặc định, tra sự kiện tạo phòng và đăng ký xử lý tạo đồng hồ. |
| Lập hoá đơn lẻ, lập cho hợp đồng, xem trước và sinh nháp hàng loạt. Sửa dòng, số lượng phí, thời điểm dòng, kỳ, hạn, ghi chú, chỉ số đầu và chỉ số kỳ | Chọn hợp đồng/kỳ → tính thử → sửa nháp → duyệt | Một trình tính/xem trước cho cả ba lối vào. Bảng hàng loạt báo riêng hợp đồng thiếu dữ liệu. Tại trường chỉ số ghi rõ số dùng riêng cho hoá đơn đầu hay chỉ số kỳ của phòng. |
| Phí phát sinh một lần, thêm/gỡ, áp dụng khi lập hoá đơn. Chọn mẫu riêng cho hợp đồng hoặc cho một hoá đơn | Chọn phí/mẫu → gắn vào hợp đồng hoặc hoá đơn → xem trước → tra nguồn | Hiện khoản chờ tính phí và hoá đơn đã nhận khoản đó. Hiển thị thứ tự mẫu thực tế đang dùng để xử lý phản ánh “đã đổi mẫu mà xuất vẫn cũ”. |
| Duyệt, bỏ duyệt, xoá hoá đơn. Hoá đơn đầu, tháng và thanh lý có tác động khác nhau | Mở nháp hoặc bản duyệt → xem tác động → duyệt/hoàn tác → xem trạng thái | Trước xác nhận liệt kê dòng nợ/cọc/ví chịu tác động và điều kiện còn cho phép hoàn tác. Với thanh lý chuyển phòng, dẫn tới đúng thao tác huỷ chuyển khi áp dụng. |
| Thu từ hoá đơn hoặc thu cho hợp đồng, xem nợ và số dư ví, xuất phiếu thu, sửa ngày/phương thức hoặc gỡ phiếu | Chọn nợ → phân bổ tiền/ ví → xác nhận thu → xuất phiếu; gỡ qua xem trước | Cả hai lối thu dùng cùng màn phân bổ. Khi gỡ phải cho xem trước kết quả theo trường hợp nhập nhầm, chuyển vào ví hoặc thực trả lại khách. Lịch sử nối phiếu gốc với biến động bù. |
| Ví khách dùng qua nhiều cơ sở, gồm thu dư, chuyển phiếu vào ví, hoàn ra, dư chuyển phòng, dùng trả hoá đơn hoặc thanh lý | Mở ví → chọn biến động → xem chứng từ và cơ sở → đối soát số dư | Hiện cơ sở phát sinh ở từng dòng và phân biệt tiền mặt thực nhận/trả với bù trừ. Chẩn đoán số dư bằng chuỗi biến động theo khách và chứng từ. Chỉ mở dữ liệu chi tiết theo quyền. |
| Sổ giao dịch khách dài hạn và các hàm chi tay cũ | Chọn kỳ/cơ sở → lọc giao dịch → mở chứng từ → chỉnh tại nguồn | Giữ góc tra theo phòng, khách, kỳ và hợp đồng. Trước khi bỏ thao tác chi tay, kiểm nơi gọi và nhu cầu đọc chứng từ cũ. Bảng chi còn được đề nghị chi và báo cáo sử dụng. |

### Lượt ở, dọn phòng và tiền vận hành

| Chức năng hiện có | Luồng đề xuất | Quyết định thiết kế và lý do |
|---|---|---|
| Tạo lượt ở, người chính/người cùng ở, liên hệ, visa, thêm/sửa/gỡ người, sửa ngày, đổi phòng, trả, huỷ hoặc xoá lượt | Chọn phòng hoặc tạo lượt chờ → thêm người → cập nhật ngày/phòng → trả hoặc huỷ | Một hồ sơ lượt ở có các phần Người ở, Phòng & ngày, Dọn phòng và Tiền liên quan. Phân biệt kết thúc thực tế, huỷ lượt và xoá dữ liệu nhập sai. Với lượt chưa có cơ sở, hiển thị phạm vi xử lý riêng. |
| Tạo buổi dọn tay, sinh buổi theo lượt ở, lịch theo thứ hoặc theo ngày chọn, thêm ngày, bỏ lịch. Dời, cập nhật, xoá buổi. Xem lịch tháng và ngày mai | Chọn ngày hoặc quy tắc → tạo buổi → giao/dời → ghi kết quả | Thể hiện nguồn của từng buổi. Nút sửa hỏi rõ “Buổi này” hay “Lịch định kỳ” khi có hai đối tượng. Cùng danh sách buổi cấp dữ liệu cho lịch tháng, ngày mai và chi tiết lượt ở. |
| Danh mục thu/chi vận hành, ghi/sửa/xoá giao dịch, nạp/rút, thu tiền trong hộp về quỹ, trả tiền thối và hoàn tác, báo cáo ca | Chọn giao dịch → ghi tiền tại hộp/quỹ → xử lý tiền thối → đối soát ca | Tách thời điểm thu khách, thời điểm thu hộp và thời điểm trả tiền thối. Báo cáo ca truy ngược được từng dòng hình thành tồn. Với khoản có nguồn mua hàng, dẫn về lô để chỉnh. |
| Nhân viên ứng tiền túi, hoàn một khoản hoặc nhiều khoản, huỷ hoàn. Tạo/sửa/xoá tiền dư khách, sử dụng tiền dư, huỷ lần sử dụng | Chọn khoản chi hộ hoặc dư khách → hoàn/sử dụng → ghi chứng từ → xem số còn lại | Đặt hai hàng chờ “Cần hoàn nhân viên” và “Tiền dư khách”. Hiện khoản gốc, người nhận, nguồn hoàn và số còn lại. Kiểm từng dòng khi hoàn nhiều khoản. Tiền dư ngắn hạn và ví thuê dài hạn có hai sổ chủ sở hữu. |

### Vận hành, giao việc, tài sản và mua hàng

| Chức năng hiện có | Luồng đề xuất | Quyết định thiết kế và lý do |
|---|---|---|
| Công việc, tạo/sửa/xoá, đổi trạng thái, giao nhiều người, theo dõi, bình luận, nhắc tên | Tạo việc → chọn người và hạn → trao đổi → hoàn thành | Một luồng trao đổi theo việc. Trên hồ sơ hiện người giao, người thực hiện và người theo dõi. Giải thích quyền sửa từ quan hệ với việc khi khác quyền menu. |
| Sự cố, ghi nhận vị trí, ảnh, gợi ý người xử lý, tiếp nhận, cập nhật trạng thái/từng nơi, liên kết đối tượng, xem nhanh, bình luận/sửa/xoá bình luận, nhắc tên | Ghi sự cố → tiếp nhận → xử lý từng vị trí → ghi chi phí → kết thúc | Giữ hội thoại theo sự cố. Nhắc việc và Telegram mở đúng sự cố hoặc trao đổi. Khi phát sinh sửa chữa dùng lại khoản nguồn ở đề nghị chi. Dùng chung giao diện nhắc tên với công việc, mỗi loại giữ luật phân công riêng. |
| Bảo trì, tạo/sửa, bật/tắt hoặc xoá việc định kỳ, xem hạn, ghi lần làm, ảnh minh chứng, xoá lần ghi | Lập lịch → đến hạn → ghi lần làm và ảnh → tính hạn kế | Tách sửa quy tắc lặp với sửa lịch sử thực hiện. Khi thay đổi một trong hai, hiện ngày hạn kế tiếp tính lại và căn cứ tính. |
| Đối tác, thêm/sửa/lưu trữ/xoá, chọn từ nghiệp vụ, xem hồ sơ và lịch sử liên hệ | Tra đối tác → chọn từ chứng từ → ghi liên kết → xem lịch sử | Giữ danh bạ chung. Liên kết ngược tới sự cố, lần bảo trì và hàng mua theo quyền. Dùng lưu trữ khi muốn ngừng gợi ý đối tác trong bộ chọn. |
| Loại, mẫu sản phẩm, tạo nhanh loại, chỉnh/xoá. Tạo tài sản mới hoặc ghi nhận tài sản đã có, chỉnh tình trạng, thay thế, chuyển vị trí, xoá | Chọn mẫu → nhận hoặc ghi tài sản → chuyển/thay thế → tra vòng đời | Phân biệt “tạo mẫu”, “ghi nhận món đã có” và “nhận từ lô mua” ngay ở bước đầu. Thay thế phải tra được món cũ/mới. Các lối chuyển tài sản cùng ghi lịch sử vị trí. |
| Kho, thêm dòng tồn, cập nhật, xuất/chuyển và xoá dòng | Chọn kho và dòng tồn → nhập/xuất/chuyển → đối chiếu số sau | Ở mỗi dòng ghi đơn vị, vị trí, số lượng trước/sau và nguồn biến động. Giữ kiểm kê theo số lượng riêng với quản lý từng tài sản có mã. |
| Lô mua, tạo/sửa/xoá, chọn đối tác, chi từ nguồn, ghi khoản trả, sửa/xoá chi, nhận/hoàn tác nhận, phân bổ/hoàn phân bổ, tìm lô từ món tài sản | Lập lô → theo dõi trả tiền và nhận hàng → phân bổ → tra tài sản và chứng từ | Chi tiết lô có hai tiến trình: hàng đã đến đâu và đã trả bao nhiêu. Nút hoàn tác ghi đích trở về. Khi truy từ quỹ hoặc tài sản, mở đúng lô và khoản, tránh phải tìm lại nhà cung cấp. |

### Đề nghị chi, quỹ kế toán và duyệt

| Chức năng hiện có | Luồng đề xuất | Quyết định thiết kế và lý do |
|---|---|---|
| Phiếu sửa chữa, mua hàng, hoàn tiền nhân viên chi hộ, hoàn tiền khách và khoản khác. Chọn khoản nguồn hoặc nhập tay, người nhận, ngân hàng, ảnh theo khoản, phiếu chỉ có tổng | Chọn lý do → lấy khoản nguồn → điền người nhận → soát tổng → gửi | Hỏi “Chi cho việc gì?” trước, sau đó lọc các nguồn còn được chọn. Khi hoàn khách nêu lý do chuyển nhầm, chuyển dư hoặc cọc đồ hư. Khoản có nguồn nên mở thẳng bản ghi. Hàm dựng liên kết hiện đưa một số loại về danh sách bảo trì/mua hàng/quỹ. |
| Lập/sửa, thông báo, gửi lại, duyệt, trả phiếu, điều chỉnh giá từng dòng có lý do, chi, xoá, mở lại phiếu đã chi, đổi phương thức đã chi sang chuyển khoản | Mở phiên bản → duyệt hoặc trả → chi → đối soát; sai thì mở lại theo quyền | Dùng một lịch sử phiên bản phiếu. Nút “Gửi lại thông báo”, “Gửi lại để duyệt” và “Mở lại phiếu đã chi” phải mô tả đúng hậu quả. Đổi phương thức hiện số tiền ảnh hưởng quỹ và chứng từ liên quan trước khi xác nhận. |
| Quỹ kế toán, thêm/xoá bút toán, tra số dư và khoản đã chi, xem biên nhận | Chọn quỹ → mở bút toán → xem biên nhận → lần về nguồn | Tách bút toán trực tiếp và bút toán phát sinh từ phiếu. Sửa nghiệp vụ tại chứng từ nguồn để có thể lần ngược và đảo đúng tiền. |
| Duyệt đơn chi, sửa công, ứng lương từ hàng chờ. Duyệt/từ chối ngay trên dòng, lý do từ chối, mở chứng từ để chi | Chọn hàng chờ → đọc đơn → duyệt/từ chối → chuyển bước hoặc vào lịch sử | Giữ một hộp thư duyệt. Từng đơn gọi nghiệp vụ gốc và kiểm quyền tại thời điểm quyết định. Với kế toán chỉ có quyền chi, cho mở bản tối thiểu của đơn ứng chờ chi. Đối chiếu quyết định từ Telegram và web bằng cùng mã đơn và trạng thái. |

### Nhân sự và tự phục vụ

| Chức năng hiện có | Luồng đề xuất | Quyết định thiết kế và lý do |
|---|---|---|
| Hồ sơ nhân viên, tài khoản liên kết, điều khoản, lịch chuẩn, mức lương có hiệu lực, phụ cấp và BHXH | Tạo hồ sơ → liên kết tài khoản → lưu điều khoản có ngày hiệu lực | Một hồ sơ theo thời gian. Tài khoản đăng nhập, hồ sơ nhân sự và hợp đồng thuê của khách là các đối tượng khác nhau. Phiếu lương dẫn tới điều khoản có hiệu lực tại kỳ đó cho người có quyền. |
| Mẫu ca, tạo ca hàng loạt, tạo/sửa/dời/xoá ca, công bố lịch, lịch cá nhân | Chọn mẫu ca → sinh/dời ca → soát → công bố → mở lịch cá nhân | Cho xem trước thay đổi theo người/ngày trước khi công bố. Nếu ca đã có công, nêu trường nào bị khoá và dẫn tới bản ghi công. |
| Vào/ra ca, cấu hình điểm chấm GPS, chấm tay, sửa/xoá công, nhập bảng tháng, import công từ mẫu Excel. Nghỉ, tăng ca, ngày lễ | Mở ca → vào/ra hoặc ghi công → soát ngày thiếu → tổng hợp tháng | Bảng công là gốc theo ngày và nhân viên. Điểm GPS và lịch chuẩn giải thích tình huống chấm, các góc xem nghỉ/tăng ca dùng cùng bản ghi. Hai lối nhập Excel (dữ liệu chung và công) có thể dùng chung các bước xem trước nhưng giữ bộ kiểm dữ liệu riêng. |
| Đơn sửa công, đọc ngày, tạo/gửi/huỷ, duyệt/từ chối, cấu hình nội dung thông báo và người duyệt | Chọn ngày → đề nghị giờ đúng → duyệt/từ chối → cập nhật công và lịch sử | Đơn phải hiện giờ cũ, giờ đề nghị, lý do, người quyết định và kết quả ghi vào công. Tách người có quyền duyệt khỏi nhóm nhận tin. |
| Quy chuẩn vi phạm; ghi/sửa/xoá vi phạm, phụ cấp, thưởng và điều chỉnh. Ứng lương ghi tay hoặc do nhân viên đề nghị, huỷ, duyệt, từ chối, cập nhật, đổi trạng thái, chi | Chọn khoản → lập/duyệt theo loại → ghi điều chỉnh hoặc chi ứng → phân bổ | Khi nhập chọn rõ khoản phát sinh một lần hay mức theo điều khoản. Khi duyệt ứng hiển thị khoản còn chờ chi. Ghi tay và tự đề nghị đều phải đối soát được với phân bổ vào kỳ thực chi. |
| Tính lương, xem chi tiết dòng và nguồn, chốt/mở lại kỳ, ảnh phiếu lương, lịch sử phiên bản. Ghi thực chi/giữ lại, phân bổ ứng, thông báo đã chi | Tính kỳ → tra dòng nguồn → chốt → ghi thực trả/giữ lại → gửi phiếu | Trên một kỳ hiển thị riêng số tính, số chốt, số thực trả, giữ lại và ứng đã trừ. Khi con số thay đổi có lối xem bằng chứng theo quyền. Lỗi gửi phiếu lương chỉ thử lại thông báo. |
| Tự phục vụ lịch & chấm công, lương, nghỉ, tăng ca, ứng và vi phạm | Mở ngày hoặc kỳ cá nhân → xem chi tiết → gửi yêu cầu → theo dõi kết quả | Bắt đầu từ hôm nay hoặc kỳ đang xem. Giữ lựa chọn khi chuyển phần. Dữ liệu gắn với nhân viên của phiên đăng nhập. Khi chưa liên kết tài khoản, giải thích tình trạng để quản lý sửa liên kết. |

### Các chức năng ngoài nghiệp vụ nhập liệu

| Chức năng hiện có | Luồng đề xuất | Quyết định thiết kế và lý do |
|---|---|---|
| Nhắc việc theo cơ sở/phòng và mức độ: nợ quá hạn, visa, sắp hết hợp đồng, chưa ký, thiếu chỉ số/hoá đơn, sự cố, cọc, ảnh sắp hết hạn, dọn ngày mai, bảo trì, khoản chi hộ, tiền trong hộp, trả phòng, mua hàng, kỳ lương, thiếu công, trao đổi sự cố và thay đổi công việc | Chọn thẻ → lọc đúng tập hồ sơ → xử lý bản ghi → tính lại số cần làm | Mỗi loại nhắc có một đối tượng đích, điều kiện phát sinh và điều kiện tự hết. Đếm số trên thẻ sau lọc quyền. Khi “đã xử lý vẫn còn nhắc”, cần truy được điều kiện nào vẫn đúng. |
| Mẫu hợp đồng, phụ lục, bàn giao và mẫu hoá đơn. Tạo, sửa, đính mẫu, chèn trường, xem trước mẫu/bản ghi, đặt mặc định, phục hồi mặc định, xoá, xuất PDF/Word/ảnh theo loại | Chọn loại → soạn hoặc chọn mẫu → xem trước bằng hồ sơ → xuất | Dùng chung cách chọn mẫu và xem trước. Khi in khác preview, tra mẫu thực dùng, dữ liệu thực, bộ xuất và font. Tránh nhân bản bộ soạn chỉ vì cùng một mẫu có nhiều loại tệp đầu ra. |
| Nhập Excel chung cho cơ sở/phòng, khách, hợp đồng, cọc, nợ, chỉ số, tài sản. Tải mẫu, đọc workbook, ghép trường, xem trước, thực nhập | Chọn đích → đọc Excel → ghép cột → xem trước theo dòng → ghi và tra kết quả | Giữ một trình nhập cho bảy đích. Hiện số dòng hợp lệ/lỗi, định danh dùng để nối và kết quả. Mã lần nhập giúp đối chiếu khi thử lại. Chấm công có luồng riêng trong Nhân sự. |
| Cài đặt chung, quy tắc tính ngày lẻ, ngày lập/hạn hoá đơn, ngân hàng, phí, tiện ích, đồng hồ, tài sản, quỹ, ca, ngày lễ, GPS, quy chuẩn, Telegram và duyệt | Chọn phạm vi → mở cấu hình sở hữu → sửa giá trị → tra ngày áp dụng | Tạo mục lục cấu hình dẫn đến đúng trang sở hữu. Ghi phạm vi và thời điểm hiệu lực cạnh giá trị. Quyền xem trang nghiệp vụ không tự cấp quyền thay đổi cấu hình. |
| Đăng nhập email, ghi nhớ phiên, đăng xuất; đăng nhập Mini App, liên kết/gỡ Telegram, mở bản ghi theo đường dẫn bot | Đăng nhập → liên kết nếu cần → về đích được phép → đăng xuất | Khi cần đăng nhập giữa chừng, giữ đích mở hợp lệ. Hỗ trợ phân biệt chưa liên kết, liên kết xung đột, tài khoản bị khoá và thiếu quyền ở bản ghi. |
| Người dùng, tạo/sửa, đặt mật khẩu, bật/tắt hoặc xoá. Vai trò, cơ sở, quản lý mẫu quyền, vào/thoát Xem thử | Chọn người → chọn phạm vi/vai trò → xem hiệu lực → xem thử → lưu | Áp dụng ma trận và Soi quyền trong đề án trước. Đánh dấu rõ đang mô phỏng và tài khoản thật. Kiểm đường ghi DB, tài khoản đăng nhập, tệp, Telegram và công việc nền trong chế độ thử. |
| Telegram, kết nối nhóm, gửi thử, quản lý quy tắc/bật tắt, gửi theo lịch hoặc bấm gửi, chia sẻ bản ghi tới đích cho phép, bot menu, truy vấn inline và nút xử lý đơn | Chọn sự kiện → chọn đích → gửi thử/đặt lịch → tra lần gửi | Tách lần ghi nghiệp vụ khỏi lần gửi tin. Mỗi lần gửi có quy tắc, đích và kết quả. Hai cửa gọi lịch dùng chung logic chạy lịch; khi chẩn đoán tin trùng, tra lần chạy và đích. Giữ kiểm quyền khi mở hoặc xử lý đơn từ bot. |
| Tệp và ảnh, xin tải lên, xác nhận, đọc/tải, xoá, dọn tệp chờ và kiểm tra bản sao. Nhật ký toàn hệ thống và lịch sử từng bản ghi | Gắn vào hồ sơ → tải và xác nhận → đọc theo quyền → dọn hoặc thử lại | Liên kết tệp với đúng chủ sở hữu. Báo riêng lỗi tải lên, xác nhận, đọc và dọn tệp. Nhật ký từ màn quản trị và từ hồ sơ mở cùng sự kiện. Che dữ liệu nhạy cảm ở cả hai nơi. |
| Điều hướng điện thoại, ghim/ẩn, thêm nhanh, popup có URL, mở thẳng, quay lại, lọc, giao diện sáng/tối, trạng thái tải/lỗi | Mở mục ghim/link → xử lý hồ sơ → đóng → về đúng danh sách và bộ lọc | Dùng chung cách mở hồ sơ và giữ bộ lọc. Nút thêm nhanh áp dụng đúng quyền và cơ sở như nút trong danh sách. Chuyển menu phải bảo toàn đích đã ghim và liên kết từ bot. |

## 4A. Đặc tả từng mục menu

Các mục dưới đây mô tả màn hình đích để duyệt thiết kế. Mỗi mục có đường vào hiện hành để đối chiếu, các thao tác ghi, quyền, tình huống ngoại lệ và một ca nghiệm thu đề nghị. Các số tiền và phòng trong ví dụ là dữ liệu minh hoạ. Bảng ở mục 3 dẫn thẳng đến từng đặc tả.

### Hôm nay

<a id="menu-1-1"></a>

#### 1.1 · Nhắc việc

- **Màn hình.** Nhân viên mở đầu ca để biết việc nào đến hạn tại cơ sở đang phụ trách. Thẻ cần có tên việc, số hồ sơ, thời điểm tính và bộ lọc toà/phòng. Tách việc cần hành động khỏi tin tiến độ.
- **Thao tác và kết quả.** Bấm “Thiếu chỉ số” → danh sách phòng của đúng kỳ → nhập số tại bảng Chỉ số. Bấm “Visa sắp hết hạn” → đúng hồ sơ khách và giấy tờ. Khi quay lại, giữ cơ sở đã chọn và tính lại số hồ sơ còn thoả điều kiện.
- **Quyền và xử lý ngoại lệ.** Cho phép đọc phần nhắc trong phạm vi hồ sơ nguồn. Nếu thiếu quyền xử lý, mở chế độ tra cứu được phép. Tra một mục còn hiện bằng loại nhắc, ngày tham chiếu và điều kiện nguồn.
- **Ca nghiệm thu.** Ví dụ có 4 phòng thiếu chỉ số tại A. Nhập đủ cho 1 phòng rồi quay lại phải thấy 3 phòng và mở được đúng 3 dòng. Không sinh thêm công việc thủ công.
- [Trang hiện hành · /](<../../../src/app/(app)/page.tsx>)

<a id="menu-1-2"></a>

#### 1.2 · Công việc

- **Màn hình.** Người giao nhìn theo “Tôi giao”, người làm theo “Tôi thực hiện”, người theo dõi theo “Theo dõi”. Dòng việc có hạn, ưu tiên, toà, phòng hoặc khu chung, người làm và trạng thái.
- **Thao tác và kết quả.** Tạo việc → chọn vị trí, người thực hiện và người theo dõi → giao. Trong chi tiết, nhận thông tin qua bình luận/nhắc tên, chuyển Cần làm → Đang làm → Hoàn thành. Đổi hạn hoặc người phải thể hiện trên cùng hồ sơ.
- **Quyền và xử lý ngoại lệ.** Quyền giao việc điều khiển nút tạo. Người giao và người thực hiện được sửa việc theo luật hiện hành; người theo dõi chỉ xem và trao đổi. Kiểm quyền lại khi mở từ thông báo.
- **Ca nghiệm thu.** Thử cùng một việc có hai người làm, một người theo dõi. Khi một người làm cập nhật trạng thái, cả ba thấy cùng kết quả; tài khoản theo dõi chỉ thêm được bình luận.
- [Trang hiện hành · /tasks](<../../../src/app/(app)/tasks/page.tsx>)

<a id="menu-1-3"></a>

#### 1.3 · Duyệt

- **Màn hình.** Người duyệt, người chi và người gửi có ba góc xem. Mỗi dòng cần loại đơn, mã, người gửi, cơ sở nếu có, bước hiện tại, thời điểm và hành động của người đang xem.
- **Thao tác và kết quả.** Đề nghị chi mở chứng từ và phiên bản đang duyệt. Đơn sửa công hiện ngày, giờ cũ/mới và lý do. Đơn ứng đã duyệt chuyển tới người chi; người này chọn nguồn tiền, ngày chi và thêm biên nhận ngay trên đơn.
- **Quyền và xử lý ngoại lệ.** Từ chối phải có lý do. Nếu người khác đã quyết định hoặc phiếu đã đổi, yêu cầu mở trạng thái mới. Người chỉ duyệt xem lịch sử sau khi duyệt; người chỉ chi đọc dữ liệu tối thiểu của đơn chờ chi.
- **Ca nghiệm thu.** Thử hai người mở cùng đơn ứng. Người thứ nhất duyệt, người thứ hai tải lại thấy Chờ chi. Chỉ sau xác nhận chi tiền mặt từ quỹ mới xuất hiện dòng chi quỹ.
- [Trang hiện hành · /approvals](<../../../src/app/(app)/approvals/page.tsx>)

### Phòng và cơ sở

<a id="menu-2-1"></a>

#### 2.1 · Cơ sở

- **Màn hình.** Quản lý cơ sở xem mã, tên, tình trạng khai thác và danh sách phòng theo toà. Mở hồ sơ có phần thông tin chung, phòng đang hoạt động, phòng đã ngừng và lối chỉnh tiện ích theo quyền.
- **Thao tác và kết quả.** Tạo cơ sở → khai báo thông tin → mở danh sách phòng trống của toà mới → tạo phòng. Khi ngừng dùng, hiển thị ảnh hưởng tới danh sách chọn cho nghiệp vụ mới. Khi xoá, xem trước phòng, hồ sơ và dữ liệu liên quan.
- **Quyền và xử lý ngoại lệ.** Tra cứu toà đã đóng dùng bộ lọc riêng. Đổi trạng thái khai thác và xoá là hai hành động riêng có giải thích, kiểm quyền và xác nhận theo ảnh hưởng.
- **Ca nghiệm thu.** Ngừng một toà có giao dịch tháng trước. Kế toán còn tra được chứng từ trong phạm vi đã cấp. Link từ chứng từ về toà phải giải thích tình trạng đã ngừng.
- [Trang hiện hành · /facilities](<../../../src/app/(app)/facilities/page.tsx>)

<a id="menu-2-2"></a>

#### 2.2 · Phòng

- **Màn hình.** Lễ tân chọn toà, tầng và ngày cần tra. Ô phòng hiển thị mã, tình trạng khai thác, loại lưu trú và căn cứ trạng thái. Chi tiết phòng có sức chứa, diện tích, giá niêm yết, tiện ích, tài sản, sự cố và hồ sơ ở liên quan.
- **Thao tác và kết quả.** Tạo đơn lẻ hoặc tạo dãy theo tầng, tiền tố và số đầu/cuối. Từ phòng đang mở chọn lập cọc, mở hợp đồng, tạo lượt ở hoặc báo sự cố; tự điền toà và mã phòng. Sửa hàng loạt hiện các phòng và thuộc tính sắp thay đổi.
- **Quyền và xử lý ngoại lệ.** Trạng thái hiện hành suy từ hợp đồng/cọc. Thiết kế bổ sung đối chiếu lượt ở và khoảng ngày. Khi dữ liệu thiếu hoặc có xung đột, báo “Cần kiểm tra” và chuyển cho người có quyền; tên khách và thông tin thuê theo quyền riêng.
- **Ca nghiệm thu.** Phòng đang có hợp đồng và cọc cho người đến sau phải thể hiện cả hai. Thử thêm lượt ở có ngày giao nhau: phải nhận diện xung đột trước khi dùng kết quả để khẳng định còn phòng.
- [Trang hiện hành · /rooms](<../../../src/app/(app)/rooms/page.tsx>)

### Khách và lưu trú

<a id="menu-3-1"></a>

#### 3.1 · Khách hàng dùng chung

- **Màn hình.** Một danh sách theo mã khách. Lọc theo cơ sở và lịch sử ở được xem. Mở hồ sơ thấy nhận diện, giấy tờ theo quyền và dòng thời gian có nhãn Cọc, Hợp đồng, Lượt ở, kèm ngày, phòng và vai trò.
- **Thao tác và kết quả.** Tìm hoặc tạo một lần → chọn Lập cọc, Lập hợp đồng hoặc Tạo lượt ở → kiểm trường bắt buộc cho thao tác → trở về đúng phòng và khách. Hồ sơ có thể chỉ có lượt ở, chỉ có hợp đồng hoặc có cả hai.
- **Quyền và xử lý ngoại lệ.** Phân biệt chọn một khách cho giao dịch với quyền thay nhận diện của khách. Kiểm mọi liên kết trước khi xoá hoặc lưu trữ. Trường hợp nghi trùng chuyển đối chiếu, giữ nguồn cũ đến khi xác minh.
- **Ca nghiệm thu.** Một người đi cùng trong lượt ở tại A quay lại ký hợp đồng tại B. Người đủ quyền thấy một mã khách với hai lần tham gia; người chỉ làm ngắn hạn ở A không thấy hợp đồng, ví, giấy tờ ngoài quyền hoặc số đếm của B. Hai khách trùng tên khác giấy tờ vẫn tách biệt.
- [Trang hiện hành · /tenants](<../../../src/app/(app)/tenants/page.tsx>)

<a id="menu-3-2"></a>

#### 3.2 · Hợp đồng

- **Màn hình.** Nhân viên thấy cọc chờ và hợp đồng theo cơ sở, phòng, khách, ngày, trạng thái ký. Chi tiết gồm người ở, phí, đồng hồ, tài sản, phụ lục, bàn giao, hoá đơn và biến động cọc.
- **Thao tác và kết quả.** Lập cọc → ghi tiền nếu thực nhận → chuyển thành hợp đồng → ký → bàn giao vào → hoá đơn đầu. Gia hạn hoặc đổi người lập phụ lục có ngày hiệu lực. Trả phòng mở bàn giao ra, thanh lý, kiểm nợ/cọc/ví. Chuyển phòng nối hợp đồng cũ và mới, kèm đồng hồ phòng mới.
- **Quyền và xử lý ngoại lệ.** Quyền hợp đồng, hoá đơn và thu tiền xét theo thao tác. Với chuyển phòng, hiển thị nợ và nháp tháng đang chặn. Với khôi phục, xem trước phiên bản, tiền thật, tác động ví và tệp cần xử lý lại.
- **Ca nghiệm thu.** Chuyển ngày 15: chi phí phòng cũ tới hết ngày 14, phòng mới từ ngày 15. Từ hoá đơn thanh lý mở được hợp đồng mới, kiểm điều chỉnh và truy lại hợp đồng cũ.
- [Trang hiện hành · /contracts](<../../../src/app/(app)/contracts/page.tsx>)

<a id="menu-3-3"></a>

#### 3.3 · Chỉ số

- **Màn hình.** Người ghi số chọn toà và kỳ, thấy từng phòng, loại đồng hồ, số đầu/cuối, mức tiêu thụ và ô thiếu. Từ từng đồng hồ mở lịch sử ghi, thay đồng hồ và hoá đơn liên quan.
- **Thao tác và kết quả.** Ghi bảng kỳ → rà dòng bất thường → lưu. Thay đồng hồ chọn thiết bị, ngày, số chốt máy cũ và số đầu máy mới. Sửa số lịch sử hoặc xoá nhiều số phải hiển thị kỳ và các dòng bị ảnh hưởng.
- **Quyền và xử lý ngoại lệ.** Theo quyền Chỉ số và cơ sở. Phân biệt số dùng riêng trên hoá đơn đầu với số kỳ. Nếu có chứng từ đã duyệt, hiện liên kết xem chứng từ và quy trình xử lý chênh lệch.
- **Ca nghiệm thu.** Phòng mới phải tra được điện và nước mặc định. Đồng hồ thay giữa kỳ phải giải thích được từng đoạn tiêu thụ, tránh lấy số máy mới trừ trực tiếp số máy cũ.
- [Trang hiện hành · /meters](<../../../src/app/(app)/meters/page.tsx>)

<a id="menu-3-4"></a>

#### 3.4 · Hoá đơn

- **Màn hình.** Kế toán chọn tháng, cơ sở, loại kỳ đầu/hàng tháng/thanh lý/lập tay. Danh sách cần số phải thu, đã thu, còn lại, hạn và trạng thái. Chi tiết có dòng phí, số lượng, thời gian tính, chỉ số nguồn và mẫu in.
- **Thao tác và kết quả.** Lập lẻ từ hợp đồng hoặc chọn nhiều hợp đồng để sinh nháp → xem trước → sửa nháp → duyệt → thu từng phần/đủ → xuất phiếu thu. Gỡ khoản thu chọn lý do và xem trước tiền hoàn/vào ví. Thanh lý có nợ cũ cần xem liên kết tới hoá đơn đã được kết chuyển.
- **Quyền và xử lý ngoại lệ.** Chỉ cho thao tác phù hợp với quyền và trạng thái từng hoá đơn. Với thanh lý có ví/chuyển phòng, giải thích điều kiện chặn bỏ duyệt và đưa tới thao tác hoàn tác phù hợp.
- **Ca nghiệm thu.** Hoá đơn 1 triệu, thu 600 nghìn rồi 500 nghìn. Theo dõi hai phiếu, 1 triệu trả nợ và 100 nghìn vào ví. Gỡ phiếu thứ hai phải cho thấy tác động tới nợ lẫn ví trước xác nhận.
- [Trang hiện hành · /invoices](<../../../src/app/(app)/invoices/page.tsx>)

<a id="menu-3-5"></a>

#### 3.5 · Lượt ở ngắn hạn

- **Màn hình.** Lễ tân xem theo lượt ở gồm người chính, người đi cùng, kênh liên hệ, toà/phòng, ngày đến/đi, Đang ở/Đã trả phòng/Đã huỷ. Tìm theo một người đi cùng cũng cần ra đúng lượt.
- **Thao tác và kết quả.** Tạo lượt → chọn mã khách chung cho người chính và từng người đi cùng, tạo nhanh nếu cần → gắn ngày/phòng khi có → cập nhật liên hệ hoặc đổi ngày. Đổi phòng chọn xử lý các buổi dọn chờ; trả phòng chọn ngày hiệu lực để xử lý buổi tự động tương lai. Huỷ lượt giữ ý nghĩa riêng với khách đã trả.
- **Quyền và xử lý ngoại lệ.** Hồ sơ chưa gắn cơ sở cần chính sách phạm vi riêng. Người chỉ xem không tạo hoặc xoá lượt. Thẻ tiền dư mở giao dịch theo quyền quỹ. Thiết kế giữ dấu vết phòng trước/sau khi đổi.
- **Ca nghiệm thu.** Ví dụ trả sớm ngày 10, có buổi tự động chờ ngày 12 và buổi thêm tay. Hiển thị rõ buổi nào bị huỷ do trả sớm và buổi nào cần điều phối kiểm lại.
- [Trang hiện hành · /short-term-guests](<../../../src/app/(app)/short-term-guests/page.tsx>)

### Vận hành

<a id="menu-4-1"></a>

#### 4.1 · Dọn phòng

- **Màn hình.** Buồng phòng mở Ngày mai theo cơ sở, xem phòng, lượt liên quan, người dọn, nguồn lịch và trạng thái. Điều phối dùng lịch tháng để thấy buổi tự động theo lượt, thêm tay và theo lịch định kỳ.
- **Thao tác và kết quả.** Tạo buổi tay hoặc cấu hình theo thứ/danh sách ngày → kiểm lịch sinh ra → dời một buổi hoặc sửa quy tắc → đánh dấu Đã dọn/Không dọn. Từ phòng hoặc lượt ở truy cùng buổi.
- **Quyền và xử lý ngoại lệ.** Người có quyền xem lượt có thể xem lịch theo chính sách hiện tại. Ghi kết quả cần quyền dọn; xoá còn kiểm quyền theo cơ sở. Nếu dời phòng, nêu rõ buổi nào đi theo lượt và buổi nào gắn cố định với phòng.
- **Ca nghiệm thu.** Một buổi tự động đã hoàn thành và một buổi còn chờ. Đổi phòng cho lượt với lựa chọn dời buổi chờ: buổi cũ hoàn thành phải còn gắn phòng đã dọn.
- [Trang hiện hành · /housekeeping](<../../../src/app/(app)/housekeeping/page.tsx>)

<a id="menu-4-2"></a>

#### 4.2 · Sự cố

- **Màn hình.** Người báo chọn phòng/khu chung, vị trí liên quan, mô tả, ưu tiên và ảnh. Người điều phối xem người phụ trách, tình trạng từng nơi, thợ/đối tác, trao đổi và khoản sửa.
- **Thao tác và kết quả.** Ghi nhận Mới → tiếp nhận Đang xử lý → cập nhật các vị trí, ảnh và trao đổi → Xong hoặc Đã huỷ. Nếu cần thanh toán, chọn chính khoản sửa khi lập đề nghị và hiển thị phiếu liên quan ở chi tiết sự cố.
- **Quyền và xử lý ngoại lệ.** Kiểm quyền xử lý tại cơ sở, quan hệ với bản ghi và quyền đọc tiền riêng. Nhắc tên mở đúng trao đổi. Sửa/xoá bình luận cần phản ánh trong lịch sử phù hợp.
- **Ca nghiệm thu.** Sự cố ảnh hưởng hai phòng. Đánh dấu một phòng xong, màn chi tiết vẫn cho thấy phòng còn lại. Sau thanh toán, mở phiếu từ sự cố đến đúng khoản.
- [Trang hiện hành · /incidents](<../../../src/app/(app)/incidents/page.tsx>)

<a id="menu-4-3"></a>

#### 4.3 · Bảo trì định kỳ

- **Màn hình.** Điều phối chọn toà, phòng/danh sách phòng hoặc tài sản, ngày mốc, chu kỳ, cách tính cố định hay từ lần hoàn tất, người liên hệ. Bảng chia đến hạn, tất cả và đã tắt.
- **Thao tác và kết quả.** Đến hạn → ghi lần làm gồm ngày thực hiện, người/thợ, phòng đã làm, chi phí, ghi chú → tải ảnh vào lần làm → tính hạn kế. Nếu sai lần ghi, xem trước hạn sau khi xoá hoặc điều chỉnh quy tắc.
- **Quyền và xử lý ngoại lệ.** Quyền ghi lần làm và xoá xét theo bản ghi. Tắt lịch ngừng nhắc tương lai, vẫn tra lần làm trước. Ảnh tải lỗi có thể gắn lại vào đúng lần làm đã lưu.
- **Ca nghiệm thu.** Lịch cố định hằng tháng và lịch cách lần làm một tháng cho kết quả khác nhau khi làm muộn. Màn chi tiết phải cho người quản lý thấy quy tắc nào tạo ra ngày đến hạn.
- [Trang hiện hành · /maintenance](<../../../src/app/(app)/maintenance/page.tsx>)

<a id="menu-4-4"></a>

#### 4.4 · Tài sản

- **Màn hình.** Thủ kho xem riêng tài sản có mã và vật tư theo số lượng. Từng món cần mẫu, mã, vị trí, tình trạng, nguồn mua và các lần dịch chuyển. Mục mẫu dẫn tới danh mục dùng chung.
- **Thao tác và kết quả.** Ghi tài sản đã có hoặc nhận từ lô → gán vị trí → chuyển nơi dùng hoặc thay món → xem lịch sử. Vật tư nhập/xuất theo dòng tồn, ghi lượng và nơi xuất/nhận. Từ phòng mở đúng tài sản đã gắn.
- **Quyền và xử lý ngoại lệ.** Kiểm quyền tại nguồn và nơi đến khi chuyển. Trước xoá/thay hiện liên hệ bàn giao, mua và vị trí; nếu không được sửa lô thì chỉ cho xem phần tài sản được cấp.
- **Ca nghiệm thu.** Thay tủ lạnh phòng 302 bằng món trong kho. Hồ sơ phòng hiển thị món đang dùng, lịch sử chỉ ra mã cũ, mã mới, ngày và nơi món cũ được chuyển tới.
- [Trang hiện hành · /assets](<../../../src/app/(app)/assets/page.tsx>)

<a id="menu-4-5"></a>

#### 4.5 · Danh mục

- **Màn hình.** Trong Tài sản & kho → Mẫu sản phẩm, người quản lý tra loại, tên mẫu và tình trạng sử dụng. Mua hàng mở cùng bộ chọn khi thêm món vào lô.
- **Thao tác và kết quả.** Tìm theo tên/loại → chọn mẫu hoặc tạo nhanh theo quyền → quay lại dòng mua đang nhập. Đổi tên/sửa loại ở một nơi. Trước xoá hiển thị các tài sản/lô đang dùng mẫu.
- **Quyền và xử lý ngoại lệ.** Gộp menu và xử lý URL cũ nhưng giữ đối chiếu quyền mẫu. Người chỉ mua hàng có thể chọn hoặc tạo nhanh theo quyền đã cấp; sửa/xoá mẫu và sửa tài sản là các phép kiểm riêng.
- **Ca nghiệm thu.** Mở link /catalog bằng tài khoản chỉ quản lý mẫu. Đích là tab Mẫu; không mở thêm danh sách tài sản ngoài phạm vi. Mẫu vừa chọn phải còn trên dòng lô sau khi đóng bộ chọn.
- [Trang hiện hành · /catalog](<../../../src/app/(app)/catalog/page.tsx>)

<a id="menu-4-6"></a>

#### 4.6 · Mua hàng

- **Màn hình.** Người mua thấy hai trục trong một lô: Đã đặt → Đã nhận chưa xếp → Đã xếp; và giá dự kiến, cọc, các lần trả, đã chi, còn trả, vượt dự kiến. Kèm nhà cung cấp và timeline.
- **Thao tác và kết quả.** Lập lô → thêm món, giá, đối tác → đặt cọc hoặc trả theo đợt → nhận hàng → phân bổ món có mã hoặc cộng kho vật tư. Muốn quay về Đã đặt sau phân bổ phải hoàn phân bổ rồi hoàn nhận. Quỹ và đề nghị chi liên kết về lô.
- **Quyền và xử lý ngoại lệ.** Quyền mua hàng cho phép ghi nghiệp vụ được cấp, không tự mở số dư quỹ. Khi chi hỏi ai đã bỏ tiền, nguồn nào thực trả; khi đã có phiếu xử lý thì mở phiếu nguồn trước khi sửa.
- **Ca nghiệm thu.** Lô 3 triệu đã cọc 1 triệu, hàng đã về. Màn hình phải cho thấy còn trả 2 triệu dù hàng đã nhận; hoàn phân bổ chỉ đổi trạng thái hàng và vị trí liên quan.
- [Trang hiện hành · /purchasing](<../../../src/app/(app)/purchasing/page.tsx>)

<a id="menu-4-7"></a>

#### 4.7 · Liên hệ

- **Màn hình.** Tra theo tên, số điện thoại, nhóm và cơ sở. Hồ sơ gồm số chính/phụ, ghi chú, thông tin ngân hàng theo quyền và danh sách sự cố, lô mua, lần bảo trì có liên kết.
- **Thao tác và kết quả.** Từ một chứng từ mở bộ chọn → tìm số điện thoại/tên → chọn liên hệ sẵn hoặc tạo theo quyền → trở lại đúng trường. Muốn ngừng gợi ý, lưu trữ hồ sơ; lịch sử cũ vẫn truy được.
- **Quyền và xử lý ngoại lệ.** Áp phạm vi cơ sở và quy tắc che tài khoản ngân hàng. Quyền xem đối tác không tự cấp quyền đọc mọi khoản chi của đối tác. Khi xoá thật, hiển thị tác động đến liên kết.
- **Ca nghiệm thu.** Một thợ vừa sửa sự cố vừa bảo trì. Cả hai hồ sơ cùng tham chiếu một đối tác, sửa số điện thoại một lần. Từng chứng từ vẫn giữ được ngày và vai trò của lần làm việc.
- [Trang hiện hành · /contacts](<../../../src/app/(app)/contacts/page.tsx>)

### Tài chính

<a id="menu-5-1"></a>

#### 5.1 · Đề nghị chi

- **Màn hình.** Người lập chọn Sửa chữa, Mua hàng, Hoàn tiền chi hộ, Hoàn tiền khách hoặc Khác. Phiếu hiển thị người nhận, cơ sở hoặc Chung, dòng nguồn, tiền, ảnh và lịch sử. Kế toán lọc Đã chi theo kỳ/phương thức.
- **Thao tác và kết quả.** Lập → chọn khoản còn khả dụng hoặc nhập tay → gửi duyệt → duyệt hoặc trả về Cần xem lại → Chờ chi → ghi ngày và phương thức thực chi. Phiếu chỉ tổng ghi đúng một lần theo tổng. Nếu điều chỉnh giá, giữ giá trước, sau và lý do.
- **Quyền và xử lý ngoại lệ.** Quyền lập, duyệt, chi và tài chính nội bộ xét riêng. Kiểm phiên bản, khoản nguồn, số dư quỹ ngay lúc xác nhận. Mở lại phiếu đã chi hoặc đổi sang chuyển khoản cần xem trước bút toán bị đảo và nguồn liên quan.
- **Ca nghiệm thu.** Một phiếu có cả khoản sửa và mua. Nếu một khoản đã xử lý ở nơi khác, cả lần chi dừng và chỉ rõ dòng lỗi. Nếu đã ghi tiền nhưng Telegram gửi lỗi, chỉ thử gửi tin.
- [Trang hiện hành · /payments](<../../../src/app/(app)/payments/page.tsx>)

<a id="menu-5-2"></a>

#### 5.2 · Giao dịch khách dài hạn

- **Màn hình.** Kế toán tra tháng, cơ sở, phòng, khách hoặc hợp đồng. Mỗi dòng cần ngày tiền thực phát sinh, loại thu/cọc/hoàn, phương thức, số tiền, mã chứng từ và lối về nguồn.
- **Thao tác và kết quả.** Chọn dòng thu → mở phiếu và hoá đơn → sửa thông tin cho phép hoặc xem trước gỡ. Chọn dòng cọc → mở đúng sổ cọc. Tiền dùng từ ví hoặc kết chuyển thanh lý cần thể hiện trong đối chiếu hợp đồng mà không cộng lần nữa vào tổng tiền thực.
- **Quyền và xử lý ngoại lệ.** Xem sổ theo quyền sổ; sửa/gỡ yêu cầu quyền và điều kiện của chứng từ nguồn. Khi lọc một toà, phân biệt cơ sở thu tiền ban đầu với cơ sở dùng dư ví.
- **Ca nghiệm thu.** Thu dư tại A và dùng ví trả hoá đơn tại B. Tổng tiền mặt chỉ tăng tại lần khách giao tiền. Dòng ở B tra ngược được biến động ví trong phạm vi cho phép.
- [Trang hiện hành · /cashbook](<../../../src/app/(app)/cashbook/page.tsx>)

<a id="menu-5-3"></a>

#### 5.3 · Quỹ kế toán

- **Màn hình.** Kế toán giữ quỹ xem tồn và các lần tăng/giảm, ngày, số tiền, chứng từ, người ghi và biên nhận. Biến động thủ công và khoản do phiếu chi sinh ra phải có nhãn nguồn.
- **Thao tác và kết quả.** Nạp hoặc ghi bút toán trực tiếp từ sổ. Chi từ đề nghị/đơn ứng thực hiện trên chứng từ nguồn rồi xem kết quả tại quỹ. Bấm một dòng chi mở đúng phiếu. Khi cần sửa khoản từ phiếu, dẫn về thao tác đảo/đổi phương thức tại nguồn.
- **Quyền và xử lý ngoại lệ.** Cần quyền chi phù hợp. Chọn nguồn tiền mặt hiện số cần chi và tồn khả dụng; xác nhận phải kiểm lại số dư. Người lập phiếu không mặc nhiên xem được số dư quỹ.
- **Ca nghiệm thu.** Ví dụ tồn 1 triệu, hai người đồng thời chi 800 nghìn. Chỉ một lần được ghi; người còn lại thấy thiếu số dư, đơn vẫn ở bước chờ chi.
- [Trang hiện hành · /finance-cash](<../../../src/app/(app)/finance-cash/page.tsx>)

<a id="menu-5-4"></a>

#### 5.4 · Quỹ tiền mặt

- **Màn hình.** Người giữ quỹ cần thấy riêng tiền đã vào quỹ, còn trong hộp, tiền thối chưa trả, khoản nhân viên chi hộ và tiền dư khách. Hai góc xem chính là Sổ giao dịch và Tiền dư khách.
- **Thao tác và kết quả.** Thu khách → gắn lượt/phòng khi có → ghi tiền ở hộp hay đã nhập quỹ → thu hộp về quỹ → ghi trả thối. Với chi hộ, chọn nhân viên và khoản gốc, hoàn lẻ/nhóm, ghi nguồn hoàn. Từ tiền dư mở từng lần dùng hoặc huỷ sử dụng.
- **Quyền và xử lý ngoại lệ.** Quyền nghiệp vụ và phạm vi toà áp cho từng dòng, gồm khoản Chung. Dòng phát sinh từ mua hàng mở đúng lô để sửa. Khi huỷ trả thối hoặc huỷ hoàn, cho xem quỹ và nghĩa vụ sẽ thay đổi.
- **Ca nghiệm thu.** Khách đưa 1 triệu cho khoản 800 nghìn. Theo dõi 200 nghìn phải trả và vị trí 1 triệu thực tế. Báo cáo cuối ca phân biệt rõ tiền trong hộp và số đã nộp quỹ.
- [Trang hiện hành · /short-term-cash](<../../../src/app/(app)/short-term-cash/page.tsx>)

### Nhân sự

<a id="menu-6-1"></a>

#### 6.1 · Nhân viên

- **Màn hình.** Nhân sự tìm theo tên, nhóm buồng phòng/CSKH, đang làm/đã nghỉ. Hồ sơ gồm ngày vào/nghỉ, tài khoản liên kết, tài khoản nhận lương, lịch chuẩn, các phiên bản mức lương, phụ cấp và BHXH theo hiệu lực.
- **Thao tác và kết quả.** Tạo người → chọn nhóm và ngày vào → liên kết tài khoản đúng người → khai điều khoản có ngày hiệu lực. Khi tăng lương, thêm mức mới rồi cho xem tháng nào sẽ dùng mức đó. Khi nghỉ việc, ghi ngày kết thúc và giữ đường tra kỳ cũ.
- **Quyền và xử lý ngoại lệ.** Quyền hồ sơ, chấm công và bảng lương có phạm vi khác nhau. Ẩn phần tiền theo quyền. Khi tài khoản đã liên kết người khác, báo rõ cần xử lý liên kết trước khi mở Của tôi.
- **Ca nghiệm thu.** Đổi mức lương có hiệu lực tháng sau. Kỳ trước vẫn truy được mức cũ. Nhân viên đăng nhập qua liên kết chỉ thấy hồ sơ tự phục vụ của mình.
- [Trang hiện hành · /hr](<../../../src/app/(app)/hr/page.tsx>)

<a id="menu-6-2"></a>

#### 6.2 · Lịch & chấm công

- **Màn hình.** Quản lý chọn tháng và nhân viên. Ô ngày thể hiện ca dự kiến, giờ vào/ra, nghỉ, tăng ca và tín hiệu có đơn sửa. Tách quyền xem/xếp ca và quyền xem/ghi công trên cùng lịch.
- **Thao tác và kết quả.** Xếp từng ca hoặc sinh từ mẫu → công bố → ghi công/chấm máy hoặc nhập Excel → mở ngày để so thực tế và ca. Với đơn sửa, hiển thị Thiếu chấm công hoặc Sai ngày, giờ, lý do, ảnh và giờ đề nghị. Duyệt xong liên kết kết quả với bản ghi đã sửa.
- **Quyền và xử lý ngoại lệ.** Ca đã có công chặn đổi người/ngày. Xoá công sai kiểm kỳ còn mở và liên kết điều chỉnh. Ca qua nửa đêm xác định theo ngày bắt đầu. Quyền lịch không mặc nhiên xem lương.
- **Ca nghiệm thu.** Thử ca 22h–6h qua hai ngày và một đơn bổ sung giờ ra. Ô ngày bắt đầu hiển thị đủ hai mốc, đơn ghi rõ phần giờ giữ nguyên, báo cáo tháng chỉ tính một lần.
- [Trang hiện hành · /hr/timesheet](<../../../src/app/(app)/hr/timesheet/page.tsx>)

<a id="menu-6-3"></a>

#### 6.3 · Ngày nghỉ

- **Màn hình.** Trong Lịch & công chọn Nghỉ. Dòng nghỉ có nhân viên, ngày, loại nghỉ, ca liên quan và ảnh hưởng công. Người được xem bảng lương mới thấy tác động thành tiền.
- **Thao tác và kết quả.** Chọn nhân viên/ngày → xem ca và công đã ghi → ghi hoặc sửa nghỉ qua cùng bản ghi ngày → xem lại trong lịch và danh sách. Với nghỉ cả ngày, kiểm khoảng làm việc hoặc tăng ca trùng, kể cả qua đêm.
- **Quyền và xử lý ngoại lệ.** Dùng quyền chấm công để ghi. Ngày nghỉ của CSKH có thể kéo theo dòng phạt tính lương; truy về kết quả tính hoặc bản chốt, tránh ghi thêm một vi phạm cho cùng nguyên nhân.
- **Ca nghiệm thu.** Thử ghi nghỉ cả ngày ở ngày đã có công. Màn phải chỉ đúng ca xung đột để người dùng sửa dữ liệu gốc. Sau sửa, số ngày nghỉ ở trang cá nhân và quản lý khớp.
- [Trang hiện hành · /hr/leaves](<../../../src/app/(app)/hr/leaves/page.tsx>)

<a id="menu-6-4"></a>

#### 6.4 · Tăng ca

- **Màn hình.** Quản lý lọc nhân viên, nhóm và kỳ, xem khoảng tăng ca, ngày công nguồn, thời lượng và ca liên quan. Nếu đủ quyền lương, có lối tra cách quy đổi sang tiền.
- **Thao tác và kết quả.** Từ dòng tăng ca mở ngày công → kiểm giờ bắt đầu/kết thúc và giao ngày → sửa ở nguồn khi kỳ cho phép → quay về cùng nhân viên và tháng. Với buồng phòng, thể hiện mức lương hiệu lực, số ngày công chuẩn và số giờ chuẩn khi giải thích tiền tăng ca.
- **Quyền và xử lý ngoại lệ.** Quyền xem công đủ để thấy thời gian; dữ liệu lương theo quyền riêng. Phân biệt số liệu kỳ đang tính với bản đã chốt.
- **Ca nghiệm thu.** Một đoạn tăng ca qua 0h không xuất hiện như hai lần làm trọn vẹn. Tổng thời gian từ danh sách phải giải thích được số dùng trong bảng lương của người đó.
- [Trang hiện hành · /hr/overtime](<../../../src/app/(app)/hr/overtime/page.tsx>)

<a id="menu-6-5"></a>

#### 6.5 · Bảng lương

- **Màn hình.** Người lập lương chọn tháng, xem từng nhân viên, công chuẩn/thực tế, lương cơ bản, phụ cấp, tăng ca, thưởng, vi phạm, BHXH, ứng và kết quả. Mỗi dòng tiền mở được căn cứ có ngày hiệu lực.
- **Thao tác và kết quả.** Tính kỳ → chọn nhân viên có chênh → lần về ngày công hoặc khoản điều chỉnh → sửa tại nguồn khi kỳ mở → xem lại → chốt và lưu phiên bản. Mở lại kỳ là hành động riêng, cần nêu kết quả nào có thể đổi.
- **Quyền và xử lý ngoại lệ.** Chỉ người có quyền sửa bảng lương được chốt/mở. Số đã thực chi có lịch sử riêng; khi tính lại, so sánh với lương tại lần chi đầu. Phiếu cá nhân chỉ chứa dòng của chính nhân viên.
- **Ca nghiệm thu.** Chốt tháng rồi phát hiện thiếu công. Tra được bản chốt, nguồn sai, kết quả sau xử lý và chênh với lần trả đã ghi. Không tự ghi thêm một lần thực chi khi tính lại.
- [Trang hiện hành · /hr/payroll](<../../../src/app/(app)/hr/payroll/page.tsx>)

<a id="menu-6-6"></a>

#### 6.6 · Thực chi lương

- **Màn hình.** Kế toán lương xem từng người/tháng với số phải trả tại lần ghi đầu, đã trả, giữ lại, còn phải xử lý và tổng chưa trả. Mở rộng dòng để xem từng lần chi và ứng đã phân bổ.
- **Thao tác và kết quả.** Chọn nhân viên/kỳ → đối chiếu số phải trả → nhập số chi và số giữ lại → xác nhận → ghi lịch sử. Chi bổ sung mở lại đúng kỳ/người. Nếu gửi tin bị lỗi, gửi lại chứng từ của lần chi.
- **Quyền và xử lý ngoại lệ.** Quyền bảng lương điều khiển màn quản lý. Không đổi khoản ứng đã phân bổ làm sai thực chi cũ. Tại lúc ghi, phân biệt số còn xử lý bằng phải trả trừ giữ lại trừ đã trả với tổng chưa trả bằng phải trả trừ đã trả.
- **Ca nghiệm thu.** Phải trả 10 triệu, đã trả 7 triệu, giữ 2 triệu. Màn phải hiện còn xử lý 1 triệu và tổng chưa trả 3 triệu. Sau khi trả thêm, truy được từng lần ghi.
- [Trang hiện hành · /hr/payments](<../../../src/app/(app)/hr/payments/page.tsx>)

<a id="menu-6-7"></a>

#### 6.7 · Ứng lương

- **Màn hình.** Nhân sự theo dõi theo nhân viên và tháng: Chờ duyệt, Chờ chi, Đã chi, Bị từ chối, Đã rút. Hiện nguồn là nhân viên tự xin hay quản lý ghi trực tiếp, người quyết định, ngày thực chi và biên nhận.
- **Thao tác và kết quả.** Đơn tự xin → duyệt/từ chối ở Duyệt → nếu chờ chi mở cùng hộp chi tại đây hoặc Duyệt → ghi ngày và nguồn → theo dõi phân bổ vào lương. Nhập tay là nhánh riêng có ghi người tạo và trạng thái ban đầu.
- **Quyền và xử lý ngoại lệ.** Duyệt và chi dùng hai quyền. Kế toán chỉ có quyền chi truy đơn tối thiểu từ hàng chờ. Xoá/sửa khoản ứng phải kiểm phân bổ cũ. Quỹ thiếu tiền thì cả đơn và tồn quỹ giữ trạng thái trước lần chi.
- **Ca nghiệm thu.** Đơn 2 triệu đã duyệt, tiền mặt quỹ kế toán chỉ có 1 triệu. Lần chi báo thiếu, đơn còn Chờ chi; người duyệt thấy quyết định của mình trong Lịch sử.
- [Trang hiện hành · /hr/advances](<../../../src/app/(app)/hr/advances/page.tsx>)

<a id="menu-6-8"></a>

#### 6.8 · Vi phạm

- **Màn hình.** Quản lý lương xem nhân viên, ngày, quy chuẩn, số lượng, mức tiền đã áp dụng, ghi chú và kỳ chịu ảnh hưởng. Phân biệt vi phạm ghi tay và khoản giảm phát sinh từ công/nghỉ.
- **Thao tác và kết quả.** Chọn nhân viên → quy chuẩn hoặc số thực tế → xem mức và số lượng → ghi → kiểm dòng giảm trên bảng lương. Khi sửa, mở đúng khoản gốc với mức đã lưu và tra thay đổi.
- **Quyền và xử lý ngoại lệ.** Quyền sửa điều chỉnh lương riêng với quyền ghi công. Thay đổi quy chuẩn hôm nay không viết lại mức đã áp dụng vào chứng từ cũ. Kỳ đã chốt cần xử lý qua chính sách kỳ.
- **Ca nghiệm thu.** Quy chuẩn cũ 50 nghìn, ghi hai lần thành 100 nghìn. Đổi mức mới lên 60 nghìn; khoản đã ghi vẫn giải thích được bằng mức cũ và số lượng hai.
- [Trang hiện hành · /hr/violations](<../../../src/app/(app)/hr/violations/page.tsx>)

### Của tôi

<a id="menu-7-1"></a>

#### 7.1 · Lịch & chấm công của tôi

- **Màn hình.** Nhân viên mở lịch cá nhân, mặc định hôm nay, thấy ca dự kiến, trạng thái vào/ra, giờ đã ghi, chỉ dẫn vị trí và lịch tháng. Một ngày có lối mở đề nghị chỉnh đúng ca.
- **Thao tác và kết quả.** Vào ca → ghi thời gian và kết quả kiểm điểm chấm → ra ca. Quên chấm hoặc sai ngày giờ thì chọn loại lỗi, ngày/ca, giờ cần sửa, lý do và ảnh nếu có → lưu nháp/gửi → theo dõi Chờ duyệt/Đã duyệt/Từ chối.
- **Quyền và xử lý ngoại lệ.** Nhân viên gắn theo phiên. Nếu GPS chưa khả dụng, hiển thị điều kiện chưa đạt và cách thử lại theo quy tắc đang áp dụng. Khi thiếu liên kết hồ sơ, báo đầu mối xử lý.
- **Ca nghiệm thu.** Mở ca đêm sau 0h để ra ca phải tìm được lần vào của ca trước. Sau khi đơn sửa được duyệt, giờ thực tế và lịch sử đơn cùng phản ánh kết quả.
- [Trang hiện hành · /my-schedule](<../../../src/app/(app)/my-schedule/page.tsx>)

<a id="menu-7-2"></a>

#### 7.2 · Lương của tôi

- **Màn hình.** Nhân viên chọn kỳ, xem phiếu lương của mình, từng khoản cộng/trừ, tổng và trạng thái kỳ. Dùng nhãn riêng cho số tính theo kỳ, số đã thực chi và phần giữ lại nếu được cung cấp.
- **Thao tác và kết quả.** Chọn tháng → mở dòng tiền cần hiểu → xem nguồn cá nhân tương ứng, ví dụ ngày nghỉ hoặc khoản ứng → quay lại đúng dòng. Cho xem ảnh phiếu của bản đang mở và nhận biết phiên bản sau mở/chốt lại.
- **Quyền và xử lý ngoại lệ.** Máy chủ xác định nhân viên từ phiên. Đường dẫn có mã người khác không được dùng để đổi đối tượng. Không đưa tập bằng chứng công hay dữ liệu lương của người khác tới trình duyệt.
- **Ca nghiệm thu.** Hai nhân viên có mức khác nhau mở cùng link tháng. Mỗi người thấy đúng phiếu cá nhân; khi kỳ thay đổi và quay lại màn, có thể nhận biết trạng thái mới.
- [Trang hiện hành · /my-payroll](<../../../src/app/(app)/my-payroll/page.tsx>)

<a id="menu-7-3"></a>

#### 7.3 · Ngày nghỉ của tôi

- **Màn hình.** Từ Lịch & công cá nhân chọn Nghỉ, thấy ngày, loại nghỉ, ca liên quan và tác động trên phiếu cá nhân theo kỳ. Cho lọc tháng vừa xem.
- **Thao tác và kết quả.** Mở một ngày nghỉ → đối chiếu lịch và công của chính mình → nếu sai dữ liệu thì mở đường xử lý ngày công phù hợp. Đây là màn tra bản ghi nghỉ; gửi đơn sửa công là nghiệp vụ riêng có trạng thái.
- **Quyền và xử lý ngoại lệ.** Không cho tự sửa bản ghi nghỉ đã dùng để tính lương. Với CSKH, dòng giảm theo kỳ chốt phải hiện được nguồn để giải thích khi cách tính hiện tại đã thay đổi.
- **Ca nghiệm thu.** Nhân viên thấy nghỉ ngày 12 và khoản giảm trong lương. Từ ngày 12 mở được căn cứ tương ứng mà không tạo một dòng Vi phạm mới.
- [Trang hiện hành · /my-leaves](<../../../src/app/(app)/my-leaves/page.tsx>)

<a id="menu-7-4"></a>

#### 7.4 · Tăng ca của tôi

- **Màn hình.** Từ lịch cá nhân chọn Tăng ca. Một dòng có ngày, ca gốc, giờ bắt đầu/kết thúc và thời lượng. Đầu màn tổng hợp theo kỳ của người đang xem.
- **Thao tác và kết quả.** Chọn dòng → xem bản ghi công → so với giờ ca → đối chiếu khoản tăng ca trong phiếu lương cá nhân nếu có. Nếu giờ ghi sai thì đi theo luồng sửa ngày công.
- **Quyền và xử lý ngoại lệ.** Tính theo chính nhân viên đăng nhập. Giữ góc tra cứu hằng tháng; không tự sinh đơn xin tăng ca mới từ thao tác xem lịch sử. Nguồn công và nguồn tiền cần giữ cùng kỳ tham chiếu.
- **Ca nghiệm thu.** Có hai lần tăng ca khác ngày. Tổng tháng bằng các đoạn hợp lệ; từ tổng tiền trên phiếu truy lại được các ngày liên quan và mức hiệu lực.
- [Trang hiện hành · /my-overtime](<../../../src/app/(app)/my-overtime/page.tsx>)

<a id="menu-7-5"></a>

#### 7.5 · Ứng lương của tôi

- **Màn hình.** Nhân viên mở Ứng lương, xem lịch sử riêng, số xin, lý do, người xử lý tiếp, trạng thái và ngày chi. Đặt lối “Hoàn tiền chi hộ” cho trường hợp nhân viên đã bỏ tiền mua vật tư.
- **Thao tác và kết quả.** Gửi yêu cầu ứng → theo dõi Chờ duyệt → rút nếu còn đủ điều kiện. Nếu bị từ chối, đọc lý do; nếu duyệt, theo dõi Chờ chi → Đã chi → xem liên hệ với kỳ lương.
- **Quyền và xử lý ngoại lệ.** Chỉ người gửi thấy đơn của mình qua cổng cá nhân. Không cho tự chuyển Chờ chi sang Đã chi. Một đơn có hai lối mở ở đây và ở Đã gửi nhưng dùng chung mã.
- **Ca nghiệm thu.** Rút đơn khi chờ duyệt, người duyệt đang mở đơn phải thấy trạng thái mới trước khi quyết định. Không phát sinh bút toán chi hoặc khấu trừ từ thao tác rút.
- [Trang hiện hành · /my-advances](<../../../src/app/(app)/my-advances/page.tsx>)

<a id="menu-7-6"></a>

#### 7.6 · Vi phạm của tôi

- **Màn hình.** Từ Lương cá nhân mở Vi phạm, thấy ngày, quy chuẩn hoặc lý do, số lượng, mức áp dụng và số tiền của bản thân.
- **Thao tác và kết quả.** Chọn khoản → xem ghi chú và mức tại thời điểm ghi → mở phiếu lương cùng kỳ. Khi thắc mắc, hiển thị mã khoản để đối chiếu với người quản lý, đưa người dùng trở về đúng tháng sau khi xem.
- **Quyền và xử lý ngoại lệ.** Quyền cổng cá nhân chỉ để tra. Không cho thay mức hoặc truy danh sách điều chỉnh toàn công ty. Dòng giảm do nghỉ có lối về ngày nghỉ khi đó là nguồn tính thực tế.
- **Ca nghiệm thu.** Nhân viên có một vi phạm ghi tay và một khoản giảm do nghỉ. Phiếu phải giải thích được hai nguồn và không hiện hai bản sao của cùng một khoản.
- [Trang hiện hành · /my-violations](<../../../src/app/(app)/my-violations/page.tsx>)

### Quản trị

<a id="menu-8-1"></a>

#### 8.1 · Người dùng

- **Màn hình.** Quản trị tìm người dùng, xem trạng thái, hồ sơ nhân viên liên kết, vai trò, cơ sở và quyền cấp riêng. Thẻ quyền hiệu lực phải chỉ được nguồn cấp khi cùng quyền đến từ nhiều vai trò.
- **Thao tác và kết quả.** Tạo/sửa tài khoản → liên kết nhân viên nếu cần → gán phạm vi, vai trò, quyền riêng → xem quyền hiệu lực → Xem thử → vào đúng hồ sơ để Soi quyền. Đổi mật khẩu, khoá, gỡ Telegram và xoá là thao tác riêng, xác nhận theo tác động.
- **Quyền và xử lý ngoại lệ.** Quyền tra Người dùng không cấp quyền quản trị. Bật thử quyền chỉ trong phiên mô phỏng. Khi sửa vai trò sống, xem số người và thay đổi quyền trước lưu. Kiểm riêng người có cơ sở hạn chế và quyền được cấp ngoại lệ.
- **Ca nghiệm thu.** Gỡ vai trò A nhưng quyền duyệt vẫn đến từ B. Thẻ phải giải thích “Từ B”. Khoá tài khoản làm mất khả năng vào hệ thống, lịch sử chứng từ vẫn xác định được người đã ghi.
- [Trang hiện hành · /users](<../../../src/app/(app)/users/page.tsx>)

<a id="menu-8-2"></a>

#### 8.2 · Cài đặt

- **Màn hình.** Quản trị thấy mục lục chỉ rõ quy tắc dùng ở đâu: tính ngày lẻ/hạn hoá đơn, ngân hàng, phí, công tơ, tiện ích, loại tài sản, nhóm thu chi, ca/GPS/ngày lễ, quy chuẩn vi phạm, Telegram và người nhận tin.
- **Thao tác và kết quả.** Chọn quy tắc → mở đúng trình sửa tại phân hệ sở hữu → chọn phạm vi → xem ảnh hưởng → lưu và tra giá trị sau lưu. Với Telegram, chọn sự kiện, cơ sở, đích nhận, lịch hoặc gửi tay rồi xem kết quả gửi thử.
- **Quyền và xử lý ngoại lệ.** Xem danh sách phòng không tự cấp quyền sửa tiện ích hoặc giá áp dụng toàn công ty. Phân quyền duyệt quản lý ở Người dùng & quyền; cấu hình nhận tin chỉ điều khiển phân phối thông báo.
- **Ca nghiệm thu.** Bỏ một người khỏi danh sách nhận tin sửa công. Người đó vẫn duyệt được trên web nếu còn quyền nghiệp vụ. Đổi hạn hoá đơn phải nói rõ áp dụng cho hồ sơ nào và kiểm bằng một bản xem trước.
- [Trang hiện hành · /settings](<../../../src/app/(app)/settings/page.tsx>)

<a id="menu-8-3"></a>

#### 8.3 · Mẫu giấy tờ

- **Màn hình.** Người quản lý mẫu xem loại giấy tờ, tên, mặc định và bản xem trước. Tách mẫu hợp đồng/phụ lục/bàn giao và mẫu hoá đơn theo khả năng xuất của từng loại.
- **Thao tác và kết quả.** Tạo/chọn mẫu → soạn nội dung hoặc đính mẫu phù hợp → chèn trường → xem trước với dữ liệu hồ sơ → lưu → đặt mặc định khi cần. Từ hợp đồng/hoá đơn chỉ chọn mẫu, xem trước và xuất đúng định dạng hỗ trợ.
- **Quyền và xử lý ngoại lệ.** Chỉnh mẫu đòi quyền Mẫu giấy tờ. Xem trước bằng hồ sơ thật phải kiểm quyền hồ sơ và tệp. Trước phục hồi mặc định/xoá, nêu phạm vi ảnh hưởng và cách xử lý mẫu đang được chọn cụ thể.
- **Ca nghiệm thu.** Một hợp đồng có mẫu hoá đơn riêng. Đổi mặc định toàn hệ thống rồi xuất bản xem trước; màn phải nêu tên mẫu thực sự được chọn và nguồn của lựa chọn.
- [Trang hiện hành · /templates](<../../../src/app/(app)/templates/page.tsx>)

<a id="menu-8-4"></a>

#### 8.4 · Nhập dữ liệu

- **Màn hình.** Người nhập chọn một trong bảy đích: cơ sở/phòng, khách, hợp đồng, cọc, nợ, chỉ số hoặc tài sản. Màn hiển thị sheet, tên cột, trường bắt buộc, khoá nhận diện và số dòng.
- **Thao tác và kết quả.** Tải file mẫu hoặc chọn workbook → chọn sheet → so ghép cột → xem trước từng lỗi, tải CSV lỗi → xác nhận ghi → xem kết quả lần nhập. Nhập công bắt đầu từ Nhân sự với bộ kiểm ngày và nhân viên riêng.
- **Quyền và xử lý ngoại lệ.** Ngoài quyền nhập, kiểm dữ liệu gắn đúng phạm vi khi áp dụng thiết kế. Hiển thị lỗi theo số dòng, cột và giá trị cần sửa. Khi nhập lại phải phân biệt dòng đã ghi với dòng chưa ghi theo kết quả thực tế của lần trước.
- **Ca nghiệm thu.** Chọn nhầm sheet hoặc hai phòng trùng mã ở hai toà. Xem trước phải chỉ rõ sheet và trường cơ sở/phòng đang dùng để ghép. Chỉ bước xác nhận cuối mới được ghi.
- [Trang hiện hành · /import](<../../../src/app/(app)/import/page.tsx>)

<a id="menu-8-5"></a>

#### 8.5 · Nhật ký

- **Màn hình.** Người có quyền nhật ký lọc cơ sở, người thao tác, đối tượng, thời gian và mã truy vết đề xuất. Từng dòng cần thời điểm Việt Nam, người, hành động, bản ghi và nguồn mở.
- **Thao tác và kết quả.** Từ hồ sơ mở lịch sử đối tượng → chọn sự kiện → xem chuỗi cùng lần thao tác và mở chứng từ có quyền. Từ Quản trị tìm theo mã lỗi hoặc người/thời gian. Tách phần “đã ghi dữ liệu” với nhật ký gửi Telegram/tải tệp/thử lại.
- **Quyền và xử lý ngoại lệ.** Quyền Nhật ký và quyền dữ liệu nguồn xét riêng; che số tài khoản, giấy tờ và nội dung tệp. Lần bị rollback cần dấu vết kỹ thuật riêng để không bị hiểu là chứng từ đã phát sinh.
- **Ca nghiệm thu.** Kế toán thấy tiền đã trừ nhưng người nhận chưa có tin. Từ một mã thao tác chỉ ra phiếu đã ghi, quỹ đã cập nhật, lần gửi lỗi; thử gửi lại không sinh thêm dòng tiền.
- [Trang hiện hành · /audit](<../../../src/app/(app)/audit/page.tsx>)

## 5. Phân quyền và chuyển đổi dữ liệu

**Luồng quản trị:** chọn tài khoản → gán vai trò và quyền riêng → chọn phạm vi → đọc thẻ quyền hiệu lực → xem thử tài khoản → kiểm đúng thao tác/bản ghi → lưu. Khi sửa một vai trò, hiển thị những người sẽ đổi quyền. Chỉ quản trị viên quản lý tài khoản và vai trò; quyền Người dùng cho phép tra cứu theo phạm vi thiết kế.

| Khối | Thiết kế |
|---|---|
| Phạm vi | Chọn từng cơ sở hoặc Tất cả cơ sở. Ghi rõ tác động tới khoản Chung, cơ sở đã đóng và cơ sở mở sau. Phân biệt hồ sơ khách mất cơ sở với giao dịch chung hợp lệ. |
| Dữ liệu | Đề xuất 23 nhóm quyền sau khi gom mẫu. Bốn mức Không có, Chỉ xem, Sửa, Sửa & xoá. Chỉ hiện mức mà nghiệp vụ hỗ trợ. Người dùng tối đa Chỉ xem qua ma trận; quyền quản trị là công tắc riêng. Mỗi mức có mô tả, trường bị che và nguồn cấp. |
| Hành động | Tám quyền riêng: duyệt đề nghị chi, chi tiền, tài chính nội bộ, duyệt ứng lương, duyệt sửa công, giao việc, nhập Excel và xem nhật ký. Thành viên vẫn thấy việc liên quan hoặc dữ liệu cá nhân theo quan hệ bản ghi. |

**Điểm chỉnh khi hợp nhất.** Bản phân quyền dự kiến 21 trang. Danh sách hiện hành có 24 quyền xem theo trang; bỏ Danh mục còn 23. Đề án chọn bảo toàn cả 23 phạm vi bên dưới, gồm 20 nhóm nghiệp vụ và 3 nhóm quản trị. Số nhóm quyền độc lập với tám nhóm điều hướng. Nếu gộp tiếp quyền, cần chỉ ra hai tập quyền tương đương và so kết quả trên tài khoản thực. [Danh mục quyền hiện hành](../../../src/domain/access.ts)

| Phân hệ | Nhóm có quyền dữ liệu riêng |
|---|---|
| Phòng | Cơ sở, Phòng |
| Khách & lưu trú | Khách hàng dùng chung (quyền hồ sơ), Hợp đồng, Chỉ số, Hoá đơn, Giao dịch khách dài hạn |
| Vận hành | Tài sản, Mua hàng, Sự cố, Liên hệ, Bảo trì |
| Ngắn hạn và quỹ | Lượt ở ngắn hạn, Dọn phòng, Quỹ tiền mặt vận hành |
| Nhân sự | Hồ sơ nhân viên, Lịch làm việc, Chấm công, Bảng lương |
| Tài chính | Đề nghị chi. Quyền Chi tiền điều khiển Quỹ kế toán. |
| Quản trị | Người dùng, Mẫu giấy tờ, Cài đặt |

Quyền `tenants` là điểm tương thích cho quản lý hồ sơ chung. Quyền `short_term_guests` tiếp tục quản lý lượt ở và cấp bộ chọn khách giới hạn trong nghiệp vụ. Chuyển quyền bằng đối chiếu thao tác thực tế ở từng cơ sở; bao phủ cả nhân viên chỉ làm ngắn hạn.

### Thứ tự chuyển quyền

1. Chụp quyền hiệu lực hiện tại theo người, cơ sở, bản ghi và hành động. Xác minh tài khoản quản trị cũ. Lưu bản đối chiếu để phục hồi nếu có sai lệch.
2. Bổ sung liên kết nhiều vai trò và cờ tất cả cơ sở. Khi chưa xác định người nào được quản lý cả cơ sở tương lai, giữ danh sách cơ sở đã gán. So riêng cơ sở ngừng hoạt động và khoản Chung, kể cả trường hợp hệ thống chưa có cơ sở hoạt động.
3. Chuyển quyền quản lý người dùng thường sang quyền tra cứu nếu phù hợp mô hình cũ. Chỉ loại quyền chi tay khi không còn nơi dùng. Gộp mẫu vào tài sản trên menu trước; tài khoản chỉ có quyền mẫu giữ phạm vi tương thích đến khi đối chiếu xong. Người mua hàng vẫn chọn/tạo nhanh mẫu theo quyền hiện có.
4. Đối với từng loại đơn sửa công và ứng lương, danh sách người duyệt cũ có tên thì chuyển đúng người và kiểm quyền hiệu lực trước/sau. Khi danh sách trống, đối chiếu người có quyền chấm công hoặc duyệt chi tương ứng. Cài đặt Telegram sau chuyển chỉ chọn người nhận trong tập đủ quyền. Người thường không tự duyệt đơn sửa công/ứng của mình; quản trị có ngoại lệ theo thiết kế. Quyết định thực tế vẫn ghi rõ người xử lý.
5. Chỉ gắn vai trò sống khi tập quyền đang có bao phủ vai trò. Quyền bổ sung được lưu riêng. Người từng bị rút bớt quyền giữ nguyên quyền lẻ. Hồ sơ quản trị hiển thị quyền từ từng vai trò và quyền cấp riêng.
6. So sánh quyền, kiểm đăng nhập và Xem thử ở cả web, Telegram và các link cũ. Chỉ thu hồi cấu trúc cũ sau khi có phương án phục hồi đã kiểm tra. Migration 0109 là số dự kiến trong kế hoạch nguồn; khi triển khai cần đối chiếu thứ tự thật.

**Quy tắc cho bản ghi thiếu cơ sở.** Khoản chung ở quỹ vận hành và mua hàng yêu cầu đúng quyền hành động cùng phạm vi tất cả cơ sở. Hồ sơ khách mất cơ sở chỉ quản trị được xét xoá sau khi kiểm hết các tham chiếu ở cả hai luồng. Tất cả cơ sở không đồng nghĩa với quyền sửa cấu hình toàn hệ thống. Trong chế độ chỉ xem, ẩn tác vụ ngoài quyền. Khi một tác vụ hợp quyền bị chặn bởi trạng thái, hiển thị lý do có thể bấm đọc trên điện thoại.

## 6. Từ phản ánh của nhân viên tới nguyên nhân lỗi

Tận dụng nhật ký bản ghi, Xem thử quyền, giao dịch cơ sở dữ liệu và module đang sở hữu nghiệp vụ. Bổ sung cùng một mã thao tác cho các sự kiện phát sinh từ một lần xác nhận. Trên màn nhân viên chỉ hiện lý do có thể xử lý, đối tượng và mã tra cứu khi cần hỗ trợ. Trong Nhật ký, quản trị được xem nguồn gọi, loại thao tác, mã bản ghi, trạng thái trước/sau và kết quả theo phạm vi. Che tài khoản ngân hàng, số giấy tờ và nội dung tệp. Nhật ký của giao dịch đã ghi thành công nằm cùng giao dịch. Lỗi bị rollback cần dấu vết chẩn đoán riêng, phân biệt với chứng từ đã ghi.

| Câu hỏi thực tế | Đường tra đề nghị | Nơi chịu trách nhiệm |
|---|---|---|
| “Sao thấy phòng mà không thấy nút Thêm khách?” | Xem thử đúng tài khoản → đúng phòng → Soi quyền tại thao tác. Hiện nguồn quyền, cơ sở, quan hệ bản ghi và điều kiện bị chặn. “Bật thử” chỉ tác động phiên mô phỏng. | Users/platform và nghiệp vụ tạo khách dùng cùng quyết định ở trang và lúc lưu. |
| “Khách đã chuyển phòng, vì sao còn nợ?” | Hợp đồng cũ → hoá đơn thanh lý → khoản kết chuyển → hợp đồng mới/hoá đơn đầu → biến động ví, theo thứ tự và ngày hiệu lực. | Leasing sở hữu giao dịch. Cashbook đọc biến động tiền thật. |
| “Khách đã trả mà phòng vẫn có lịch dọn?” | Lượt ở → ngày hiệu lực trả → danh sách buổi theo nguồn, trạng thái và ngày. Mỗi buổi hiện lý do giữ hoặc huỷ. | Short-term sở hữu lượt ở và lịch dọn. |
| “Phiếu đã chi, sao xem sổ không thấy?” | Phiếu → dòng nguồn → phương thức → quỹ chịu tiền → chứng từ. Tách chuyển khoản, tiền mặt, nhân viên đã chi hộ và phiếu chỉ có tổng. Hiện liên kết theo quyền. | Payments điều phối, module sở hữu ghi sổ. Khoản lỗi làm cả đợt không ghi. |
| “Lương tính lại khác số đã trả?” | Kỳ lương → phiên bản/chốt → lần thực chi → ứng đã phân bổ → chênh lệch. | HR payroll giữ lịch sử, màn cá nhân chỉ đọc phần của chính nhân viên. |

Với lỗi gửi Telegram hoặc tải ảnh sau khi ghi thành công, cho tra riêng tình trạng thông báo/tệp và thử lại đúng bước lỗi. Khi người dùng gửi lại vì mạng gián đoạn, cần nhận diện lần thao tác đã hoàn tất trước khi ghi thêm tiền hoặc tạo chứng từ. Với lỗi xuất mẫu, tra loại chứng từ, bộ dựng, đăng ký module và bước xuất tệp. Đây là các điểm chẩn đoán đề xuất, chưa phải chức năng đã triển khai.

## 7. Kế hoạch hợp nhất và tiêu chí nghiệm thu

Các gói dưới đây hợp nhất đủ 12 đầu việc phân quyền với lộ trình đổi menu. Thứ tự ưu tiên là đo hiện trạng → sửa đường nghiệp vụ và quyền → thí điểm điều hướng → đối soát quỹ. Giữ một cổng kiểm quyền dùng chung cho màn hình, thao tác máy chủ và bot.

| Gói | Bàn giao đề xuất | Phép kiểm trước khi chuyển tiếp |
|---|---|---|
| 1 · Danh mục quyền | Một danh mục sinh mã, nhãn, bậc tối đa và chính sách bản ghi thiếu cơ sở. | Đủ 23 nhóm đích, 8 hành động, quyền đặc biệt và quy tắc che dữ liệu. |
| 2 · Dữ liệu quyền | Liên kết user_roles, cờ all_facilities, quyền riêng. Chuyển dữ liệu trước khi dỡ cột cũ. | Đối chiếu quản trị cũ, khớp vai trò, quyền cộng thêm, vai trò bị rút quyền, cơ sở đóng/mở, người duyệt cũ và ngoại lệ Danh mục. |
| 3 · Phiên và mô phỏng | Nạp hợp vai trò và nguồn cấp theo phiên, dùng chung kết quả đọc tài khoản thật trong một yêu cầu. | Xem thử đổi được phạm vi, thoát về quản trị thật, không ghi thật hoặc gửi bot. |
| 4 · Người dùng và vai trò | Tạo/sửa đa vai trò, quyền riêng, số thành viên và tác động khi thay đổi. | Chỉ quản trị chỉnh được. Dữ liệu và đường vào cũ đọc được trong chuyển tiếp. |
| 5 · Duyệt và thông báo | Tách quyền duyệt sửa công, duyệt ứng khỏi danh sách nhận Telegram. | Web và bot cho cùng quyết định trên người gửi, người duyệt, quản trị và phiên bản đơn. |
| 6 · Phạm vi bản ghi | Áp chính sách Chung hoặc chỉ quản trị theo loại dữ liệu; ẩn Thêm/Sửa/Xoá ngoài quyền. | Người chỉ có một toà không sửa khoản Chung. Hai danh sách khách và các quỹ xử lý đúng bản ghi thiếu cơ sở. |
| 7 · Chi ứng và sổ khách | Hộp chi ngay tại Duyệt. Người có quyền chi hoặc bảng lương được xử lý đúng đơn chờ chi. Tầng Duyệt điều phối lương và quỹ trong cùng giao dịch. | Chọn chuyển khoản, tiền mặt quỹ kế toán hoặc tiền mặt ngoài quỹ kế toán. Lưu nguồn, ngày và biên nhận; thiếu quỹ thì cả trạng thái đơn và số dư giữ giá trị cũ. Người chỉ duyệt thấy đơn ở Lịch sử. |
| 8 · Đề nghị chi và mua hàng | Một phương thức mặc định, đọc được hai trường cũ, tổng Đã chi và lọc phương thức, phiếu chỉ có tổng, hướng dẫn nguồn chi và hoàn phân bổ. | Kiểm phiếu nhiều loại dòng, phiếu tổng cũ, tiền mặt, chuyển khoản và khoản đã đảo. Tổng khớp tập dòng đang lọc theo quyền. |
| 9 · Danh mục sản phẩm | Link cũ mở tab mẫu trong Tài sản & kho. | Thử người chỉ có quyền mẫu, chỉ mua hàng, quản lý tài sản. Mẫu đang dùng được bảo vệ khi xoá. |
| 10 · Hướng dẫn tại chỗ | Dải chỉ xem và lý do nghiệp vụ trên nút khoá. | Kiểm thao tác thật trên điện thoại, mở thẳng trang, danh sách và popup. |
| 11 · Soi quyền | Ma trận ba khối, thẻ quyền hiệu lực, quy tắc chặn xếp trước, Bật thử trong phiên mô phỏng. | Giới hạn đề nghị 20 phiên, hết hạn sau 10 phút. Không thu trace ngoài mô phỏng. Khi chạy nhiều instance phải hiện rõ lần đánh giá đang tra, không diễn giải thiếu trace thành được phép. |
| 12 · Kiểm định | Đồng bộ tài liệu, ca kiểm thử phân quyền, phiếu chỉ tổng, ứng lương, menu cũ/mới và xem thử. | Kiểm chức năng, import giữa module, migration thử, E2E desktop/điện thoại và khả năng phục hồi trước phát hành. |

### Thử nghiệm nghiệp vụ và mở rộng

| Đợt | Bàn giao | Điều kiện qua đợt |
|---|---|---|
| A · Chốt hiện trạng | Chụp ma trận quyền hiệu lực, liên kết cũ, mục ghim, giao dịch điển hình. Cho lễ tân, buồng phòng, kế toán và quản lý làm cùng các kịch bản dưới đây. | Có số nền về lượt chuyển màn, lần nhập lại phòng/kỳ, lỗi chọn quỹ, thời gian tìm nguyên nhân. Đánh dấu trường hợp cần xác minh thực tế. |
| B · Dọn chỗ lặp tại nguồn | Sửa nút Thêm, nối luồng chi ứng, chuẩn hoá nhãn tiền, phương thức chi, vị trí mẫu, lọc Đã chi. Kiểm tra nơi gọi và báo cáo trước khi bỏ chức năng chi tay cũ. | Mỗi hành động mở đúng hồ sơ, một lần xác nhận sinh đúng chứng từ. Giữ khả năng đọc phiếu chỉ có tổng, phiếu cũ và phương thức hỗn hợp. |
| C · Quyền và điều hướng | Đưa ma trận, Soi quyền và nhật ký thao tác vào dùng thử. Bật menu mới theo nhóm thí điểm. Chuyển Của tôi và Nhân sự trước, tiếp theo là hành trình phòng và khách. | Đường dẫn cũ, liên kết bot, F5, mở thẳng, đóng popup, ghim và ẩn vẫn đến đúng đích. So quyền trước/sau trên cả màn, thao tác và bản ghi. Gặp sai lệch thì quay về menu cũ, giữ dữ liệu và quyền hiệu lực đã đối chiếu. |
| D · Đối soát quỹ | Chỉ xem xét sổ quỹ thống nhất sau khi tách rõ tài khoản quỹ, phương thức, chủ chứng từ, tiền giữ hộ và chuyển nội bộ. Chạy báo cáo đọc song song. | Tổng đầu kỳ + biến động = cuối kỳ theo từng quỹ. Đối soát từng chứng từ, tiền trong hộp, hoàn tiền, chi hộ, giao dịch đảo và chuyển nội bộ trước khi đổi nơi ghi. |

**Kịch bản nghiệm thu đề nghị.** (1) Lễ tân lập hợp đồng từ phòng rồi thu hoá đơn đầu, chỉ chọn phòng một lần. (2) Chuyển phòng dài hạn gặp hoá đơn nháp, từ lý do chặn đến đúng hoá đơn trong một lần mở. (3) Đổi phòng rồi trả phòng ngắn hạn có cả buổi dọn tự động và thủ công, giải thích được từng buổi còn lại. (4) Kế toán chỉ có quyền chi hoàn tất đơn ứng từ hàng chờ và lần ra chứng từ quỹ. (5) Nhân viên chi hộ mua hàng gửi yêu cầu hoàn, khoản mua xuất hiện đúng một lần khi đối soát. (6) Người chỉ quản lý mẫu mở được link cũ, vẫn không có quyền sửa tài sản. (7) Người hỗ trợ nhận mã tra cứu và chỉ ra bước lỗi hoặc quyền thiếu mà không cần truy vấn trực tiếp cơ sở dữ liệu.
**Đề nghị duyệt.** Chọn cấu trúc menu, các quyết định giữ/gộp/bỏ và luồng xử lý ở mục 1–5 làm chuẩn thiết kế. Trước triển khai, lấy dữ liệu vận hành để chốt ba ngoại lệ: phiếu chi hỗn hợp, tiêu chí phòng trống khi hai luồng lưu trú giao nhau và quyền đối với cơ sở tương lai. Tách quyết định hợp nhất sổ quỹ sau đối soát độc lập từng quỹ.

## Phụ lục · Đầu mối tra mã và nguồn đối chiếu

Các mục sau liệt kê tên xuất của hàm bất đồng bộ trong tệp khai báo server action, kể cả truy vấn phụ trợ, thao tác tương thích và thao tác chỉ còn trong mã. Số hàm không tương ứng với số nút. Danh mục này bổ trợ phần đánh giá chức năng đọc, giao diện và xử lý nền ở trên.

Đối chiếu được **345 hàm trong 47 tệp**.

- [app/login/actions.ts](../../../src/app/login/actions.ts) — `login`, `logout`.
- [modules/assets/server/assets/actions.ts](../../../src/modules/assets/server/assets/actions.ts) — `createAssetAction`, `createExistingAssetsAction`, `updateAssetAction`, `moveAssetsAction`, `setAssetStatusAction`, `deleteAssetAction`, `replaceAssetAction`.
- [modules/assets/server/categories/actions.ts](../../../src/modules/assets/server/categories/actions.ts) — `createAssetCategoryAction`, `quickCreateAssetCategoryAction`, `updateAssetCategoryAction`, `deleteAssetCategoryAction`.
- [modules/assets/server/models/actions.ts](../../../src/modules/assets/server/models/actions.ts) — `createAssetModelAction`, `updateAssetModelAction`, `deleteAssetModelAction`.
- [modules/assets/server/stock/actions.ts](../../../src/modules/assets/server/stock/actions.ts) — `createStockAction`, `stockMoveAction`, `updateStockAction`, `deleteStockAction`.
- [modules/cashbook/server/cashbook/actions.ts](../../../src/modules/cashbook/server/cashbook/actions.ts) — `addExpenseAction`, `updateExpenseAction`, `deleteExpenseAction`, `deletePaymentAction`, `updatePaymentAction`.
- [modules/cashbook/server/finance-cash/actions.ts](../../../src/modules/cashbook/server/finance-cash/actions.ts) — `addFinanceCashEntryAction`, `deleteFinanceCashEntryAction`.
- [modules/contacts/server/contacts/actions.ts](../../../src/modules/contacts/server/contacts/actions.ts) — `createContactAction`, `updateContactAction`, `archiveContactAction`, `deleteContactAction`, `listContactHistoryAction`.
- [modules/documents/server/invoice-templates/actions.ts](../../../src/modules/documents/server/invoice-templates/actions.ts) — `previewInvoiceTemplateAction`, `saveInvoiceTemplateAction`, `setDefaultInvoiceTemplateAction`, `deleteInvoiceTemplateAction`, `previewInvoiceTemplateHtmlAction`, `previewInvoiceTemplateByIdAction`, `restoreDefaultInvoiceTemplatesAction`, `getInvoiceTemplatePreviewAction`.
- [modules/documents/server/templates/actions.ts](../../../src/modules/documents/server/templates/actions.ts) — `createTemplateAction`, `updateTemplateAction`, `attachTemplateFileAction`, `setDefaultTemplateAction`, `removeTemplateAction`, `restoreDefaultTemplatesAction`, `exportDocumentAction`, `previewTemplateAction`, `previewTemplateByIdAction`, `previewDocumentAction`, `getTemplatePreviewAction`.
- [modules/facilities/server/amenities/actions.ts](../../../src/modules/facilities/server/amenities/actions.ts) — `createAmenityAction`, `updateAmenityAction`.
- [modules/facilities/server/facilities/actions.ts](../../../src/modules/facilities/server/facilities/actions.ts) — `createFacilityAction`, `updateFacilityAction`, `setFacilityActiveAction`, `deleteFacilityAction`.
- [modules/facilities/server/fees/actions.ts](../../../src/modules/facilities/server/fees/actions.ts) — `createFeeUnitAction`, `updateFeeUnitAction`, `deleteFeeUnitAction`, `createFeeTypeAction`, `updateFeeTypeAction`, `archiveFeeTypeAction`, `deleteFeeTypeAction`, `restoreFeeTypeAction`, `setFeeTypePriceAction`, `removeFeeTypePriceAction`, `setFeeDefaultAction`, `saveFeeFacilitiesAction`, `updateFeeTypesBulkAction`, `archiveFeeTypesBulkAction`, `deleteFeeTypesBulkAction`.
- [modules/facilities/server/rooms/actions.ts](../../../src/modules/facilities/server/rooms/actions.ts) — `createRoomAction`, `updateRoomAction`, `setRoomActiveAction`, `createRoomsBulkAction`, `deleteRoomAction`, `updateRoomsBulkAction`, `setRoomsActiveBulkAction`, `deleteRoomsBulkAction`.
- [modules/hr/server/employees/actions.ts](../../../src/modules/hr/server/employees/actions.ts) — `saveEmployeeAction`, `getEmployeeAction`, `listEmployeeAccountsAction`, `deleteEmployeeAction`.
- [modules/hr-attendance/server/attendance/actions.ts](../../../src/modules/hr-attendance/server/attendance/actions.ts) — `saveMonthlyTimesheetAction`, `saveTermsAction`, `saveHolidayAction`, `saveAttendanceAction`, `deleteAttendanceAction`, `generateShiftsAction`, `deleteHolidayAction`, `deleteTermsAction`, `attendanceImportTemplateAction`, `previewAttendanceImportAction`, `runAttendanceImportAction`.
- [modules/hr-attendance/server/checkin/actions.ts](../../../src/modules/hr-attendance/server/checkin/actions.ts) — `clockInAction`, `clockOutAction`, `saveCheckinSettingsAction`, `saveCheckinLocationsAction`.
- [modules/hr-attendance/server/corrections/actions.ts](../../../src/modules/hr-attendance/server/corrections/actions.ts) — `getCorrectionDayAction`, `createCorrectionAction`, `submitCorrectionAction`, `cancelCorrectionAction`, `approveCorrectionAction`, `rejectCorrectionAction`, `saveCorrectionNoticeAction`, `saveCorrectionApproversAction`.
- [modules/hr-payroll/server/adjustments/actions.ts](../../../src/modules/hr-payroll/server/adjustments/actions.ts) — `saveViolationRuleAction`, `recordViolationAction`, `recordAllowanceAction`, `recordSalaryAdvanceAction`, `updateSalaryAdvanceAction`, `updateViolationAction`, `updateAllowanceAction`, `recordBonusAction`, `updateBonusAction`, `deleteAdjustmentAction`, `deleteSalaryAdvanceAction`, `deleteViolationRuleAction`, `setSalaryAdvanceStatusAction`, `requestSalaryAdvanceAction`, `cancelSalaryAdvanceRequestAction`, `approveSalaryAdvanceAction`, `rejectSalaryAdvanceAction`, `saveAdvanceApproversAction`.
- [modules/hr-payroll/server/payroll/actions.ts](../../../src/modules/hr-payroll/server/payroll/actions.ts) — `finalizePayrollAction`, `reopenPayrollAction`, `saveDisbursementAction`, `notifyPayrollDisbursementAction`, `notifySalaryAdvancePaidAction`.
- [modules/hr-schedule/server/schedule/actions.ts](../../../src/modules/hr-schedule/server/schedule/actions.ts) — `attendanceMonthShiftsAction`, `moveShiftAction`, `saveShiftAction`, `deleteShiftAction`, `notifySchedulePublishedAction`.
- [modules/hr-schedule/server/templates/actions.ts](../../../src/modules/hr-schedule/server/templates/actions.ts) — `saveShiftTemplateAction`.
- [modules/import/server/import/actions.ts](../../../src/modules/import/server/import/actions.ts) — `parseWorkbookAction`, `previewImportAction`, `runImportAction`, `sampleWorkbookAction`.
- [modules/leasing/server/addenda/actions.ts](../../../src/modules/leasing/server/addenda/actions.ts) — `previewAddendumAction`, `createOccupantChangeAction`, `createExtensionAction`, `createTransferAction`, `createAssignmentAction`, `createRoomChangeAction`, `roomChangeBlockerAction`, `roomChangeMetersAction`, `cancelRoomChangeAction`, `createTerminationAction`, `setAddendumSignStatusAction`, `exportAddendumAction`.
- [modules/leasing/server/charges/actions.ts](../../../src/modules/leasing/server/charges/actions.ts) — `addOneOffAction`, `removeOneOffAction`, `addDepositEntryAction`, `markDepositDoneAction`, `updateDepositEntryAction`, `deleteDepositEntryAction`.
- [modules/leasing/server/contracts/actions.ts](../../../src/modules/leasing/server/contracts/actions.ts) — `createDepositContractAction`, `cancelDepositContractAction`, `refreshContractDocumentsAction`, `createLeaseAction`, `convertDepositToLeaseAction`, `setSignStatusAction`, `exportContractAction`, `updateLeaseAction`, `updateLeaseOccupantsAction`, `updateLeaseAssetsAction`, `updateDepositContractAction`, `deleteContractAction`, `retryContractFileCleanupAction`, `quickContractDataAction`, `previewContractRestoreAction`, `restoreContractAction`, `retryRestoredFileCleanupAction`.
- [modules/leasing/server/handovers/actions.ts](../../../src/modules/leasing/server/handovers/actions.ts) — `startHandoverAction`, `saveHandoverAction`, `completeHandoverAction`, `exportHandoverAction`, `deleteHandoverAction`.
- [modules/leasing/server/incidents/actions.ts](../../../src/modules/leasing/server/incidents/actions.ts) — `createIncidentAction`, `updateIncidentAction`, `setIncidentStatusAction`, `setIncidentPlaceDoneAction`, `setIncidentLinksAction`, `getIncidentPeekAction`, `listIncidentCommentsAction`, `addIncidentCommentAction`, `updateIncidentCommentAction`, `listIncidentMentionableAction`, `listIncidentRefOptionsAction`, `deleteIncidentCommentAction`, `deleteIncidentAction`, `getIncidentEditOptionsAction`, `suggestIncidentHandlersAction`, `getIncidentHandlerOptionsAction`, `acceptIncidentAction`.
- [modules/leasing/server/invoices/actions.ts](../../../src/modules/leasing/server/invoices/actions.ts) — `previewBatchAction`, `createDraftsAction`, `updateLinesAction`, `setPeriodAction`, `approveInvoiceAction`, `deleteInvoiceAction`, `createInvoiceFromEditorAction`, `updateInvoiceOpeningReadingAction`, `addPaymentAction`, `previewPaymentRemovalAction`, `removePaymentAction`, `exportReceiptAction`, `saveInvoiceFeeQuantitiesAction`, `listInvoiceableLeasesAction`, `previewLeaseAction`, `createDraftForLeaseAction`, `updateInvoiceMeterReadingAction`, `unapproveInvoiceAction`, `setInvoiceNoteAction`, `setInvoiceDueDateAction`, `recordLeasePaymentAction`, `leaseWalletBalanceAction`, `leaseDebtAction`, `setLineTimeAction`, `savePreviewMeterReadingAction`, `savePreviewOpeningReadingAction`, `selectInvoiceTemplateAction`, `selectLeaseInvoiceTemplateAction`.
- [modules/maintenance/server/jobs/actions.ts](../../../src/modules/maintenance/server/jobs/actions.ts) — `createJobAction`, `updateJobAction`, `setJobActiveAction`, `deleteJobAction`, `logJobDoneAction`, `deleteLogAction`, `getJobDetailAction`.
- [modules/meters/server/meter-types/actions.ts](../../../src/modules/meters/server/meter-types/actions.ts) — `createMeterTypeAction`, `updateMeterTypeAction`, `deleteMeterTypeAction`.
- [modules/meters/server/meters/actions.ts](../../../src/modules/meters/server/meters/actions.ts) — `saveReadingsAction`, `saveOpeningsAction`, `replaceMeterAction`, `suggestFinalReadingAction`, `addRoomMeterAction`, `updateMeterReadingAction`, `deleteMeterReadingAction`, `deleteMeterReadingsAction`, `loadReadingSheetAction`.
- [modules/payments/server/requests/actions.ts](../../../src/modules/payments/server/requests/actions.ts) — `createPaymentRequestAction`, `updatePaymentRequestAction`, `announcePaymentRequestAction`, `approvePaymentRequestAction`, `returnPaymentRequestAction`, `adjustPaymentLineAction`, `payPaymentRequestAction`, `resendPaymentRequestAction`, `deletePaymentRequestAction`, `getCashBalanceAction`, `getPaidCashAction`, `getPaymentFormDataAction`, `getPaymentLineDetailsAction`, `changePaidRequestMethodToTransferAction`, `reopenPaidRequestAction`.
- [modules/payments/server/settings/actions.ts](../../../src/modules/payments/server/settings/actions.ts) — `saveApprovalSettingsAction`.
- [modules/platform/server/audit-actions.ts](../../../src/modules/platform/server/audit-actions.ts) — `listRecordAuditHistoryAction`.
- [modules/platform/server/files/actions.ts](../../../src/modules/platform/server/files/actions.ts) — `requestUploadAction`, `confirmUploadAction`, `deleteFileAction`.
- [modules/platform/server/settings/actions.ts](../../../src/modules/platform/server/settings/actions.ts) — `updateSettingsAction`.
- [modules/platform/server/telegram/actions.ts](../../../src/modules/platform/server/telegram/actions.ts) — `saveTelegramGroupAction`, `deleteTelegramGroupAction`, `testTelegramGroupAction`, `saveTelegramRuleAction`, `toggleTelegramRuleAction`, `deleteTelegramRuleAction`, `listTelegramShareDestinationsAction`, `shareRecordToTelegramAction`, `saveTelegramShareSettingsAction`.
- [modules/purchasing/server/purchases/actions.ts](../../../src/modules/purchasing/server/purchases/actions.ts) — `createPurchaseAction`, `setPurchaseContactsAction`, `spendOnPurchaseAction`, `listPurchaseAdvancersAction`, `recordPurchasePaymentAction`, `updatePurchaseSpendAction`, `deletePurchaseSpendAction`, `receivePurchaseAction`, `revertPurchaseReceiveAction`, `unallocatePurchaseAssetsAction`, `allocatePurchaseAssetsAction`, `deletePurchaseAction`, `getPurchaseDetailAction`, `getPurchaseForAssetAction`, `updatePurchaseAction`.
- [modules/short-term/server/cash-fund/actions.ts](../../../src/modules/short-term/server/cash-fund/actions.ts) — `createCashCategoryAction`, `updateCashCategoryAction`, `createCashTransactionAction`, `updateCashTransactionAction`, `reimburseStaffAdvancesAction`, `reimburseStaffAdvanceAction`, `undoReimburseStaffAdvanceAction`, `deleteCashTransactionAction`, `collectBoxCashAction`, `returnCashChangeAction`, `undoReturnCashChangeAction`, `createGuestCreditAction`, `applyGuestCreditAction`, `deleteGuestCreditUsageAction`, `deleteGuestCreditAction`, `updateGuestCreditAction`, `reportCashFundShiftAction`.
- [modules/short-term/server/housekeeping/actions.ts](../../../src/modules/short-term/server/housekeeping/actions.ts) — `createManualHousekeepingTaskAction`, `moveHousekeepingTaskAction`, `updateHousekeepingTaskAction`, `deleteHousekeepingTaskAction`, `generateAutoHousekeepingTasksAction`, `createHousekeepingScheduleAction`, `addHousekeepingScheduleDatesAction`, `removeHousekeepingScheduleAction`.
- [modules/short-term/server/stays/actions.ts](../../../src/modules/short-term/server/stays/actions.ts) — `createShortTermStayAction`, `updateShortTermStayDatesAction`, `changeShortTermStayRoomAction`, `checkoutShortTermStayAction`, `cancelShortTermStayAction`, `updateShortTermStayContactAction`, `upsertShortTermGuestAction`, `removeShortTermGuestAction`, `deleteShortTermStayAction`.
- [modules/tasks/server/tasks/actions.ts](../../../src/modules/tasks/server/tasks/actions.ts) — `createTaskAction`, `updateTaskAction`, `setTaskStatusAction`, `deleteTaskAction`, `listTaskCommentsAction`, `listTaskMentionableAction`, `addTaskCommentAction`.
- [modules/tenants/server/tenants/actions.ts](../../../src/modules/tenants/server/tenants/actions.ts) — `createTenantAction`, `updateTenantAction`, `deleteTenantAction`, `deleteTenantsAction`.
- [modules/users/server/roles/actions.ts](../../../src/modules/users/server/roles/actions.ts) — `createRoleAction`, `updateRoleAction`, `deleteRoleAction`.
- [modules/users/server/sandbox/actions.ts](../../../src/modules/users/server/sandbox/actions.ts) — `startSandbox`, `exitSandbox`.
- [modules/users/server/users/actions.ts](../../../src/modules/users/server/users/actions.ts) — `createUser`, `updateUser`, `setUserActive`, `setUserPassword`, `deleteUser`, `unlinkUserTelegram`.

**Các cửa vào HTTP đã đối chiếu**

- [api/auth/telegram](../../../src/app/api/auth/telegram/route.ts)
- [api/documents/preview](../../../src/app/api/documents/preview/route.ts)
- [api/files/[id]](../../../src/app/api/files/[id]/route.ts)
- [api/sandbox/sink](../../../src/app/api/sandbox/sink/route.ts)
- [api/schedules/telegram-notifications](../../../src/app/api/schedules/telegram-notifications/route.ts)
- [api/telegram/notifications/run](../../../src/app/api/telegram/notifications/run/route.ts)
- [api/telegram/scheduled-run](../../../src/app/api/telegram/scheduled-run/route.ts)
- [api/telegram/share](../../../src/app/api/telegram/share/route.ts)
- [api/telegram/webhook](../../../src/app/api/telegram/webhook/route.ts)

Nguồn bổ sung cho các chức năng không có action riêng: [nhắc việc](../../../src/modules/dashboard/domain/reminders.ts), [ví khách](../../../src/modules/leasing/server/wallet/service.ts), [quyết định tại hàng chờ duyệt](../../../src/modules/approvals/ui/approval-actions.tsx), [loại khoản và liên kết nguồn trên phiếu chi](../../../src/modules/payments/domain/payment-request.ts), [đích nhập Excel](../../../src/modules/import/domain/targets.ts).
 
## Phụ lục triển khai phân quyền · Hồ sơ kỹ thuật

Mục 5 và mục 7 quy định thiết kế đích. Các ghi chú trong từng gói bên dưới lưu dấu vết kỹ thuật của phương án ngày 22/12, gồm tên tệp, giao diện dự kiến và ca kiểm cụ thể. Khi triển khai, dùng các quyết định hợp nhất sau cho những chỗ phương án ban đầu đã thay đổi.

| Nội dung trong phương án ban đầu | Quyết định dùng khi triển khai |
|---|---|
| Hai nơi thêm khách trong bản cũ | Một nơi tạo hồ sơ Khách hàng; từ màn ngắn hạn nút chính là Tạo lượt ở. |
| Kiểm đếm 21 nhóm quyền trang | Đối chiếu đủ 23 nhóm dữ liệu sau khi gộp Danh mục, cùng 8 quyền hành động theo mục 5. |
| Suy quyền mọi cơ sở từ số toà đang hoạt động và đồng nhất quyền cấu hình chung | So quyền hiệu lực trước/sau. Cấp rõ phạm vi cơ sở tương lai. Quyền thay đổi cấu hình toàn hệ thống xét riêng. |
| Ánh xạ thẳng quyền mẫu sang quyền tài sản | Bảo toàn quyền mẫu ở cấp thao tác. Giữ ngoại lệ tương thích cho người chỉ quản lý mẫu. |
| Một phương thức mặc định và đường vào Tài sản chung | Bảo toàn phương thức từng dòng của chứng từ cũ và lối vào tab mẫu đúng quyền. Xác minh nhu cầu chi hỗn hợp trước khi bỏ cách nhập cũ. |
| Số migration và tên tệp dự kiến | Đối chiếu với schema, thứ tự migration và quy ước repo tại thời điểm triển khai. |

**Căn cứ lựa chọn.** Rà soát ban đầu ghi nhận 68 mã quyền phẳng, khoảng 600 điểm gọi trên 142 tệp tại mốc khảo sát. Chỉ sửa biểu mẫu sẽ để nguyên tình trạng vai trò chép một lần và quyền duyệt phụ thuộc danh sách nhận tin. Bộ quy tắc tuỳ biến hoàn toàn làm tăng chi phí diễn giải quyết định. Siris chọn vai trò sống và các điều kiện định sẵn theo loại bản ghi, giữ các điểm kiểm quyền hiện có.

**Đầu mối đối chiếu.** [Kiến trúc và tầng module](../../architecture.md) · [Quy ước giao diện](../../front-end-design.md) · [Quy ước dự án](../../../CLAUDE.md).


<details>
<summary>Gói 1 · Chi tiết kỹ thuật và ca kiểm của phương án ban đầu</summary>

**Catalog quyền một nguồn duy nhất (21 trang + 8 hành động), `allFacilities` và `canOnRecord`**

**Files:**
- Modify: `src/domain/access.ts`
- Modify: `src/modules/payments/domain/payment-request.ts`
- Modify: `tests/unit/domain/access.test.ts`, `tests/unit/access-all-facilities.test.ts`

**Interfaces:**
- Produces in `src/domain/access.ts`:
  - `export type PageAccessLevel = 'none' | 'view' | 'edit' | 'delete'`
  - `export type CatalogPageItem = { kind: 'page'; id: UsePermission; section: PermissionSection; label: string; maxLevel?: 'view' | 'edit' | 'delete'; viewPermission?: ViewPermission; deletePermission?: DeletePermission; viewDesc?: string; editDesc: string; deleteDesc?: string; maskNote?: string }`
  - `export type CatalogActionItem = { kind: 'action'; id: UsePermission; section: PermissionSection; label: string; description: string }`
  - `export const PERMISSION_CATALOG: readonly (CatalogPageItem | CatalogActionItem)[]`
  - Thay đổi danh mục quyền:
    - Thêm `'hr_attendance_approve'` (*Duyệt sửa chấm công*) và `'hr_advance_approve'` (*Duyệt ứng lương*) thuộc `kind: 'action'`, `section: 'hr'`.
    - Bỏ `'catalog'`, `'catalog_view'`, `'catalog_delete'` và `'cashbook_delete'` khỏi `PERMISSIONS` (cập nhật mô tả `'assets'` nói rõ bao gồm quản lý tab *Danh mục mẫu*, mô tả `'cashbook'` nói rõ trang *Giao dịch khách dài hạn* chỉ ghi thu/cọc và gỡ khoản thu/cọc dùng quyền Hoá đơn).
    - Mục `'users'` đặt `maxLevel: 'view'` (người thường chỉ được cấp `'users_view'`; thêm/sửa người dùng và vai trò chỉ dành cho `isAdmin`).
  - Cập nhật `AccessContext`: thêm `allFacilities?: boolean`, `permissionSources?: ReadonlyMap<Permission, string[]>`, `trace?: (entry: AccessTraceEntry) => void`.
  - `seesAllFacilities(ctx)` → `Boolean(ctx.isAdmin || ctx.allFacilities)`; `facilityScope(ctx)` → `ctx.isAdmin || ctx.allFacilities ? 'all' : [...ctx.facilityIds]` (đồng nhất luôn `assertGlobalSettings(ctx)`!).
  - `inScope(ctx, facilityId)` → `ctx.isAdmin || (facilityId !== NO_FACILITY && (Boolean(ctx.allFacilities) || ctx.facilityIds.has(facilityId)))`.
  - Bộ hàm khoá bẫy `null`: `canOnRecord`, `canViewOnRecord`, `canDeleteOnRecord`, `assertCanOnRecord`, `assertCanDeleteOnRecord` với `nullPolicy: 'all_facilities' | 'admin_only'`.
  - Bộ hàm ma trận 4 bậc: `pageLevelOf`, `applyPageLevel`, và `traceAccess(ctx, entry)`.
- Updates in `src/modules/payments/domain/payment-request.ts`:
  - Đổi `LINE_GROUP_LABELS.reimbursement` thành `'Hoàn tiền chi hộ'` (cập nhật test nào kiểm chuỗi nhãn cũ nếu có).
  - Gắn `traceAccess` khi `ctx.trace !== undefined` trong `canSeeRequest`, `canApprove`, `canPay`.

- [ ] **Bước 1: Cập nhật `tests/unit/domain/access.test.ts` và `tests/unit/access-all-facilities.test.ts`**
  - Kiểm `PERMISSION_CATALOG` có đúng 21 trang + 8 hành động, không còn `catalog*` và `cashbook_delete`, có `hr_attendance_approve` và `hr_advance_approve`, các trang nhạy cảm có `maskNote`.
  - Kiểm `seesAllFacilities`, `facilityScope`, `assertGlobalSettings`, `NO_FACILITY` (chỉ admin thấy dù `allFacilities: true`), `canOnRecord*`, `pageLevelOf`/`applyPageLevel`, và `ctx.trace`.
- [ ] **Bước 2: Cài đặt `src/domain/access.ts` và cập nhật `src/modules/payments/domain/payment-request.ts`**

</details>

<details>
<summary>Gói 2 · Chi tiết kỹ thuật và ca kiểm của phương án ban đầu</summary>

**Schema `user_roles`, `all_facilities` và Migration `0109` bảo toàn 100% quyền đang chạy**

**Files:**
- Modify: `src/db/schema/users.ts` (và `src/db/schema/index.ts` nếu cần tái xuất `userRoles`)
- Create: `drizzle/0109_vai_tro_song_va_tat_ca_co_so.sql` (sinh bằng `npm run db:generate`)
- Modify: `tests/unit/domain/permission-constraint.test.ts`, `tests/integration/permission-migration.test.ts`
- Create: `tests/integration/permission-live-rbac-migration.test.ts`

**Interfaces:**
- `userProfiles`: thêm `allFacilities: boolean('all_facilities').notNull().default(false)`, bỏ `roleId`.
- `userRoles`: `(userId, roleId)` PK kép, FK `ON DELETE CASCADE`, index trên `roleId`, `.enableRLS()`.
- `roles`: bỏ `isSystem`, bỏ CHECK SQL `roles_permissions_check`.
- `userPermissions`: bỏ CHECK SQL `user_permissions_permission_check`.

- [ ] **Bước 1: Sửa `src/db/schema/users.ts`, chạy `npm run db:generate -- --name=vai_tro_song_va_tat_ca_co_so` và gắn khối chuyển đổi dữ liệu vào `drizzle/0109_*.sql` trước các lệnh `DROP`**
  - Thực hiện đúng 6 bước chuyển đổi dữ liệu ở Mục 5.1 của Spec (đặc biệt lưu ý quy đổi `catalog*`: chỉ đổi `catalog_view → assets_view` cho tài khoản/vai trò chưa có `assets*` **và** chưa có `purchasing*`; đổi `catalog → assets` khi chưa có `assets`; đổi `catalog_delete → assets_delete` khi đã có `assets` sau quy đổi).
- [ ] **Bước 2: Cập nhật `permission-constraint.test.ts`, `permission-migration.test.ts` và viết `tests/integration/permission-live-rbac-migration.test.ts`** kiểm đủ 7 nhóm tài khoản (Admin vai trò cũ, khớp vai trò, vai trò + quyền cộng thêm, vai trò bị bớt quyền `roleModified`, đủ cơ sở active khi có cơ sở inactive, chuyển người duyệt từ `app_settings`, quy đổi `catalog*` & `users` & `cashbook_delete`).

</details>

<details>
<summary>Gói 3 · Chi tiết kỹ thuật và ca kiểm của phương án ban đầu</summary>

**Nạp `AccessContext` theo Vai trò sống, dùng chung cache Session & cập nhật `SandboxCookie`**

**Files:**
- Modify: `src/modules/platform/server/load-context.ts`
- Modify: `src/modules/platform/server/session.ts`
- Modify: `src/modules/platform/server/sandbox/{state,resolve}.ts`
- Modify: `src/modules/users/server/sandbox/{schemas,service}.ts`
- Modify: `tests/unit/sandbox-state.test.ts`, `tests/integration/sandbox-resolve.test.ts`

**Interfaces:**
- `loadAccessContext(db, userId)` đọc song song `userProfiles`, `userPermissions`, `userFacilities`, `userRoles JOIN roles` (bỏ `count(*)` bảng `facilities`), hợp quyền và dựng `permissionSources: Map<Permission, string[]>`.
- `session.ts`: tách `getAuthenticatedRealContext = cache(...)` dùng chung cho `getRealAccessContext()` và `getSandboxContext()` (không nạp trùng 4 query của admin thật khi dựng thanh Xem thử).
- `SandboxCookie` và `sandboxInput`: thêm `allFacilities?: boolean`.

- [ ] **Bước 1: Cập nhật test `sandbox-state.test.ts` và `sandbox-resolve.test.ts`**
- [ ] **Bước 2: Cài đặt `load-context.ts`, `session.ts`, `sandbox/{state,resolve}.ts` và `users/server/sandbox/{schemas,service}.ts`**

</details>

<details>
<summary>Gói 4 · Chi tiết kỹ thuật và ca kiểm của phương án ban đầu</summary>

**Service Quản lý Vai trò sống & Người dùng đa vai trò (`src/modules/users/server/`)**

**Files:**
- Modify: `src/modules/users/server/roles/{schemas,service,actions}.ts`
- Modify: `src/modules/users/server/users/{schemas,queries,service,actions}.ts`
- Modify: `src/modules/users/index.ts`
- Modify: `tests/integration/roles.test.ts`, `tests/integration/users.test.ts`

**Interfaces:**
- `RoleRow`: `{ id: string; name: string; permissions: Permission[]; userCount: number }`; `createRole`/`updateRole`/`deleteRole` chỉ cho `ctx.isAdmin`.
- `UserAccessInput`: `{ fullName: string; isActive: boolean; isAdmin: boolean; allFacilities: boolean; facilityIds: string[]; roleIds: string[]; extraPermissions: Permission[] }` (tương thích cả trường hợp caller truyền `permissions` tổng bằng cách tự tách phần vượt ngoài các `roleIds`).
- `UserRow`: trả đầy đủ `allFacilities`, `roleIds`, `roleNames`, `extraPermissions`, `effectivePermissions`, `linkedEmployeeName`.

- [ ] **Bước 1: Cập nhật `tests/integration/roles.test.ts` và `tests/integration/users.test.ts`**
- [ ] **Bước 2: Cài đặt `roles/{schemas,service}.ts` và `users/{schemas,queries,service}.ts`**

</details>

<details>
<summary>Gói 5 · Chi tiết kỹ thuật và ca kiểm của phương án ban đầu</summary>

**Tách "Quyền bấm Duyệt" (`hr_attendance_approve`, `hr_advance_approve`) khỏi "Người nhận tin Telegram riêng"**

**Files:**
- Modify: `src/modules/hr-attendance/domain/{correction,correction-approvers}.ts`
- Modify: `src/modules/hr-attendance/server/corrections/{service,notify,approval-feed}.ts`
- Modify: `src/modules/hr-attendance/ui/correction-approvers.tsx`
- Modify: `src/modules/hr-payroll/domain/advance-approvers.ts`
- Modify: `src/modules/hr-payroll/server/adjustments/{requests,notify,approval-feed,telegram-actions}.ts`
- Modify: `src/modules/hr-payroll/ui/advance-approvers.tsx`
- Modify: `src/modules/payments/server/settings/service.ts`
- Modify: `tests/unit/advance-request-domain.test.ts`, `tests/integration/{approvals,hr-advance-request,hr-advance-request-telegram}.test.ts`

**Interfaces:**
- `canDecideCorrection(ctx, request)` → `can(ctx, 'hr_attendance_approve') && (ctx.isAdmin || request.requestedBy !== ctx.userId)`.
- `canDecideAdvance(ctx, request)` → `can(ctx, 'hr_advance_approve') && (ctx.isAdmin || request.createdBy !== ctx.userId)`.
- `notify.ts` ở cả 2 module chỉ dùng danh sách trong `app_settings` để lọc ai trong số người có quyền duyệt sẽ nhận tin nhắn Telegram riêng; UI ở `/settings` cập nhật tiêu đề và mô tả rõ ràng.
- `payments/server/settings/service.ts`: đọc quyền từ hợp `user_roles ∪ user_permissions`.

- [ ] **Bước 1: Cập nhật unit & integration tests của sửa chấm công, ứng lương và trang Duyệt**
- [ ] **Bước 2: Cập nhật domain, service, notify, approval-feed và 2 bảng chọn người nhận tin Telegram riêng**

</details>

<details>
<summary>Gói 6 · Chi tiết kỹ thuật và ca kiểm của phương án ban đầu</summary>

**Vá bẫy `facilityId = null` và ẩn nút Thêm bị lộ khi chỉ có quyền `Chỉ xem`**

**Files:**
- Modify: `src/modules/short-term/server/stays/service.ts`
- Modify: `src/modules/short-term/server/cash-fund/{service,guest-credits,asset-purchase}.ts`
- Modify: `src/modules/purchasing/server/purchases/service.ts`
- Modify: `src/app/(app)/{tenants,short-term-guests,short-term-cash,finance-cash}/page.tsx`
- Modify: `src/app/(app)/short-term-guests/[id]/stay-detail-content.tsx`
- Create: `tests/integration/null-facility-permissions.test.ts`

**Interfaces:**
- Thay toàn bộ `row.facilityId ?? undefined` ở `short-term` và `purchasing` bằng `assertCanOnRecord` / `assertCanDeleteOnRecord` / `canDeleteOnRecord` với `nullPolicy: 'all_facilities'`.
- `tenants/page.tsx`: chỉ hiện nút *Thêm khách* khi `can(ctx, 'tenants')`; `canDeleteGlobal={ctx.isAdmin}`.
- `short-term-guests/page.tsx`: chỉ hiện nút *Thêm khách ngắn hạn* khi `can(ctx, 'short_term_guests')`; lọc `deletableIds` qua `canDeleteOnRecord`.
- `short-term-cash/page.tsx`: `canDeleteGlobal={seesAllFacilities(ctx) && canDelete(ctx, 'short_term_cash')}`.
- `finance-cash/page.tsx`: dùng `assertCan(ctx, 'payments_pay')`.

- [ ] **Bước 1: Viết `tests/integration/null-facility-permissions.test.ts`**
- [ ] **Bước 2: Cập nhật các service và `page.tsx` nêu trên**

</details>

<details>
<summary>Gói 7 · Chi tiết kỹ thuật và ca kiểm của phương án ban đầu</summary>

**Xoá code chết `expenses` UI/actions, bỏ nút "Báo ứng lương" thừa & nối thông luồng Chi Ứng lương trên `/approvals`**

**Files:**
- Delete: `src/modules/cashbook/ui/expense-dialog.tsx`
- Modify: `src/modules/cashbook/server/cashbook/{actions,service}.ts`, `src/modules/cashbook/ui/cashbook-list.tsx`
- Modify: `src/modules/hr-payroll/server/adjustments/{service,actions,approval-feed}.ts`, `src/modules/hr-payroll/index.ts`, `src/modules/hr-payroll/ui/advance-list.tsx`
- Modify: `src/modules/approvals/server/` (thêm `src/modules/approvals/server/pay-advance-action.ts` có `'use server'`), `src/modules/approvals/actions.ts` (mới, cổng re-export), `src/modules/approvals/ui/approval-actions.tsx`
- Modify: `tests/integration/approvals.test.ts`, `tests/integration/cashbook-common-expense.test.ts`

**Interfaces:**
- Xoá `ExpenseDialog` (chuyển `export type RoomOption = { id: string; code: string; facilityId: string }` sang `cashbook-list.tsx`) và xoá `addExpenseAction`, `updateExpenseAction`, `deleteExpenseAction` khỏi `cashbook/server/cashbook/actions.ts`; trong `cashbook/server/cashbook/service.ts`, `deleteExpense` / `removeRequestExpenses` kiểm `assertCanOnRecord(ctx, 'payments_pay', ..., 'all_facilities')` khi không truyền `skipPermission`.
- Trong `hr-payroll`:
  - Thêm hàm `disburseApprovedAdvance(tx: DB, ctx: AccessContext, input: { id: string; method: 'transfer' | 'cash'; paidOn?: string })`: cho phép `can(ctx, 'hr_payroll') || can(ctx, 'payments_pay')` chuyển khoản ứng từ `'pending'` sang `'paid'` (cập nhật `method`, `paidOn`, `disbursedAt = new Date()`, ghi `recordAudit`).
  - Trong `listAdvanceApprovalFeed`:
    - `canPay = can(ctx, 'hr_payroll') || can(ctx, 'payments_pay')`.
    - Người có `canPay` cũng thấy các dòng `status === 'pending'` ở tab **Cần xử lý** với `action: 'pay'`.
    - Người chỉ có `hr_advance_approve` (không có `seesAll` và không có `canPay`): chỉ thấy đơn `status === 'requested'` ở **Cần xử lý** (`action: 'approve'`), còn đơn họ đã duyệt (`decidedBy === ctx.userId`, kể cả đang `pending`) đưa về dạng đã hoàn tất phần việc của người duyệt trong **Lịch sử** (`state: 'done'`, `stateLabel: 'Đã duyệt, chờ chi'`, `decidedAt: r.decidedAt`), không sinh link tự trỏ về `/approvals`.
  - Trên `advance-list.tsx`: bỏ nút `"Báo ứng lương"` tổng hợp ở `PageHeader` (giữ hộp thoại xác nhận + báo Telegram + đính ảnh khi bấm *Đã chi* trên từng dòng).
- Trong `approvals` (tầng 7 — được phép import cả `cashbook` tầng 5 và `hr-payroll` tầng 5!):
  - Tạo server action `payApprovedAdvanceAction(input: unknown)` với `{ id, source: 'transfer' | 'finance_cash' | 'direct_cash', paidOn, alsoNotify }`: mở `db.transaction`, nếu `source === 'finance_cash'` gọi `spendFinanceCash(tx, ctx, ...)` (trừ Quỹ kế toán, thiếu số dư thì tự báo lỗi và rollback!), rồi gọi `disburseApprovedAdvance(tx, ctx, { id, method: source === 'transfer' ? 'transfer' : 'cash', paidOn })`.
  - Trên `ApprovalActions`: khi `item.kind === 'advance' && item.action === 'pay'`, bấm nút **`Chi`** mở ngay hộp thoại gọn chọn nguồn chi (`Chuyển khoản` / `Tiền mặt (trừ Quỹ kế toán)` / `Tiền mặt ngoài Quỹ kế toán`), đính ảnh biên nhận và xác nhận chi ngay tại trang `/approvals`!

- [ ] **Bước 1: Cập nhật `tests/integration/approvals.test.ts`**
  - Kiểm tài khoản chỉ có `payments_pay` thấy khoản ứng `pending` trên `/approvals`, bấm chi bằng `finance_cash` trừ đúng số dư Quỹ kế toán và chuyển khoản ứng sang `paid`; nếu Quỹ kế toán không đủ tiền thì cả hai cùng rollback.
  - Kiểm tài khoản chỉ có `hr_advance_approve` sau khi duyệt đơn xong thấy đơn nằm bên `history` với nhãn `'Đã duyệt, chờ chi'`, không bị kẹt ở `waiting` với link cụt.
- [ ] **Bước 2: Xoá code chết ở `cashbook`, bỏ nút `"Báo ứng lương"` thừa và triển khai hộp thoại Chi ứng lương trên `/approvals`**

</details>

<details>
<summary>Gói 8 · Chi tiết kỹ thuật và ca kiểm của phương án ban đầu</summary>

**Gọt gọn hộp thoại `Chi phiếu`, tra cứu `Đã chi`, công tắc `Chỉ nhập tổng` & hướng dẫn `Mua hàng`**

**Files:**
- Modify: `src/modules/payments/server/requests/{schemas,pay,service}.ts`
- Modify: `src/modules/payments/ui/{payment-list,request-dialogs,request-form}.tsx`
- Modify: `src/app/(app)/cashbook/page.tsx`, `src/modules/cashbook/ui/cashbook-list.tsx`
- Modify: `src/components/app-shell/nav.ts` (sửa comment dòng 87)
- Modify: `src/modules/purchasing/ui/{spend-dialog,purchase-detail}.tsx`
- Modify: `tests/integration/payment-lump-sum.test.ts`

**Interfaces:**
- `payInput` trong `payments/server/requests/schemas.ts`: thêm `method: z.enum(['transfer', 'cash']).optional()`, giữ `expenseMethod` và `sourceMethod` optional. Trong `pay.ts`: `const resolvedExpenseMethod = data.expenseMethod ?? data.method; const resolvedSourceMethod = data.sourceMethod ?? (data.method === 'transfer' ? 'external' : data.method)`.
- `PayForm` (`request-dialogs.tsx`): thay 2 dropdown bằng **1 dropdown duy nhất** `Hình thức thực chi` (`Chuyển khoản` | `Tiền mặt (trừ Quỹ kế toán)`), gửi `{ id, revision, paidOn, method, note }`.
- `PaymentList` (`payment-list.tsx`) & `PaymentRequestItem` (`payments/server/requests/service.ts`):
  - Thêm ô thứ 4 **`Đã chi`** (`formatVND(sum('paid'))`) vào `SummaryStrip`, thêm dòng mô tả ngắn dưới tiêu đề trang (*"Nơi lập, duyệt và tra cứu mọi khoản chi chuyển khoản và tiền mặt của hệ thống; khoản chi tiền mặt tự động trừ vào Quỹ kế toán."*), tương tự thêm dòng mô tả rõ phạm vi dưới tiêu đề `CashbookList` (*"Theo dõi các khoản thu hoá đơn và tiền cọc của hợp đồng thuê dài hạn. Các khoản chi tra cứu tại Đề nghị chi."*).
- `RequestForm` (`request-form.tsx`):
  - Chỉ render ô tick **`Chỉ nhập tổng`** khi `canBeLump(group) && (lines.length >= 2 || lump)`; khi `canBeLump(group) && lines.length === 1 && !lump` hiện câu gợi ý nhỏ *"Thêm từ 2 khoản trở lên nếu muốn nhập một tổng tiền chung cho cả đợt."*
  - Khi người mở form không có `options.manages` (nhân viên thường vào lập phiếu *Hoàn tiền chi hộ*), hiện dải hướng dẫn nhỏ có link dẫn sang `/my-advances` cho trường hợp muốn xin *Ứng lương*.
- `SpendDialog` & `PurchaseDetail` (`purchasing/ui/`): cập nhật nhãn + dòng giải thích 3 nguồn chi và chú thích thứ tự `Hoàn phân bổ → Đã đặt`.

- [ ] **Bước 1: Thêm ca test cho `payRequest` dùng trường `method` thống nhất trong `tests/integration/payment-lump-sum.test.ts`**
- [ ] **Bước 2: Cập nhật `schemas.ts`, `pay.ts`, `PayForm`, `PaymentList`, `CashbookList`, `RequestForm`, `SpendDialog` và `PurchaseDetail`**

</details>

<details>
<summary>Gói 9 · Chi tiết kỹ thuật và ca kiểm của phương án ban đầu</summary>

**Gom `/catalog` vào Tab `Danh mục mẫu` của trang `Tài sản` (`/assets?tab=models`)**

**Files:**
- Modify: `src/components/app-shell/nav.ts`
- Modify: `src/app/(app)/catalog/page.tsx`
- Modify: `src/app/(app)/assets/page.tsx`
- Modify: `src/modules/assets/ui/assets-view.tsx`
- Modify: `src/modules/assets/server/models/service.ts`
- Modify: `tests/integration/purchasing.test.ts` (hoặc test của `assets` có dùng quyền `'catalog'` cũ)

**Interfaces:**
- `nav.ts`: xoá mục `{ href: '/catalog', ... }` khỏi `NAV_ITEMS`.
- `src/app/(app)/catalog/page.tsx`: gọi `redirect('/assets?tab=models')` từ `next/navigation`.
- `src/modules/assets/server/models/service.ts`:
  - `listAssetModels`: kiểm `canView(ctx, 'assets') || canView(ctx, 'purchasing')`.
  - `createAssetModel`: kiểm `can(ctx, 'assets') || can(ctx, 'purchasing')`.
  - `updateAssetModel`: kiểm `assertCan(ctx, 'assets')`.
  - `deleteAssetModel`: kiểm `assertCanDelete(ctx, 'assets')`.
- `AssetsView` (`src/modules/assets/ui/assets-view.tsx`): thêm tab **`Danh mục mẫu`** (`tab=models`) dựng `ModelList` ngay trong trang `/assets` (truyền `canEdit={can(ctx, 'assets')}`, `canDelete={canDelete(ctx, 'assets')}`).

- [ ] **Bước 1: Cập nhật các test đang truyền quyền `'catalog'` / `'catalog_view'` / `'catalog_delete'` sang `'assets'` / `'purchasing'`**
- [ ] **Bước 2: Cập nhật `models/service.ts`, `AssetsView`, `assets/page.tsx`, `catalog/page.tsx` và `nav.ts`**

</details>

<details>
<summary>Gói 10 · Chi tiết kỹ thuật và ca kiểm của phương án ban đầu</summary>

**Hệ thống Hướng dẫn trực tiếp trên trang & nút cho Nhân viên (`ReadOnlyBanner` & `ActionHint`)**

**Files:**
- Create: `src/components/read-only-banner.tsx`
- Create: `src/components/action-hint.tsx`
- Modify: `src/modules/platform/server/require-permission.tsx` (hỗ trợ prop tuỳ chọn `showReadOnlyBanner?: boolean` mặc định `true` khi `edit === false` để tự hiện dải hướng dẫn!)
- Modify: `src/domain/approvals.ts`, `src/modules/{payments/server/requests,hr-attendance/server/corrections,hr-payroll/server/adjustments}/approval-feed.ts`, `src/modules/approvals/ui/approval-actions.tsx`
- Modify: các `page.tsx` danh sách có chế độ `Chỉ xem` chưa dùng `RequirePermission` (`tenants`, `contracts`, `invoices`, `cashbook`, `facilities`, `rooms`, `purchasing`, `incidents`, `contacts`, `maintenance`, `short-term-guests`, `housekeeping`, `short-term-cash`, `users`, và `/hr/**`)
- Create: `tests/unit/ui-guidance.test.ts`

**Interfaces:**
- `readOnlyMessageOf(ctx: AccessContext, perm: UsePermission): string | null`: trả thông điệp tiếng Việt gồm cả `maskNote` của trang khi `canView(ctx, perm) && !can(ctx, perm)`.
- `<ReadOnlyBanner ctx={ctx} permission={perm} />`: dải chú thích gọn `rounded-xl border border-border/70 bg-muted/40 px-3.5 py-2 text-[13px] text-muted-foreground`.
- `<ActionHint reason={string | null}>{children}</ActionHint>`: khi có `reason`, hiện nút biểu tượng `?` mở `Popover` giải thích tiếng Việt ngay cạnh nút đang khoá/ẩn (hoạt động trên cả cảm ứng điện thoại và chuột máy tính).
- `ApprovalItem` (`src/domain/approvals.ts`): thêm `blockedReason?: string` (ví dụ khi đơn đang chờ duyệt do chính người xem gửi mà người xem có quyền duyệt loại đơn đó: `'Đơn do chính bạn gửi — cần người duyệt khác xử lý'`), hiển thị qua `ActionHint` cạnh nút `Mở` trên trang `/approvals`.

- [ ] **Bước 1: Viết `tests/unit/ui-guidance.test.ts`** kiểm `readOnlyMessageOf` trên các trang có/không có `maskNote` và kiểm `blockedReason` trên 3 `approval-feed`.
- [ ] **Bước 2: Tạo `ReadOnlyBanner`, `ActionHint` và tích hợp vào `RequirePermission`, trang Duyệt cùng các trang danh sách**

</details>

<details>
<summary>Gói 11 · Chi tiết kỹ thuật và ca kiểm của phương án ban đầu</summary>

**Giao diện Phân quyền 3 Khối, Thẻ Tổng hợp quyền & Động cơ `"Soi quyền"` trên Sandbox**

**Files:**
- Create: `src/modules/users/ui/permission-matrix.tsx`
- Create: `src/modules/users/ui/effective-access-card.tsx`
- Create: `src/modules/platform/server/sandbox/xray.ts`
- Create: `src/app/api/sandbox/xray/route.ts`
- Create: `src/modules/users/ui/sandbox-xray-popover.tsx`
- Modify: `src/modules/platform/server/sandbox/resolve.ts`, `src/modules/platform/index.ts`
- Modify: `src/modules/users/ui/{user-form,role-dialog,user-table,role-table,permission-grid,sandbox-banner}.tsx`
- Modify: `src/app/(app)/users/{page,[id]/page,new-user}.tsx`, `src/app/(app)/layout.tsx`
- Create: `tests/unit/sandbox-xray.test.ts`

**Interfaces:**
- `PermissionMatrix`: chia 2 phần rõ ràng (**Quyền trên 21 trang dữ liệu** chọn bậc `Không · Chỉ xem · Sửa · Sửa & Xoá` + **8 Quyền nghiệp vụ & Phê duyệt** dạng thẻ công tắc), hiện trực tiếp mô tả bậc đang chọn, `maskNote`, và nhãn nguồn `Từ vai trò: ...` / `Cấp riêng`.
- `EffectiveAccessCard`: tóm tắt 4 dòng ngôn ngữ tự nhiên (Phạm vi cơ sở · Trang sửa/xoá · Trang chỉ xem · Phê duyệt & Liên kết Telegram/Nhân sự).
- `UserForm`: công tắc riêng `Quản trị viên toàn hệ thống`, chip chọn nhiều **Vai trò sống**, radio `Tất cả cơ sở` vs `Chọn từng cơ sở`, `EffectiveAccessCard` và `PermissionMatrix`.
- `xray.ts` + `GET /api/sandbox/xray` + `SandboxXrayPopover`: LRU tối đa 20 phiên `realUserId:targetUserId` (TTL 10 phút), chỉ ghi khi `ctx.sandbox` bật, gom trùng kèm biến đếm `count`, hiển thị danh sách **Đang bị chặn** đứng đầu kèm nút **`+ Bật thử`** 1 chạm trên `SandboxBanner`.

- [ ] **Bước 1: Viết `tests/unit/sandbox-xray.test.ts`** kiểm gom trùng, tách phiên song song, gắn nguồn vai trò và giới hạn LRU.
- [ ] **Bước 2: Xây dựng `PermissionMatrix`, `EffectiveAccessCard`, cập nhật `/users/**`, và triển khai `xray.ts` + `/api/sandbox/xray` + `SandboxXrayPopover` trên `SandboxBanner`**

</details>

<details>
<summary>Gói 12 · Chi tiết kỹ thuật và ca kiểm của phương án ban đầu</summary>

**Cập nhật tài liệu kiến trúc, đồng bộ E2E & Kiểm định tổng thể trước PR**

**Files:**
- Modify: `docs/architecture.md`
- Modify: `tests/e2e/payment-lump-sum.spec.ts` (thêm khoản thứ 2 trước khi bật `Chỉ nhập tổng` cho khớp quy tắc `>= 2` khoản)
- Modify: `tests/e2e/sandbox.spec.ts` (cập nhật theo `PermissionMatrix` 4 bậc, công tắc `Tất cả cơ sở` và nút `Soi quyền`)
- Modify: `tests/e2e/approvals.spec.ts` (kiểm thêm thao tác Chi ứng lương nếu có ca tương ứng)

- [ ] **Bước 1: Cập nhật `docs/architecture.md`** phản ánh đầy đủ mô hình Vai trò sống, `all_facilities`, 2 quyền duyệt mới, gộp `/catalog` vào `/assets`, dọn code chết `expenses` UI và luồng Chi ứng lương trên `/approvals`.
- [ ] **Bước 2: Cập nhật 3 file E2E `payment-lump-sum.spec.ts`, `sandbox.spec.ts`, `approvals.spec.ts`**
- [ ] **Bước 3: Chạy bộ kiểm định đầy đủ (chỉ chạy khi người dùng yêu cầu hoặc chuẩn bị mở PR theo `CLAUDE.md`)**
  - Run: `npm run typecheck && npm run lint && npm test && npm run format:check`
  - Expected: Toàn bộ typecheck, boundary lint (`MODULE_TIERS`), unit tests (bao gồm test kiến trúc quét thanh bên `nav.ts`) và PGlite integration tests (bao gồm migration `0109`) đều PASS xanh.

</details>

**Đối chiếu trước chuyển đổi.** Bảng chuyển quyền quản trị cũ, quyền cấp riêng, người duyệt và liên kết vai trò được xử lý trước khi bỏ cột cũ. Cờ quản trị, khoá kép trên liên kết người dùng–vai trò, RLS và kiểm quyền tại service cùng tham gia bảo toàn quyền. Hồ sơ kiểm tra phải ghi kết quả trước/sau cho cả bản ghi Chung và bản ghi mất cơ sở.
