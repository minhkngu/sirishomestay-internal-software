import { describe, expect, it } from 'vitest'
import {
  keywords,
  normalizeText,
  suggestHandlers,
  type PastHandledIncident,
} from '@/modules/leasing/domain/handler-suggestions'

const tu = { kind: 'contact', id: 'tu', name: 'Anh Tư thợ điện' } as const
const lan = { kind: 'staff', id: 'lan', name: 'Lan' } as const
const nuoc = { kind: 'contact', id: 'nuoc', name: 'Thợ nước Hải' } as const

const history: PastHandledIncident[] = [
  { id: '1', title: 'Máy lạnh phòng 101 không lạnh', description: 'Hết gas', handlers: [tu] },
  { id: '2', title: 'Máy lạnh chảy nước', description: '', handlers: [tu, lan] },
  { id: '3', title: 'Vòi nước bị rò', description: 'Rò ở bồn rửa', handlers: [nuoc] },
]

describe('handler-suggestions', () => {
  it('bỏ dấu và chữ thường', () => {
    expect(normalizeText('Đèn HỎNG, Phòng 2!')).toBe('den hong phong 2')
  })
  it('bỏ từ phụ, số và thêm cặp từ', () => {
    const k = keywords('Máy lạnh phòng 101 bị hỏng')
    expect(k.has('may lanh')).toBe(true)
    expect(k.has('101')).toBe(false)
    expect(k.has('phong')).toBe(false)
  })
  it('gợi ý người đã xử lý sự cố giống, nhiều lần trước', () => {
    const r = suggestHandlers({ title: 'Máy lạnh phòng 202 không mát' }, history)
    expect(r[0]).toMatchObject({ id: 'tu', count: 2 })
    expect(r.map((x) => x.id)).not.toContain('nuoc')
    expect(r[0].examples.length).toBeGreaterThan(0)
  })
  it('không gợi ý khi không có sự cố giống', () => {
    expect(suggestHandlers({ title: 'Mất chìa khoá cửa' }, history)).toEqual([])
    expect(suggestHandlers({ title: '' }, history)).toEqual([])
  })
  it('bỏ qua sự cố chưa có người xử lý', () => {
    expect(suggestHandlers({ title: 'Máy lạnh hỏng' }, [{ ...history[0], handlers: [] }])).toEqual([])
  })
})
