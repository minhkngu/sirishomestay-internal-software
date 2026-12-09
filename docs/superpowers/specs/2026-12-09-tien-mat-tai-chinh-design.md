# Sổ tiền mặt của tài chính

## Mục đích
Bộ phận tài chính có tab **Tiền mặt** (`/finance-cash`) để theo dõi số dư tiền mặt dùng chi phiếu thanh toán. Tách hẳn với Quỹ tiền mặt ngắn hạn.

## Cách hoạt động
- Số dư chung toàn công ty (không chia cơ sở) = nạp − rút − chi. Không lưu số dư; tính từ bảng `finance_cash_entries` (`topup`, `withdraw`, `payment`).
- **Nạp, rút:** tài chính nhập tay (ngày, số tiền, ghi chú nguồn). Rút không được vượt số dư. Xoá được dòng nhập tay nhầm; dòng nạp đã bị chi hết thì không xoá được vì số dư sẽ âm.
- **Chi:** khi chi phiếu thanh toán mà khoản được chọn **Tiền mặt** (hình thức chi sửa chữa, khoản nhập tay; hoặc nguồn tiền mua hàng, hoàn ứng), mỗi khoản tự ghi một dòng `payment` kèm mã phiếu và trừ số dư. Số dư không đủ thì từ chối cả phiếu, nói rõ còn bao nhiêu, cần bao nhiêu. Chuyển khoản không đụng tới sổ.
- Tiền mặt chi phiếu **không còn** trừ Quỹ tiền mặt ngắn hạn. Mua hàng chi tiền mặt chỉ ghi thanh toán của lô; hoàn ứng chi tiền mặt ghi hoàn ngoài quỹ ngắn hạn.
- **Xoá phiếu đã chi (quản trị viên):** popup hỏi khoản tiền đã chi xử lý thế nào. Hoàn: gỡ các khoản đã ghi và xoá các dòng chi của phiếu, số dư tăng lại. Giữ nguyên: chỉ xoá phiếu, giữ dòng chi, ghi chú đứng đầu "Phiếu đã xoá, tiền không hoàn về", mất liên kết tới phiếu. Cả hai ghi nhật ký.
- Ghi đồng thời trong cùng transaction với việc chi phiếu, có khoá chung để hai lần chi cùng lúc không chi vượt số dư.

## Quyền
Dùng quyền **Chi tiền** (`payments_pay`) để xem và quản lý; quản trị luôn có. Thanh bên chỉ hiện mục Tiền mặt cho người có quyền này.

## Không làm
- Chia số dư theo cơ sở.
- Tự cộng tiền thu của khách vào sổ: tài chính nhập tay.
- Sửa dòng nhập tay (chỉ xoá rồi nhập lại).
