export type ShiftRate = { name: string; hourlyRate: string }

/**
 * Đơn giá cần hiện riêng theo ca, xếp theo thứ tự danh sách ca mẫu. Mọi ca đều bằng đơn giá mặc định thì
 * trả rỗng (chỉ cần hiện một giá); có ca khác giá thì hiện cả giá mặc định.
 */
export function shiftRateList(
  rates: Record<string, string> | null | undefined,
  templates: { id: string; name: string }[],
  defaultRate?: string | null,
): ShiftRate[] {
  const list = templates.flatMap(({ id, name }) => (rates?.[id] ? [{ name, hourlyRate: rates[id] }] : []))
  if (!defaultRate) return list
  if (list.every((rate) => Number(rate.hourlyRate) === Number(defaultRate))) return []
  return [{ name: 'Mặc định', hourlyRate: defaultRate }, ...list]
}
