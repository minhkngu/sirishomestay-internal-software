import { removeDiacritics } from '@/domain/text'
import type { TenantKind } from '@/domain/tenant-kind'

/** Tên so sánh: bỏ dấu, chữ thường, gộp khoảng trắng. */
export function normalizeName(s: string | null | undefined): string {
  return removeDiacritics(s ?? '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

/** Số hộ chiếu, CCCD, mã số thuế để so sánh: bỏ khoảng trắng và dấu chấm, chữ hoa. */
export function normalizeStrongId(s: string | null | undefined): string {
  return (s ?? '').replace(/[\s.]/g, '').toUpperCase()
}

const VIETNAM_NAMES = new Set(['viet nam', 'vietnam', 'vn', 'vietnamese', 'viet'])

export function isVietnameseNationality(s: string | null | undefined): boolean {
  return VIETNAM_NAMES.has(normalizeName(s))
}

const sortedTokens = (s: string) => normalizeName(s).split(' ').filter(Boolean).sort().join(' ')

/** Hai tên là một người: cùng các từ, bất kể dấu, hoa thường hay thứ tự (họ trước hay sau). */
export function namesConsistent(a: string | null | undefined, b: string | null | undefined): boolean {
  const x = sortedTokens(a ?? '')
  return x !== '' && x === sortedTokens(b ?? '')
}

/** Quốc tịch không mâu thuẫn: giống nhau hoặc có một bên để trống. */
export function nationalitiesConsistent(a: string | null | undefined, b: string | null | undefined): boolean {
  const x = normalizeName(a)
  const y = normalizeName(b)
  if (!x || !y) return true
  if (isVietnameseNationality(x) && isVietnameseNationality(y)) return true
  return x === y
}

export type LegacyGuestIdentity = { idType: 'passport' | 'cccd'; idNumber: string; nationality: string }

/**
 * Phân loại một dòng khách ngắn hạn cũ và khoá định danh mạnh của nó.
 * Không suy quốc tịch từ loại giấy tờ mặc định; hộ chiếu của người mang quốc tịch Việt Nam không làm khoá.
 */
export function classifyLegacyGuest(g: LegacyGuestIdentity): {
  kind: TenantKind
  strongKey: string | null
} {
  const id = normalizeStrongId(g.idNumber)
  if (g.idType === 'cccd') return { kind: 'vietnamese', strongKey: id ? `cccd:${id}` : null }
  const nationality = normalizeName(g.nationality)
  if (nationality && !isVietnameseNationality(nationality)) {
    return { kind: 'foreign', strongKey: id ? `passport:${id}` : null }
  }
  if (!nationality) return { kind: 'unclassified', strongKey: id ? `passport:${id}` : null }
  return { kind: 'unclassified', strongKey: null }
}

/** Lý do gợi ý hai hồ sơ có thể là một người (chỉ là gợi ý, không bao giờ tự gộp). */
export function duplicateReasons(
  a: { name: string | null; phone: string | null },
  b: { name: string | null; phone: string | null },
): ('name' | 'phone')[] {
  const out: ('name' | 'phone')[] = []
  if (normalizeName(a.name) && normalizeName(a.name) === normalizeName(b.name)) out.push('name')
  if (a.phone && b.phone && a.phone === b.phone) out.push('phone')
  return out
}

export type ContractReadiness = {
  kind: TenantKind
  fullName?: string | null
  phone?: string | null
  passportNumber?: string | null
  idNumber?: string | null
  companyName?: string | null
  taxCode?: string | null
}

/** Các trường còn thiếu để ký hợp đồng, theo loại khách. Rỗng nghĩa là đủ. */
export function missingForContract(t: ContractReadiness): string[] {
  const blank = (v: string | null | undefined) => !v || !v.trim()
  const out: string[] = []
  if (t.kind === 'unclassified') return ['kind']
  if (t.kind === 'company') {
    if (blank(t.companyName)) out.push('companyName')
    if (blank(t.taxCode)) out.push('taxCode')
    return out
  }
  if (blank(t.fullName)) out.push('fullName')
  if (blank(t.phone)) out.push('phone')
  if (t.kind === 'foreign' && blank(t.passportNumber)) out.push('passportNumber')
  if (t.kind === 'vietnamese' && !/^\d{12}$/.test((t.idNumber ?? '').replace(/\s+/g, ''))) out.push('idNumber')
  return out
}
