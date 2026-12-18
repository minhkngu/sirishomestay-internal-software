/**
 * Chỉ khi chạy `npm run dev`: tự gọi route tin hẹn giờ mỗi phút, giống pg_cron gọi bản thử và bản thật.
 * Máy local không có pg_cron nào gọi tới, nên không có đoạn này thì tin hẹn giờ không tự gửi.
 * Cần CRON_SECRET trong .env.local. Gọi trùng với pg_cron của bản thử là an toàn (claimScheduledRule chặn gửi trùng).
 */
export function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs' || process.env.NODE_ENV !== 'development') return
  const secret = process.env.CRON_SECRET
  if (!secret) return
  const g = globalThis as { __siriDevTelegramTimer?: ReturnType<typeof setInterval> }
  if (g.__siriDevTelegramTimer) return
  const url = `http://localhost:${process.env.PORT ?? 3000}/api/telegram/scheduled-run`
  const tick = () => {
    fetch(url, { method: 'POST', headers: { authorization: `Bearer ${secret}` } }).catch(() => {
      /* server chưa sẵn sàng hoặc đang khởi động lại: bỏ qua, lượt sau gọi lại */
    })
  }
  g.__siriDevTelegramTimer = setInterval(tick, 60_000)
  g.__siriDevTelegramTimer.unref?.()
}
