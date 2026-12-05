# Bố trí lại phần Nhân sự

## Mục đích

Phần quản lý nhân sự đang lộn xộn: cùng một ngày công nằm ở hai trang (Lịch, Chấm công), mỗi trang một kiểu chọn tháng và ngày giờ, bảng lương khó so giữa các người. Sắp lại theo việc làm trong tháng: xếp ca → ghi nghỉ và công → ghi ứng, phụ cấp, vi phạm → đối soát → chốt.

Thứ tự công việc này là giả định của người thiết kế, người dùng chưa bác bỏ.

## Mục tiêu

- Một màn "Lịch & chấm công" cho thấy cả tháng của mọi người và làm được mọi thao tác đang có ở hai trang cũ.
- Một bảng lương so được giữa các người trên một màn.
- Sửa lỗi lịch quản lý ghi mọi ngày nghỉ là "không lương".

## Không làm

- Đổi cách tính lương, schema, migration, danh mục quyền.
- Làm lại trang hồ sơ nhân viên, tab Nhân sự trong Cài đặt, ba trang "của tôi".
- Sắp lại các mục menu ngoài Nhân sự.
- Đánh dấu ngày lễ trên bảng tháng.

## Làm xong vẫn coi là hỏng nếu

- Mất một thao tác đang làm được (thêm, sửa, xoá ca; thêm, sửa, xoá công; ghi ứng, phụ cấp, vi phạm; chốt, mở lại; xem phiên bản cũ).
- Người chỉ có một quyền nhìn thấy dữ liệu mà trước đây không thấy, trừ ngoại lệ ở mục Quyền.
- Tổng các cột của một dòng lương khác số "Còn trả".

## Các cách đã cân nhắc

| Cách | Được | Mất |
|---|---|---|
| **A. Gom theo việc** | Một chỗ thấy cả tháng | Làm lại hai màn; điện thoại cần kiểu xem riêng |
| B. Giữ 4 trang, làm gọn | Ít việc, ít rủi ro | Vẫn qua lại giữa Lịch và Chấm công |
| C. Gom theo người | Rõ khi xử lý từng người | Khó biết hôm nay ai làm, ai nghỉ |

**Người dùng chọn A.**

## Menu

Nhóm mới "Nhân sự": **Nhân viên** (`/hr`), **Lịch & chấm công** (`/hr/timesheet`), **Bảng lương** (`/hr/payroll`). Tiêu đề trang `/hr` đổi thành "Nhân viên". `/hr/schedule` và `/hr/attendance` chuyển hướng sang `/hr/timesheet`, giữ tham số `month`.

Ba mục cá nhân **Lịch của tôi**, **Chấm công của tôi**, **Lương của tôi** cũng nằm trong nhóm này, dưới ba mục quản lý (bổ sung theo yêu cầu khi đang làm). Người không có quyền quản lý chỉ thấy ba mục cá nhân.

**Ứng lương** (`/hr/advances`) và **Vi phạm** (`/hr/violations`) là hai mục menu riêng ngay dưới Bảng lương, cùng quyền `hr_payroll` (bổ sung theo yêu cầu khi đang làm). Cả hai xem theo tháng và có nút ghi mới. Trang Ứng lương chỉ liệt kê khoản ứng trong tháng, không theo dõi thu hồi (đổi theo yêu cầu khi đang làm; số đã thu xem ở chi tiết Bảng lương). Mỗi khoản ứng có **hình thức chi** (tiền mặt, chuyển khoản; cột `method`) và **ảnh biên nhận** không bắt buộc (tệp `advance_receipt`, quyền `hr_payroll`); trang Vi phạm gồm các vi phạm trong tháng. Nút ghi trong Bảng lương giữ nguyên. **Sửa, xoá** (yêu cầu khi đang làm): khoản ứng, vi phạm, điều chỉnh, quy chuẩn, ngày lễ, mức lương, hồ sơ nhân viên đều sửa và xoá được, có hộp xác nhận trước khi xoá. Kỳ đã chốt thì chặn. Khoản ứng thu hồi từ kỳ lương của tháng ứng; form không có ô chọn kỳ thu hồi (đổi theo yêu cầu khi đang làm). Sửa vi phạm mà giữ quy chuẩn thì giữ mức đã lưu (cột `hr_adjustments.note` lưu ghi chú). Quy chuẩn đã dùng chỉ chuyển sang ngừng sử dụng. Hồ sơ chỉ xoá được khi chưa có dữ liệu.

