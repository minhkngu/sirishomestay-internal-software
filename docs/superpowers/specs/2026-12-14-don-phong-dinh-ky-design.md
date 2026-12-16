# Thiết kế: dọn phòng định kỳ trong lịch dọn

Ngày 14/12/2026. Trạng thái: **đã duyệt**.

## Mục đích

Đặt lịch dọn cho một phòng một lần, sau đó lịch dọn tự có các buổi cho đến khi gỡ. Buổi nào đổi ngày thì có thẻ "Dời ngày".

Yêu cầu của người dùng: "thêm tính năng dọn phòng định kỳ, sẽ được set sẵn, tích hợp vào lịch dọn cho đến khi được gỡ, nếu có sự thay đổi so với ngày thì thêm tag dời ngày", bổ sung: "sẽ có ngày cố định hoặc tự thêm".

Cách hiểu câu bổ sung (đã duyệt cùng thiết kế): khi đặt lịch có hai kiểu, **thứ cố định hằng tuần** hoặc **tự chọn từng ngày**.

## Hiện trạng

- Lịch dọn phòng chỉ tự tạo buổi theo lượt khách ngắn hạn, 4 ngày một lần. Ngoài ra thêm tay từng buổi.
- Kéo một buổi sang ngày khác thì ngày cũ không được giữ lại.
- Mục Bảo trì định kỳ có 3 việc dọn phòng mỗi tuần: Lune 203 và Lune 301 (từ thứ Ba 15/12), Mia 202 (từ thứ Năm 17/12). Chúng không hiện trong lịch dọn.

## Mục tiêu

- Đặt, xem và gỡ lịch định kỳ ngay trong trang Lịch dọn phòng.
- Buổi định kỳ là buổi dọn bình thường: đánh dấu đã dọn, giao người, kéo dời, hiện ở tab ngày mai, tin Telegram và số nhắc ở trang chủ.
- Thấy ngay buổi nào đã dời và ngày gốc là ngày nào.

## Ngoài phạm vi

- Chu kỳ "mỗi N ngày", nhiều tuần một lần, theo ngày trong tháng.
- Sửa thứ của một lịch đang chạy (gỡ rồi đặt lại).
- Đổi cách tạo lịch 4 ngày theo lượt khách.
- Đổi mục Bảo trì định kỳ, trừ việc tắt 3 việc dọn phòng nói trên.

## Cách làm đã cân nhắc

| Cách | Được | Mất |
|---|---|---|
| **A. Bảng lịch định kỳ mới, sinh ra buổi dọn thật** (đề xuất) | Kéo dời, tab ngày mai, Telegram chạy sẵn | Thêm một bảng và migration; phải sinh bù buổi |
| B. Dùng lại Bảo trì định kỳ | Không thêm bảng | Chỉ lưu hạn kế tiếp, không có từng buổi để dời; hai module cùng tầng nên không được import nhau |
| C. Tính buổi lúc hiển thị, không lưu | Không phải sinh bù | Tab ngày mai, Telegram, kéo dời đều cần dòng thật, phải thêm bảng ngoại lệ |

## Thiết kế

### Đặt lịch

Nút "Lịch định kỳ" trên trang Lịch dọn phòng mở popup gồm danh sách lịch đang chạy và nút thêm lịch.

Mỗi lịch: một phòng, người dọn (tuỳ chọn), ghi chú (tuỳ chọn), và một trong hai kiểu:

- **Thứ cố định:** tick một hoặc nhiều thứ từ T2 đến CN, ngày bắt đầu (mặc định hôm nay, không trước hôm nay).
- **Tự chọn ngày:** thêm từng ngày (không trước hôm nay). Sau này mở lịch đó để thêm ngày tiếp.

Mỗi phòng chỉ có một lịch đang chạy (bổ sung 15/12). Muốn đổi thì gỡ lịch cũ rồi đặt lại; trong popup, phòng đã có lịch không chọn được. Buổi lẻ ngoài lịch vẫn thêm bằng "Thêm lượt dọn".

Nút "Thêm lượt dọn" hiện có giữ nguyên cho buổi lẻ.

