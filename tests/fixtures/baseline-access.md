<!-- no-html -->
# Mốc so sánh quyền hiện hành (đầu việc 01)

Tệp này sinh từ `tests/integration/baseline-access.test.ts` bằng đúng hàm nạp quyền và kiểm quyền của ứng dụng, trên DB thử cô lập. Khi đổi quyền ở các đầu việc 02–04, mọi dòng khác đi phải có giải thích đã duyệt; không sửa tay tệp này.

## 1. Hồ sơ thử

| Mã | Hồ sơ | Toà được gán | Quyền cấp riêng | Ghi chú |
|---|---|---|---|---|
| admin | Quản trị | Tất cả (quản trị) | — | Quản trị toàn hệ thống |
| letan | Lễ tân một toà | TD | tenants, contracts, meters | Thảo Điền: khách hàng (dài hạn và ngắn hạn), hợp đồng, chỉ số |
| buongphong | Buồng phòng | TD | housekeeping | Thảo Điền: chỉ dọn phòng, không thấy hồ sơ khách |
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
| Khách hàng | `/tenants` | ✓ | ✓ | — | — | — | ✓ | — | — | ✓ | ✓ | ✓ | ✓ |
| Hợp đồng | `/contracts` | ✓ | ✓ | — | — | — | ✓ | — | — | ✓ | ✓ | ✓ | ✓ |
| Chỉ số | `/meters` | ✓ | ✓ | — | — | — | — | — | — | — | — | — | — |
| Hoá đơn | `/invoices` | ✓ | — | — | — | — | ✓ | — | — | ✓ | — | ✓ | ✓ |
| Dọn phòng | `/housekeeping` | ✓ | ✓ | ✓ | — | — | ✓ | — | — | ✓ | ✓ | ✓ | ✓ |
| Sự cố | `/incidents` | ✓ | — | — | — | — | — | — | — | — | — | — | — |
| Bảo trì định kỳ | `/maintenance` | ✓ | — | — | — | — | — | — | — | — | — | — | — |
| Tài sản | `/assets` | ✓ | — | — | — | — | — | ✓ | — | — | — | ✓ | ✓ |
| Mua hàng | `/purchasing` | ✓ | — | — | — | — | — | — | — | ✓ | — | ✓ | ✓ |
| Liên hệ | `/contacts` | ✓ | — | — | — | — | — | — | — | — | — | — | — |
| Đề nghị chi | `/payments` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Giao dịch khách dài hạn | `/cashbook` | ✓ | — | — | — | — | ✓ | — | — | ✓ | — | ✓ | ✓ |
| Quỹ kế toán | `/finance-cash` | ✓ | — | — | ✓ | — | — | — | — | — | — | — | — |
| Quỹ tiền mặt | `/short-term-cash` | ✓ | — | — | — | — | — | — | — | — | — | ✓ | ✓ |
| Nhân viên | `/hr` | ✓ | — | — | — | — | — | — | — | — | — | — | — |
| Lịch & công | `/hr/timesheet` | ✓ | — | — | — | — | — | — | — | — | — | — | — |
| Lương | `/hr/payroll` | ✓ | — | — | — | — | — | — | — | — | — | — | — |
| Lịch & công của tôi | `/my-schedule` | — | — | — | — | — | — | — | ✓ | — | — | — | — |
| Lương của tôi | `/my-payroll` | — | — | — | — | — | — | — | ✓ | — | — | — | — |
| Ứng lương của tôi | `/my-advances` | — | — | — | — | — | — | — | ✓ | — | — | — | — |
| Người dùng | `/users` | ✓ | — | — | — | — | — | — | — | — | — | — | — |
| Cài đặt | `/settings` | ✓ | — | — | — | — | — | — | — | — | — | — | — |
| Mẫu giấy tờ | `/templates` | ✓ | — | — | — | — | — | — | — | — | — | — | — |
| Nhập dữ liệu | `/import` | ✓ | — | — | — | — | — | — | — | — | — | — | — |
| Nhật ký | `/audit` | ✓ | — | — | — | — | — | — | — | — | — | — | — |

Số mục thấy: Quản trị 27 · Lễ tân một toà 8 · Buồng phòng 5 · Kế toán chỉ chi 5 · Người duyệt 4 · Người chỉ xem 10 · Chỉ quản lý mẫu 5 · Nhân viên đã liên kết 7 · Không gắn cơ sở 10 · Từng bị rút quyền 7 · Quản lý hai toà mở 12 · Quản lý đủ mọi toà 12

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