Loại phạt đặt ở quy chuẩn trong Cài đặt (đổi theo yêu cầu khi đang làm): **theo mức** (tiền cố định một lượt, nhân với số lượng khi ghi; quy chuẩn có **đơn vị tính** như lần, khách, phòng, cột `unit`). Quy chuẩn bỏ **mã**, thay bằng **ghi chú** không bắt buộc (cột `note`) hoặc **theo thực tế** (nhập số tiền khi ghi vi phạm). Ghi vi phạm chỉ chọn quy chuẩn; quy chuẩn theo thực tế mới hiện ô số tiền. Bỏ ô liên kết công thiếu: mọi vi phạm đều trừ tiền. Cần cột `hr_violation_rules.penalty_type` (một migration).

**Tăng ca** (`/hr/overtime`, quyền `hr_attendance`) là mục menu riêng ngay trên Bảng lương: quản lý thêm, sửa, xoá giờ tăng ca theo tháng, dùng chung bản ghi công loại `overtime` với Lịch & chấm công. Giờ kết thúc không sau giờ bắt đầu thì hiểu là sang ngày hôm sau. Tăng ca ngày lễ vẫn tính ở cột Lương công (đổi theo yêu cầu khi đang làm).

**Nghỉ không báo trước** (`hr_attendance.no_notice`): ngày nghỉ bình thường là nghỉ có báo trước. Không báo trước thì buồng phòng tính là 2 ngày nghỉ; CSKH mất lương ca đó và bị phạt thêm 2 lần lương của ca (số giờ ca × đơn giá giờ, cột Trừ), phải chọn ca bị nghỉ. Buồng phòng không chia nghỉ có lương hay không.

**Ngày nghỉ buồng phòng** (`/hr/leaves`, quyền `hr_attendance`) là mục menu liệt kê ngày nghỉ của buồng phòng theo tháng, chỉ hiện ngày nghỉ (không hiện tiền); thêm, sửa, xoá được (đổi theo yêu cầu khi đang làm).

**Lương buồng phòng:** mỗi mức lương có số ngày nghỉ mỗi tháng (`hr_employment_terms.monthly_days_off`) và một khung giờ làm cố định cho mọi ngày. Lương một ngày = lương tháng ÷ số ngày của tháng (đổi ngày 05/12/2026, trước đó trừ số ngày được nghỉ khỏi số chia); đơn giá giờ của tăng ca, ngày lễ, lệch giờ cũng suy từ lương một ngày này. Nghỉ ít hơn được cộng, nghỉ nhiều hơn bị trừ, cả hai nằm ở cột Lương công. Vào hoặc nghỉ việc giữa tháng: lương và số ngày được nghỉ chia theo số ngày làm (số ngày làm tròn). Mức đang áp dụng ở ngày làm cuối tháng quyết định cách tính cả tháng; mức cũ không có số ngày nghỉ vẫn tính theo thứ nghỉ trong lịch tuần.

## Lịch & chấm công

Ở chế độ Lịch tháng, bấm giờ ca mở popup nhỏ sửa được cả ca lẫn công: Mẫu ca, Bắt đầu/Kết thúc ca, Giờ vào (con trỏ đặt sẵn), Giờ ra, Lưu và Xoá. Popup không có nút mở bảng chi tiết của ngày (bỏ theo yêu cầu khi đang làm). Ca đã chấm công vẫn đổi được giờ (giờ thực tế giữ nguyên, đi trễ/về sớm tính lại theo ca mới), không đổi được nhân viên hay ngày. Ngày có nhiều ca và chế độ Dòng vẫn dùng popup cũ.

Chế độ Dòng gom theo ngày (một dòng tiêu đề mỗi ngày), mỗi người một dòng: Nhân viên (chấm màu bộ phận), Ca, Giờ vào – ra, Trạng thái (chip), Giờ tính lương, nút Sửa. Không có CSKH trong bộ lọc thì ẩn các cột ca và giờ.

