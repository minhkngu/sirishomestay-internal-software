const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const PREFIX_MAP: Record<string, string> = {
  inc_: '/incidents/',
  inv_: '/invoices/',
  con_: '/contracts/',
  room_: '/rooms/',
  ten_: '/tenants/',
  pay_: '/payments/',
  ac_: '/hr/corrections/',
  // Ghép với id ra `/approvals?focus=<id>`; trang Duyệt bỏ qua tham số này, chỉ để link riêng từng yêu cầu.
  ad_: '/approvals?focus=',
}

/**
 * Ánh xạ tham số `start_param` từ Telegram sang đường dẫn nội bộ an toàn theo whitelist cố định.
 * Mọi giá trị không khớp trả về `/`.
 */
export function resolveTelegramStartParam(startParam?: string | null): string {
  if (!startParam) return '/'
  const value = startParam.trim()
  if (value === 'meters') return '/meters'
  if (value === 'home') return '/'
  if (value === 'tasks') return '/tasks'

  for (const [prefix, basePath] of Object.entries(PREFIX_MAP)) {
    if (value.startsWith(prefix)) {
      const id = value.slice(prefix.length)
      return UUID_RE.test(id) ? `${basePath}${id}` : '/'
    }
  }
  return '/'
}
