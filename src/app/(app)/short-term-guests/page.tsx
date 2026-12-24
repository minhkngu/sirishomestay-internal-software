import { redirect } from 'next/navigation'
import { LEGACY_ROUTES } from '@/components/app-shell/nav-routes'

/** Đường cũ của danh sách lượt ở: một menu Khách hàng. Giữ nguyên bộ lọc đang có trên URL (ghim, link Telegram, F5). */
export default async function ShortTermGuestsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(await searchParams)) {
    for (const v of Array.isArray(value) ? value : value === undefined ? [] : [value]) params.append(key, v)
  }
  const query = params.toString()
  redirect(`${LEGACY_ROUTES[0].to}${query ? `?${query}` : ''}`)
}
