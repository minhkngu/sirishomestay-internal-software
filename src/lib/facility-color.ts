/** Mỗi toà một màu nhạt cố định (theo id) để nhận ra vị trí trong chớp mắt trên danh sách. */
const PALETTE = [
  'border-sky-200 bg-sky-50 text-sky-900',
  'border-violet-200 bg-violet-50 text-violet-900',
  'border-teal-200 bg-teal-50 text-teal-900',
  'border-orange-200 bg-orange-50 text-orange-900',
  'border-pink-200 bg-pink-50 text-pink-900',
  'border-indigo-200 bg-indigo-50 text-indigo-900',
  'border-lime-200 bg-lime-50 text-lime-900',
  'border-amber-200 bg-amber-50 text-amber-900',
] as const

export function facilityColor(facilityId: string): string {
  let h = 0
  for (const ch of facilityId) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  return PALETTE[h % PALETTE.length]
}
