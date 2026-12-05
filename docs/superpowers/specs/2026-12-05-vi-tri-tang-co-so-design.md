# Chọn vị trí theo tầng, khu vực của cơ sở

## Mục đích

Mỗi cơ sở đã khai được "Vị trí khu chung" (Tầng 1, Sân thượng, Hầm xe…). Nhân viên cần chọn đúng các vị trí này khi ghi tài sản, hàng mua và sự cố, để biết đồ hoặc chỗ hỏng nằm ở đâu mà không phải gõ tay.

## Phạm vi

Một ô vị trí, các lựa chọn theo thứ tự: Kho (nếu màn đó có) → các vị trí khu chung của cơ sở → "Khu chung khác…" (hoặc "Khu chung" khi cơ sở chưa khai vị trí nào) → các phòng → "Chưa xếp" (nếu màn đó có).

| Màn | Hiện nay | Sau khi sửa |
|---|---|---|
| Nhập tài sản, cập nhật tồn | Đã có vị trí khu chung | Không đổi |
| Chuyển tài sản | Kho, Khu chung, phòng | Thêm vị trí khu chung |
| Xác nhận hàng về (mua hàng) | Kho, Khu chung, phòng, Chưa xếp | Thêm vị trí khu chung |
| Phân bổ tài sản trong lô | Chọn loại rồi gõ tay | Thêm vị trí khu chung vào ô "Đặt vào" |
| Tạo và sửa sự cố | Phòng hoặc "Khu chung" | Thêm vị trí khu chung |
| Danh sách, chi tiết, xem nhanh sự cố | "Khu chung" | Hiện tên vị trí, ví dụ "Tầng 3" |

Chọn "Khu chung khác…" thì gõ tay vị trí, như cách nhập tài sản hiện nay.

## Không làm

- Bảo trì định kỳ, quỹ tiền mặt ngắn hạn, thu chi.
- Tự sinh tầng từ ô "Tầng" của phòng, hay nhập sẵn tầng cho cơ sở. Danh sách vị trí vẫn do người dùng khai ở trang Cơ sở.
- Đổi tên vị trí ở trang Cơ sở không sửa lại bản ghi cũ.

## Cách làm đã chọn

Đã xét:

1. **Tài sản, mua hàng, chuyển tài sản, sự cố** (đã chọn): đúng nơi cần biết đồ hoặc chỗ hỏng ở đâu; chỉ thêm một cột.
2. **Mọi nơi có chọn phòng:** đầy đủ hơn nhưng sửa nhiều form và bảng hơn.

Lưu vị trí khu chung theo đúng cách tài sản đang dùng: loại "khu chung" kèm tên vị trí dạng chữ.

- Tài sản, mua hàng: dùng `locationNote` đã có, không đổi database.
- Sự cố: thêm cột `incidents.location_area` (chữ, mặc định rỗng) bằng migration mới. Có phòng thì cột này rỗng.
- Phần dựng danh sách lựa chọn và tách giá trị đang viết lặp trong `assets`; đưa vào `src/domain/` để mua hàng và sự cố dùng chung.

## Kiểm tra

Cập nhật test liên quan (chưa chạy, theo quy ước của dự án); chạy typecheck; xem trên web từng màn với một cơ sở có vị trí và một cơ sở chưa có.
