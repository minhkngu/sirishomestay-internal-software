<!-- no-html -->
# Mốc so sánh quyền hiện hành (đầu việc 01)

Tệp này sinh từ `tests/integration/baseline-access.test.ts` bằng đúng hàm nạp quyền và kiểm quyền của ứng dụng, trên DB thử cô lập. Khi đổi quyền ở các đầu việc 02–04, mọi dòng khác đi phải có giải thích đã duyệt; không sửa tay tệp này.

## 1. Hồ sơ thử

| Mã | Hồ sơ | Toà được gán | Quyền cấp riêng | Ghi chú |
|---|---|---|---|---|
| admin | Quản trị | Tất cả (quản trị) | — | Quản trị toàn hệ thống |
| letan | Lễ tân một toà | TD | tenants, contracts, meters, short_term_guests | Thảo Điền: khách thuê, hợp đồng, chỉ số, khách ngắn hạn |
| buongphong | Buồng phòng | TD | housekeeping, short_term_guests_view | Thảo Điền: dọn phòng và xem khách ngắn hạn |
| ketoan_chi | Kế toán chỉ chi | TD, BT | payments_pay | Cả hai toà đang mở: chỉ có quyền Chi tiền |
| nguoiduyet | Người duyệt | TD | payments, payments_approve | Thảo Điền: duyệt đề nghị chi |
| chixem | Người chỉ xem | TD | tenants_view, contracts_view, invoices_view, cashbook_view, rooms_view | Thảo Điền: chỉ các quyền Xem |
| chimau | Chỉ quản lý mẫu | TD | catalog | Thảo Điền: chỉ có Danh mục (mẫu sản phẩm) |
| nhanvien | Nhân viên đã liên kết | TD | — | Không quyền menu; có hồ sơ nhân sự nên thấy 6 trang Của tôi |
| khongcoso | Không gắn cơ sở | — | tenants, contracts, invoices, cashbook, purchasing | Có quyền nghiệp vụ nhưng chưa được gán toà nào |
| rutquyen | Từng bị rút quyền | TD | tenants, contracts | Vai trò Lễ tân có Chỉ số, nhưng đã rút riêng quyền Chỉ số khỏi tài khoản |
| quanly2 | Quản lý hai toà mở | TD, BT | tenants, contracts, invoices, cashbook, purchasing, assets, short_term_cash, payments | Gán Thảo Điền và Bình Thạnh; hệ thống còn một toà đã đóng |
| tatca | Quản lý đủ mọi toà | TD, BT, DONG | tenants, contracts, invoices, cashbook, purchasing, assets, short_term_cash, payments | Gán cả ba toà (kể cả toà đã đóng) nên được tính là Tất cả cơ sở |

Hệ thống thử có 3 toà (một toà đã đóng). Quyền "tất cả cơ sở" hiện được tính bằng số toà gán ≥ số toà đang có, kể cả toà đã đóng.

## 2. Menu nhìn thấy theo hồ sơ