Mỗi ngày trên Lịch tháng chia theo bộ phận, màu khớp tiêu đề khối bộ phận ở Bảng lương (Buồng phòng xanh lá, CSKH cam; ngày nghỉ đỏ nhạt), có chú thích phía trên. Thẻ có vạch màu bên trái; tên bộ phận chỉ hiện trong ô khi ngày đó có cả hai bộ phận. Cả thẻ ca bấm được; kéo thẻ để đổi ngày (cảm ứng thì nhấn giữ). Đổi người làm ca nằm trong popup, lưu riêng với việc sửa giờ.

Bố cục và ký hiệu: xem mục "Thiết kế giao diện".

- Mỗi người đang làm trong tháng một dòng; ngày ngoài thời gian làm việc để trống, không bấm được. Cột tên đứng yên khi cuộn ngang.
- **CSKH:** ô hiện giờ ca. Ca đã qua mà chưa chấm công ghi "chưa chấm". Vào trễ hoặc ra sớm so với ca có dấu ⚠. Nghỉ KL/CL thay cho giờ.
- **Buồng phòng:** ngày làm theo lịch chuẩn hiện ✓ (ngày tương lai chỉ viền), ngày nghỉ tuần hiện "–", ghi đè bằng KL, CL, TC (tăng ca), Lễ, Lệch.
- Ca qua đêm đặt ở ngày bắt đầu (`22–06`), ngày hôm sau có dấu nối nhỏ "đến 06".
- Một ngày nhiều ca: hiện ca đầu và "+n".
- Chỉ xếp ca cho CSKH, như hiện nay; ca cũ của buồng phòng không hiện. Nút "+ Thêm ca" chỉ liệt kê CSKH.
- Bộ lọc nhóm: Tất cả, Buồng phòng, Chăm sóc khách hàng. Không có `month` thì mở tháng hiện tại.
- **Tổng:** CSKH là số ca và giờ được tính lương (dùng `getPaidSegments` ở `src/domain/hr-attendance.ts`, không viết lại quy tắc làm tròn). Buồng phòng là số ngày nghỉ và giờ tăng ca.
- Bấm một ô mở popup "người + ngày": liệt kê ca và bản ghi công của ngày đó, có nút thêm ca, ghi công, ghi nghỉ, sửa, xoá. Dùng lại popup ca hiện có; tách biểu mẫu chấm công trong `attendance-list.tsx` thành popup dùng lại. Lỗi hiện trong popup.
- Chú thích ký hiệu nằm ngay trên bảng. Trạng thái không chỉ phân biệt bằng màu.
- **Điện thoại:** chọn một ngày, xem danh sách người và trạng thái ngày đó; bấm vào mở cùng popup.

## Bảng lương

Bố cục: xem mục "Thiết kế giao diện".

| Cột | Loại dòng lương |
|---|---|
| Lương công | `base`, `shift`, `holiday`, `paid_leave` |
| Phụ cấp | `fixed_allowance` (phụ cấp cố định trong mức lương ở hồ sơ nhân viên) |
| Tăng ca | `overtime` (tự tính từ giờ tăng ca) |
| Thưởng | `bonus` (ghi tay: số dương, bắt buộc có lý do) |
| Điều chỉnh | `allowance` (ghi tay: cộng hoặc trừ, bắt buộc có lý do; trừ lưu số âm) |
| Trừ | `unpaid_leave`, `variance`, `violation` |
| Ứng | `advance` |

