# Thiết kế: Quỹ tiền mặt ngắn hạn (`/short-term-cash`)

- **Ngày:** 2026-11-28
- **Phạm vi:** Tách riêng hoàn toàn khỏi `/cashbook` (Thu chi khách dài hạn). Đặt trong nhóm **Khách ngắn hạn** trên thanh menu, mở rộng module `src/modules/short-term/`.

---

## 1. Mục tiêu & nguyên tắc

1. Theo dõi **1 quỹ tiền mặt chung** cho mảng ngắn hạn (một số dư tồn quỹ duy nhất), trong khi mọi giao dịch Thu / Chi / Nhân viên ứng tiền đều **ghi nhận theo toà (cơ sở)** để lọc và tổng hợp theo từng toà.
2. Hỗ trợ **nhiều loại nội dung thu & nội dung chi**, chỉnh sửa/ẩn-hiện duy nhất trong **Cài đặt** (`/settings`, tab *Quỹ ngắn hạn*).
3. Hỗ trợ **nhân viên ứng tiền túi** trả cho khách (khi không lấy được tiền từ quỹ) và theo dõi hoàn trả lại cho nhân viên đó (mặc định hoàn ngoài quỹ / chuyển khoản; tuỳ chọn hoàn từ quỹ tiền mặt).
4. Hỗ trợ **Nạp quỹ** và **Rút / nộp quỹ về công ty** để số dư trên phần mềm khớp với tiền mặt thực tế.

---

## 2. Phân quyền & điều hướng

- **Quyền mới:** `short_term_cash` (*Quỹ tiền mặt ngắn hạn*).
- **Trang:** `/short-term-cash` — hiển thị trong nhóm **Khách ngắn hạn** trên thanh menu (`nav.ts`), yêu cầu quyền `short_term_cash`.
- **Chỉnh danh mục nội dung thu/chi:** Chỉ người có quyền `settings` (Admin) trong `/settings` → tab **Quỹ ngắn hạn**.

---

## 3. Cơ sở dữ liệu

### Bảng `short_term_cash_categories`
| Cột | Kiểu | Ghi chú |
|---|---|---|
| `id` | `uuid` PK | `defaultRandom()` |
| `direction` | `text` | `'in'` (Thu) \| `'out'` (Chi) |
| `name` | `text` | Tên nội dung |
| `sort_order` | `integer` | Thứ tự hiển thị |
| `is_active` | `boolean` | Ẩn (`false`) thay vì xoá cứng để giữ lịch sử |
| `created_at`, `updated_at` | `timestamptz` | |

**Dữ liệu mặc định (seed trong migration):**
- **Thu (`in`):** *Tiền phòng*, *Phụ thu (nhận sớm / trả trễ / thêm khách)*, *Tiền cọc*, *Dịch vụ khác*
- **Chi (`out`):** *Hoàn tiền phòng / tiền cọc*, *Mua đồ / hỗ trợ khách*, *Chi phí phát sinh khác*

### Bảng `short_term_cash_transactions`
| Cột | Kiểu | Ghi chú |
|---|---|---|
| `id` | `uuid` PK | `defaultRandom()` |
| `kind` | `text` | `'cash_in' \| 'cash_out' \| 'staff_advance' \| 'fund_topup' \| 'fund_withdraw'` |
| `amount` | `integer` | Số tiền VND nguyên (`> 0`) |
| `occurred_on` | `date` | Ngày phát sinh (`YYYY-MM-DD`) |
| `facility_id` | `uuid` FK | Bắt buộc với `cash_in`, `cash_out`, `staff_advance`; tuỳ chọn với `fund_topup`, `fund_withdraw` |
| `room_id` | `uuid` FK | Tuỳ chọn |
| `stay_id` | `uuid` FK | Tuỳ chọn — gắn khách ngắn hạn |
| `category_id` | `uuid` FK | Bắt buộc với `cash_in` (`in`), `cash_out` & `staff_advance` (`out`); null với nạp/rút |
| `note` | `text` | Ghi chú |
| `advanced_by_user_id` | `uuid` FK | Nhân viên ứng tiền (chỉ dùng cho `staff_advance`) |
| `reimbursed_at` | `timestamptz` | Thời điểm đã hoàn cho nhân viên |
| `reimbursed_on` | `date` | Ngày hoàn |
| `reimbursed_by` | `uuid` FK | Người xác nhận hoàn |
| `reimbursement_method` | `text` | `'external'` (mặc định — chuyển khoản/ngoài quỹ) \| `'cash_fund'` (trừ từ quỹ) |
| `reimbursement_note` | `text` | Ghi chú hoàn ứng |
| `recorded_by` | `uuid` FK | Người tạo giao dịch |
| `is_demo` | `boolean` | |
| `created_at`, `updated_at` | `timestamptz` | |

