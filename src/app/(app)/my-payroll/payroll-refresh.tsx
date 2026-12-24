'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'

/** Cập nhật kỳ lương nếu quản lý chốt hoặc mở lại trong lúc nhân viên đang xem. */
export function PayrollRefresh() {
  const router = useRouter()
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === 'visible') router.refresh()
    }
    const timer = window.setInterval(refresh, 5 * 60_000)
    document.addEventListener('visibilitychange', refresh)
    window.addEventListener('focus', refresh)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', refresh)
      window.removeEventListener('focus', refresh)
    }
  }, [router])
  return null
}
