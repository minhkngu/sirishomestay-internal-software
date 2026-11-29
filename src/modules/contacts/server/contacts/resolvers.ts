import type { DB } from '@/db/client'
import type { ContactLinkEntity } from '@/domain/contact-links'

export type ContactEntityInfo = { title: string; sub: string; href: string }
type Resolver = (db: DB, ids: string[]) => Promise<Map<string, ContactEntityInfo>>

const resolvers = new Map<ContactLinkEntity, Resolver>()

/** Module sở hữu thực thể đăng ký cách dựng tiêu đề, dòng phụ và đường dẫn cho hồ sơ liên hệ. */
export function registerContactEntityResolver(type: ContactLinkEntity, resolver: Resolver): void {
  resolvers.set(type, resolver)
}

export async function resolveContactEntities(
  db: DB,
  type: ContactLinkEntity,
  ids: string[],
): Promise<Map<string, ContactEntityInfo>> {
  const r = resolvers.get(type)
  return r && ids.length ? r(db, ids) : new Map()
}
