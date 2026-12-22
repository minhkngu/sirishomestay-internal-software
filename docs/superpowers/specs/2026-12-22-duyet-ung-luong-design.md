# Duyệt ứng lương và trang Duyệt tập trung — thiết kế

Trạng thái: **đã duyệt** (22/12/2026). Làm trên nhánh `feat/quyen-tai-chinh`.

## 1. Ý định

Nhân viên tự gửi yêu cầu ứng lương từ tài khoản của mình; người có thẩm quyền duyệt, rồi nhân sự chi. Mọi đơn cần ai đó quyết định (đề nghị chi, sửa chấm công, ứng lương) nằm ở trang **Duyệt**, và duyệt hoặc từ chối được ngay tại dòng, không phải mở từng màn gốc.

Hiện nay nhân viên chỉ xem được khoản ứng ở `/my-advances`; chỉ người có quyền Bảng lương mới ghi khoản ứng (vào thẳng "Chờ chi"). Trang `/approvals` đã gộp ba loại đơn nhưng chỉ đọc.

## 2. Mục tiêu, ngoài phạm vi

**Mục tiêu**
- Nhân viên (có hồ sơ nhân sự liên kết) gửi, theo dõi, rút yêu cầu ứng lương.
- Luồng ba bước như đề nghị chi: **gửi → duyệt → chi**; từ chối có lý do.
- Trang Duyệt có nút **Duyệt** và **Từ chối** ở từng dòng cho cả ba loại đơn.
- Người duyệt nhận tin Telegram có nút Duyệt, Từ chối; nhân viên nhận tin kết quả.

**Ngoài phạm vi (cố ý chưa làm)**
- Hạn mức ứng (theo lương, theo tháng), nhiều cấp duyệt.
- Nút **Chi** tại dòng: chi cần chọn hình thức và đính biên nhận nên vẫn mở màn gốc.
- Số đơn trên menu Duyệt (tôi từng đề xuất, bỏ để khỏi thêm truy vấn ở mọi trang).
- Phiếu kín cho lương và chi bên ngoài (tách làm sau).

**Phải tránh:** khoản ứng chưa được duyệt bị trừ vào lương (xem mục 6).

## 3. Các hướng đã cân nhắc

| Hướng | Được | Mất | Kết quả |
|---|---|---|---|
| Hai bước: gửi, rồi nhân sự duyệt và chi luôn | Ít bước | Người chi cũng là người duyệt | Không chọn |
| **Ba bước: gửi, duyệt, chi** | Tách người duyệt khỏi người chi, giống đề nghị chi | Thêm một trạng thái và một cài đặt | **Chọn (người dùng quyết)** |
| Ứng lương đi qua phiếu Đề nghị chi | Dùng lại luồng có sẵn | Phiếu chi không có biên nhận, bảng trừ lương, tháng bắt đầu trừ của ứng lương | Không chọn (tôi quyết) |

Trang Duyệt: chọn duyệt và từ chối ngay tại dòng; **Chi** giữ mở màn gốc (tôi quyết, lý do ở mục 2).

## 4. Luồng và trạng thái

`requested` (Chờ duyệt) → `pending` (Chờ chi, tức đã duyệt) → `paid` (Đã chi). Nhánh phụ: `requested` → `rejected` (Bị từ chối, có lý do) hoặc `cancelled` (Đã rút, do chính nhân viên).

- Giữ nguyên `pending` và `paid` hiện có để không phải đổi dữ liệu cũ; chỉ thêm `requested`, `rejected`, `cancelled`.
- Khoản do người có quyền Bảng lương ghi trực tiếp vẫn vào thẳng `pending`, như hiện nay (tôi quyết; người ghi chịu trách nhiệm, đã có nhật ký).
- Yêu cầu ở `requested` không sửa được và nhân sự không chi được; chỉ người duyệt quyết, hoặc nhân viên rút.
- Mỗi nhân viên chỉ có **một** yêu cầu `requested` cùng lúc (tôi quyết, tránh gửi trùng).

## 5. Dữ liệu

Bảng `hr_salary_advances` thêm cột: `reason` (lý do xin ứng, bắt buộc với yêu cầu của nhân viên), `decided_by`, `decided_at`, `reject_reason`. Ràng buộc trạng thái mở rộng thành năm giá trị.

Yêu cầu của nhân viên: `employeeId` là hồ sơ của chính họ; số tiền là số đồng nguyên dương; hình thức tiền mặt hoặc chuyển khoản; `paidOn` là **ngày cần** (không trước hôm nay); tháng bắt đầu trừ tính theo quy tắc hiện có (`withStartMonth`). Nhân sự có thể sửa ngày và tháng trừ ở bước chi.

