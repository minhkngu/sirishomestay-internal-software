import { redirect } from 'next/navigation'

/** Đã gộp vào Lịch & chấm công; giữ đường dẫn cũ. */
export default async function AttendancePage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const params = await searchParams
  const month = params.month
  redirect(month ? `/hr/timesheet?${new URLSearchParams({ month })}` : '/hr/timesheet')
}