- Loại dòng không có trong bảng trên phải làm test đỏ, không được lặng lẽ bỏ qua.
- Bảng lương và trang Nhân viên chia hai khối theo bộ phận (Buồng phòng, Chăm sóc khách hàng); bảng lương mỗi khối có dòng cộng riêng, cuối bảng là tổng cộng (đổi theo yêu cầu khi đang làm).
- Trang Nhân viên hiện mức lương đang áp dụng (lương cơ bản, tăng ca, phụ cấp, ngày áp dụng) và có nút sửa, xoá từng dòng; hồ sơ hiện đủ các số của từng mức (đổi theo yêu cầu khi đang làm).
- Bấm tên ở trang Nhân viên mở hồ sơ trong popup chỉ xem (`/hr?employee=<id>`), nút bút mở một popup sửa toàn bộ (`&edit=1`): hồ sơ và mức lương, một nút Lưu; mức lương chỉ ghi khi có thay đổi; CSKH thấy bảng lịch sử thay đổi lương (ngày áp dụng, đơn giá giờ), ô lương chỉ mở khi thêm mức mới hoặc sửa một dòng; `/hr/<id>` vẫn là trang đầy đủ. Không dùng route chặn vì `[employeeId]` sẽ chặn nhầm các trang anh em như `/hr/payroll` (đổi theo yêu cầu khi đang làm).
- Mức lương có ô diễn giải phụ cấp (cột `hr_employment_terms.allowance_note`), hiện ở trang Nhân viên, hồ sơ và dòng phụ cấp của bảng lương (đổi theo yêu cầu khi đang làm).
- Hồ sơ nhân viên chọn ngân hàng từ danh sách VietQR có sẵn (`src/domain/banks.ts`), lưu tên viết tắt (đổi theo yêu cầu khi đang làm).
- Rê chuột (hoặc chạm) vào số ở cột Lương công, Phụ cấp, Tăng ca, Trừ, Ứng thấy từng khoản kèm liên kết sang trang gốc; các khoản này chỉ sửa ở trang gốc, bảng lương chỉ sửa khoản thưởng và điều chỉnh (đổi theo yêu cầu khi đang làm).
- Mỗi dòng có nút sửa (người chỉ xem hoặc kỳ đã chốt: nút xem) mở popup chi tiết (đổi theo yêu cầu khi đang làm): từng khoản, ngày dạng `dd/mm/yyyy`, thời lượng theo giờ, không hiện mã nguồn (UUID); giữ mức quy chuẩn đã ghi, số ứng đã thu và còn lại, liên kết hồ sơ và chấm công.
- Nút ghi ứng, vi phạm, thưởng, điều chỉnh nằm trong chi tiết, chọn sẵn người đó. Người không có dòng lương trong kỳ vẫn ghi được qua nút "Ghi khoản khác" ở đầu trang.
- Giữ khối "Chưa thể chốt", trạng thái chốt, mở lại kỳ và lịch sử phiên bản (cũng bỏ UUID, đổi định dạng ngày).

## Thiết kế giao diện

Làm theo skill `frontend-design`. Đây là công cụ nội bộ đã có quy chuẩn (`docs/front-end-design.md`), nên giữ nguyên phông, màu, bo góc và bố cục trang danh sách. Chỗ làm khác biệt duy nhất là **ô công** trên bảng tháng, mô phỏng bảng chấm công giấy: nhìn hình của ô là biết ngày đó đang ở bước nào.

### Màu và chữ (dùng biến sẵn có, không thêm phông)

| Vai trò | Giá trị |
|---|---|
| Đã ghi công | nền `--secondary` `#e8f2ed`, chữ `--accent-foreground` `#0a4f36` |
| Mới xếp, chưa tới ngày | nền trắng, viền liền `--primary` `#0f7652` |
| Đã qua mà chưa chấm | viền đứt hổ phách (`amber-600`), chữ `amber-900` |
| Nghỉ | nền `amber-100`, chữ `amber-900` |
| Nghỉ tuần, ngoài lịch | nền trong, dấu "–" `--muted-foreground` |
| Cột Chủ nhật / hôm nay | nền `--muted` `#ebf0ec` / viền trên 2px `--primary` ở đầu cột |

Be Vietnam Pro, mọi số dùng `tabular-nums`. Giờ trong ô 12px, ký hiệu 12px đậm vừa, tên người 14px. Hỗ trợ cả chế độ tối qua biến màu, không viết cứng mã hex trong component.

### Ký hiệu ô công

| Ô | Nghĩa |
|---|---|
| `✓` | buồng phòng đi làm theo lịch |
| `08` trên `16` | ca từ 8 đến 16 giờ (có phút thì `08:30`) |
| `22` trên `06`, góc có hình trăng | ca qua đêm |
| chấm nhỏ góc trên phải | vào trễ hoặc ra sớm |
| `KL` / `CL` / `N` | nghỉ không lương / có lương / nghỉ (người chỉ có quyền Lịch) |
| `✓` kèm `+2h` | tăng ca |
| `Lễ`, `Lệch` | đi làm lễ, lệch giờ |

