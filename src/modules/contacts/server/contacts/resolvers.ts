import type { DB } from '@/db/client'
import type { AccessContext } from '@/domain/access'
import type { ContactLinkEntity } from '@/domain/contact-links'

export type ContactEntityInfo = { title: string; sub: string; href: string }
/** Chỉ trả những thực thể người xem được (đúng quyền Xem và phạm vi cơ sở); thực thể ẩn thì không có trong kết quả. */
type Resolver = (db: DB, ids: string[], ctx: AccessContext) => Promise<Map<string, ContactEntityInfo>>

const resolvers = new Map<ContactLinkEntity, Resolver>()

/** Module sở hữu thực thể đăng ký cách dựng tiêu đề, dòng phụ và đường dẫn cho hồ sơ liên hệ. */
export function registerContactEntityResolver(type: ContactLinkEntity, resolver: Resolver): void {
  resolvers.set(type, resolver)
}

export async function resolveContactEntities(
  db: DB,
  type: ContactLinkEntity,
  ids: string[],
  ctx: AccessContext,
): Promise<Map<string, ContactEntityInfo>> {
  const r = resolvers.get(type)
  return r && ids.length ? r(db, ids, ctx) : new Map()
}