### Sinh buổi

- Lịch thứ cố định sinh sẵn đến hôm nay + 60 ngày. Xem tháng xa hơn thì sinh tiếp đến hết lưới tháng đó, tối đa 12 tháng kể từ hôm nay.
- Việc sinh bù chạy khi mở trang lịch dọn và trước khi gửi tin Telegram.
- Mỗi lịch nhớ đã sinh đến ngày nào (`generated_until`), nên buổi đã xoá không bị tạo lại.
- Phòng đã có buổi dọn trong ngày đó thì không tạo thêm.
- Phòng hoặc cơ sở đã ngừng hoạt động thì không sinh.

### Dời ngày

- Buổi có ngày gốc khác ngày đang xếp thì hiện thẻ "Dời ngày (từ T3 22/12)". Dời về đúng ngày gốc thì thẻ mất.
- Áp dụng cho mọi buổi dọn (định kỳ, theo lượt khách, thêm tay), không chỉ buổi định kỳ.
- Dời một buổi không làm các buổi sau đổi theo.
- Trong chi tiết buổi dọn có ô "Dời sang ngày", vì điện thoại không kéo thả được.
- Chỉ đổi thứ tự trong cùng một ngày thì không tính là dời.

### Trên lịch

Buổi định kỳ ghi "Định kỳ". Chi tiết buổi dọn ghi nguồn "Lịch định kỳ". Phòng đang có khách ngắn hạn thì tab ngày mai hiện tên và liên hệ của khách đang ở để nhắn báo.

### Gỡ lịch

Hỏi xác nhận, rồi xoá mọi buổi **chưa dọn** của lịch đó có ngày từ hôm nay trở đi, kể cả buổi đã dời. Buổi đã dọn, "Không dọn" và buổi quá hạn chưa dọn giữ nguyên.

### Quyền

Đặt lịch và thêm ngày cần quyền Sửa "dọn phòng" ở cơ sở đó. Gỡ cần thêm quyền Xoá. Đặt và gỡ đều ghi nhật ký.

### Dữ liệu

- Bảng mới `housekeeping_schedules` (bật RLS): `facility_id`, `room_id`, `kind` (`weekly` | `dates`), `weekdays` (mảng 1 = T2 … 7 = CN), `start_date`, `generated_until`, `assigned_to`, `note`, `is_active`, `created_by`, thời gian tạo và sửa. Gỡ là đặt `is_active = false`.
- `housekeeping_tasks` thêm `schedule_id` (tham chiếu lịch) và `planned_date`; `source` thêm giá trị `recurring`.
- `planned_date`: buổi định kỳ đặt khi tạo; buổi khác đặt ở lần dời đầu tiên bằng ngày cũ. Có thẻ khi `planned_date` khác `scheduled_date`.
- Khoá duy nhất (`schedule_id`, `planned_date`) để hai người mở trang cùng lúc không tạo trùng.
- Buổi định kỳ không gắn `stay_id`, nên trả phòng hay đổi phòng của khách ngắn hạn không xoá nó.

### Chỗ đặt mã

Module `short-term` (domain tính ngày, service sinh bù, popup). `dashboard` gọi qua cổng công khai của `short-term` trước khi gửi tin.

## Khi đưa vào dùng

Hai việc này ghi vào DB chính, chỉ làm sau khi người dùng đồng ý lại lúc đó:

1. Chạy migration lên `siris-pms`.
2. Tạo 3 lịch thứ cố định (Lune 203 và 301: T3; Mia 202: T5), rồi tắt 3 việc tương ứng ở Bảo trì định kỳ.

## Ràng buộc

- Giao diện tiếng Việt, theo `docs/front-end-design.md`; thao tác thêm mở popup.
- Migration sinh bằng `npm run db:generate`.
- Thử trên DB tạm, không đưa dữ liệu thử vào DB chính.

## Để người viết kế hoạch quyết

Bố cục cụ thể trong popup, màu và chỗ đặt thẻ trên thẻ buổi dọn, tên hàm và cách chia file.
