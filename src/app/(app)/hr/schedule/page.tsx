import { redirect } from 'next/navigation'

/** Đã gộp vào Lịch & chấm công; giữ đường dẫn cũ. */
export default async function SchedulePage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string; week?: string }>
}) {
  const params = await searchParams
  const month = params.month ?? params.week?.slice(0, 7)
  redirect(month ? `/hr/timesheet?${new URLSearchParams({ month })}` : '/hr/timesheet')
}