| Mục menu | Đường dẫn | Quản trị | Lễ tân một toà | Buồng phòng | Kế toán chỉ chi | Người duyệt | Người chỉ xem | Chỉ quản lý mẫu | Nhân viên đã liên kết | Không gắn cơ sở | Từng bị rút quyền | Quản lý hai toà mở | Quản lý đủ mọi toà |
|---|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| Nhắc việc | `/` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Công việc | `/tasks` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Duyệt | `/approvals` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Phòng | `/rooms` | ✓ | — | — | — | — | ✓ | — | — | — | — | — | — |
| Cơ sở | `/facilities` | ✓ | — | — | — | — | — | — | — | — | — | — | — |
| Khách thuê | `/tenants` | ✓ | ✓ | — | — | — | ✓ | — | — | ✓ | ✓ | ✓ | ✓ |
| Hợp đồng | `/contracts` | ✓ | ✓ | — | — | — | ✓ | — | — | ✓ | ✓ | ✓ | ✓ |
| Chỉ số | `/meters` | ✓ | ✓ | — | — | — | — | — | — | — | — | — | — |
| Hoá đơn | `/invoices` | ✓ | — | — | — | — | ✓ | — | — | ✓ | — | ✓ | ✓ |
| Khách ngắn hạn | `/short-term-guests` | ✓ | ✓ | ✓ | — | — | — | — | — | — | — | — | — |
| Dọn phòng | `/housekeeping` | ✓ | ✓ | ✓ | — | — | — | — | — | — | — | — | — |
| Sự cố | `/incidents` | ✓ | — | — | — | — | — | — | — | — | — | — | — |
| Bảo trì định kỳ | `/maintenance` | ✓ | — | — | — | — | — | — | — | — | — | — | — |
| Tài sản | `/assets` | ✓ | — | — | — | — | — | — | — | — | — | ✓ | ✓ |
| Danh mục | `/catalog` | ✓ | — | — | — | — | — | ✓ | — | — | — | — | — |
| Mua hàng | `/purchasing` | ✓ | — | — | — | — | — | — | — | ✓ | — | ✓ | ✓ |
| Liên hệ | `/contacts` | ✓ | — | — | — | — | — | — | — | — | — | — | — |
| Đề nghị chi | `/payments` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Giao dịch khách dài hạn | `/cashbook` | ✓ | — | — | — | — | ✓ | — | — | ✓ | — | ✓ | ✓ |
| Quỹ kế toán | `/finance-cash` | ✓ | — | — | ✓ | — | — | — | — | — | — | — | — |
| Quỹ tiền mặt | `/short-term-cash` | ✓ | — | — | — | — | — | — | — | — | — | ✓ | ✓ |
| Nhân viên | `/hr` | ✓ | — | — | — | — | — | — | — | — | — | — | — |
| Lịch & chấm công | `/hr/timesheet` | ✓ | — | — | — | — | — | — | — | — | — | — | — |
| Ngày nghỉ | `/hr/leaves` | ✓ | — | — | — | — | — | — | — | — | — | — | — |
| Tăng ca | `/hr/overtime` | ✓ | — | — | — | — | — | — | — | — | — | — | — |
| Bảng lương | `/hr/payroll` | ✓ | — | — | — | — | — | — | — | — | — | — | — |
| Thực chi lương | `/hr/payments` | ✓ | — | — | — | — | — | — | — | — | — | — | — |
| Ứng lương | `/hr/advances` | ✓ | — | — | — | — | — | — | — | — | — | — | — |
| Vi phạm | `/hr/violations` | ✓ | — | — | — | — | — | — | — | — | — | — | — |
| Lịch & chấm công của tôi | `/my-schedule` | — | — | — | — | — | — | — | ✓ | — | — | — | — |
| Lương của tôi | `/my-payroll` | — | — | — | — | — | — | — | ✓ | — | — | — | — |
| Ngày nghỉ của tôi | `/my-leaves` | — | — | — | — | — | — | — | ✓ | — | — | — | — |
| Tăng ca của tôi | `/my-overtime` | — | — | — | — | — | — | — | ✓ | — | — | — | — |
| Ứng lương của tôi | `/my-advances` | — | — | — | — | — | — | — | ✓ | — | — | — | — |
| Vi phạm của tôi | `/my-violations` | — | — | — | — | — | — | — | ✓ | — | — | — | — |
| Người dùng | `/users` | ✓ | — | — | — | — | — | — | — | — | — | — | — |
| Cài đặt | `/settings` | ✓ | — | — | — | — | — | — | — | — | — | — | — |
| Mẫu giấy tờ | `/templates` | ✓ | — | — | — | — | — | — | — | — | — | — | — |
| Nhập dữ liệu | `/import` | ✓ | — | — | — | — | — | — | — | — | — | — | — |
| Nhật ký | `/audit` | ✓ | — | — | — | — | — | — | — | — | — | — | — |

Số mục thấy: Quản trị 34 · Lễ tân một toà 9 · Buồng phòng 6 · Kế toán chỉ chi 5 · Người duyệt 4 · Người chỉ xem 9 · Chỉ quản lý mẫu 5 · Nhân viên đã liên kết 10 · Không gắn cơ sở 9 · Từng bị rút quyền 6 · Quản lý hai toà mở 11 · Quản lý đủ mọi toà 11

## 3. Thao tác theo phạm vi bản ghi

Ô ✓ khi `can()` cho phép trên toà đó; khoản Chung cần thêm `seesAllFacilities`; "Mất cơ sở" là hồ sơ không thuộc toà nào (chỉ quản trị). Mỗi service còn có điều kiện riêng (trạng thái, người gửi), được kiểm ở đầu việc 04.

### Sửa hồ sơ khách thuê (`tenants`)

| Hồ sơ | Thảo Điền | Bình Thạnh | Toà đã đóng | Khoản Chung | Mất cơ sở |
|---|:-:|:-:|:-:|:-:|:-:|
| Quản trị | ✓ | ✓ | ✓ | ✓ | ✓ |
| Lễ tân một toà | ✓ | — | — | — | — |
| Buồng phòng | — | — | — | — | — |
| Kế toán chỉ chi | — | — | — | — | — |
| Người duyệt | — | — | — | — | — |
| Người chỉ xem | — | — | — | — | — |
| Chỉ quản lý mẫu | — | — | — | — | — |
| Nhân viên đã liên kết | — | — | — | — | — |
| Không gắn cơ sở | — | — | — | — | — |
| Từng bị rút quyền | ✓ | — | — | — | — |
| Quản lý hai toà mở | ✓ | ✓ | — | — | — |
| Quản lý đủ mọi toà | ✓ | ✓ | ✓ | ✓ | — |

