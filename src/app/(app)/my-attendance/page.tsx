import { redirect } from 'next/navigation'

/** Chấm công đã gộp vào trang lịch; giữ đường dẫn cũ để liên kết đã lưu vẫn dùng được. */
export default async function MyAttendancePage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const { month } = await searchParams
  redirect(month && /^\d{4}-(0[1-9]|1[0-2])$/.test(month) ? `/my-schedule?month=${month}` : '/my-schedule')
}
