/** Mỗi toà một tông màu dịu cố định (theo id) để nhận ra vị trí nhanh mà không rối mắt. */
const PALETTE = [
  'border-emerald-200/80 bg-emerald-50/80 text-emerald-800',
  'border-sky-200/80 bg-sky-50/80 text-sky-800',
  'border-amber-200/80 bg-amber-50/80 text-amber-800',
  'border-teal-200/80 bg-teal-50/80 text-teal-800',
  'border-slate-200/90 bg-slate-100/80 text-slate-700',
  'border-stone-200/90 bg-stone-100/80 text-stone-700',
] as const

export function facilityColor(facilityId: string): string {
  let h = 0
  for (const ch of facilityId) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  return PALETTE[h % PALETTE.length]
}
