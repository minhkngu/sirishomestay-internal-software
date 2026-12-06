import { todayVN } from '@/domain/dates'

/**
 * Đọc `?month=YYYY-MM` / `?year=YYYY` của các trang xem theo tháng.
 * Có `?year=` mà không có tháng hợp lệ nghĩa là đã thu gọn hết: chỉ giữ bộ lọc năm, không cần nạp dữ liệu tháng.
 */
export function parseMonthView(params: { month?: string; year?: string }) {
  const valid = params.month && /^\d{4}-(0[1-9]|1[0-2])$/.test(params.month) ? params.month : null
  const year = !valid && params.year && /^\d{4}$/.test(params.year) ? Number(params.year) : undefined
  const collapsed = year !== undefined
  return { month: valid ?? todayVN().slice(0, 7), year, collapsed }
}