### Sửa hợp đồng (`contracts`)

| Hồ sơ | Thảo Điền | Bình Thạnh | Toà đã đóng | Khoản Chung | Mất cơ sở |
|---|:-:|:-:|:-:|:-:|:-:|
| Quản trị | ✓ | ✓ | ✓ | ✓ | ✓ |
| Lễ tân một toà | ✓ | — | — | — | — |
| Buồng phòng | — | — | — | — | — |
| Kế toán chỉ chi | — | — | — | — | — |
| Người duyệt | — | — | — | — | — |
| Người chỉ xem | — | — | — | — | — |
| Chỉ quản lý mẫu | — | — | — | — | — |
| Nhân viên đã liên kết | — | — | — | — | — |
| Không gắn cơ sở | — | — | — | — | — |
| Từng bị rút quyền | ✓ | — | — | — | — |
| Quản lý hai toà mở | ✓ | ✓ | — | — | — |
| Quản lý đủ mọi toà | ✓ | ✓ | ✓ | ✓ | — |

### Sửa hoá đơn (`invoices`)

| Hồ sơ | Thảo Điền | Bình Thạnh | Toà đã đóng | Khoản Chung | Mất cơ sở |
|---|:-:|:-:|:-:|:-:|:-:|
| Quản trị | ✓ | ✓ | ✓ | ✓ | ✓ |
| Lễ tân một toà | — | — | — | — | — |
| Buồng phòng | — | — | — | — | — |
| Kế toán chỉ chi | — | — | — | — | — |
| Người duyệt | — | — | — | — | — |
| Người chỉ xem | — | — | — | — | — |
| Chỉ quản lý mẫu | — | — | — | — | — |
| Nhân viên đã liên kết | — | — | — | — | — |
| Không gắn cơ sở | — | — | — | — | — |
| Từng bị rút quyền | — | — | — | — | — |
| Quản lý hai toà mở | ✓ | ✓ | — | — | — |
| Quản lý đủ mọi toà | ✓ | ✓ | ✓ | ✓ | — |

### Ghi giao dịch khách dài hạn (`cashbook`)

| Hồ sơ | Thảo Điền | Bình Thạnh | Toà đã đóng | Khoản Chung | Mất cơ sở |
|---|:-:|:-:|:-:|:-:|:-:|
| Quản trị | ✓ | ✓ | ✓ | ✓ | ✓ |
| Lễ tân một toà | — | — | — | — | — |
| Buồng phòng | — | — | — | — | — |
| Kế toán chỉ chi | — | — | — | — | — |
| Người duyệt | — | — | — | — | — |
| Người chỉ xem | — | — | — | — | — |
| Chỉ quản lý mẫu | — | — | — | — | — |
| Nhân viên đã liên kết | — | — | — | — | — |
| Không gắn cơ sở | — | — | — | — | — |
| Từng bị rút quyền | — | — | — | — | — |
| Quản lý hai toà mở | ✓ | ✓ | — | — | — |
| Quản lý đủ mọi toà | ✓ | ✓ | ✓ | ✓ | — |

### Lập/sửa lô mua hàng (`purchasing`)

| Hồ sơ | Thảo Điền | Bình Thạnh | Toà đã đóng | Khoản Chung | Mất cơ sở |
|---|:-:|:-:|:-:|:-:|:-:|
| Quản trị | ✓ | ✓ | ✓ | ✓ | ✓ |
| Lễ tân một toà | — | — | — | — | — |
| Buồng phòng | — | — | — | — | — |
| Kế toán chỉ chi | — | — | — | — | — |
| Người duyệt | — | — | — | — | — |
| Người chỉ xem | — | — | — | — | — |
| Chỉ quản lý mẫu | — | — | — | — | — |
| Nhân viên đã liên kết | — | — | — | — | — |
| Không gắn cơ sở | — | — | — | — | — |
| Từng bị rút quyền | — | — | — | — | — |
| Quản lý hai toà mở | ✓ | ✓ | — | — | — |
| Quản lý đủ mọi toà | ✓ | ✓ | ✓ | ✓ | — |

### Sửa tài sản (`assets`)

