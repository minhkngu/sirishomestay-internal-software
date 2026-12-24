import { describe, expect, it } from 'vitest'
import { parsePrefs, tabHrefs, toggleHidden, toggleTab } from '@/components/app-shell/menu-prefs'

const allowed = ['/', '/tasks', '/rooms', '/meters', '/incidents', '/assets']
const empty = parsePrefs(null)

describe('tuỳ chỉnh menu điện thoại', () => {
  it('chưa chọn thì dùng bốn mục mặc định được phép thấy', () => {
    expect(tabHrefs(empty, allowed)).toEqual(['/', '/rooms', '/meters', '/incidents'])
    expect(tabHrefs(empty, ['/', '/tasks'])).toEqual(['/', '/tasks'])
  })

  it('đủ bốn mục thì không ghim thêm, bỏ một mục rồi ghim được mục khác', () => {
    expect(toggleTab(empty, '/assets', allowed)).toEqual(empty)
    const removed = toggleTab(empty, '/meters', allowed)
    expect(toggleTab(removed, '/assets', allowed).tabs).toEqual(['/', '/rooms', '/incidents', '/assets'])
  })

  it('ẩn mục đang ghim thì bỏ ghim, ghim lại thì hiện lại', () => {
    const hidden = toggleHidden(empty, '/rooms', allowed)
    expect(hidden).toEqual({ tabs: ['/', '/meters', '/incidents'], hidden: ['/rooms'] })
    expect(toggleTab(hidden, '/rooms', allowed).hidden).toEqual([])
  })

  it('bỏ qua dữ liệu lưu bị hỏng', () => {
    expect(parsePrefs('{hỏng')).toEqual(empty)
    expect(parsePrefs('{"tabs":"x","hidden":[1,"/tasks"]}')).toEqual({ tabs: null, hidden: ['/tasks'] })
  })

  it('08: ghim hoặc ẩn đường cũ /short-term-guests được đổi sang Khách hàng, không trùng, không mất ghim khác', () => {
    const ok = ['/', '/tenants', '/rooms']
    const prefs = parsePrefs(
      JSON.stringify({ tabs: ['/short-term-guests', '/tenants', '/rooms'], hidden: ['/short-term-guests'] }),
    )
    // ẩn mục lượt ở cũ không được hiểu là ẩn Khách hàng
    expect(prefs).toEqual({ tabs: ['/tenants', '/rooms'], hidden: [] })
    expect(tabHrefs(parsePrefs(JSON.stringify({ tabs: ['/short-term-guests'], hidden: [] })), ok)).toEqual(['/tenants'])
    // chỉ ghim đường cũ vẫn giữ một ghim Khách hàng
    expect(parsePrefs(JSON.stringify({ tabs: ['/rooms', '/short-term-guests'], hidden: [] })).tabs).toEqual([
      '/rooms',
      '/tenants',
    ])
  })

  it('P09B: ghim theo đường dẫn nên đổi nhãn không làm mất mục đã ghim; mất quyền thì mục ghim ẩn đi, không lỗi', () => {
    const ok = ['/', '/tenants', '/contracts', '/rooms']
    const pinned = toggleTab(parsePrefs(JSON.stringify({ tabs: ['/tenants', '/contracts'], hidden: [] })), '/rooms', ok)
    expect(tabHrefs(pinned, ok)).toEqual(['/tenants', '/contracts', '/rooms'])
    expect(tabHrefs(pinned, ['/', '/tenants', '/rooms'])).toEqual(['/tenants', '/rooms'])
  })
})
