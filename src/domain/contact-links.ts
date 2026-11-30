/** Loại thực thể có thể gắn liên hệ (dùng chung: contacts, leasing, purchasing, maintenance). */
export const CONTACT_LINK_ENTITIES = ['incident', 'asset_purchase', 'maintenance_log', 'maintenance_job'] as const
export type ContactLinkEntity = (typeof CONTACT_LINK_ENTITIES)[number]

export const CONTACT_LINK_ENTITY_LABELS: Record<ContactLinkEntity, string> = {
  incident: 'Sự cố',
  asset_purchase: 'Mua hàng',
  maintenance_log: 'Bảo trì',
  maintenance_job: 'Việc định kỳ',
}
