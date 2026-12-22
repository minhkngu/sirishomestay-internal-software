# Phiếu thanh toán chỉ có tổng và khoản chi chung — thiết kế

Trạng thái: **đã duyệt** (22/12/2026). Làm trên nhánh `feat/quyen-tai-chinh`.

## 1. Ý định

Khi lập phiếu gồm nhiều khoản nhỏ (ví dụ ba sự cố cùng một đợt sửa), người lập chỉ biết **tổng tiền**, không có giá từng khoản. Form hiện bắt nhập tiền từng khoản và tổng chỉ là phép cộng. Web này dùng cho cả hệ thống, nên khoản thu chi cũng **không nhất thiết thuộc một cơ sở**. Mục đích: lập phiếu bằng một tổng tiền, không phải bịa giá từng khoản và không phải chọn cơ sở khi không cần.

## 2. Mục tiêu, ngoài phạm vi

**Mục tiêu**
- Phiếu **Sửa chữa** và **Khác** có chế độ **Chỉ nhập tổng**: một ô tổng, các khoản không có ô tiền.
- Người duyệt, người chi chỉnh được tổng kèm lý do.
- Khoản chi (Thu chi) có thể **chung**, không thuộc cơ sở nào. Khoản chung chỉ **quản trị viên** và **người xem được tất cả toà** thấy.
- Chọn cơ sở là tuỳ chọn ở khoản **Khác** nhập tay và ở form thêm khoản chi.
- Phiếu cũ và phiếu nhập tiền từng khoản chạy y như hiện nay.

**Ngoài phạm vi (cố ý chưa làm)**
- Mua hàng, Hoàn ứng, Hoàn tiền khách: vẫn nhập tiền từng khoản.
- Trộn khoản có tiền với khoản không tiền trong một phiếu.
- Khoản **thu** theo hợp đồng, hoá đơn: luôn thuộc cơ sở của hợp đồng nên không đổi (tôi quyết).
- So tổng với giá gốc của sự cố, bảo trì.

**Phải tránh:** phiếu cũ hiện sai số; Thu chi ghi sai tổng; chi hai lần một sự cố; người ngoài phạm vi thấy khoản chung.

## 3. Các hướng đã cân nhắc

| Hướng | Được | Mất | Kết quả |
|---|---|---|---|
| Nhập tổng, hệ thống chia xuống từng khoản | Không đổi luồng chi | Số từng khoản là số chia | Không chọn |
| **Phiếu chỉ có tổng** | Đúng thực tế | Đổi cách chi, hoàn, điều chỉnh, hiển thị | **Chọn (người dùng quyết)** |
| Chỉ tổng cho mọi loại khoản | Một luật chung | Mua hàng, hoàn ứng, hoàn tiền khách cần số từng khoản | Không chọn |

Cho **Sửa chữa và Khác** (người dùng quyết): lúc chi chúng chỉ ghi một dòng Thu chi; sự cố, bảo trì chỉ bị khoá để không chi lần hai.

Cơ sở của dòng Thu chi duy nhất:

| Cách | Được | Mất | Kết quả |
|---|---|---|---|
| Bắt chọn một cơ sở ghi chi | Không đổi bảng Thu chi | Người lập phải chọn khi không cần; cơ sở được chọn gánh hết | Không chọn |
| **Cho dòng chi chung, không cơ sở** | Không phải chọn; hợp một hệ thống nhiều toà | Đổi cột, rà quyền và báo cáo | **Chọn (người dùng quyết)** |
| Phiếu chỉ tổng không ghi Thu chi | Không đụng Thu chi | Báo cáo chi thiếu số chuyển khoản | Không chọn |

## 4. Khoản chi chung

- Cột cơ sở của bảng chi (`expenses.facility_id`) cho phép trống (migration bằng `npm run db:generate`). Trống nghĩa là **chung**.
- Phạm vi nhìn thấy: khoản chung chỉ thấy bởi quản trị viên và người có quyền Thu chi **và** xem được tất cả toà. Thêm `allFacilities` vào `AccessContext`, tính lúc nạp quyền: đúng khi người đó có mặt ở mọi cơ sở đang có (tôi quyết cách tính).
- Báo cáo theo cơ sở không cộng khoản chung; danh sách Thu chi hiện khoản chung với nhãn **Chung** cho người được thấy.
- Form thêm khoản chi: ô cơ sở tuỳ chọn, để trống là Chung. Phòng chỉ chọn được khi có cơ sở.
- Khoản chi gắn phiếu thanh toán: cơ sở của dòng Thu chi là cơ sở chung duy nhất của các khoản nếu mọi khoản đều có cùng một cơ sở; ngược lại là **Chung** (tôi quyết, không hỏi người lập).

## 5. Phiếu chỉ có tổng

**Form.** Phiếu Sửa chữa hoặc Khác có công tắc **Chỉ nhập tổng**: ẩn ô tiền từng khoản, hiện ô **Tổng tiền**. Đổi chế độ không mất khoản đã chọn. Từ từng khoản sang tổng thì điền sẵn tổng đang cộng; ngược lại thì ô tiền để trống (tôi quyết). Khoản **Khác** nhập tay không bắt chọn cơ sở.

