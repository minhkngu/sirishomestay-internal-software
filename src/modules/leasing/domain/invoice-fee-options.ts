type FeeType = {
  id: string
  name: string
  unitId: string
  defaultPrice: number
  billing: string
  quantityFrom: string
}

/** Lựa chọn phí thêm vào hoá đơn; phí đồng hồ phải được gắn qua hợp đồng. */
export function invoiceFeeOptions(
  feeTypes: FeeType[],
  feeUnits: Array<{ id: string; name: string }>,
  feePrices: Record<string, Record<string, number>>,
) {
  const unitName = new Map(feeUnits.map((unit) => [unit.id, unit.name]))
  return feeTypes
    .filter((fee) => fee.quantityFrom !== 'meter')
    .map((fee) => ({
      id: fee.id,
      name: fee.name,
      unit: unitName.get(fee.unitId) ?? '',
      defaultPrice: fee.defaultPrice,
      prices: feePrices[fee.id] ?? {},
      billing: fee.billing,
      quantityFrom: fee.quantityFrom,
    }))
}
