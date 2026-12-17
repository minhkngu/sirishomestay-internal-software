import type { DB } from '@/db/client'
import type { AccessContext } from '@/domain/access'

/** Một dòng trong thẻ nhắc việc do module khác đóng góp. */
export type ExtraReminderItem = {
  label: string
  sub: string
  href: string
  severity: 'danger' | 'warning' | 'info'
  facilityId?: string
  roomId?: string | null
}
/** Thẻ nhắc việc do module khác đóng góp; `kind` là khoá của thẻ (dashboard có icon theo khoá). */
export type ExtraReminder = { kind: string; title: string; href: string; items: ExtraReminderItem[] }
type Provider = (db: DB, ctx: AccessContext, today: string) => Promise<ExtraReminder[]>

const providers = new Map<string, Provider>()

/** Module tầng ngang hoặc cao hơn dashboard đăng ký cách dựng thẻ nhắc việc của mình (dashboard không import được). */
export function registerReminderProvider(name: string, provider: Provider) {
  providers.set(name, provider)
}

/** Chạy mọi provider đã đăng ký; provider lỗi thì bỏ qua thẻ của nó, không làm hỏng cả trang nhắc việc. */
export async function collectExtraReminders(db: DB, ctx: AccessContext, today: string): Promise<ExtraReminder[]> {
  const results = await Promise.all(
    [...providers.values()].map((provider) => provider(db, ctx, today).catch(() => [] as ExtraReminder[])),
  )
  return results.flat().filter((r) => r.items.length > 0)
}