Mỗi ô là một nút, vùng bấm tối thiểu 36×40px, có tên đọc được cho trình đọc màn hình, ví dụ "Mẫu B, thứ Tư 04/11, ca 08:00–16:00, đã ghi, vào trễ". Trạng thái luôn phân biệt bằng hình hoặc chữ, không chỉ bằng màu. Chú thích một dòng đặt ngay trên bảng.

### Bố cục Lịch & chấm công (từ `lg` trở lên)

```
Lịch & chấm công                                              [+ Thêm ca]
┌ Đang làm hôm nay ┬ Ca chưa chấm ┬ Ngày nghỉ trong tháng ┬ Giờ tính lương ┐
│ 2 người          │ 0 ca         │ 2 ngày                │ 135,5 giờ      │
└──────────────────┴──────────────┴───────────────────────┴────────────────┘
‹ Tháng 11/2026 ›  Hôm nay   [Tất cả nhóm ▾]
chú thích: ✓ đi làm · viền = đã xếp · viền đứt = chưa chấm · KL, CL nghỉ · • trễ/sớm
┌───────────────┬────┬────┬────┬─────┬──────────────┐
│ Nhân viên     │CN 1│T2 2│T3 3│  …  │ Tổng         │
│ Buồng phòng   │    │    │    │     │              │
│  Mẫu A        │ –  │ ✓  │ ✓  │     │ nghỉ 2 · +2h │
│ CSKH          │    │    │    │     │              │
│  Mẫu B        │ –  │08/16│ – │     │ 17 ca·135,5h │
├───────────────┼────┼────┼────┼─────┼──────────────┤
│ Số người làm  │ 0  │ 2  │ 1  │     │              │
└───────────────┴────┴────┴────┴─────┴──────────────┘
```

- Dải tổng quan đúng quy chuẩn trang danh sách, tính theo bộ lọc. Người chỉ có quyền Lịch bỏ hai ô "Ca chưa chấm" và "Giờ tính lương".
- Người xếp theo hai nhóm, mỗi nhóm một dòng tiêu đề.
- Dòng cuối "Số người làm" trả lời câu hỏi hôm đó có ai (đề xuất thêm so với hai trang cũ).
- Cột tên (160px) và cột Tổng (120px) đứng yên; phần ngày cuộn ngang, mỗi cột tối thiểu 36px. Mở tháng hiện tại thì cuộn sẵn tới hôm nay.
- Bảng trong card `rounded-2xl border`, không bóng. Tên căn trái, ô ngày căn giữa, tổng căn phải.

### Popup "người + ngày"

```
Mẫu B · Thứ Tư 04/11/2026
Ca 08:00–16:00                                         [Sửa ca] [Xoá]
Đã ghi: vào 08:15, ra 16:00 · trễ 15 phút, tính 7,5 giờ [Sửa]   [Xoá]
[Ghi nghỉ]  [Thêm ca]                                  [Ghi công]
```

Một nút chính tuỳ trạng thái: chưa chấm thì "Ghi công", chưa có gì thì "Thêm ca" (CSKH) hoặc "Ghi nghỉ" (buồng phòng). Bấm nút thì biểu mẫu thay chỗ trong cùng hộp thoại, có "Quay lại", không mở hộp thoại chồng. "Ghi công" điền sẵn giờ ca. Ô trong biểu mẫu dùng `OptionSelect`, `date-field`; không dùng `<select>` native.

### Điện thoại

```
‹ Tháng 11/2026 ›
‹ Thứ Tư 04/11 ›        (dải 7 ngày cuộn ngang)
Mẫu A          ✓ Đi làm
Mẫu B          08:00–16:00
               Đã ghi · trễ 15 phút
```

Dải tổng quan 2 cột. Mỗi người một dòng hai tầng, bấm cả dòng để mở popup.

### Bảng lương

