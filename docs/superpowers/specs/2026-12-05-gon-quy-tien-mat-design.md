# Gọn trang Quỹ tiền mặt ngắn hạn

## Mục đích

Trang rườm rà, khó hiểu, khó thao tác. Cần ít hàng điều khiển hơn và mỗi dòng chỉ có một việc rõ ràng.

## Thanh điều khiển

- Hàng tab: **Sổ giao dịch · Chờ xử lý · Nhân viên ứng · Tiền dư khách**; chỉ "Chờ xử lý" có số đếm.
- Dưới tab là một thanh lọc. Toà, phòng nằm trong thanh này và vẫn áp dụng cho cả bốn tab.
- Ô phòng chỉ hiện sau khi chọn toà (hoặc khi chỉ có một toà).
- Bỏ ô "Tất cả loại giao dịch" vì "Bộ lọc" đã có.

## Thao tác từng tab

Mỗi dòng một nút chính; việc phụ, Sửa, Xoá gom vào "⋯" (ngoại lệ so với quy ước biểu tượng Sửa, Xoá).

- **Sổ giao dịch:** bảng "Tổng hợp theo toà" đóng sẵn; "Ghi bởi" gộp vào nội dung, "Tác động quỹ" gộp vào số tiền. Không có nút xử lý trên dòng: nộp quỹ, thối tiền ở tab "Chờ xử lý", hoàn ứng ở tab "Nhân viên ứng"; "⋯" gồm Sửa, Xoá; "Huỷ thối" nằm trong hộp thoại Sửa. Khoản nhân viên ứng tiền thối gộp vào dòng thu (dữ liệu vẫn là hai bản ghi; đổi người ứng bằng cách huỷ thối rồi thối lại). Khoản ứng đã vào thực chi lương ghi "Chờ chi lương".
- **Chờ xử lý:** khoản vừa trong hộp vừa chưa thối có một nút "Thối & nộp quỹ" (mở hộp thoại thối tiền); "Chỉ nộp quỹ" trong "⋯".
- **Nhân viên ứng:** mỗi nhân viên một dòng, bấm xem chi tiết; "Hoàn tất cả"; hai lựa chọn "Chờ hoàn", "Đã hoàn".
- **Tiền dư khách:** ô tìm khách và ô "Hiện cả khoản đã dùng hết"; lịch sử thu thành "n lần dùng"; nút chính "Sử dụng". Bỏ "Bộ lọc" ở tab này.

"Hoàn tất cả" chạy trong một giao dịch database: một khoản lỗi thì không khoản nào đổi. Khoản đã vào thực chi lương không nằm trong lượt hoàn.

## Cách làm đã chọn

1. Chỉ sắp xếp lại thanh điều khiển: rẻ, nhưng thao tác vẫn rối.
2. **Gọn cả thanh điều khiển và thao tác từng tab (đã chọn).**

## Không làm

- Không thêm cách ghi trực tiếp một khoản nhân viên ứng.
- Không đổi cách tính quỹ, hộp thoại thu chi, quyền.
