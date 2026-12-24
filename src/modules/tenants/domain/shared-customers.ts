/** Khoá cài đặt bật hồ sơ khách dùng chung cho lượt ở ngắn hạn: 'all' hoặc danh sách mã cơ sở; không có = tắt. */
export const SHARED_CUSTOMERS_KEY = 'sharedCustomerFacilities'

export function isSharedCustomersEnabled(value: unknown, facilityId: string | null): boolean {
  if (value === 'all') return true
  if (!Array.isArray(value) || facilityId === null) return false
  return value.includes(facilityId)
}