| Hồ sơ | Thảo Điền | Bình Thạnh | Toà đã đóng | Khoản Chung | Mất cơ sở |
|---|:-:|:-:|:-:|:-:|:-:|
| Quản trị | ✓ | ✓ | ✓ | ✓ | ✓ |
| Lễ tân một toà | — | — | — | — | — |
| Buồng phòng | — | — | — | — | — |
| Kế toán chỉ chi | — | — | — | — | — |
| Người duyệt | — | — | — | — | — |
| Người chỉ xem | — | — | — | — | — |
| Chỉ quản lý mẫu | — | — | — | — | — |
| Nhân viên đã liên kết | — | — | — | — | — |
| Không gắn cơ sở | — | — | — | — | — |
| Từng bị rút quyền | — | — | — | — | — |
| Quản lý hai toà mở | ✓ | ✓ | — | — | — |
| Quản lý đủ mọi toà | ✓ | ✓ | ✓ | ✓ | — |

### Ghi quỹ tiền mặt vận hành (`short_term_cash`)

| Hồ sơ | Thảo Điền | Bình Thạnh | Toà đã đóng | Khoản Chung | Mất cơ sở |
|---|:-:|:-:|:-:|:-:|:-:|
| Quản trị | ✓ | ✓ | ✓ | ✓ | ✓ |
| Lễ tân một toà | — | — | — | — | — |
| Buồng phòng | — | — | — | — | — |
| Kế toán chỉ chi | — | — | — | — | — |
| Người duyệt | — | — | — | — | — |
| Người chỉ xem | — | — | — | — | — |
| Chỉ quản lý mẫu | — | — | — | — | — |
| Nhân viên đã liên kết | — | — | — | — | — |
| Không gắn cơ sở | — | — | — | — | — |
| Từng bị rút quyền | — | — | — | — | — |
| Quản lý hai toà mở | ✓ | ✓ | — | — | — |
| Quản lý đủ mọi toà | ✓ | ✓ | ✓ | ✓ | — |

### Duyệt đề nghị chi (`payments_approve`)

| Hồ sơ | Thảo Điền | Bình Thạnh | Toà đã đóng | Khoản Chung | Mất cơ sở |
|---|:-:|:-:|:-:|:-:|:-:|
| Quản trị | ✓ | ✓ | ✓ | ✓ | ✓ |
| Lễ tân một toà | — | — | — | — | — |
| Buồng phòng | — | — | — | — | — |
| Kế toán chỉ chi | — | — | — | — | — |
| Người duyệt | ✓ | — | — | — | — |
| Người chỉ xem | — | — | — | — | — |
| Chỉ quản lý mẫu | — | — | — | — | — |
| Nhân viên đã liên kết | — | — | — | — | — |
| Không gắn cơ sở | — | — | — | — | — |
| Từng bị rút quyền | — | — | — | — | — |
| Quản lý hai toà mở | — | — | — | — | — |
| Quản lý đủ mọi toà | — | — | — | — | — |

### Chi tiền (`payments_pay`)

| Hồ sơ | Thảo Điền | Bình Thạnh | Toà đã đóng | Khoản Chung | Mất cơ sở |
|---|:-:|:-:|:-:|:-:|:-:|
| Quản trị | ✓ | ✓ | ✓ | ✓ | ✓ |
| Lễ tân một toà | — | — | — | — | — |
| Buồng phòng | — | — | — | — | — |
| Kế toán chỉ chi | ✓ | ✓ | — | — | — |
| Người duyệt | — | — | — | — | — |
| Người chỉ xem | — | — | — | — | — |
| Chỉ quản lý mẫu | — | — | — | — | — |
| Nhân viên đã liên kết | — | — | — | — | — |
| Không gắn cơ sở | — | — | — | — | — |
| Từng bị rút quyền | — | — | — | — | — |
| Quản lý hai toà mở | — | — | — | — | — |
| Quản lý đủ mọi toà | — | — | — | — | — |

### Sửa bảng lương (`hr_payroll`)

| Hồ sơ | Thảo Điền | Bình Thạnh | Toà đã đóng | Khoản Chung | Mất cơ sở |
|---|:-:|:-:|:-:|:-:|:-:|
| Quản trị | ✓ | ✓ | ✓ | ✓ | ✓ |
| Lễ tân một toà | — | — | — | — | — |
| Buồng phòng | — | — | — | — | — |
| Kế toán chỉ chi | — | — | — | — | — |
| Người duyệt | — | — | — | — | — |
| Người chỉ xem | — | — | — | — | — |
| Chỉ quản lý mẫu | — | — | — | — | — |
| Nhân viên đã liên kết | — | — | — | — | — |
| Không gắn cơ sở | — | — | — | — | — |
| Từng bị rút quyền | — | — | — | — | — |
| Quản lý hai toà mở | — | — | — | — | — |
| Quản lý đủ mọi toà | — | — | — | — | — |