```
Bảng lương                                       [Ghi khoản khác] [Chốt kỳ]
┌ Còn phải trả   ┬ Nhân viên ┬ Ứng thu hồi  ┬ Thiếu dữ liệu ┐
│ 12.170.000 ₫   │ 2 người   │ 1.500.000 ₫  │ 0 mục         │
└────────────────┴───────────┴──────────────┴───────────────┘
‹ Tháng 11/2026 ›  Hôm nay      [Bản nháp]
Nhân viên     Lương công  Phụ cấp  Thưởng  Điều chỉnh       Trừ         Ứng    Còn trả
Mẫu A          7.500.000  500.000  80.000           0  −300.000  −1.000.000  6.780.000  ✎
  Buồng phòng
Mẫu B          5.740.000        0       0     200.000   −50.000    −500.000  5.390.000  ✎
  CSKH
Tổng          13.240.000  500.000  80.000     200.000  −350.000  −1.500.000 12.170.000
```

- Số căn phải, dùng `formatVND`; "Còn trả" đậm; số trừ có dấu "−", không tô đỏ; bằng không in 0.
- "Thiếu dữ liệu" khác 0 thì khối "Chưa thể chốt" hiện ngay dưới dải tổng quan, mỗi mục nói thiếu gì của ai.
- Một nút chính: "Chốt kỳ" (đã chốt thì "Mở lại kỳ", kiểu viền). Chốt có hộp xác nhận, xong báo "Đã chốt kỳ".
- Dưới `xl`: mỗi người nhiều dòng (tên và còn trả; các dòng dưới là sáu khoản), nút sửa mở popup chi tiết.

### Trạng thái rỗng, lỗi, chuyển động

- Chưa có nhân viên: "Thêm nhân viên đầu tiên" kèm nút tới trang Nhân viên (chỉ người có quyền sửa hồ sơ).
- Tháng chưa có ca và công: bảng vẫn hiện đủ ô, không thay bằng màn trống.
- Lỗi lưu hiện trong hộp thoại, giữ nguyên dữ liệu đã nhập.
- Không hiệu ứng khi tải trang. Chỉ có chuyển động mở hộp thoại; tôn trọng chế độ giảm chuyển động.

## Dùng chung

- Một thành phần chuyển tháng `‹ Tháng 11/2026 ›` + "Hôm nay" trong `src/components/list/`, dùng cho cả hai màn.
- Ngày dùng `formatDateVN`; giờ dạng `HH:mm`.
- Theo `docs/front-end-design.md`.

## Quyền

- Trang Lịch & chấm công mở được khi xem được `hr_schedule` **hoặc** `hr_attendance`; mục menu theo cùng điều kiện.
- Chỉ `hr_schedule`: thấy ca và "Nghỉ" (không loại), không thấy giờ thực tế, ⚠, "chưa chấm", cột giờ. Đây là cách sửa lỗi hiện tại và giữ ý định không lộ loại công.
- `hr_attendance`: thấy đầy đủ công.
- Thêm, sửa, xoá ca cần quyền sửa `hr_schedule`; ghi công cần quyền sửa `hr_attendance`. Server giữ nguyên các kiểm quyền.
- **Ngoại lệ mới:** để biết ngày nào buồng phòng làm, người xem được lịch hoặc công nhận thêm các thứ làm việc trong tuần theo ngày hiệu lực, không kèm lương, giờ hay phụ cấp. Hiện truy vấn lịch chuẩn đòi quyền `hr`. Họ cũng nhận thêm ngày vào làm và ngày nghỉ việc, để ô ngoài thời gian làm việc được để trống.

## Ràng buộc

- Dựng trên commit `acc824e3` của `codex/hr` (chưa đẩy lên remote), trong nhánh của phiên này; không sửa thư mục làm việc của Codex.
- Bảng tháng ghép ca và công nên đặt ở `hr-attendance` (tầng 4, được dùng cổng giao diện của `hr-schedule`, tầng 3). Phần dựng dữ liệu ô là hàm thuần trong `domain/` để kiểm được.
- Lịch tháng hiện có vẫn dùng cho "Lịch của tôi".
- Cập nhật `tests/e2e/hr.spec.ts` và `docs/architecture.md`. Theo `CLAUDE.md`: viết test nhưng chỉ chạy khi chuẩn bị PR.
- Không ghi database chính; dữ liệu mẫu dùng xong phải xoá.

## Để người làm quyết

Biểu tượng menu, hình trăng và chấm trễ cụ thể, cách chia component.
