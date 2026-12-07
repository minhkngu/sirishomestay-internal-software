# Thiết kế: Hệ thống Thông báo Nhóm Telegram (Dùng lâu dài)

**Ngày:** 2026-12-06  
**Trạng thái:** Đã duyệt (Hướng A)

## 1. Mục tiêu
Cho phép `@sirispms_bot` tự động gửi thông báo vận hành vào các nhóm/Topic Telegram theo từng bộ phận (Kỹ thuật, Buồng phòng, Tài chính...), với giao diện cấu hình đầy đủ ngay trong **Cài đặt → Thông báo Telegram** để quản trị viên tự bật/tắt, chọn nhóm và chỉnh giờ gửi mà không cần sửa code.

## 2. Cơ sở dữ liệu
- `telegram_groups`: lưu `chat_id`, `message_thread_id` (tuỳ chọn cho Forum Topic), `title`, `chat_type`, `is_active`. Unique theo `(chat_id, coalesce(message_thread_id, 0))`.
- `telegram_notification_rules`: lưu `name`, `event_type`, `group_id` (FK `telegram_groups.id` cascade), `facility_ids` (JSONB array; rỗng = Tất cả cơ sở), `enabled`, `schedule_time` (`HH:MM` giờ VN), `last_sent_date` (`YYYY-MM-DD` chống gửi trùng), `last_sent_at`, `last_error`.

## 3. Các loại thông báo hỗ trợ
- **Báo ngay khi phát sinh** (chạy nền bằng `after()` của Next.js, lỗi Telegram không ảnh hưởng thao tác lưu DB):
  - `incident_created`: Sự cố mới
  - `incident_updated`: Cập nhật trạng thái / phân công sự cố
  - `invoice_payment`: Thu tiền hoá đơn
  - `cashbook_expense`: Phiếu chi dài hạn
  - `short_term_cash`: Giao dịch quỹ tiền mặt ngắn hạn
- **Gửi định kỳ theo giờ** (1 Vercel Schedule chạy mỗi 15 phút theo múi giờ `Asia/Ho_Chi_Minh`):
  - `housekeeping_today`: Nhắc lịch dọn phòng hôm nay
  - `housekeeping_tomorrow`: Nhắc lịch dọn phòng ngày mai
  - `finance_daily_summary`: Tổng kết tài chính cuối ngày

## 4. Kết nối nhóm & Bảo mật
- Quản trị viên (có quyền `settings`) thêm `@sirispms_bot` vào group/topic và gõ `/connect` (hoặc `/ketnoi`) để tự đăng ký nhóm vào DB, hoặc thêm thủ công từ UI.
- Tin nhắn gửi nhóm **không bao giờ** chứa số CCCD/Passport hay mật khẩu.
- Nút **Gửi ngay** cho quy tắc theo lịch đi qua route `/api/telegram/notifications/run` (tầng `app`) để giữ sạch ranh giới module ESLint (`platform` tầng 1 không import ngược `leasing`/`short-term`).
