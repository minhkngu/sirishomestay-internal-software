import { describe, expect, it } from 'vitest'
import { CONTACT_GROUPS, contactGroupLabel } from '@/modules/contacts/domain/groups'

describe('nhóm liên hệ', () => {
  it('có nhãn cho từng nhóm và rơi về "Khác" khi lạ', () => {
    for (const g of CONTACT_GROUPS) expect(contactGroupLabel(g.value)).toBe(g.label)
    expect(contactGroupLabel('khong-co')).toBe('Khác')
  })
})
