import '@/modules/registrations'
import { handleSchedule } from '@vercel/schedules'
import { runScheduledTelegramRules } from '../../_lib/run-scheduled-telegram-rules'

/**
 * Vercel Schedules gọi hàm này qua trigger riêng `schedule/v1beta` (khai báo trong vercel.json): chỉ bộ lập lịch
 * gọi được, không có địa chỉ công khai và không gửi `Authorization: Bearer CRON_SECRET` như Cron Jobs cũ.
 * Vì vậy không kiểm CRON_SECRET ở đây. Gói Hobby chỉ chạy mỗi 15 phút có độ lệch; tin đúng giờ hơn do
 * pg_cron gọi `/api/telegram/scheduled-run` (xem scripts/setup-telegram-cron.ts và README).
 */
export const POST = handleSchedule(async () => {
  await runScheduledTelegramRules()
})