**Dữ liệu.** `data.lumpSum` (đồng nguyên dương) và `data.lumpAdjustment` (cùng dạng `Adjustment`). Khoản lưu `amount: 0`. `amount` của phiếu bằng `lumpSum`. Không có `lumpSum` là phiếu cũ. `data` là JSON nên không cần migration cho phần này.

**Luật khi lập.** Có tổng thì mọi khoản không mang tiền và loại phải là Sửa chữa hoặc Khác. Vẫn một loại, một người nhận mỗi phiếu.

**Quyền xem, duyệt, chi phiếu.** Giữ luật cơ sở hiện có (phải có quyền ở mọi cơ sở của các khoản). Phiếu **không khoản nào có cơ sở** là phiếu chung: chỉ quản trị viên và người xem được tất cả toà thấy, duyệt, chi (theo cùng luật mục 4).

**Khi chi.** Ghi **một** dòng Thu chi: số tiền bằng tổng, cơ sở theo mục 4, nội dung `mã phiếu · tên các khoản`, người nhận như cũ. Tiền mặt thì trừ sổ tiền mặt **một lần**. Phòng chỉ ghi khi mọi khoản cùng một phòng. Sự cố, bảo trì vẫn bị khoá.

**Điều chỉnh.** Người duyệt, người chi chỉnh **tổng** với lý do bắt buộc; lịch sử giữ giá cũ; chỉ khi chưa chi.

**Xoá phiếu đã chi, mở lại để chi lại.** Gỡ đúng một dòng Thu chi theo tổng và cơ sở.

**Hiển thị.** Chi tiết, xem nhanh, danh sách, tin Telegram: khoản liệt kê tên, ghi chú, ảnh, không số tiền; có dòng **Tổng**; điều chỉnh hiện "Tổng cũ → tổng mới".

## 6. Cái giá phải chấp nhận

- Thu chi chỉ có **một dòng cho cả đợt**: không còn chi phí riêng từng sự cố, từng phòng trong đợt (trừ khi cả đợt một phòng).
- Phiếu nhiều cơ sở ghi vào **Chung**, nên các cơ sở không thấy khoản đó trong Thu chi của mình và báo cáo theo cơ sở không cộng nó.
- Người ngoài nhóm "xem tất cả toà" không thấy khoản chung, kể cả phiếu họ đã lập (người lập vẫn thấy phiếu của mình như hiện nay, tôi quyết).

## 7. Kiểm thử

- Unit: luật lập phiếu chỉ tổng, tổng trước điều chỉnh, dòng tổng trong Telegram, `allFacilities`, cơ sở của dòng chi theo các khoản.
- Integration (PGlite): lập, duyệt, chi phiếu chỉ tổng ghi đúng một dòng Thu chi, tiền mặt trừ một lần; dòng Chung chỉ quản trị viên và người xem tất cả toà thấy, người một cơ sở không thấy; báo cáo theo cơ sở không cộng dòng Chung; chỉnh tổng có lý do, tăng revision; xoá phiếu đã chi gỡ đúng dòng; phiếu cũ không đổi hành vi; từ chối khi một khoản có tiền hoặc loại Mua hàng.
- E2E: lập phiếu ba sự cố với một tổng, duyệt, chi, thấy một dòng ở Thu chi; thêm khoản chi không chọn cơ sở.

## 8. Vị trí mã

- `db/schema/cashbook.ts` (cột trống được), `cashbook` (`schemas.ts`, `service.ts`, `ui/expense-dialog.tsx`, `ui/cashbook-list.tsx`), `domain/access.ts` + `platform/server/load-context.ts` + `sandbox/resolve.ts` (`allFacilities`), `dashboard/server/telegram-digests.ts` (đọc bảng chi).
- `payments`: `domain/payment-request.ts`, `server/requests/{schemas,draft,pay,adjust,undo,payout-edit,notify}.ts`, `ui/{request-form,line-card,request-detail,request-peek,request-dialogs}.tsx`.
- Chỗ đọc `line.amount` (khoảng 56) phải rà từng chỗ.

## 9. Rủi ro và việc để người xây

- Phần Thu chi chung là thay đổi rộng hơn phiếu chỉ tổng; nên làm trước và kiểm riêng (cột trống, quyền, báo cáo) rồi mới làm phiếu chỉ tổng.
- Cộng tiền từ khoản ra 0 với phiếu chỉ tổng: rà mọi `reduce` trên `line.amount` (form, `request-dialogs`, `totalBeforeAdjustment`).
- `removeRequestExpenses` khớp theo số tiền và cơ sở; truyền đúng `[{facilityId: facility hoặc null, amount: lumpSum}]` và xử lý so sánh với null.
- `assertRoomInFacility` và `assertCan(ctx, 'cashbook', facilityId)` phải xử lý cơ sở trống.
- `payout-edit.ts` (đổi hình thức chi, mở lại): kiểm nó dùng số từng khoản ở đâu.
- Quyền trong chế độ xem thử (`sandbox`) cũng cần có `allFacilities`.
