export const CONTACT_GROUPS = [
  { value: 'electrician', label: 'Thợ điện' },
  { value: 'plumber', label: 'Thợ nước' },
  { value: 'aircon', label: 'Điều hoà' },
  { value: 'cleaning', label: 'Vệ sinh' },
  { value: 'supplier', label: 'Nhà cung cấp' },
  { value: 'partner', label: 'Đối tác' },
  { value: 'other', label: 'Khác' },
] as const

export type ContactGroup = (typeof CONTACT_GROUPS)[number]['value']
export const CONTACT_GROUP_VALUES = CONTACT_GROUPS.map((g) => g.value) as [ContactGroup, ...ContactGroup[]]

export function contactGroupLabel(value: string): string {
  return CONTACT_GROUPS.find((g) => g.value === value)?.label ?? 'Khác'
}
