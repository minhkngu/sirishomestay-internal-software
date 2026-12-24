import { buildSearchText } from '@/domain/text'

/** Chuỗi tìm kiếm của hồ sơ khách: một chỗ dựng để mọi đường ghi tìm được theo cùng các trường. */
export function tenantSearchText(t: {
  fullName?: string | null
  companyName?: string | null
  phone?: string | null
  email?: string | null
  passportNumber?: string | null
  idNumber?: string | null
  taxCode?: string | null
  contactHandle?: string | null
}): string {
  return buildSearchText([
    t.fullName,
    t.companyName,
    t.phone,
    t.email,
    t.passportNumber,
    t.idNumber,
    t.taxCode,
    t.contactHandle,
  ])
}
