/** Loại ảnh giấy tờ của khách, lưu ở `files.meta.docKind`. Dùng chung cho hồ sơ khách và danh bạ cũ. */
export const TENANT_DOC_KINDS = ['id_front', 'visa', 'entry_stamp'] as const
export type TenantDocKind = (typeof TENANT_DOC_KINDS)[number]

export const TENANT_DOC_KIND_LABELS: Record<string, string> = {
  id_front: 'Passport / CCCD',
  visa: 'Visa',
  entry_stamp: 'Dấu nhập cảnh',
}