## 6. Tính lương không được trừ khoản chưa chi

`payroll/service.ts` đang đọc mọi khoản ứng của nhân viên mà không lọc trạng thái. Phải lọc chỉ lấy `pending` và `paid`, nếu không `requested`, `rejected`, `cancelled` sẽ bị trừ vào lương. Nút đổi trạng thái của nhân sự (`setSalaryAdvanceStatus`) chỉ nhận `pending` và `paid`.

## 7. Quyền

| Việc | Ai làm được |
|---|---|
| Gửi, xem, rút yêu cầu của mình | Mọi tài khoản có hồ sơ nhân sự liên kết (không cần quyền riêng) |
| Duyệt, từ chối | Người trong danh sách "Người duyệt ứng lương" (Cài đặt → Telegram & Duyệt, cùng kiểu người duyệt sửa chấm công). Chưa chọn ai: người có quyền **Duyệt chi** và quản trị viên. Không tự duyệt yêu cầu của mình, trừ quản trị viên (tôi quyết) |
| Chi, sửa khoản đã duyệt | Quyền Bảng lương (như hiện nay) |
| Thấy yêu cầu trên trang Duyệt | Người gửi (của mình), người duyệt (mọi yêu cầu), quyền xem Bảng lương (tất cả) |

Hồ sơ nhân sự không gắn cơ sở, nên quyền Duyệt chi ở đây **không xét cơ sở**: người có quyền duyệt được mọi yêu cầu ứng lương (tôi quyết).

Người duyệt thấy tên, số tiền, hình thức, ngày cần, lý do; không thấy bảng lương nếu không có quyền Bảng lương.

## 8. Giao diện

- **Nhân viên, `/my-advances`:** nút **Gửi yêu cầu ứng lương** mở popup (số tiền, hình thức, ngày cần, lý do). Danh sách có cột trạng thái; còn Chờ duyệt thì có nút **Rút**; bị từ chối thì thấy lý do.
- **Trang Duyệt:** ba loại đơn đều có nút **Duyệt** và **Từ chối** (hộp thoại nhập lý do) ở dòng khi người xem có quyền; đơn chờ chi có nút **Chi** mở màn gốc. Xử lý xong dòng tự cập nhật (`router.refresh()`).
- **Cài đặt:** mục chọn "Người duyệt ứng lương", làm theo mục người duyệt sửa chấm công.

## 9. Telegram

- Yêu cầu mới: tin có nút **Duyệt**, **Từ chối** (tiền tố `ad:`) tới nhóm có quy tắc `advance_request` và từng người duyệt đã liên kết; mở mini app qua `ad_<id>` tới trang Duyệt.
- Kết quả (duyệt, từ chối kèm lý do, đã chi): tin riêng cho nhân viên nếu đã liên kết Telegram.
- Tin "chờ chi" cho nhân sự: chưa làm, họ thấy trên trang Duyệt.
- Trong chế độ xem thử quyền, Telegram bị chặn sẵn.

## 10. Kiểm thử

- Unit: quy tắc `canDecideAdvance` (người duyệt, tự duyệt, chưa chọn ai, quản trị viên), nhãn trạng thái.
- Integration (PGlite): gửi, duyệt, từ chối, rút, chi; mỗi nhân viên một yêu cầu chờ; không tự duyệt; người ngoài danh sách không duyệt được; nhân sự không chi được khi còn `requested`; **bảng lương chỉ trừ `pending` và `paid`**; feed trang Duyệt đúng người đúng thấy; nút Telegram `ad:`.
- E2E: nhân viên gửi yêu cầu, quản trị viên duyệt ngay tại trang Duyệt, nhân sự chi.

## 11. Vị trí mã

Theo `docs/architecture.md`: luồng yêu cầu ở `hr-payroll` (tầng 5, `server/adjustments/`, miền `domain/advance-request.ts`); trang Duyệt ở `approvals` (tầng 7) gọi nút duyệt của ba module qua `actions.ts` của chúng; tin Telegram theo mẫu `hr-attendance/server/corrections/`. Hỏi lại nếu phải vượt ranh giới module.

## 12. Rủi ro và việc để người xây quyết

- Lọc trạng thái trong tính lương (mục 6) là chỗ dễ sai nhất: phải có test chạy trước khi thêm trạng thái mới.
- Trang Duyệt gọi ba module khác nhau: mỗi loại có luật duyệt riêng (đề nghị chi theo cơ sở, sửa chấm công theo người duyệt đã chọn), nên nút ở dòng phải dùng đúng hàm kiểm quyền của từng loại.
- Nhãn "Từ chối" của đề nghị chi khớp với thao tác "trả lại" hiện có hay không: người xây kiểm khi làm.