---

## 4. Quy tắc tính tồn quỹ & hoàn ứng

- **Biến động tồn quỹ của từng giao dịch:**
  - `cash_in`, `fund_topup`: `+amount`
  - `cash_out`, `fund_withdraw`: `-amount`
  - `staff_advance`: `0` nếu chưa hoàn hoặc hoàn bằng `'external'`; `-amount` nếu đã hoàn bằng `'cash_fund'`.
- **Tồn quỹ hiện tại:** Tổng biến động của toàn bộ giao dịch không phải demo từ trước đến nay.
- **Hoàn ứng (`staff_advance`):** Hỗ trợ xác nhận hoàn (mặc định `'external'`) và huỷ hoàn nếu thao tác nhầm.

---

## 5. Giao diện `/short-term-cash`

- **4 thẻ tóm tắt:** *Tồn quỹ hiện tại* (toàn thời gian), *Thu tiền mặt* (trong kỳ), *Chi tiền mặt* (trong kỳ), *NV ứng chờ hoàn* (toàn thời gian).
- **3 nút thao tác nhanh:** `+ Thu tiền mặt`, `− Chi tiền mặt` (chọn *Từ quỹ* hoặc *NV ứng tiền*), `Nạp / Rút quỹ`.
- **2 tab:**
  - **Sổ giao dịch:** Lọc theo tháng / tất cả, toà, loại giao dịch; bảng tổng hợp Thu / Chi / Ứng theo từng toà; bảng giao dịch kèm Sửa / Xoá / Hoàn tiền nhanh.
  - **Nhân viên ứng tiền:** Tổng hợp số tiền đang chờ hoàn theo từng nhân viên + danh sách lọc *Chờ hoàn* / *Đã hoàn* / *Tất cả*.

---

## 6. Tiền trong hộp (`in_box`) & tiền thối khách (`change_due_amount`)

- Giao dịch `cash_in` có thêm:
  - `fund_status`: `'in_fund'` (mặc định, cộng quỹ ngay) | `'in_box'` (khách bỏ hộp tại toà — chưa cộng vào tồn quỹ cho đến khi nhân viên xác nhận **Nộp vào quỹ**).
  - `change_due_amount`: số tiền cần thối lại khách (`>= 0` và `< amount`).
- Khi xác nhận **Đã thối tiền**:
  - `cash_fund`: lấy tiền từ quỹ để thối (`-change_due_amount` vào quỹ).
  - `staff_advance`: nhân viên tự ứng tiền túi thối cho khách — hệ thống tự tạo 1 giao dịch `staff_advance` liên kết để theo dõi hoàn lại cho nhân viên đó.
  - `from_box`: trừ thẳng từ tiền trong hộp và nộp phần thực thu (`amount - change_due_amount`) vào quỹ.

---

## 7. Tiền dư của khách (`short_term_guest_credits` & `short_term_guest_credit_usages`)

- Theo dõi các khoản khách **chuyển khoản dư để sử dụng lần sau** (`bank_transfer`, không cộng vào tồn quỹ tiền mặt) hoặc **tiền thừa từ giao dịch tiền mặt giữ lại cho khách** (`cash_change`, khi xử lý tiền thối chọn `guest_credit`).
- Hỗ trợ trừ nhiều lần (`apply`: trừ số dư lần sau; `refund_transfer`: hoàn chuyển khoản, không ảnh hưởng quỹ tiền mặt; `refund_cash`: hoàn tiền mặt từ quỹ, tự động tạo phiếu `cash_out` trừ vào tồn quỹ).
