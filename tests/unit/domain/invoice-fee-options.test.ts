import { describe, expect, it } from 'vitest'
import { invoiceFeeOptions } from '@/modules/leasing/domain/invoice-fee-options'

describe('invoiceFeeOptions', () => {
  it('excludes meter fees and retains prices and units for other fees', () => {
    expect(
      invoiceFeeOptions(
        [
          { id: 'water', name: 'Nước', unitId: 'm3', defaultPrice: 10, billing: 'monthly', quantityFrom: 'meter' },
          {
            id: 'parking',
            name: 'Gửi xe',
            unitId: 'vehicle',
            defaultPrice: 20,
            billing: 'monthly',
            quantityFrom: 'manual',
          },
          { id: 'other', name: 'Khác', unitId: 'missing', defaultPrice: 30, billing: 'once', quantityFrom: 'room' },
        ],
        [{ id: 'vehicle', name: 'xe' }],
        { parking: { facility: 25 } },
      ),
    ).toEqual([
      {
        id: 'parking',
        name: 'Gửi xe',
        unit: 'xe',
        defaultPrice: 20,
        prices: { facility: 25 },
        billing: 'monthly',
        quantityFrom: 'manual',
      },
      { id: 'other', name: 'Khác', unit: '', defaultPrice: 30, prices: {}, billing: 'once', quantityFrom: 'room' },
    ])
  })
})
